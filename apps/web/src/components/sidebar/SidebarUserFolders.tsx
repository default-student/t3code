import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ContextMenuItem, ContextMenuSource } from "@t3tools/contracts/ipc";
import {
  SIDEBAR_USER_FOLDER_NAME_MAX_LENGTH,
  type SidebarUserFolder,
  type SidebarUserFolders,
} from "@t3tools/contracts/sidebarFolders";
import { ChevronDownIcon, EllipsisIcon, FolderClosedIcon, FolderOpenIcon } from "lucide-react";
import { getMessages, msg, T, useGT, useMessages } from "gt-react";
import {
  createContext,
  useContext,
  useId,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { cn, randomUUID } from "~/lib/utils";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { readLocalApi } from "../../localApi";
import { useUiStateStore } from "../../uiStateStore";
import { resolveSidebarFolderDot, resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import {
  arrangeProjectFoldersInUserFolders,
  assignProjectToUserFolder,
  buildUserFolderTree,
  canMoveUserFolder,
  createUserFolder,
  deleteUserFolder,
  listUserFolderOptions,
  moveUserFolder,
  renameUserFolder,
  shiftUserFolder,
  userFolderAncestry,
  userFolderIdForProject,
  userFolderKeepsProject,
  userFolderSiblingPosition,
  userFolderSubtreeProjects,
  type UserFolderNode,
  type UserFolderProjectFolder,
  type UserFolderProjectGroup,
} from "./SidebarUserFolders.logic";
import {
  readSidebarUserFolders,
  useSidebarUserFolderActions,
  useSidebarUserFolders,
} from "./useSidebarUserFolders";

type ProjectFolder = UserFolderProjectFolder<EnvironmentThreadShell>;
type FolderActions = ReturnType<typeof useSidebarUserFolderActions>;

/** Every project folder of the sidebar, including ones hidden for having no active threads. */
export interface UserFolderProjectChoice extends UserFolderProjectGroup {
  readonly projectKey: string;
  readonly displayName: string;
}

// Hidden projects have no row to right-click, so a folder's menu offers them instead.
const AllProjectsContext = createContext<readonly UserFolderProjectChoice[]>([]);

const FOLDER_DOT_CLASS_NAME = {
  attention: "bg-warning",
  failed: "bg-error",
  unread: "bg-success",
  working: "bg-info",
} as const;

const FOLDER_DOT_LABEL = {
  attention: msg({ context: "project folder status, read after its name" })`, needs you`,
  failed: msg({ context: "project folder status, read after its name" })`, failed`,
  unread: msg({ context: "project folder status, read after its name" })`, done`,
  working: msg({ context: "project folder status, read after its name" })`, working`,
} as const;

// One name dialog serves the folder rows and the project folder menu, which Sidebar owns.
type NameRequest = {
  readonly kind: "new" | "subfolder" | "rename";
  readonly initialName: string;
  readonly onSubmit: (name: string) => void;
};
// The last request stays readable while the dialog animates closed.
let nameDialog: { readonly open: boolean; readonly request: NameRequest | null } = {
  open: false,
  request: null,
};
const nameRequestListeners = new Set<() => void>();
function setNameRequest(next: NameRequest | null) {
  nameDialog = next === null ? { ...nameDialog, open: false } : { open: true, request: next };
  for (const listener of nameRequestListeners) listener();
}
function subscribeNameRequest(listener: () => void) {
  nameRequestListeners.add(listener);
  return () => nameRequestListeners.delete(listener);
}
const readNameDialog = () => nameDialog;

/** Asks for a name, then creates the folder and applies `then` in the same write. */
function createFolder(
  actions: FolderActions,
  parentId: string | null,
  then: (state: SidebarUserFolders, folderId: string) => SidebarUserFolders = (state) => state,
) {
  setNameRequest({
    kind: parentId === null ? "new" : "subfolder",
    initialName: "",
    onSubmit: (name) => {
      const id = randomUUID();
      actions.update((current) => then(createUserFolder(current, { id, name, parentId }), id));
      if (parentId !== null) actions.expand(userFolderAncestry(readSidebarUserFolders(), parentId));
    },
  });
}

/**
 * The boring sidebar's hook point: `keepEmpty` also keeps filed projects' folders, and
 * `arrangeUserFolders` orders project folders by the tree and closes projects in closed folders.
 */
export function useUserFolderLayout<
  TGroup extends UserFolderProjectGroup & { readonly archived?: boolean },
>(keepEmptyUnfiled: (group: TGroup) => boolean) {
  const { state, collapsedIds } = useSidebarUserFolders();
  return {
    keepEmpty: (group: TGroup) => keepEmptyUnfiled(group) || userFolderKeepsProject(state, group),
    arrangeUserFolders: <TFolder extends ProjectFolder>(
      projectFolders: readonly TFolder[] | null,
      routeThreadKey: string | null,
    ): TFolder[] | null =>
      projectFolders &&
      arrangeProjectFoldersInUserFolders(
        state,
        collapsedIds,
        projectFolders,
        (thread) =>
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === routeThreadKey,
      ),
  };
}

const MENU_MOVE_PREFIX = "user-folder-move:";
const MENU_ADD_PROJECT_PREFIX = "user-folder-add:";

/** Items and handling the boring sidebar adds to a project folder's menu. */
export function useSidebarUserFolderProjectMenu() {
  const actions = useSidebarUserFolderActions();
  const m = useMessages();
  return {
    items: (group: UserFolderProjectGroup): ContextMenuItem[] => {
      const state = readSidebarUserFolders();
      const currentId = userFolderIdForProject(state, group);
      return [
        {
          id: "user-folder-menu",
          label: m(msg("Move to folder")),
          separatorBefore: true,
          children: [
            ...listUserFolderOptions(state).map((option) => ({
              id: `${MENU_MOVE_PREFIX}${option.folder.id}`,
              label: option.path.join(" / "),
              checked: option.folder.id === currentId,
            })),
            { id: "user-folder-new", label: m(msg("New folder…")), separatorBefore: true },
          ],
        },
        ...(currentId === null
          ? []
          : [{ id: "user-folder-remove", label: m(msg("Remove from folder")) }]),
      ];
    },
    /** False when the choice is not a folder item. */
    handle: (group: UserFolderProjectGroup, choice: string | null): boolean => {
      if (choice === "user-folder-new") {
        createFolder(actions, null, (state, folderId) =>
          assignProjectToUserFolder(state, group, folderId),
        );
        return true;
      }
      if (choice === "user-folder-remove") {
        actions.update((current) => assignProjectToUserFolder(current, group, null));
        return true;
      }
      if (choice?.startsWith(MENU_MOVE_PREFIX)) {
        const folderId = choice.slice(MENU_MOVE_PREFIX.length);
        actions.update((current) => assignProjectToUserFolder(current, group, folderId));
        actions.expand(userFolderAncestry(readSidebarUserFolders(), folderId));
        return true;
      }
      return false;
    },
  };
}

async function openFolderMenu(
  actions: FolderActions,
  folder: SidebarUserFolder,
  allProjects: readonly UserFolderProjectChoice[],
  position: { x: number; y: number },
  source: ContextMenuSource,
) {
  const api = readLocalApi();
  if (!api) return;
  const m = await getMessages();
  const state = readSidebarUserFolders();
  const place = userFolderSiblingPosition(state, folder.id);
  const folderPaths = new Map(
    listUserFolderOptions(state).map((option) => [option.folder.id, option.path.join(" / ")]),
  );
  const addableProjects = allProjects
    .map((project) => ({ project, folderId: userFolderIdForProject(state, project) }))
    .filter((entry) => entry.folderId !== folder.id)
    .toSorted((a, b) => a.project.displayName.localeCompare(b.project.displayName));
  const items: ContextMenuItem[] = [
    { id: "rename", label: m(msg("Rename…")) },
    { id: "new-subfolder", label: m(msg("New subfolder…")) },
    {
      id: "add-project",
      label: m(msg("Add project")),
      disabled: addableProjects.length === 0,
      children: addableProjects.map(({ project, folderId }) => {
        const path = folderId === null ? undefined : folderPaths.get(folderId);
        return {
          id: `${MENU_ADD_PROJECT_PREFIX}${project.projectKey}`,
          label: path === undefined ? project.displayName : `${project.displayName} (${path})`,
        };
      }),
    },
    {
      id: "move",
      label: m(msg("Move to")),
      children: [
        {
          id: "move-top",
          label: m(msg({ context: "folder location in the sidebar" })`Top level`),
          checked: folder.parentId === null,
        },
        ...listUserFolderOptions(state).map((option, index) => ({
          id: `${MENU_MOVE_PREFIX}${option.folder.id}`,
          label: option.path.join(" / "),
          checked: folder.parentId === option.folder.id,
          disabled: !canMoveUserFolder(state, folder.id, option.folder.id),
          separatorBefore: index === 0,
        })),
      ],
    },
    { id: "move-up", label: m(msg("Move up")), disabled: place === null || place.index <= 0 },
    {
      id: "move-down",
      label: m(msg("Move down")),
      disabled: place === null || place.index >= place.count - 1,
    },
    {
      id: "delete-folder",
      label: m(msg("Delete folder")),
      destructive: true,
      separatorBefore: true,
    },
  ];
  const choice = await api.contextMenu.show(items, position, source).catch(() => null);
  switch (choice) {
    case "rename":
      setNameRequest({
        kind: "rename",
        initialName: folder.name,
        onSubmit: (name) => actions.update((current) => renameUserFolder(current, folder.id, name)),
      });
      return;
    case "new-subfolder":
      createFolder(actions, folder.id);
      return;
    case "move-top":
      actions.update((current) => moveUserFolder(current, folder.id, null));
      return;
    case "move-up":
    case "move-down":
      actions.update((current) =>
        shiftUserFolder(current, folder.id, choice === "move-up" ? -1 : 1),
      );
      return;
    case "delete-folder":
      actions.update((current) => deleteUserFolder(current, folder.id));
      return;
  }
  if (choice?.startsWith(MENU_ADD_PROJECT_PREFIX)) {
    const projectKey = choice.slice(MENU_ADD_PROJECT_PREFIX.length);
    const project = allProjects.find((entry) => entry.projectKey === projectKey);
    if (!project) return;
    actions.update((current) => assignProjectToUserFolder(current, project, folder.id));
    actions.expand(userFolderAncestry(readSidebarUserFolders(), folder.id));
    return;
  }
  if (choice?.startsWith(MENU_MOVE_PREFIX)) {
    const parentId = choice.slice(MENU_MOVE_PREFIX.length);
    actions.update((current) => moveUserFolder(current, folder.id, parentId));
    actions.expand(userFolderAncestry(readSidebarUserFolders(), parentId));
  }
}

function userFolderProjectKey(project: ProjectFolder): string {
  return project.group.memberProjects.map((member) => member.physicalProjectKey).join("|");
}

function SidebarUserFolderRow<TFolder extends ProjectFolder>(props: {
  node: UserFolderNode<TFolder>;
  actions: FolderActions;
  renderProjectFolder: (folder: TFolder) => ReactNode[];
}) {
  const gt = useGT();
  const messages = useMessages();
  const { node, actions } = props;
  const { folder, collapsed } = node;
  const allProjects = useContext(AllProjectsContext);
  const rowId = `user-folder:${folder.id}`;
  const localLastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  const subtreeProjects = userFolderSubtreeProjects(node);
  const empty = node.activeThreadCount === 0;
  const dot = collapsed
    ? resolveSidebarFolderDot(
        subtreeProjects.flatMap((project) =>
          project.hiddenThreads.map((thread) => ({
            ...thread,
            lastVisitedAt: resolveThreadLastVisitedAt(
              thread.lastVisitedAt,
              localLastVisitedAtById[
                scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))
              ],
            ),
          })),
        ),
      )
    : null;
  // A closed folder still shows the project holding the open thread, as a closed project does.
  const content: ReactNode[] = collapsed
    ? subtreeProjects
        .filter((project) => project.threads.length > 0)
        .flatMap(props.renderProjectFolder)
    : [
        ...node.children.map((child) => (
          <SidebarUserFolderRow
            key={`user-folder:${child.folder.id}`}
            node={child}
            actions={actions}
            renderProjectFolder={props.renderProjectFolder}
          />
        )),
        ...node.projects.flatMap((project): ReactNode[] => {
          const rows = props.renderProjectFolder(project);
          if (project.threads.length + project.hiddenThreads.length > 0) return rows;
          return [
            <li
              key={`user-folder-idle:${userFolderProjectKey(project)}`}
              className="mt-2 list-none opacity-55 first:mt-0"
            >
              <ul>{rows}</ul>
            </li>,
          ];
        }),
      ];
  const FolderIcon = collapsed ? FolderClosedIcon : FolderOpenIcon;
  return (
    <li data-testid="sidebar-user-folder" className="relative mt-2 list-none first:mt-0">
      <div className="group/user-folder relative">
        <button
          type="button"
          data-sidebar-row={rowId}
          aria-expanded={!collapsed}
          onClick={() => actions.setCollapsed(folder.id, !collapsed)}
          onContextMenu={(event) => {
            event.preventDefault();
            void openFolderMenu(
              actions,
              folder,
              allProjects,
              { x: event.clientX, y: event.clientY },
              contextMenuSourceOf(event),
            );
          }}
          className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-(--control-radius) px-(--sidebar-row-content-inset) text-left outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <FolderIcon aria-hidden className="size-4 shrink-0 text-sidebar-muted-foreground" />
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm font-medium",
              empty ? "text-sidebar-muted-foreground" : "text-sidebar-foreground/90",
            )}
          >
            {folder.name}
          </span>
          {dot ? (
            <span className={cn("size-1.5 shrink-0 rounded-full", FOLDER_DOT_CLASS_NAME[dot])}>
              <span className="sr-only">{messages(FOLDER_DOT_LABEL[dot])}</span>
            </span>
          ) : null}
          {empty ? null : (
            <span className="shrink-0 text-xs tabular-nums text-sidebar-muted-foreground group-hover/user-folder:invisible group-has-[[data-sidebar-action-for]:focus]/user-folder:invisible pointer-coarse:invisible">
              {node.activeThreadCount}
            </span>
          )}
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "size-3 shrink-0 text-sidebar-muted-foreground transition-transform",
              collapsed && "-rotate-90",
            )}
          />
        </button>
        <span className="absolute inset-y-0 right-6 flex items-center opacity-0 focus-within:opacity-100 group-hover/user-folder:opacity-100 pointer-coarse:opacity-100">
          <Button
            data-sidebar-action-for={rowId}
            size="icon-xs"
            variant="ghost-muted"
            aria-label={gt`Folder actions for ${{ folder: folder.name }}`}
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              void openFolderMenu(
                actions,
                folder,
                allProjects,
                { x: bounds.left, y: bounds.bottom },
                contextMenuSourceOf(event),
              );
            }}
          >
            <EllipsisIcon aria-hidden />
          </Button>
        </span>
      </div>
      {content.length > 0 ? <ul className="ps-4">{content}</ul> : null}
    </li>
  );
}

