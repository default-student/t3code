/**
 * Fork feature: user-defined, nestable folders above the project folders of the boring
 * sidebar. The tree lives in server settings (`sidebarUserFolders`); which folders are
 * closed stays on this device. Projects are filed by physical project key (environment
 * and path), which survives restarts and regrouping, so a group is filed when any member is.
 */
import * as Equal from "effect/Equal";
import {
  SIDEBAR_USER_FOLDER_NAME_MAX_LENGTH,
  type SidebarUserFolder,
  type SidebarUserFolders,
} from "@t3tools/contracts/sidebarFolders";

export interface UserFolderProjectGroup {
  readonly memberProjects: ReadonlyArray<{ readonly physicalProjectKey: string }>;
}

export interface UserFolderProjectFolder<TThread> {
  readonly group: UserFolderProjectGroup;
  readonly collapsed: boolean;
  readonly threads: readonly TThread[];
  readonly hiddenThreads: readonly TThread[];
  readonly canShowLess?: boolean;
}

/** Key in the UI store's project expansion map; folders are open unless set to false. */
export function userFolderExpansionKey(folderId: string): string {
  return `user-folder:${folderId}`;
}

export function collapsedUserFolderIds(
  state: SidebarUserFolders,
  expandedById: Readonly<Record<string, boolean>>,
): ReadonlySet<string> {
  return new Set(
    state.folders
      .filter((folder) => expandedById[userFolderExpansionKey(folder.id)] === false)
      .map((folder) => folder.id),
  );
}

function normalizeUserFolderName(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, SIDEBAR_USER_FOLDER_NAME_MAX_LENGTH);
}

function userFolderProjectKeys(group: UserFolderProjectGroup): string[] {
  return [...new Set(group.memberProjects.map((member) => member.physicalProjectKey))].filter(
    (key) => key.length > 0,
  );
}

export function userFolderIdForProject(
  state: SidebarUserFolders,
  group: UserFolderProjectGroup,
): string | null {
  const keys = new Set(userFolderProjectKeys(group));
  return state.projects.find((link) => keys.has(link.projectKey))?.folderId ?? null;
}

/** Drops bad entries, unknown parents and project links, and breaks parent cycles. */
export function sanitizeSidebarUserFolders(state: SidebarUserFolders): SidebarUserFolders {
  const folders: SidebarUserFolder[] = [];
  const seen = new Set<string>();
  for (const folder of state.folders) {
    const id = folder.id.trim();
    const name = normalizeUserFolderName(folder.name);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    folders.push({
      id,
      name,
      parentId: folder.parentId || null,
      order: Number.isFinite(folder.order) ? folder.order : 0,
    });
  }
  const parentById = new Map<string, string | null>(
    folders.map((folder) => [
      folder.id,
      folder.parentId !== null && seen.has(folder.parentId) && folder.parentId !== folder.id
        ? folder.parentId
        : null,
    ]),
  );
  for (const folder of folders) {
    const visited = new Set<string>();
    let current = parentById.get(folder.id) ?? null;
    while (current !== null && !visited.has(current)) {
      if (current === folder.id) {
        parentById.set(folder.id, null);
        break;
      }
      visited.add(current);
      current = parentById.get(current) ?? null;
    }
  }
  const linkedKeys = new Set<string>();
  const projects = state.projects.filter((link) => {
    if (!link.projectKey || !seen.has(link.folderId) || linkedKeys.has(link.projectKey)) {
      return false;
    }
    linkedKeys.add(link.projectKey);
    return true;
  });
  return {
    folders: folders.map((folder) => {
      const parentId = parentById.get(folder.id) ?? null;
      return folder.parentId === parentId ? folder : { ...folder, parentId };
    }),
    projects,
  };
}

function hasFolder(state: SidebarUserFolders, folderId: string): boolean {
  return state.folders.some((folder) => folder.id === folderId);
}

const folderNameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function compareSiblings(a: SidebarUserFolder, b: SidebarUserFolder): number {
  return (
    a.order - b.order || folderNameCollator.compare(a.name, b.name) || a.id.localeCompare(b.id)
  );
}

function sortedSiblings(state: SidebarUserFolders, parentId: string | null): SidebarUserFolder[] {
  return state.folders.filter((folder) => folder.parentId === parentId).toSorted(compareSiblings);
}

/** Gives the listed folders the parent and the orders 0..n-1 of their list position. */
function placeSiblings(
  state: SidebarUserFolders,
  parentId: string | null,
  siblings: readonly SidebarUserFolder[],
): SidebarUserFolders {
  const placeById = new Map(siblings.map((folder, index) => [folder.id, index]));
  let changed = false;
  const folders = state.folders.map((folder) => {
    const order = placeById.get(folder.id);
    if (order === undefined || (folder.order === order && folder.parentId === parentId)) {
      return folder;
    }
    changed = true;
    return { ...folder, parentId, order };
  });
  return changed ? { ...state, folders } : state;
}

