import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import type { ServerSettings } from "@t3tools/contracts/settings";
import type { SkillInstallTarget, SkillLibraryError } from "@t3tools/contracts/skills";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as Environment from "../../../environment/ServerEnvironment.ts";
import * as ThreadCommandExecutor from "../../../orchestration-v2/ThreadCommandExecutor.ts";
import * as ProjectService from "../../../project/ProjectService.ts";
import * as ProviderRegistry from "../../../provider/ProviderRegistry.ts";
import * as Settings from "../../../serverSettings.ts";
import * as SkillLibrary from "../../../skills/SkillLibrary.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { listAgentTools } from "../../resolveAgentTools.ts";
import { readCaller, unavailable } from "../../threadAccess.ts";
import { SkillsToolkit } from "./tools.ts";

const access = Effect.gen(function* () {
  const context = yield* readCaller();
  const environment = yield* Environment.ServerEnvironment;
  const descriptor = yield* environment.getDescriptor;
  if (descriptor.environmentId !== context.scope.environmentId)
    return yield* new OrchestratorMcpFailure({
      code: "capability_denied",
      message: "This credential belongs to another environment.",
    });
  return { settings: yield* Settings.ServerSettingsService };
});

/** The project's checkout, or the environment when no project is named. */
const resolveTarget = Effect.fn("SkillsHandlers.resolveTarget")(function* (
  projectId: ProjectId | undefined,
) {
  if (projectId === undefined) return { kind: "environment" } satisfies SkillInstallTarget;
  const projects = yield* ProjectService.ProjectService;
  const project = yield* projects.getById(projectId).pipe(Effect.mapError(unavailable));
  if (Option.isNone(project))
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: "The project was not found.",
    });
  return { kind: "project", cwd: project.value.workspaceRoot } satisfies SkillInstallTarget;
});

/** The scope's switches, and the skills the providers last reported for it (no new scan). */
const skillsState = Effect.fn("SkillsHandlers.skillsState")(function* (
  settings: ServerSettings,
  projectId: ProjectId | undefined,
) {
  const target = yield* resolveTarget(projectId);
  const providers = yield* (yield* ProviderRegistry.ProviderRegistry).getProviders;
  const listed = listAgentTools({
    settings,
    projectId: projectId ?? null,
    overrides: undefined,
    providers,
    cwd: target.kind === "project" ? target.cwd : undefined,
  });
  return {
    disabledSkills: [
      ...resolveProjectSettings(settings, projectId ?? null).settings.disabledSkills,
    ],
    skills: listed.skills.map((skill) => ({
      name: skill.name,
      ...(skill.description === undefined ? {} : { description: skill.description }),
      enabled: skill.enabled,
    })),
  };
});

const libraryFailure = (error: SkillLibraryError) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message: error.message });

/** Run a change while the calling thread holds its lock, re-checking the caller first. */
const asCaller = Effect.fn("SkillsHandlers.asCaller")(function* <A, E, R, CR>(
  check: Effect.Effect<unknown, OrchestratorMcpFailure, CR>,
  change: Effect.Effect<A, E, R>,
) {
  const scope = yield* McpInvocationContext.McpInvocationContext;
  const executor = yield* ThreadCommandExecutor.ThreadCommandExecutor;
  const guarded = check.pipe(Effect.andThen(change));
  return yield* scope.thread === undefined
    ? guarded
    : executor.withLock(scope.thread.threadId, guarded);
});

export const layer = McpToolAccess.toLayer(SkillsToolkit, {
  t3_skills_read: McpToolAccess.reads(({ projectId }) =>
    Effect.gen(function* () {
      const { settings } = yield* access;
      const current = yield* settings.getSettings.pipe(Effect.mapError(unavailable));
      return yield* skillsState(current, projectId);
    }),
  ),
  t3_skills_update: McpToolAccess.writesEnvironment(({ projectId, skills }, check) =>
    asCaller(
      check,
      Effect.gen(function* () {
        const { settings } = yield* access;
        yield* resolveTarget(projectId);
        const saved = yield* settings
          .updateSkills(projectId ?? null, skills)
          .pipe(Effect.mapError(unavailable));
        return yield* skillsState(saved, projectId);
      }),
    ),
  ),
  t3_skills_install: McpToolAccess.writesEnvironment(({ projectId, source, skills }, check) =>
    asCaller(
      check,
      Effect.gen(function* () {
        const library = yield* SkillLibrary.SkillLibrary;
        yield* access;
        const target = yield* resolveTarget(projectId);
        return yield* library
          .install({ source, skills, target })
          .pipe(Effect.mapError(libraryFailure));
      }),
    ),
  ),
  t3_skills_remove: McpToolAccess.writesEnvironment(({ projectId, name }, check) =>
    asCaller(
      check,
      Effect.gen(function* () {
        const library = yield* SkillLibrary.SkillLibrary;
        yield* access;
        const target = yield* resolveTarget(projectId);
        yield* library.remove({ name, target }).pipe(Effect.mapError(libraryFailure));
        return {};
      }),
    ),
  ),
});
