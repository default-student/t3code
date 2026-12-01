import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_SERVER_SETTINGS, ServerSettings, ServerSettingsPatch } from "./settings.ts";
import { DEFAULT_SIDEBAR_USER_FOLDERS, SidebarUserFolders } from "./sidebarFolders.ts";

const decodeFolders = Schema.decodeSync(SidebarUserFolders);
const decodeSettings = Schema.decodeSync(ServerSettings);
const encodePatch = Schema.encodeSync(ServerSettingsPatch);
const decodePatch = Schema.decodeSync(ServerSettingsPatch);

describe("SidebarUserFolders", () => {
  it("defaults to an empty tree, also in server settings", () => {
    expect(decodeFolders({})).toEqual(DEFAULT_SIDEBAR_USER_FOLDERS);
    expect(DEFAULT_SERVER_SETTINGS.sidebarUserFolders).toEqual(DEFAULT_SIDEBAR_USER_FOLDERS);
    expect(decodeSettings({ sidebarUserFolders: { folders: [] } }).sidebarUserFolders).toEqual(
      DEFAULT_SIDEBAR_USER_FOLDERS,
    );
  });

  it("fills folder defaults and drops bad entries alone", () => {
    expect(
      decodeFolders({
        folders: [
          { id: "a", name: "A" },
          { id: "b", name: "B", parentId: "a", order: 2 },
          { id: 4, name: "Bad id" },
          "junk",
        ],
        projects: [{ projectKey: "env:/a", folderId: "a" }, { projectKey: "env:/b" }, null],
      }),
    ).toEqual({
      folders: [
        { id: "a", name: "A", parentId: null, order: 0 },
        { id: "b", name: "B", parentId: "a", order: 2 },
      ],
      projects: [{ projectKey: "env:/a", folderId: "a" }],
    });
  });

  it("round-trips through a settings patch", () => {
    const value = {
      folders: [{ id: "a", name: "A", parentId: null, order: 0 }],
      projects: [{ projectKey: "env:/a", folderId: "a" }],
    };
    const encoded = encodePatch({ sidebarUserFolders: value });
    expect(decodePatch(encoded)).toEqual({
      sidebarUserFolders: value,
    });
  });
});
