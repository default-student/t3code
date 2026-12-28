import {
  DEFAULT_SIDEBAR_USER_FOLDERS,
  type SidebarUserFolders,
} from "@t3tools/contracts/sidebarFolders";
import { describe, expect, it } from "vite-plus/test";

import {
  arrangeProjectFoldersInUserFolders,
  assignProjectToUserFolder,
  buildUserFolderTree,
  canMoveUserFolder,
  collapsedUserFolderIds,
  createUserFolder,
  deleteUserFolder,
  listUserFolderOptions,
  moveUserFolder,
  renameUserFolder,
  sanitizeSidebarUserFolders,
  shiftUserFolder,
  splitLegacyUiState,
  userFolderAncestry,
  userFolderExpansionKey,
  userFolderIdForProject,
  userFolderKeepsProject,
  userFolderSiblingPosition,
  isPendingSettled,
  resolveFailedFanOut,
} from "./SidebarUserFolders.logic";

function project(key: string, threads: string[] = [], hiddenThreads: string[] = []) {
  return {
    group: { memberProjects: [{ physicalProjectKey: key }] },
    collapsed: hiddenThreads.length > 0,
    threads,
    hiddenThreads,
  };
}

function tree(): SidebarUserFolders {
  let state = createUserFolder(DEFAULT_SIDEBAR_USER_FOLDERS, {
    id: "work",
    name: "Work",
    parentId: null,
  });
  state = createUserFolder(state, { id: "clients", name: "Clients", parentId: "work" });
  state = createUserFolder(state, { id: "home", name: "Home", parentId: null });
  return state;
}

const NONE_CLOSED: ReadonlySet<string> = new Set();
const names = (state: SidebarUserFolders) =>
  listUserFolderOptions(state).map((option) => option.path.join("/"));

describe("sanitizeSidebarUserFolders", () => {
  it("drops blank and duplicate folders, unknown parents, and stale project links", () => {
    expect(
      sanitizeSidebarUserFolders({
        folders: [
          { id: "a", name: "  A  ", parentId: "missing", order: 0 },
          { id: "a", name: "Duplicate", parentId: null, order: 1 },
          { id: "b", name: "  ", parentId: null, order: 2 },
          { id: "self", name: "Self", parentId: "self", order: Number.NaN },
        ],
        projects: [
          { projectKey: "env:/a", folderId: "a" },
          { projectKey: "env:/a", folderId: "self" },
          { projectKey: "env:/b", folderId: "b" },
          { projectKey: "", folderId: "a" },
        ],
      }),
    ).toEqual({
      folders: [
        { id: "a", name: "A", parentId: null, order: 0 },
        { id: "self", name: "Self", parentId: null, order: 0 },
      ],
      projects: [{ projectKey: "env:/a", folderId: "a" }],
    });
  });

  it("breaks parent cycles so every folder reaches the top level", () => {
    const sanitized = sanitizeSidebarUserFolders({
      folders: [
        { id: "a", name: "A", parentId: "c", order: 0 },
        { id: "b", name: "B", parentId: "a", order: 0 },
        { id: "c", name: "C", parentId: "b", order: 0 },
        { id: "d", name: "D", parentId: "b", order: 0 },
      ],
      projects: [],
    });
    expect(sanitized.folders.map((folder) => [folder.id, folder.parentId])).toEqual([
      ["a", null],
      ["b", "a"],
      ["c", "b"],
      ["d", "b"],
    ]);
  });
});

