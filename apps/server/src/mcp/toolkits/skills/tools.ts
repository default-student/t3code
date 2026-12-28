import { ProjectId, TrimmedNonEmptyString } from "@t3tools/contracts/baseSchemas";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import {
  InstalledSkillName,
  SkillInstallInput,
  SkillInstallResult,
  SkillSource,
} from "@t3tools/contracts/skills";
import * as Schema from "effect/Schema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import * as ServerEnvironment from "../../../environment/ServerEnvironment.ts";
import * as ThreadCommandExecutor from "../../../orchestration-v2/ThreadCommandExecutor.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../../../project/ProjectService.ts";
import * as ProviderRegistry from "../../../provider/ProviderRegistry.ts";
import * as Settings from "../../../serverSettings.ts";
import * as SkillLibrary from "../../../skills/SkillLibrary.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    ServerEnvironment.ServerEnvironment,
    Settings.ServerSettingsService,
    ThreadCommandExecutor.ThreadCommandExecutor,
    ProjectService.ProjectService,
    ProviderRegistry.ProviderRegistry,
    SkillLibrary.SkillLibrary,
  ],
};

/** Omit for the environment; a project id scopes the read or change to that project. */
const Scope = { projectId: Schema.optional(ProjectId) };

const SkillsState = Schema.Struct({
  /** The names switched off at this scope, known to the agents or not. */
  disabledSkills: Schema.Array(Schema.String),
  skills: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      description: Schema.optionalKey(Schema.String),
      enabled: Schema.Boolean,
    }),
  ),
});

const SkillsReadTool = Tool.make("t3_skills_read", {
  ...shared,
  description:
    "List the skills agents here can load and which are switched off, for this environment or one project.",
  parameters: Schema.Struct(Scope),
  success: SkillsState,
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

const SkillsUpdateTool = Tool.make("t3_skills_update", {
  ...shared,
  description:
    "Switch skills on or off for this environment or one project, by the name agents invoke them by. Live full-access or default caller only. Applies to new agent sessions.",
  parameters: Schema.Struct({
    ...Scope,
    skills: Schema.Array(
      Schema.Struct({ name: TrimmedNonEmptyString, enabled: Schema.Boolean }),
    ).check(Schema.isMinLength(1)),
  }),
  success: SkillsState,
}).annotate(Tool.Destructive, true);

const SkillsInstallTool = Tool.make("t3_skills_install", {
  ...shared,
  description:
    "Install skills from a source (GitHub owner/repo, git URL, or a folder here) as `npx skills add` does: into the project's .agents/skills with `projectId`, else ~/.agents/skills. Skills can run scripts: install only sources the user asked for. Live full-access or default caller only.",
  parameters: Schema.Struct({
    ...Scope,
    source: SkillSource,
    skills: SkillInstallInput.fields.skills,
  }),
  success: SkillInstallResult,
}).annotate(Tool.Destructive, true);

const SkillsRemoveTool = Tool.make("t3_skills_remove", {
  ...shared,
  description:
    "Delete an installed skill from the agents' skill folders for this environment or one project. Plugin and built-in skills can only be switched off with `t3_skills_update`. Live full-access or default caller only.",
  parameters: Schema.Struct({ ...Scope, name: InstalledSkillName }),
  success: Schema.Struct({}),
}).annotate(Tool.Destructive, true);

export const SkillsToolkit = Toolkit.make(
  SkillsReadTool,
  SkillsUpdateTool,
  SkillsInstallTool,
  SkillsRemoveTool,
);
