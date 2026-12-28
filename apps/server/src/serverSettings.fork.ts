// fork: skills. `ServerSettingsService.updateSkills`; serverSettings.ts hooks it in with one line
// per spot, so upstream merges rarely touch fork code.
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ServerSettings, ServerSettingsError } from "@t3tools/contracts/settings";
import { skillsDisabledPatch } from "@t3tools/shared/agentToolsPatches";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";
import * as Effect from "effect/Effect";

type SettingsUpdate = (
  update: (current: ServerSettings) => Effect.Effect<ServerSettings, ServerSettingsError>,
) => Effect.Effect<ServerSettings, ServerSettingsError>;

/** Switch skills on or off for the environment or one project, on the latest settings. */
export type UpdateSkills = (
  projectId: ProjectId | null,
  skills: ReadonlyArray<{ readonly name: string; readonly enabled: boolean }>,
) => Effect.Effect<ServerSettings, ServerSettingsError>;

/** `settings` with each skill switched; switches build on each other, so all land in one write. */
function setSkillsEnabled(
  settings: ServerSettings,
  projectId: ProjectId | null,
  skills: ReadonlyArray<{ readonly name: string; readonly enabled: boolean }>,
): ServerSettings {
  let next = settings;
  for (const enabled of [true, false]) {
    const names = skills.filter((skill) => skill.enabled === enabled).map((skill) => skill.name);
    if (names.length === 0) continue;
    next = applyServerSettingsPatch(next, skillsDisabledPatch(next, projectId, names, !enabled));
  }
  return next;
}

/** `updateSkills` for a service whose settings writes go through `update`. */
export const updateSkillsVia =
  (update: SettingsUpdate): UpdateSkills =>
  (projectId, skills) =>
    update((current) => Effect.succeed(setSkillsEnabled(current, projectId, skills)));