describe("user folder edits", () => {
  it("appends new folders after their siblings and renames without blank names", () => {
    let state = tree();
    expect(names(state)).toEqual(["Work", "Work/Clients", "Home"]);
    state = renameUserFolder(state, "home", "  Private   stuff ");
    expect(state.folders.find((folder) => folder.id === "home")?.name).toBe("Private stuff");
    expect(renameUserFolder(state, "home", "   ")).toBe(state);
    expect(createUserFolder(state, { id: "home", name: "Again", parentId: null })).toBe(state);
  });

  it("moves folders up and down among their siblings only", () => {
    let state = createUserFolder(tree(), { id: "misc", name: "Misc", parentId: null });
    expect(names(state)).toEqual(["Work", "Work/Clients", "Home", "Misc"]);
    state = shiftUserFolder(state, "misc", -1);
    expect(names(state)).toEqual(["Work", "Work/Clients", "Misc", "Home"]);
    state = shiftUserFolder(state, "work", 1);
    expect(names(state)).toEqual(["Misc", "Work", "Work/Clients", "Home"]);
    expect(shiftUserFolder(state, "misc", -1)).toBe(state);
    expect(shiftUserFolder(state, "clients", 1)).toBe(state);
    expect(userFolderSiblingPosition(state, "home")).toEqual({ index: 2, count: 3 });
    expect(userFolderSiblingPosition(state, "clients")).toEqual({ index: 0, count: 1 });
  });

  it("keeps a name order among siblings that share an order", () => {
    const state = sanitizeSidebarUserFolders({
      folders: [
        { id: "z", name: "Zeta", parentId: null, order: 0 },
        { id: "a", name: "alpha", parentId: null, order: 0 },
        { id: "b", name: "Beta 10", parentId: null, order: 0 },
        { id: "c", name: "Beta 9", parentId: null, order: 0 },
      ],
      projects: [],
    });
    expect(names(state)).toEqual(["alpha", "Beta 9", "Beta 10", "Zeta"]);
    expect(names(shiftUserFolder(state, "z", -1))).toEqual(["alpha", "Beta 9", "Zeta", "Beta 10"]);
  });

  it("refuses moves that would make a cycle and appends moved folders", () => {
    const state = tree();
    expect(canMoveUserFolder(state, "work", "clients")).toBe(false);
    expect(canMoveUserFolder(state, "work", "work")).toBe(false);
    expect(moveUserFolder(state, "work", "clients")).toBe(state);
    const moved = moveUserFolder(state, "clients", "home");
    expect(names(moved)).toEqual(["Work", "Home", "Home/Clients"]);
    const top = moveUserFolder(moved, "clients", null);
    expect(names(top)).toEqual(["Work", "Home", "Clients"]);
    expect(userFolderAncestry(moved, "clients")).toEqual(["clients", "home"]);
  });

  it("files a grouped project by every member key and unfiles it again", () => {
    const group = {
      memberProjects: [
        { physicalProjectKey: "env-1:/repo" },
        { physicalProjectKey: "env-2:/repo" },
      ],
    };
    let state = assignProjectToUserFolder(tree(), group, "clients");
    expect(state.projects).toEqual([
      { projectKey: "env-1:/repo", folderId: "clients" },
      { projectKey: "env-2:/repo", folderId: "clients" },
    ]);
    expect(
      userFolderIdForProject(state, { memberProjects: [{ physicalProjectKey: "env-2:/repo" }] }),
    ).toBe("clients");
    expect(assignProjectToUserFolder(state, group, "clients")).toBe(state);
    expect(assignProjectToUserFolder(state, group, "missing")).toBe(state);
    state = assignProjectToUserFolder(state, group, "home");
    expect(state.projects.map((link) => link.folderId)).toEqual(["home", "home"]);
    state = assignProjectToUserFolder(state, group, null);
    expect(state.projects).toEqual([]);
  });

  it("moves a deleted folder's subfolders into its place and its projects up one level", () => {
    let state = assignProjectToUserFolder(tree(), project("env:/a").group, "clients");
    state = assignProjectToUserFolder(state, project("env:/b").group, "work");
    state = createUserFolder(state, { id: "deep", name: "Deep", parentId: "clients" });
    state = createUserFolder(state, { id: "late", name: "Late", parentId: "work" });

    const withoutClients = deleteUserFolder(state, "clients");
    expect(names(withoutClients)).toEqual(["Work", "Work/Deep", "Work/Late", "Home"]);
    expect(withoutClients.projects).toEqual([
      { projectKey: "env:/a", folderId: "work" },
      { projectKey: "env:/b", folderId: "work" },
    ]);

    const withoutWork = deleteUserFolder(withoutClients, "work");
    expect(names(withoutWork)).toEqual(["Deep", "Late", "Home"]);
    expect(withoutWork.projects).toEqual([]);
  });
});

