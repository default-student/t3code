// oxlint-disable t3code/no-mock-soup-in-tests -- fork tests predate the rule; upstream keeps such files in legacyMockSoupAllowlist.
import { expect, it } from "@effect/vitest";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { Project } from "@t3tools/contracts/project";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import type { SkillInstallInput } from "@t3tools/contracts/skills";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import * as Environment from "../../../environment/ServerEnvironment.ts";
import * as ThreadCommandExecutor from "../../../orchestration-v2/ThreadCommandExecutor.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../../../project/ProjectService.ts";
import * as ProviderRegistry from "../../../provider/ProviderRegistry.ts";
import * as Settings from "../../../serverSettings.ts";
import * as SkillLibrary from "../../../skills/SkillLibrary.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { liveThreadShell } from "../../McpToolAccess.testkit.ts";
import * as SkillsHandlers from "./handlers.ts";
import { SkillsToolkit } from "./tools.ts";

const environmentId = EnvironmentId.make("environment:skills");
const threadId = ThreadId.make("thread:skills");
const projectId = ProjectId.make("project:skills");
const projectRoot = "/work/skills-project";

const codex = {
  instanceId: ProviderInstanceId.make("codex"),
  enabled: true,
  skills: [
    { name: "grill-me", description: "Asks hard questions.", enabled: true },
    { name: "tdd", enabled: true },
  ],
} as unknown as ServerProvider;

const layerSkills = (options: {
  readonly runtimeMode?: "full-access" | "approval-required";
  readonly installs: Ref.Ref<ReadonlyArray<SkillInstallInput>>;
  /** The environment the caller's credential names, when not this one. */
  readonly callerEnvironmentId?: EnvironmentId;
}) =>
  McpToolAccess.HandlersLayer.layer(SkillsHandlers.layer).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        ThreadCommandExecutor.layer,
        Layer.succeed(McpInvocationContext.McpInvocationContext, {
          environmentId: options.callerEnvironmentId ?? environmentId,
          requestNamespace: "provider:skills",
          thread: {
            threadId,
            providerSessionId: "provider:skills",
            providerInstanceId: ProviderInstanceId.make("codex"),
          },
          client: undefined,
          capabilities: new Set(["orchestration" as const]),
          issuedAt: 0,
        }),
        Layer.mock(ThreadManagement.ThreadManagementService)({
          getThreadShell: () =>
            Effect.succeed(
              liveThreadShell(threadId, { runtimeMode: options.runtimeMode ?? "full-access" }),
            ),
        }),
        Layer.mock(Environment.ServerEnvironment)({
          getDescriptor: Effect.succeed({
            environmentId,
            label: "Test",
            platform: { os: "linux", arch: "x64" },
            serverVersion: "0.0.0",
            capabilities: { repositoryIdentity: false },
          }),
        }),
        Settings.ServerSettingsService.layerTest({ disabledSkills: ["grill-me"] }),
        Layer.mock(ProjectService.ProjectService)({
          getById: (id) =>
            id === projectId
              ? Effect.succeedSome({ id: projectId, workspaceRoot: projectRoot } as Project)
              : Effect.succeedNone,
        }),
        Layer.mock(ProviderRegistry.ProviderRegistry)({
          getProviders: Effect.succeed([codex]),
        }),
        Layer.mock(SkillLibrary.SkillLibrary)({
          install: (input) =>
            Ref.update(options.installs, (list) => [...list, input]).pipe(
              Effect.as({ outcomes: [] }),
            ),
          remove: () => Effect.die("A refused caller must not remove skills"),
        }),
      ),
    ),
  );

it.effect("switches skills for a project without touching the environment", () =>
  Effect.gen(function* () {
    const installs = yield* Ref.make<ReadonlyArray<SkillInstallInput>>([]);
    yield* Effect.gen(function* () {
      const toolkit = yield* SkillsToolkit;
      const updated = yield* toolkit
        .handle("t3_skills_update", {
          projectId,
          skills: [
            { name: "grill-me", enabled: true },
            { name: "tdd", enabled: false },
          ],
        })
        .pipe(Stream.unwrap, Stream.runCollect);
      expect(updated.at(-1)?.result).toEqual({
        disabledSkills: ["tdd"],
        skills: [
          { name: "grill-me", description: "Asks hard questions.", enabled: true },
          { name: "tdd", enabled: false },
        ],
      });

      const environment = yield* toolkit
        .handle("t3_skills_read", {})
        .pipe(Stream.unwrap, Stream.runCollect);
      expect(environment.at(-1)?.result).toEqual({
        disabledSkills: ["grill-me"],
        skills: [
          { name: "grill-me", description: "Asks hard questions.", enabled: false },
          { name: "tdd", enabled: true },
        ],
      });
    }).pipe(Effect.provide(layerSkills({ installs })));
  }),
);

it.effect("installs into the project's checkout, and only for a full-access caller", () =>
  Effect.gen(function* () {
    const installs = yield* Ref.make<ReadonlyArray<SkillInstallInput>>([]);
    yield* Effect.gen(function* () {
      const toolkit = yield* SkillsToolkit;
      yield* toolkit
        .handle("t3_skills_install", { projectId, source: "owner/repo", skills: ["tdd"] })
        .pipe(Stream.unwrap, Stream.runCollect);
    }).pipe(Effect.provide(layerSkills({ installs })));
    expect(yield* Ref.get(installs)).toEqual([
      { source: "owner/repo", skills: ["tdd"], target: { kind: "project", cwd: projectRoot } },
    ]);

    const refused = yield* Effect.gen(function* () {
      const toolkit = yield* SkillsToolkit;
      return yield* toolkit
        .handle("t3_skills_install", { source: "owner/repo", skills: ["tdd"] })
        .pipe(Stream.unwrap, Stream.runCollect);
    }).pipe(Effect.provide(layerSkills({ installs, runtimeMode: "approval-required" })));
    expect(refused.at(-1)?.result).toMatchObject({ code: "capability_denied" });
    expect(yield* Ref.get(installs)).toHaveLength(1);
  }),
);

it.effect("refuses installs and removals from another environment's credential", () =>
  Effect.gen(function* () {
    const installs = yield* Ref.make<ReadonlyArray<SkillInstallInput>>([]);
    const results = yield* Effect.gen(function* () {
      const toolkit = yield* SkillsToolkit;
      const install = yield* toolkit
        .handle("t3_skills_install", { source: "owner/repo", skills: ["tdd"] })
        .pipe(Stream.unwrap, Stream.runCollect);
      const remove = yield* toolkit
        .handle("t3_skills_remove", { name: "tdd" })
        .pipe(Stream.unwrap, Stream.runCollect);
      return [install.at(-1)?.result, remove.at(-1)?.result];
    }).pipe(
      Effect.provide(
        layerSkills({ installs, callerEnvironmentId: EnvironmentId.make("environment:other") }),
      ),
    );
    for (const result of results) expect(result).toMatchObject({ code: "capability_denied" });
    expect(yield* Ref.get(installs)).toEqual([]);
  }),
);
