// fork: skills. The fork's WebSocket methods. rpc.ts and clientRpcPermissions.ts spread these in
// with one line each, so upstream merges rarely touch fork code.
import * as Schema from "effect/Schema";
import * as Rpc from "effect/rpc/Rpc";

import { AuthProvidersManageScope, EnvironmentAuthorizationError } from "./auth.ts";
import {
  McpServerToolsError,
  McpServerToolsInput,
  McpServerToolsResult,
} from "./mcpServerTools.ts";
import { ServerSettingsError } from "./settings.ts";
import {
  InstalledSkillInput,
  SkillBundle,
  SkillExportInput,
  SkillImportInput,
  SkillInspectInput,
  SkillInspectResult,
  SkillInstallInput,
  SkillInstallResult,
  SkillLibraryError,
  SkillPreviewInput,
  SkillPreviewResult,
} from "./skills.ts";

export const FORK_WS_METHODS = {
  skillsInspect: "skills.inspect",
  skillsPreview: "skills.preview",
  skillsInstall: "skills.install",
  skillsUpdate: "skills.update",
  skillsRemove: "skills.remove",
  skillsExport: "skills.export",
  skillsImport: "skills.import",
  mcpServersListTools: "mcpServers.listTools",
} as const;

const WsSkillsInspectRpc = Rpc.make(FORK_WS_METHODS.skillsInspect, {
  payload: SkillInspectInput,
  success: SkillInspectResult,
  error: EnvironmentAuthorizationError,
});

const WsSkillsPreviewRpc = Rpc.make(FORK_WS_METHODS.skillsPreview, {
  payload: SkillPreviewInput,
  success: SkillPreviewResult,
  error: Schema.Union([SkillLibraryError, EnvironmentAuthorizationError]),
});

const WsSkillsInstallRpc = Rpc.make(FORK_WS_METHODS.skillsInstall, {
  payload: SkillInstallInput,
  success: SkillInstallResult,
  error: Schema.Union([SkillLibraryError, EnvironmentAuthorizationError]),
});

const WsSkillsUpdateRpc = Rpc.make(FORK_WS_METHODS.skillsUpdate, {
  payload: InstalledSkillInput,
  success: SkillInstallResult,
  error: Schema.Union([SkillLibraryError, EnvironmentAuthorizationError]),
});

const WsSkillsRemoveRpc = Rpc.make(FORK_WS_METHODS.skillsRemove, {
  payload: InstalledSkillInput,
  success: Schema.Struct({}),
  error: Schema.Union([SkillLibraryError, EnvironmentAuthorizationError]),
});

const WsSkillsExportRpc = Rpc.make(FORK_WS_METHODS.skillsExport, {
  payload: SkillExportInput,
  success: SkillBundle,
  error: Schema.Union([SkillLibraryError, EnvironmentAuthorizationError]),
});

const WsSkillsImportRpc = Rpc.make(FORK_WS_METHODS.skillsImport, {
  payload: SkillImportInput,
  success: Schema.Struct({}),
  error: Schema.Union([SkillLibraryError, EnvironmentAuthorizationError]),
});

const WsMcpServersListToolsRpc = Rpc.make(FORK_WS_METHODS.mcpServersListTools, {
  payload: McpServerToolsInput,
  success: McpServerToolsResult,
  error: Schema.Union([McpServerToolsError, ServerSettingsError, EnvironmentAuthorizationError]),
});

/** Spread into `WsRpcGroup`. */
export const FORK_WS_RPCS = [
  WsSkillsInspectRpc,
  WsSkillsPreviewRpc,
  WsSkillsInstallRpc,
  WsSkillsUpdateRpc,
  WsSkillsRemoveRpc,
  WsSkillsExportRpc,
  WsSkillsImportRpc,
  WsMcpServersListToolsRpc,
] as const;

/** Spread into `CLIENT_GUARDED_RPC_SCOPES`. */
export const FORK_CLIENT_GUARDED_RPC_SCOPES = {
  // Skills from a source may carry scripts every agent on the environment can run, the same
  // reach as adding an MCP server.
  [FORK_WS_METHODS.skillsInstall]: AuthProvidersManageScope,
  // A preview clones any git URL or reads any local path through the same CLI install.
  [FORK_WS_METHODS.skillsPreview]: AuthProvidersManageScope,
  [FORK_WS_METHODS.skillsUpdate]: AuthProvidersManageScope,
  [FORK_WS_METHODS.skillsRemove]: AuthProvidersManageScope,
  [FORK_WS_METHODS.skillsImport]: AuthProvidersManageScope,
} as const;