function SidebarUserFolderNameDialog() {
  const gt = useGT();
  const inputId = useId();
  const { open, request } = useSyncExternalStore(
    subscribeNameRequest,
    readNameDialog,
    readNameDialog,
  );
  const [draft, setDraft] = useState<{ request: NameRequest; name: string } | null>(null);
  const name =
    draft !== null && draft.request === request ? draft.name : (request?.initialName ?? "");
  const trimmed = name.trim();
  const title =
    request?.kind === "rename"
      ? gt`Rename folder`
      : request?.kind === "subfolder"
        ? gt`New subfolder`
        : gt`New folder`;
  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        if (!open) setNameRequest(null);
      }}
    >
      <DialogPopup>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (!open || request === null || trimmed.length === 0) return;
            setNameRequest(null);
            request.onSubmit(trimmed);
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <Input
              id={inputId}
              autoFocus
              aria-label={gt`Folder name`}
              placeholder={gt`Folder name`}
              value={name}
              maxLength={SIDEBAR_USER_FOLDER_NAME_MAX_LENGTH}
              onChange={(event) =>
                request !== null && setDraft({ request, name: event.target.value })
              }
            />
          </DialogPanel>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNameRequest(null)}>
              <T>Cancel</T>
            </Button>
            <Button type="submit" disabled={trimmed.length === 0}>
              <T>Save</T>
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

