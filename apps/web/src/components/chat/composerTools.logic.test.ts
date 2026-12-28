import type { AgentToolsList } from "@t3tools/contracts/agentTools";
import { describe, expect, it } from "vite-plus/test";

import { deriveComposerToolRows, nextComposerToolOverrides } from "./composerTools.logic";

const list = {
  mcpServers: [
    {
      name: "linear",
      summary: "https://mcp.linear.app",
      definedBy: "settings",
      settingsEnabled: true,
      enabled: true,
    },
    {
      name: "github",
      summary: "gh-mcp",
      definedBy: "project",
      settingsEnabled: false,
      enabled: false,
    },
  ],
  skills: [
    {
      name: "Review",
      description: "Reviews code",
      providers: [],
      settingsEnabled: true,
      enabled: false,
    },
  ],
} as unknown as AgentToolsList;

describe("deriveComposerToolRows", () => {
  it("follows settings without overrides, sorted by name", () => {
    const rows = deriveComposerToolRows(list, undefined);
    expect(rows.mcpServers.map((row) => [row.name, row.on, row.overridden])).toEqual([
      ["github", false, false],
      ["linear", true, false],
    ]);
    // The list's own `enabled` is stale; settings decide until the thread switches.
    expect(rows.skills[0]).toMatchObject({ on: true, overridden: false });
    expect(rows).toMatchObject({ onCount: 2, overriddenCount: 0 });
  });

  it("applies the thread's switches, skill names ignoring case", () => {
    const rows = deriveComposerToolRows(list, {
      mcpServers: { github: true, linear: true },
      skills: { review: false },
    });
    expect(rows.mcpServers.map((row) => [row.name, row.on, row.overridden])).toEqual([
      ["github", true, true],
      ["linear", true, false],
    ]);
    expect(rows.skills[0]).toMatchObject({ on: false, overridden: true });
    expect(rows).toMatchObject({ onCount: 2, overriddenCount: 2 });
  });
});

describe("nextComposerToolOverrides", () => {
  it("records a switch away from settings and drops one back to them", () => {
    const [github] = deriveComposerToolRows(list, undefined).mcpServers;
    const on = nextComposerToolOverrides(undefined, github!, true);
    expect(on).toEqual({ mcpServers: { github: true } });
    expect(nextComposerToolOverrides(on, github!, false)).toEqual({});
  });
});