export function createUserFolder(
  state: SidebarUserFolders,
  input: { readonly id: string; readonly name: string; readonly parentId: string | null },
): SidebarUserFolders {
  const name = normalizeUserFolderName(input.name);
  if (!input.id || !name || hasFolder(state, input.id)) return state;
  const parentId =
    input.parentId !== null && hasFolder(state, input.parentId) ? input.parentId : null;
  const order = Math.max(-1, ...sortedSiblings(state, parentId).map((folder) => folder.order)) + 1;
  return {
    ...state,
    folders: [...state.folders, { id: input.id, name, parentId, order }],
  };
}

export function renameUserFolder(
  state: SidebarUserFolders,
  folderId: string,
  name: string,
): SidebarUserFolders {
  const nextName = normalizeUserFolderName(name);
  const folder = state.folders.find((candidate) => candidate.id === folderId);
  if (!nextName || folder === undefined || folder.name === nextName) return state;
  return {
    ...state,
    folders: state.folders.map((candidate) =>
      candidate === folder ? { ...folder, name: nextName } : candidate,
    ),
  };
}

/** The folder and every folder above it, nearest first. */
export function userFolderAncestry(state: SidebarUserFolders, folderId: string): string[] {
  const parentById = new Map(state.folders.map((folder) => [folder.id, folder.parentId]));
  const ancestry: string[] = [];
  let current: string | null = folderId;
  while (current !== null && parentById.has(current) && !ancestry.includes(current)) {
    ancestry.push(current);
    current = parentById.get(current) ?? null;
  }
  return ancestry;
}

export function canMoveUserFolder(
  state: SidebarUserFolders,
  folderId: string,
  parentId: string | null,
): boolean {
  if (!hasFolder(state, folderId)) return false;
  if (parentId === null) return true;
  return hasFolder(state, parentId) && !userFolderAncestry(state, parentId).includes(folderId);
}

/** Moves a folder under another one (or to the top level with `null`), last among its new siblings. */
export function moveUserFolder(
  state: SidebarUserFolders,
  folderId: string,
  parentId: string | null,
): SidebarUserFolders {
  if (!canMoveUserFolder(state, folderId, parentId)) return state;
  const folder = state.folders.find((candidate) => candidate.id === folderId)!;
  if (folder.parentId === parentId) return state;
  const siblings = sortedSiblings(state, parentId);
  return placeSiblings(state, parentId, [...siblings, folder]);
}

export function userFolderSiblingPosition(
  state: SidebarUserFolders,
  folderId: string,
): { readonly index: number; readonly count: number } | null {
  const folder = state.folders.find((candidate) => candidate.id === folderId);
  if (folder === undefined) return null;
  const siblings = sortedSiblings(state, folder.parentId);
  return {
    index: siblings.findIndex((sibling) => sibling.id === folderId),
    count: siblings.length,
  };
}

/** Swaps a folder with its sibling above (-1) or below (1). */
export function shiftUserFolder(
  state: SidebarUserFolders,
  folderId: string,
  direction: -1 | 1,
): SidebarUserFolders {
  const folder = state.folders.find((candidate) => candidate.id === folderId);
  if (folder === undefined) return state;
  const siblings = sortedSiblings(state, folder.parentId);
  const index = siblings.findIndex((sibling) => sibling.id === folderId);
  const target = index + direction;
  if (target < 0 || target >= siblings.length) return state;
  [siblings[index], siblings[target]] = [siblings[target]!, siblings[index]!];
  return placeSiblings(state, folder.parentId, siblings);
}

/** Removes a folder; its subfolders take its place and its projects move to its parent. */
export function deleteUserFolder(state: SidebarUserFolders, folderId: string): SidebarUserFolders {
  const deleted = state.folders.find((folder) => folder.id === folderId);
  if (deleted === undefined) return state;
  const siblings = sortedSiblings(state, deleted.parentId).flatMap((sibling) =>
    sibling.id === folderId ? sortedSiblings(state, folderId) : [sibling],
  );
  const placed = placeSiblings(
    { ...state, folders: state.folders.filter((folder) => folder.id !== folderId) },
    deleted.parentId,
    siblings,
  );
  return {
    folders: placed.folders,
    projects: state.projects.flatMap((link) =>
      link.folderId !== folderId
        ? [link]
        : deleted.parentId === null
          ? []
          : [{ ...link, folderId: deleted.parentId }],
    ),
  };
}

