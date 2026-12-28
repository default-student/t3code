import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { DEFAULT_SERVER_SETTINGS, ServerSettings } from "@t3tools/contracts/settings";
import { describe, expect, it } from "vite-plus/test";

import {
  mcpServerEnabledPatch,
  mcpServerProjectPatch,
  skillsDisabledPatch,
} from "./agentToolsPatches.ts";
import { resolveProjectSettings } from "./projectSettings.ts";
import { applyServerSettingsPatch } from "./serverSettings.ts";

const projectId = ProjectId.make("project-a");

describe("skill switches", () => {
  it("turns an inherited skill back on for a project whatever its case", () => {
    const settings = {
      ...DEFAULT_SERVER_SETTINGS,
      disabledSkills: ["Grill-Me"],
      projectSettingsOverrides: { [projectId]: { disabledSkills: { "GRILL-ME": true } } },
    } satisfies ServerSettings;
    const next = applyServerSettingsPatch(
      settings,
      skillsDisabledPatch(settings, projectId, ["grill-me"], false),
    );
    // One switch replaces the differently cased one, spelled as the environment spells it.
    expect(next.projectSettingsOverrides[projectId]?.disabledSkills).toEqual({ "Grill-Me": false });
    expect(resolveProjectSettings(next, projectId).settings.disabledSkills).toEqual([]);
  });
});

describe("skill switch names", () => {
  it("switches a skill named __proto__ like any other", () => {
    const settings = { ...DEFAULT_SERVER_SETTINGS, disabledSkills: [] } satisfies ServerSettings;
    const next = applyServerSettingsPatch(
      settings,
      skillsDisabledPatch(settings, projectId, ["__proto__"], true),
    );
    expect(resolveProjectSettings(next, projectId).settings.disabledSkills).toEqual(["__proto__"]);
  });
});

describe("server switch names", () => {
  it("refuses a server the settings only inherit from Object", () => {
    expect(
      mcpServerEnabledPatch(DEFAULT_SERVER_SETTINGS, projectId, "constructor", false),
    ).toBeNull();
    expect(mcpServerEnabledPatch(DEFAULT_SERVER_SETTINGS, null, "constructor", false)).toBeNull();
  });
});

describe("server switches", () => {
  it("switches an inherited server off for a project and drops the switch when it matches", () => {
    const linear = {
      enabled: true,
      transport: { type: "http" as const, url: "https://mcp.linear.app/mcp", headers: [] },
    };
    const settings = {
      ...DEFAULT_SERVER_SETTINGS,
      mcpServers: { linear },
    } satisfies ServerSettings;
    const off = applyServerSettingsPatch(
      settings,
      mcpServerEnabledPatch(settings, projectId, "linear", false)!,
    );
    expect(off.projectSettingsOverrides[projectId]?.mcpServers).toEqual({
      linear: { enabled: false },
    });
    const back = applyServerSettingsPatch(
      off,
      mcpServerEnabledPatch(off, projectId, "linear", true)!,
    );
    expect(back.projectSettingsOverrides[projectId]).toBeUndefined();
  });
});

describe("project servers", () => {
  it("replaces the environment's server for one project and brings it back on removal", () => {
    const environment = {
      enabled: true,
      transport: { type: "http" as const, url: "https://example.com/mcp", headers: [] },
    };
    const own = {
      enabled: true,
      transport: { type: "stdio" as const, command: "npx", args: ["local-mcp"], env: [] },
    };
    const settings = {
      ...DEFAULT_SERVER_SETTINGS,
      mcpServers: { docs: environment },
    } satisfies ServerSettings;
    const added = applyServerSettingsPatch(
      settings,
      mcpServerProjectPatch(settings, projectId, "docs", own),
    );
    expect(resolveProjectSettings(added, projectId).settings.mcpServers.docs).toEqual(own);
    expect(added.mcpServers.docs).toEqual(environment);
    const removed = applyServerSettingsPatch(
      added,
      mcpServerProjectPatch(added, projectId, "docs", null),
    );
    expect(removed.projectSettingsOverrides[projectId]).toBeUndefined();
    expect(resolveProjectSettings(removed, projectId).settings.mcpServers.docs).toEqual(
      environment,
    );
  });
});
