// fork: skills. Scopes for the fork's WebSocket methods, spread into `RPC_REQUIRED_SCOPES`.
// The client-guarded ones (install, preview, update, remove, import) arrive there through
// `CLIENT_GUARDED_RPC_SCOPES`.
import { AuthFilesystemReadScope, AuthProvidersManageScope } from "@t3tools/contracts/auth";
import { WS_METHODS } from "@t3tools/contracts/rpc";

export const FORK_RPC_REQUIRED_SCOPES = {
  // The server lists skill folders itself; a client never names a path.
  [WS_METHODS.skillsInspect]: AuthFilesystemReadScope,
  // Packs a folder an agent reports for that skill, nothing a client names.
  [WS_METHODS.skillsExport]: AuthFilesystemReadScope,
  // Listing a server's tools runs its command with its stored secrets, which
  // only a connection allowed to add that command may do. A read the client
  // caches as a query, so the client checks the scope itself (no guard entry).
  [WS_METHODS.mcpServersListTools]: AuthProvidersManageScope,
} as const;