/** Files a project group in a folder, or takes it out of every folder with `null`. */
export function assignProjectToUserFolder(
  state: SidebarUserFolders,
  group: UserFolderProjectGroup,
  folderId: string | null,
): SidebarUserFolders {
  if (folderId !== null && !hasFolder(state, folderId)) return state;
  const keys = userFolderProjectKeys(group);
  if (keys.length === 0) return state;
  const keySet = new Set(keys);
  const kept = state.projects.filter((link) => !keySet.has(link.projectKey));
  const projects =
    folderId === null ? kept : [...kept, ...keys.map((projectKey) => ({ projectKey, folderId }))];
  const unchanged =
    projects.length === state.projects.length &&
    projects.every(
      (link) =>
        state.projects.find((current) => current.projectKey === link.projectKey)?.folderId ===
        link.folderId,
    );
  return unchanged ? state : { ...state, projects };
}

function childFoldersByParent(state: SidebarUserFolders): Map<string | null, SidebarUserFolder[]> {
  const byParent = new Map<string | null, SidebarUserFolder[]>();
  for (const folder of state.folders) {
    const siblings = byParent.get(folder.parentId) ?? [];
    siblings.push(folder);
    byParent.set(folder.parentId, siblings);
  }
  for (const siblings of byParent.values()) siblings.sort(compareSiblings);
  return byParent;
}

export interface UserFolderOption {
  readonly folder: SidebarUserFolder;
  readonly depth: number;
  /** Names from the top level down, for menus that cannot indent. */
  readonly path: readonly string[];
}

/** Every folder in tree order, as menus list them. */
export function listUserFolderOptions(state: SidebarUserFolders): UserFolderOption[] {
  const byParent = childFoldersByParent(state);
  const options: UserFolderOption[] = [];
  const visit = (parentId: string | null, path: readonly string[]) => {
    for (const folder of byParent.get(parentId) ?? []) {
      const folderPath = [...path, folder.name];
      options.push({ folder, depth: path.length, path: folderPath });
      visit(folder.id, folderPath);
    }
  };
  visit(null, []);
  return options;
}

export interface UserFolderNode<TFolder> {
  readonly folder: SidebarUserFolder;
  readonly depth: number;
  readonly collapsed: boolean;
  readonly children: readonly UserFolderNode<TFolder>[];
  readonly projects: readonly TFolder[];
  /** Active threads in the folder and every folder below it. */
  readonly activeThreadCount: number;
  /** True when a folder above this one is closed. */
  readonly hidden: boolean;
}

export interface UserFolderTree<TFolder> {
  readonly roots: readonly UserFolderNode<TFolder>[];
  readonly unfiled: readonly TFolder[];
}

export function buildUserFolderTree<TFolder extends UserFolderProjectFolder<unknown>>(
  state: SidebarUserFolders,
  collapsedIds: ReadonlySet<string>,
  projectFolders: readonly TFolder[],
): UserFolderTree<TFolder> {
  const byParent = childFoldersByParent(state);
  const projectsByFolderId = new Map<string, TFolder[]>();
  const unfiled: TFolder[] = [];
  for (const projectFolder of projectFolders) {
    const folderId = userFolderIdForProject(state, projectFolder.group);
    if (folderId === null || !hasFolder(state, folderId)) {
      unfiled.push(projectFolder);
      continue;
    }
    const list = projectsByFolderId.get(folderId) ?? [];
    list.push(projectFolder);
    projectsByFolderId.set(folderId, list);
  }
  const build = (
    parentId: string | null,
    depth: number,
    parentHidden: boolean,
  ): UserFolderNode<TFolder>[] =>
    (byParent.get(parentId) ?? []).map((folder) => {
      const collapsed = collapsedIds.has(folder.id);
      const children = build(folder.id, depth + 1, parentHidden || collapsed);
      const projects = projectsByFolderId.get(folder.id) ?? [];
      const activeThreadCount =
        projects.reduce(
          (sum, project) => sum + project.threads.length + project.hiddenThreads.length,
          0,
        ) + children.reduce((sum, child) => sum + child.activeThreadCount, 0);
      return {
        folder,
        depth,
        collapsed,
        children,
        projects,
        activeThreadCount,
        hidden: parentHidden,
      };
    });
  return { roots: build(null, 0, false), unfiled };
}

/** Project folders of a node and every node below it, in tree order. */
export function userFolderSubtreeProjects<TFolder>(node: UserFolderNode<TFolder>): TFolder[] {
  return [...node.children.flatMap(userFolderSubtreeProjects), ...node.projects];
}

/**
 * Puts project folders in on-screen order (folder tree first, then unfiled) and closes
 * projects inside a closed folder, keeping only the open thread visible, as a closed
 * project folder does. A filed project with no active threads shows closed.
 */
export function arrangeProjectFoldersInUserFolders<
  TFolder extends UserFolderProjectFolder<unknown>,
