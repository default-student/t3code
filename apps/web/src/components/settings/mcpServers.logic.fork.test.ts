import { describe, expect, it } from "vite-plus/test";

import { listMcpServerRows, parseMcpServerJson } from "./mcpServers.logic.fork";

describe("parseMcpServerJson", () => {
  it("reads a vendor's mcpServers snippet with a command", () => {
    const parsed = parseMcpServerJson(
      JSON.stringify({
        mcpServers: {
          GitHub: {
            command: "npx",
            args: ["-y", "@modelcontextprotocol/server-github"],
            env: { GITHUB_TOKEN: "secret", HOME_DIR: "${HOME}" },
          },
        },
      }),
    );
    expect(parsed).toEqual({
      name: "github",
      transport: {
        type: "stdio",
        command: "npx",
        args: ["-y", "@modelcontextprotocol/server-github"],
        env: [
          { name: "GITHUB_TOKEN", value: "secret", sensitive: true },
          { name: "HOME_DIR", value: "${HOME}", sensitive: false },
        ],
      },
    });
  });

  it("reads a single server with a URL", () => {
    expect(parseMcpServerJson('{"serverUrl":"https://mcp.example.com"}')).toEqual({
      name: "",
      transport: { type: "http", url: "https://mcp.example.com", headers: [] },
    });
  });

  it("ignores text that isn't a server snippet", () => {
    expect(parseMcpServerJson("linear")).toBeNull();
    expect(parseMcpServerJson('{"name":"linear"}')).toBeNull();
  });
});

describe("listMcpServerRows", () => {
  const http = { type: "http" as const, url: "https://example.com", headers: [] };
  const stdio = { type: "stdio" as const, command: "npx", args: [], env: [] };

  it("marks the project's own, replaced and switched servers", () => {
    const rows = listMcpServerRows({
      environment: {
        docs: { enabled: true, transport: http },
        linear: { enabled: true, transport: http },
        sentry: { enabled: true, transport: http },
      },
      project: {
        docs: { enabled: true, transport: stdio },
        linear: { enabled: false },
        local: { enabled: true, transport: stdio },
      },
    });
    expect(
      rows.map((row) => [row.name, row.origin, row.config.enabled, row.replacesEnvironment]),
    ).toEqual([
      ["docs", "project", true, true],
      ["linear", "project-switch", false, false],
      ["local", "project", true, false],
      ["sentry", "environment", true, false],
    ]);
  });
});
