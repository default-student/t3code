// fork: skills. Trace aggregates for the fork's WebSocket methods, spread into `RPC_AGGREGATES`.
import { WS_METHODS } from "@t3tools/contracts/rpc";

export const FORK_RPC_AGGREGATES = {
  [WS_METHODS.skillsInspect]: "skills",
  [WS_METHODS.skillsPreview]: "skills",
  [WS_METHODS.skillsInstall]: "skills",
  [WS_METHODS.skillsUpdate]: "skills",
  [WS_METHODS.skillsRemove]: "skills",
  [WS_METHODS.skillsExport]: "skills",
  [WS_METHODS.skillsImport]: "skills",
  [WS_METHODS.mcpServersListTools]: "mcpServers",
} as const;