>(
  state: SidebarUserFolders,
  collapsedIds: ReadonlySet<string>,
  projectFolders: readonly TFolder[],
  isRouteThread: (thread: TFolder["threads"][number]) => boolean,
): TFolder[] {
  if (state.folders.length === 0) return [...projectFolders];
  const tree = buildUserFolderTree(state, collapsedIds, projectFolders);
  const arranged: TFolder[] = [];
  const visit = (node: UserFolderNode<TFolder>) => {
    const closed = node.hidden || node.collapsed;
    for (const child of node.children) visit(child);
    for (const project of node.projects) {
      const threads: TFolder["threads"][number][] = [...project.threads, ...project.hiddenThreads];
      if (threads.length === 0) {
        arranged.push(project.collapsed ? project : { ...project, collapsed: true });
      } else if (closed) {
        arranged.push({
          ...project,
          collapsed: true,
          canShowLess: false,
          threads: threads.filter(isRouteThread),
          hiddenThreads: threads.filter((thread) => !isRouteThread(thread)),
        });
      } else {
        arranged.push(project);
      }
    }
  };
  for (const root of tree.roots) visit(root);
  arranged.push(...tree.unfiled);
  return arranged;
}

/** True when a filed project should keep its row without active threads; never an archived one. */
export function userFolderKeepsProject(
  state: SidebarUserFolders,
  group: UserFolderProjectGroup & { readonly archived?: boolean },
): boolean {
  if (group.archived === true) return false;
  const folderId = userFolderIdForProject(state, group);
  return folderId !== null && hasFolder(state, folderId);
}

// Pending writes (useSidebarUserFolders): a tree shown before the server echoes it.

/** A pending tree is done once it is saved or the server already holds it. */
export function isPendingSettled(
  pendingValue: { readonly value: SidebarUserFolders; readonly saved: boolean } | null,
  sourceFolders: SidebarUserFolders | undefined,
): boolean {
  return (
    pendingValue !== null && (pendingValue.saved || Equal.equals(sourceFolders, pendingValue.value))
  );
}

/** After a failed fan-out: keep the tree (as saved) when the source took it, else revert. */
export function resolveFailedFanOut<P extends { readonly saved: boolean }>(
  pendingValue: P,
  sourceSaved: boolean,
): P | null {
  return sourceSaved ? { ...pendingValue, saved: true } : null;
}

// Prototype builds kept the tree in the UI store blob, with collapsed flags on the folders.
export const LEGACY_UI_STATE_KEY = "t3code:ui-state:v1";
export const LEGACY_SIDEBAR_USER_FOLDERS_KEY = "t3code:sidebar-user-folders:legacy";

export interface LegacyUserFolderSplit {
  /** The UI store blob without the folders, with closed folders kept as expansion flags. */
  readonly uiState: Record<string, unknown>;
  readonly folders: SidebarUserFolders;
}

/** Splits a prototype UI store blob into what stays local and the tree to move to the server. */
export function splitLegacyUiState(uiState: unknown): LegacyUserFolderSplit | null {
  if (!uiState || typeof uiState !== "object" || Array.isArray(uiState)) return null;
  const { sidebarUserFolders: legacy, ...rest } = uiState as Record<string, unknown>;
  if (legacy === undefined) return null;
  const raw = (legacy && typeof legacy === "object" ? legacy : {}) as {
    folders?: unknown;
    folderIdByProjectKey?: unknown;
  };
  const folders: SidebarUserFolder[] = [];
  const collapsedIds: string[] = [];
  for (const entry of Array.isArray(raw.folders) ? raw.folders : []) {
    if (!entry || typeof entry !== "object") continue;
    const folder = entry as Record<string, unknown>;
    if (typeof folder.id !== "string" || typeof folder.name !== "string") continue;
    folders.push({
      id: folder.id,
      name: folder.name,
      parentId: typeof folder.parentId === "string" ? folder.parentId : null,
      order: 0,
    });
    if (folder.collapsed === true) collapsedIds.push(folder.id);
  }
  const links =
    raw.folderIdByProjectKey && typeof raw.folderIdByProjectKey === "object"
      ? Object.entries(raw.folderIdByProjectKey as Record<string, unknown>)
      : [];
  // The prototype sorted siblings by name; order 0 everywhere keeps that.
  const migrated = sanitizeSidebarUserFolders({
    folders,
    projects: links.flatMap(([projectKey, folderId]) =>
      typeof folderId === "string" ? [{ projectKey, folderId }] : [],
    ),
  });
  const expanded =
    rest.projectExpandedById && typeof rest.projectExpandedById === "object"
      ? (rest.projectExpandedById as Record<string, unknown>)
      : {};
  return {
    uiState: {
      ...rest,
      ...(collapsedIds.length > 0 || rest.projectExpandedById !== undefined
        ? {
            projectExpandedById: {
              ...expanded,
              ...Object.fromEntries(collapsedIds.map((id) => [userFolderExpansionKey(id), false])),
            },
          }
        : {}),
    },
    folders: migrated,
  };
}
