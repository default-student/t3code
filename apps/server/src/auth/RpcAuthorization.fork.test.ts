// fork: skills. The fork's WebSocket methods need the scopes their reach calls for.
import { AuthFilesystemReadScope, AuthProvidersManageScope } from "@t3tools/contracts/auth";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import { describe, expect, it } from "@effect/vitest";

import { RPC_REQUIRED_SCOPES } from "./RpcAuthorization.ts";

describe("fork RPC scopes", () => {
  it("requires providers:manage for everything that runs the skills CLI or an MCP server", () => {
    for (const method of [
      WS_METHODS.skillsPreview,
      WS_METHODS.skillsInstall,
      WS_METHODS.skillsUpdate,
      WS_METHODS.skillsRemove,
      WS_METHODS.skillsImport,
      WS_METHODS.mcpServersListTools,
    ]) {
      expect(RPC_REQUIRED_SCOPES[method], method).toBe(AuthProvidersManageScope);
    }
  });

  it("lets a reader inspect and export what agents already report", () => {
    expect(RPC_REQUIRED_SCOPES[WS_METHODS.skillsInspect]).toBe(AuthFilesystemReadScope);
    expect(RPC_REQUIRED_SCOPES[WS_METHODS.skillsExport]).toBe(AuthFilesystemReadScope);
  });
});
