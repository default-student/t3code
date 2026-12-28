import { AuthOrchestrationReadScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import type { Project } from "@t3tools/contracts/project";
import type { RelayAgentActivityState } from "@t3tools/contracts/relay";
import { type SubagentRequestAwareness, subagentUserWait } from "@t3tools/shared/agentAwareness";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import { makeForegroundWorkTracker } from "../orchestration-v2/foregroundWork.ts";
import type { AgentAwarenessThread } from "../orchestration-v2/ProjectionStore.ts";
import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import {
  resolveAgentAwarenessRelayPublishSnapshot,
  shouldPublishAgentAwarenessEvent,
} from "./AgentAwarenessRelay.ts";

/**
 * Fork: agent activity for the Android app's own background connection, so alerts need neither
 * T3 Connect nor Firebase. The states are the ones the relay would receive.
 */
export const LOCAL_AGENT_NOTIFICATIONS_ROUTE = "/api/fork/agent-notifications";

// Phones pay for every wake-up, so this is sparse; the client treats 3 missed pings as a dead socket.
const HEARTBEAT_INTERVAL = Duration.seconds(60);
const ACCESS_RECHECK_INTERVAL = Duration.seconds(60);
// Mirrors the relay: a run can end moments before its continuation starts.
const COMPLETION_CONFIRM_DELAY = Duration.seconds(5);
// A phone that reconnects still hears about work that finished while it was away.
interface ChildWait {
  readonly parentId: ThreadId;
  readonly wait: SubagentRequestAwareness & {
    readonly child: { readonly topLevelThreadId: ThreadId };
  };
}

const CATCH_UP_WINDOW_MS = 60 * 60 * 1000;

export interface LocalAgentNotificationEvent {
  readonly threadId: ThreadId;
  readonly state: RelayAgentActivityState | null;
}

interface PendingWork {
  readonly threadId: ThreadId;
  readonly confirmed: boolean;
}

export interface LocalAgentNotificationSources {
  readonly environmentId: EnvironmentId;
  readonly readThread: (threadId: ThreadId) => Effect.Effect<AgentAwarenessThread | null>;
  readonly readProject: (thread: AgentAwarenessThread) => Effect.Effect<Option.Option<Project>>;
  readonly catchUpThreadIds: Effect.Effect<ReadonlyArray<ThreadId>>;
  readonly changedThreadIds: Stream.Stream<ThreadId>;
}

function stateIdentity(
  state: RelayAgentActivityState | null,
  childWait: SubagentRequestAwareness | null,
): string {
  if (state === null) return "null";
  const { updatedAt: _updatedAt, ...meaningful } = state;
  return JSON.stringify(childWait === null ? meaningful : [meaningful, childWait.requestId]);
}

/** One phone's feed: every change of a listed thread's activity state, completions confirmed. */
export const localAgentNotificationFeed = (sources: LocalAgentNotificationSources) =>
  Stream.callback<LocalAgentNotificationEvent>((output) =>
    Effect.gen(function* () {
      const scope = yield* Effect.scope;
      const work = yield* Queue.unbounded<PendingWork>();
      const emitted = new Map<ThreadId, string>();
      const childWaits = new Map<ThreadId, ChildWait>();

      const topLevelOf = Effect.fnUntraced(function* (child: AgentAwarenessThread) {
        const seen = new Set<ThreadId>([child.id]);
        let current: AgentAwarenessThread | null = child;
        while (current !== null && !isListedThreadLineage(current.lineage)) {
          const parentId: ThreadId | null = current.lineage.parentThreadId;
          if (parentId === null || seen.has(parentId)) return null;
          seen.add(parentId);
          current = yield* sources.readThread(parentId);
        }
        return current?.id ?? null;
      });

      const newestChildWait = (parentId: ThreadId) => {
        let newest: ChildWait["wait"] | null = null;
        for (const entry of childWaits.values()) {
          if (entry.parentId !== parentId) continue;
          if (newest === null || DateTime.isGreaterThan(entry.wait.updatedAt, newest.updatedAt)) {
            newest = entry.wait;
          }
        }
        return newest;
      };

      const process: (item: PendingWork) => Effect.Effect<void> = Effect.fn(
        "LocalAgentNotifications.process",
      )(function* (item: PendingWork) {
        const thread = yield* sources.readThread(item.threadId);
        if (thread !== null && !isListedThreadLineage(thread.lineage)) {
          // A subagent's or side chat's question surfaces on its top-level thread.
          const wait = thread.archivedAt === null ? subagentUserWait(thread) : null;
          const previous = childWaits.get(thread.id);
          const parentId = previous?.parentId ?? (yield* topLevelOf(thread));
          if (parentId === null) return;
          if (wait === null) {
            if (previous === undefined) return;
            childWaits.delete(thread.id);
          } else {
            childWaits.set(thread.id, {
              parentId,
              wait: {
                child: { topLevelThreadId: parentId },
                requestId: wait.id,
                updatedAt: thread.updatedAt,
                waitsForInput: wait.waitsForInput,
              },
            });
          }
          return yield* process({ threadId: parentId, confirmed: item.confirmed });
        }
        const live = thread !== null && thread.archivedAt === null ? thread : null;
        const project = live === null ? Option.none() : yield* sources.readProject(live);
        const pendingChildWait = newestChildWait(item.threadId);
        const snapshot = resolveAgentAwarenessRelayPublishSnapshot({
          environmentId: sources.environmentId,
          thread: live === null ? Option.none() : Option.some(live),
          project,
          pendingSubagentRequest: pendingChildWait,
        });
        const identity = stateIdentity(snapshot.state, snapshot.subagentWait);
        const previousIdentity = emitted.get(item.threadId);
        if (previousIdentity === identity) return;
        if (previousIdentity === undefined && snapshot.state === null) return;
        if (snapshot.state?.phase === "completed" && !item.confirmed) {
          yield* Effect.sleep(COMPLETION_CONFIRM_DELAY).pipe(
            Effect.andThen(Queue.offer(work, { threadId: item.threadId, confirmed: true })),
            Effect.forkIn(scope),
          );
          return;
        }
        emitted.set(item.threadId, identity);
        yield* Queue.offer(output, { threadId: item.threadId, state: snapshot.state });
      });

      yield* Stream.runForEach(Stream.fromQueue(work), (item) =>
        process(item).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("local agent notification update failed", {
              threadId: item.threadId,
              cause,
            }),
          ),
        ),
      ).pipe(Effect.forkScoped);
      yield* Stream.runForEach(sources.changedThreadIds, (threadId) =>
        Queue.offer(work, { threadId, confirmed: false }),
      ).pipe(Effect.forkScoped);
      // Subscribed first, so a change during the catch-up read is not lost.
      const catchUp = yield* sources.catchUpThreadIds;
      yield* Effect.forEach(
        catchUp,
        (threadId) => Queue.offer(work, { threadId, confirmed: true }),
        {
          discard: true,
        },
      );
    }),
  );

