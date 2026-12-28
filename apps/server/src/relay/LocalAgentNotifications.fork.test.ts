import { assert, describe, it } from "@effect/vitest";
import {
  EnvironmentId,
  ProjectId,
  RuntimeRequestId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import type { Project } from "@t3tools/contracts/project";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import {
  type LocalAgentNotificationEvent,
  localAgentNotificationFeed,
} from "./LocalAgentNotifications.fork.ts";

const PARENT = ThreadId.make("parent");
const CHILD = ThreadId.make("child");
const OTHER = ThreadId.make("other");
const NOW = "2026-12-15T12:00:00.000Z";
const PROJECT: Project = {
  id: ProjectId.make("project"),
  title: "Project",
  workspaceRoot: "/workspace",
  defaultModelSelection: null,
  scripts: [],
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
};

function shell(overrides: Partial<OrchestrationV2ThreadShell> = {}): OrchestrationV2ThreadShell {
  return {
    id: PARENT,
    projectId: PROJECT.id,
    title: "Thread",
    providerInstanceId: ProviderInstanceId.make("codex"),
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "test-model" },
    runtimeMode: "full-access",
    interactionMode: "default",
    worktreePath: null,
    activeProviderThreadId: null,
    lineage: { rootThreadId: PARENT, parentThreadId: null, relationshipToParent: null },
    forkedFrom: null,
    createdBy: "user",
    creationSource: "web",
    activeRunId: null,
    latestVisibleMessage: null,
    hasActionableProposedPlan: false,
    itemCount: 0,
    visibleItemCount: 0,
    lastVisitedAt: null,
    deletedAt: null,
    branch: null,
    linkedPullRequest: null,
    status: "running",
    activityRunStatus: null,
    pendingRuntimeRequest: null,
    pendingBackgroundTasks: [],
    latestRunId: null,
    latestRunRequestedAt: null,
    latestRunStartedAt: null,
    latestRunCompletedAt: null,
    latestUserMessageAt: null,
    createdAt: DateTime.makeUnsafe(NOW),
    updatedAt: DateTime.makeUnsafe(NOW),
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    snoozedUntil: null,
    snoozedAt: null,
    pinnedAt: null,
    ...overrides,
  };
}

const makeFeed = Effect.fn(function* (initial: ReadonlyArray<OrchestrationV2ThreadShell>) {
  const shells = new Map(initial.map((thread) => [thread.id, thread]));
  const changes = yield* Queue.unbounded<ThreadId>();
  const events = yield* Queue.unbounded<LocalAgentNotificationEvent>();
  yield* localAgentNotificationFeed({
    environmentId: EnvironmentId.make("environment"),
    readThread: (threadId) => Effect.succeed(shells.get(threadId) ?? null),
    readProject: () => Effect.succeedSome(PROJECT),
    catchUpThreadIds: Effect.succeed([]),
    changedThreadIds: Stream.fromQueue(changes),
  }).pipe(
    Stream.runForEach((event) => Queue.offer(events, event)),
    Effect.forkScoped,
  );
  const change = (thread: OrchestrationV2ThreadShell) => {
    shells.set(thread.id, thread);
    return Queue.offer(changes, thread.id);
  };
  const next = Queue.take(events).pipe(Effect.map((event) => event.state));
  return { change, next };
});

describe("localAgentNotificationFeed", () => {
  it.effect("reports a subagent's approval request on its top-level thread", () =>
    Effect.gen(function* () {
      const feed = yield* makeFeed([shell()]);
      yield* feed.change(shell());
      assert.equal((yield* feed.next)?.phase, "running");
      yield* feed.change(
        shell({
          id: CHILD,
          title: "Child",
          lineage: {
            rootThreadId: PARENT,
            parentThreadId: PARENT,
            relationshipToParent: "subagent",
          },
          createdBy: "agent",
          creationSource: "mcp",
          activityRunStatus: "running",
          pendingRuntimeRequest: {
            id: RuntimeRequestId.make("request"),
            kind: "command",
            createdAt: DateTime.makeUnsafe(NOW),
          },
        }),
      );
      const state = yield* feed.next;
      assert.equal(state?.threadId, PARENT);
      assert.equal(state?.phase, "waiting_for_approval");
    }).pipe(Effect.scoped),
  );

  it.effect("holds a completion through a continuation gap and reports a confirmed one", () =>
    Effect.gen(function* () {
      const feed = yield* makeFeed([shell()]);
      // Updates are handled in order, so another thread's report means the hold has started.
      const barrier = (title: string) =>
        feed
          .change(shell({ id: OTHER, title, lineage: { ...shell().lineage, rootThreadId: OTHER } }))
          .pipe(Effect.andThen(feed.next));
      yield* feed.change(shell());
      assert.equal((yield* feed.next)?.phase, "running");
      yield* feed.change(shell({ status: "completed" }));
      yield* barrier("first");
      yield* feed.change(shell({ title: "Continued" }));
      assert.equal((yield* feed.next)?.threadTitle, "Continued");
      yield* TestClock.adjust("5 seconds");
      yield* feed.change(shell({ title: "Continued", status: "completed" }));
      yield* barrier("second");
      yield* TestClock.adjust("5 seconds");
      const confirmed = yield* feed.next;
      assert.equal(confirmed?.threadId, PARENT);
      assert.equal(confirmed?.phase, "completed");
    }).pipe(Effect.scoped),
  );
});
