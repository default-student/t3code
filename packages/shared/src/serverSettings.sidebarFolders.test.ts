// Fork: user folders. A patch must replace the tree, not deep-merge into it.
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { describe, expect, it } from "vite-plus/test";

import { applyServerSettingsPatch } from "./serverSettings.ts";

describe("sidebarUserFolders settings patch", () => {
  it("replaces folders and project links, so removals stick", () => {
    const filed = applyServerSettingsPatch(DEFAULT_SERVER_SETTINGS, {
      sidebarUserFolders: {
        folders: [
          { id: "a", name: "A", parentId: null, order: 0 },
          { id: "b", name: "B", parentId: null, order: 1 },
        ],
        projects: [
          { projectKey: "env:/a", folderId: "a" },
          { projectKey: "env:/b", folderId: "b" },
        ],
      },
    });
    const next = applyServerSettingsPatch(filed, {
      sidebarUserFolders: {
        folders: [{ id: "a", name: "A", parentId: null, order: 0 }],
        projects: [{ projectKey: "env:/a", folderId: "a" }],
      },
    });
    expect(next.sidebarUserFolders).toEqual({
      folders: [{ id: "a", name: "A", parentId: null, order: 0 }],
      projects: [{ projectKey: "env:/a", folderId: "a" }],
    });
    expect(applyServerSettingsPatch(next, {}).sidebarUserFolders).toBe(next.sidebarUserFolders);
  });
});