describe("user folder tree", () => {
  it("reads closed folders from the expansion map", () => {
    expect([
      ...collapsedUserFolderIds(tree(), {
        [userFolderExpansionKey("work")]: false,
        [userFolderExpansionKey("home")]: true,
        "env:/a": false,
      }),
    ]).toEqual(["work"]);
  });

  it("counts active threads across the subtree and keeps unfiled projects apart", () => {
    let state = assignProjectToUserFolder(tree(), project("env:/a").group, "clients");
    state = assignProjectToUserFolder(state, project("env:/b").group, "work");
    const built = buildUserFolderTree(state, NONE_CLOSED, [
      project("env:/a", ["t1"], []),
      project("env:/b", [], ["t2", "t3"]),
      project("env:/c", ["t4"]),
    ]);
    const [work, home] = built.roots;
    expect(home?.activeThreadCount).toBe(0);
    expect(work?.activeThreadCount).toBe(3);
    expect(work?.children[0]?.activeThreadCount).toBe(1);
    expect(
      built.unfiled.map((folder) => folder.group.memberProjects[0]?.physicalProjectKey),
    ).toEqual(["env:/c"]);
    expect(userFolderKeepsProject(state, project("env:/a").group)).toBe(true);
    expect(userFolderKeepsProject(state, project("env:/c").group)).toBe(false);
    // An archived project stays filed but keeps no empty row.
    expect(userFolderKeepsProject(state, { ...project("env:/a").group, archived: true })).toBe(
      false,
    );
  });

  it("orders the tree before unfiled projects and closes projects under a closed folder", () => {
    let state = assignProjectToUserFolder(tree(), project("env:/a").group, "clients");
    state = assignProjectToUserFolder(state, project("env:/b").group, "home");
    const arranged = arrangeProjectFoldersInUserFolders(
      state,
      new Set(["work"]),
      [project("env:/c", ["t4"]), project("env:/a", ["t1", "route"]), project("env:/b")],
      (thread) => thread === "route",
    );
    expect(arranged).toEqual([
      { ...project("env:/a", ["route"], ["t1"]), collapsed: true, canShowLess: false },
      { ...project("env:/b"), collapsed: true },
      project("env:/c", ["t4"]),
    ]);
  });

  it("leaves project folders untouched without user folders", () => {
    const folders = [project("env:/a", ["t1"])];
    expect(
      arrangeProjectFoldersInUserFolders(
        DEFAULT_SIDEBAR_USER_FOLDERS,
        NONE_CLOSED,
        folders,
        () => false,
      ),
    ).toEqual(folders);
  });
});

describe("prototype folder migration", () => {
  it("moves the tree out of the UI store blob and keeps closed folders as expansion flags", () => {
    const split = splitLegacyUiState({
      projectExpandedById: { "env:/x": false },
      pullRequestMergeMethod: "squash",
      sidebarUserFolders: {
        folders: [
          { id: "work", name: "Work", parentId: null, collapsed: true },
          { id: "clients", name: "Clients", parentId: "work", collapsed: false },
          { id: "loop", name: "Loop", parentId: "loop" },
          "junk",
        ],
        folderIdByProjectKey: { "env:/a": "clients", "env:/b": "gone", "env:/c": 4 },
      },
    });
    expect(split).toEqual({
      uiState: {
        projectExpandedById: { "env:/x": false, [userFolderExpansionKey("work")]: false },
        pullRequestMergeMethod: "squash",
      },
      folders: {
        folders: [
          { id: "work", name: "Work", parentId: null, order: 0 },
          { id: "clients", name: "Clients", parentId: "work", order: 0 },
          { id: "loop", name: "Loop", parentId: null, order: 0 },
        ],
        projects: [{ projectKey: "env:/a", folderId: "clients" }],
      },
    });
  });

  it("ignores blobs without prototype folders", () => {
    expect(splitLegacyUiState({ projectExpandedById: {} })).toBeNull();
    expect(splitLegacyUiState("nope")).toBeNull();
    expect(splitLegacyUiState({ sidebarUserFolders: null })).toEqual({
      uiState: {},
      folders: DEFAULT_SIDEBAR_USER_FOLDERS,
    });
  });
});

describe("pending user folder writes", () => {
  const next = tree();

  it("settles a pending tree the server already holds, e.g. echoed while unmounted", () => {
    expect(isPendingSettled({ value: next, saved: false }, next)).toBe(true);
    expect(isPendingSettled({ value: next, saved: false }, DEFAULT_SIDEBAR_USER_FOLDERS)).toBe(
      false,
    );
    expect(isPendingSettled({ value: next, saved: true }, DEFAULT_SIDEBAR_USER_FOLDERS)).toBe(true);
    expect(isPendingSettled(null, next)).toBe(false);
  });

  it("keeps a tree the source saved when only another environment failed", () => {
    const pending = { value: next, write: 3, saved: false };
    expect(resolveFailedFanOut(pending, true)).toEqual({ ...pending, saved: true });
    expect(resolveFailedFanOut(pending, false)).toBeNull();
  });
});
