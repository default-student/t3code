// fork: skills. The fork's additions to upstream's MCP server dialog.
import {
  draftOf,
  type McpServerDraft,
  type McpServerFormMode,
} from "@t3tools/client-runtime/mcp-server-form";
import {
  projectMcpServerConfigs,
  saveMcpServerPatch,
} from "@t3tools/client-runtime/tools-settings";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ServerSettings, ServerSettingsPatch } from "@t3tools/contracts/settings";
import type { ClipboardEvent, Dispatch, SetStateAction } from "react";

import { parseMcpServerJson } from "./mcpServers.logic.fork";

/** Upstream edits a project's servers; adding one from a project's section is the fork's. */
const addsToProject = (mode: McpServerFormMode, projectId: ProjectId | undefined) =>
  mode.kind !== "edit" && projectId !== undefined ? projectId : undefined;

/** The names a server added to a project must not take: that project's own servers. */
export function forkProjectSiblings(
  settings: ServerSettings | null,
  mode: McpServerFormMode,
  projectId: ProjectId | undefined,
) {
  const target = addsToProject(mode, projectId);
  return target === undefined ? undefined : projectMcpServerConfigs(settings, target);
}

/** Moves upstream's environment patch for a new server into the project's list. */
export function forkProjectAddPatch(
  mode: McpServerFormMode,
  projectId: ProjectId | undefined,
  patch: ServerSettingsPatch,
): ServerSettingsPatch {
  const target = addsToProject(mode, projectId);
  const [entry] = Object.entries(patch.mcpServers ?? {});
  if (target === undefined || entry === undefined) return patch;
  const [name, config] = entry;
  if (config === null) return patch;
  const eager = patch.setMcpServerEager?.eager;
  return saveMcpServerPatch(name, eager === undefined ? config : { ...config, eager }, target);
}

/** Pasting a vendor's JSON snippet into a new server's name fills in the whole form. */
export function pasteMcpServerJson(
  event: ClipboardEvent<HTMLInputElement>,
  adding: boolean,
  setDraft: Dispatch<SetStateAction<McpServerDraft>>,
) {
  if (!adding) return;
  const parsed = parseMcpServerJson(event.clipboardData.getData("text"));
  if (parsed === null) return;
  event.preventDefault();
  setDraft((current) => draftOf(parsed.name || current.name, parsed.transport));
}
