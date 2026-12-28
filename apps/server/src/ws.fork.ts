// fork: skills. The fork's WebSocket handlers and thread launch fields; ws.ts spreads both in with
// one line each, so upstream merges rarely touch fork code.
import type { ThreadToolOverrides } from "@t3tools/contracts/agentTools";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import type { InstalledSkillInput, SkillImportInput } from "@t3tools/contracts/skills";
import * as Effect from "effect/Effect";

import * as McpServerTools from "./mcpServers/McpServerTools.ts";
import * as SkillLibrary from "./skills/SkillLibrary.ts";

export const makeForkWsHandlers = Effect.gen(function* () {
  const skillLibrary = yield* SkillLibrary.SkillLibrary;
  const mcpServerTools = yield* McpServerTools.McpServerTools;
  return {
    [WS_METHODS.skillsInspect]: skillLibrary.inspect,
    [WS_METHODS.skillsPreview]: skillLibrary.preview,
    [WS_METHODS.skillsInstall]: skillLibrary.install,
    [WS_METHODS.skillsUpdate]: skillLibrary.update,
    [WS_METHODS.skillsRemove]: (input: InstalledSkillInput) =>
      skillLibrary.remove(input).pipe(Effect.as({})),
    [WS_METHODS.skillsExport]: skillLibrary.exportSkill,
    [WS_METHODS.skillsImport]: (input: SkillImportInput) =>
      skillLibrary.importSkill(input).pipe(Effect.as({})),
    [WS_METHODS.mcpServersListTools]: mcpServerTools.listTools,
  } as const;
});

/** A new thread's tool switches, chosen in its draft, passed on to the launch. */
export const forkLaunchThreadFields = (input: {
  readonly toolOverrides?: ThreadToolOverrides | undefined;
}) => (input.toolOverrides === undefined ? {} : { toolOverrides: input.toolOverrides });