const refusal = (status: number, error: string) =>
  HttpServerResponse.jsonUnsafe({ error }, { status, headers: { "cache-control": "no-store" } });

const sseResponse = (events: Stream.Stream<LocalAgentNotificationEvent>) => {
  const data = events.pipe(Stream.map((event) => `data: ${JSON.stringify(event)}\n\n`));
  const heartbeat = Stream.tick(HEARTBEAT_INTERVAL).pipe(Stream.map(() => ": ping\n\n"));
  return HttpServerResponse.stream(
    Stream.make(": connected\n\n").pipe(
      Stream.concat(data.pipe(Stream.merge(heartbeat, { haltStrategy: "left" }))),
      Stream.encodeText,
    ),
    {
      contentType: "text/event-stream",
      headers: { "cache-control": "no-store, no-transform", "x-accel-buffering": "no" },
    },
  );
};

export const layer = HttpRouter.add(
  "GET",
  LOCAL_AGENT_NOTIFICATIONS_ROUTE,
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    // Only the app's native service reads this; a page must not ride on a browser's cookie.
    if (request.headers.origin !== undefined) return refusal(403, "origin_not_allowed");
    const auth = yield* EnvironmentAuth.EnvironmentAuth;
    const verify = auth.authenticateHttpRequest(request).pipe(Effect.option);
    const session = yield* verify;
    if (Option.isNone(session)) return refusal(401, "unauthorized");
    if (!session.value.scopes.includes(AuthOrchestrationReadScope)) {
      return refusal(403, "scope_required");
    }
    const threads = yield* ThreadManagement.ThreadManagementService;
    const projects = yield* ProjectService.ProjectService;
    const environmentId = yield* (yield* ServerEnvironment.ServerEnvironment).getEnvironmentId;
    const revoked = verify.pipe(
      Effect.repeat({
        schedule: Schedule.spaced(ACCESS_RECHECK_INTERVAL),
        until: (current) => Option.isNone(current),
      }),
    );
    const readThread = (threadId: ThreadId) =>
      threads.getAgentAwarenessSnapshot(threadId).pipe(
        Effect.map((snapshot) => snapshot.threads[0] ?? null),
        Effect.orElseSucceed(() => null),
      );
    const isForegroundItem = makeForegroundWorkTracker();
    const feed = localAgentNotificationFeed({
      environmentId,
      readThread,
      readProject: (thread) =>
        projects.getById(thread.projectId).pipe(Effect.orElseSucceed(() => Option.none())),
      catchUpThreadIds: DateTime.now.pipe(
        Effect.flatMap((now) =>
          threads.getAgentAwarenessSnapshot(undefined, {
            completedAfter: DateTime.formatIso(
              DateTime.subtract(now, { milliseconds: CATCH_UP_WINDOW_MS }),
            ),
          }),
        ),
        Effect.map((snapshot) => snapshot.threads.map((thread) => thread.id)),
        Effect.orElseSucceed(() => []),
      ),
      changedThreadIds: threads.streamDomainEvents.pipe(
        Stream.filter((event) => shouldPublishAgentAwarenessEvent(event, isForegroundItem(event))),
        Stream.map((event) => event.threadId),
        Stream.catchCause(() => Stream.empty),
      ),
    });
    return sseResponse(feed.pipe(Stream.interruptWhen(revoked)));
  }),
);