/**
 * Boring sidebar active area: the user's folder tree, then unfiled project folders.
 * Rows stay direct list children where upstream renders them, so list motion and
 * keyboard navigation keep working; each top-level folder moves as one row.
 */
export function SidebarUserFolderTree<TFolder extends ProjectFolder>(props: {
  projectFolders: readonly TFolder[];
  /** Every project group; archived ones are left out of a folder's "Add project" menu. */
  allProjects: readonly (UserFolderProjectChoice & { readonly archived?: boolean })[];
  renderProjectFolder: (folder: TFolder) => ReactNode[];
}) {
  const { state, collapsedIds } = useSidebarUserFolders();
  const actions = useSidebarUserFolderActions();
  const tree = buildUserFolderTree(state, collapsedIds, props.projectFolders);
  const unarchivedProjects = props.allProjects.filter((project) => !project.archived);
  return (
    <AllProjectsContext value={unarchivedProjects}>
      {tree.roots.map((node) => (
        <SidebarUserFolderRow
          key={`user-folder:${node.folder.id}`}
          node={node}
          actions={actions}
          renderProjectFolder={props.renderProjectFolder}
        />
      ))}
      {tree.unfiled.flatMap(props.renderProjectFolder)}
      <SidebarUserFolderNameDialog />
    </AllProjectsContext>
  );
}
