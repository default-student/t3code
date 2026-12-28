// fork: scheduled catch-up
// oxlint-disable t3code/no-mock-soup-in-tests -- same doubles as the allowlisted ScheduledTaskService.schedule.test.ts; scheduled tasks have no Story harness.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { expect, it } from "@effect/vitest";
import { ScheduledTaskUpsertInput } from "@t3tools/contracts/scheduledTask";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";

import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as ManagedProjectFolders from "../project/ManagedProjectFolders.ts";
import * as Scheduler from "../scheduling/Scheduler.ts";
import * as SecretRequests from "../secrets/SecretRequests.ts";
import * as ScheduledTaskService from "./ScheduledTaskService.ts";

const decodeUpsertInput = Schema.decodeUnknownEffect(ScheduledTaskUpsertInput);

it.effect("a run_once fixed-time task runs once for slots missed while the server was off", () =>
  Effect.gen(function* () {
    const at = (hour: number, minute = 0, day = 1) =>
      DateTime.makeZonedUnsafe(
        { year: 2026, month: 7, day, hour, minute, second: 0, millisecond: 0 },
        { timeZone: DateTime.zoneMakeLocal(), adjustForTimeZone: true },
      );
    yield* TestClock.setTime(DateTime.toEpochMillis(at(8)));
    const launches = yield* Ref.make(0);
    const layerDependencies = Layer.mergeAll(
      NodeCrypto.layer,
      Scheduler.layer,
      ManagedPolicy.layerTest(),
      Layer.mock(ThreadLaunchService.ThreadLaunchService)({
        launch: () =>
          Ref.update(launches, (count) => count + 1).pipe(
            Effect.as({ threadId: "thread-catch-up", resumed: false } as never),
          ),
      }),
      Layer.mock(ManagedProjectFolders.ManagedProjectFolders)({
        namedProjectsRoot: "/projects",
        isScratchProject: () => Effect.succeed(false),
      }),
      Layer.mock(ThreadManagementService.ThreadManagementService)({}),
      Layer.mock(SecretRequests.SecretRequests)({}),
    );
    const withServer = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      effect.pipe(
        Effect.provide(ScheduledTaskService.layer.pipe(Layer.provide(layerDependencies))),
      );

    yield* withServer(
      Effect.gen(function* () {
        const service = yield* ScheduledTaskService.ScheduledTaskService;
        yield* service.upsert(
          yield* decodeUpsertInput({
            title: "Activate subscription",
            prompt: "Activate the subscription.",
            enabled: true,
            schedule: { type: "fixed_time", timeOfDay: "07:00", missedRun: "run_once" },
            projectId: "project-catch-up",
            workspaceStrategy: { type: "root" },
            modelSelection: { instanceId: "codex", model: "gpt-5.4" },
            runtimeMode: "full-access",
            interactionMode: "default",
          }),
        );
      }),
    );

    // Off across the 07:00 slots of days 2 and 3, back at 07:30 on day 3: one run, not two.
    yield* TestClock.setTime(DateTime.toEpochMillis(at(7, 30, 3)));
    const [listed] = yield* withServer(
      Effect.gen(function* () {
        const service = yield* ScheduledTaskService.ScheduledTaskService;
        yield* TestClock.adjust("6 seconds");
        return (yield* service.list()).tasks;
      }),
    );

    expect(yield* Ref.get(launches)).toBe(1);
    expect(listed?.lastRunError).toBeNull();
    expect(listed?.nextRunAt).toBe(DateTime.formatIso(DateTime.toUtc(at(7, 0, 4))));
    expect(listed?.schedule).toMatchObject({ missedRun: "run_once" });

    // A save that omits the field keeps it; an explicit skip turns it off.
    const resave = (schedule: unknown) =>
      withServer(
        Effect.gen(function* () {
          const service = yield* ScheduledTaskService.ScheduledTaskService;
          const input = yield* decodeUpsertInput({
            id: listed?.id,
            title: "Activate subscription",
            prompt: "Activate the subscription.",
            enabled: true,
            schedule,
            projectId: "project-catch-up",
            workspaceStrategy: { type: "root" },
            modelSelection: { instanceId: "codex", model: "gpt-5.4" },
            runtimeMode: "full-access",
            interactionMode: "default",
          });
          return (yield* service.upsert(input)).task;
        }),
      );
    const kept = yield* resave({ type: "fixed_time", timeOfDay: "07:00" });
    expect(kept.schedule).toMatchObject({ missedRun: "run_once" });
    expect(kept.nextRunAt).toBe(listed?.nextRunAt);
    const skipped = yield* resave({ type: "fixed_time", timeOfDay: "07:00", missedRun: "skip" });
    expect(skipped.schedule).toMatchObject({ missedRun: "skip" });
  }).pipe(Effect.provide(SqlitePersistence.layerMemory)),
);
