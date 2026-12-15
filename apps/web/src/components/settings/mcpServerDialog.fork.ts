// fork: skills. The fork's additions to upstream's MCP server dialog.
import type {
  EnvironmentId,
  McpServerConfig,
  ProjectId,
  ServerSettingsPatch,
} from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { mcpServerProjectPatch } from "@t3tools/shared/agentToolsPatches";
import type { ClipboardEvent, Dispatch, SetStateAction } from "react";

import { serverEnvironment } from "../../state/server";
import { draftOf, type McpServerDraft } from "./mcpServerForm.logic";
import { parseMcpServerJson } from "./mcpServers.logic.fork";

/** The settings patch that saves a server: the environment's list, or one project's entry. */
export function useMcpServerSavePatch(
  environmentId: EnvironmentId,
  projectId: ProjectId | undefined,
) {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  return (name: string, config: McpServerConfig): ServerSettingsPatch =>
    projectId === undefined || settings === null
      ? { mcpServers: { [name]: config } }
      : mcpServerProjectPatch(settings, projectId, name, config);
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
