/**
 * Fork: user folders. The tree is the `sidebarUserFolders` server setting, read from the
 * primary environment (or, without one, the first connected environment) and written as a
 * shared setting, so every connected environment keeps a copy. Writes show at once through
 * a pending value until the server echoes them.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  DEFAULT_SIDEBAR_USER_FOLDERS,
  type SidebarUserFolders,
} from "@t3tools/contracts/sidebarFolders";
import * as Equal from "effect/Equal";
import * as Atom from "effect/reactivity/Atom";
import { useEffect, useSyncExternalStore } from "react";

import { environmentCatalog } from "../../connection/catalog";
import { useUpdateEnvironmentSettings } from "../../hooks/useSettings";
import { useStableCallback } from "../../hooks/useStableCallback";
import { useAtomCommand } from "../../state/use-atom-command";
import { appAtomRegistry, subscribeAtomChanges } from "../../rpc/atomRegistry";
import { primaryEnvironmentIdAtom } from "../../state/primaryEnvironment";
import { serverEnvironment } from "../../state/server";
import { useUiStateStore } from "../../uiStateStore";
import {
  collapsedUserFolderIds,
  isPendingSettled,
  resolveFailedFanOut,
  sanitizeSidebarUserFolders,
  userFolderExpansionKey,
} from "./SidebarUserFolders.logic";
import { clearLegacyUserFolders, readLegacyUserFolders } from "./sidebarUserFoldersLegacy";

const sidebarUserFoldersSourceAtom = Atom.make((get) => {
  const primaryId = get(primaryEnvironmentIdAtom);
  const candidates =
    primaryId !== null
      ? [primaryId]
      : [...get(environmentCatalog.catalogValueAtom).entries.keys()].toSorted();
  for (const environmentId of candidates) {
    const settings = get(serverEnvironment.settingsValueAtom(environmentId));
    if (settings !== null) {
      return {
        environmentId,
        folders: settings.sidebarUserFolders ?? DEFAULT_SIDEBAR_USER_FOLDERS,
      };
    }
  }
  return null;
}).pipe(Atom.withLabel("web-sidebar-user-folders-source"));

let pending: {
  readonly value: SidebarUserFolders;
  readonly write: number;
  readonly saved: boolean;
} | null = null;
let writeCount = 0;
function nextWriteId(): number {
  writeCount += 1;
  return writeCount;
}
const pendingListeners = new Set<() => void>();
let stopWatchingSource: (() => void) | null = null;

function setPending(next: typeof pending) {
  pending = next;
  for (const listener of pendingListeners) listener();
}

const clearSettledPending = (source: { readonly folders: SidebarUserFolders } | null) => {
  if (isPendingSettled(pending, source?.folders)) setPending(null);
};

function subscribePending(listener: () => void) {
  pendingListeners.add(listener);
  if (stopWatchingSource === null) {
    // Nothing watched the source while no sidebar was mounted, so an echo that arrived
    // meanwhile was missed: settle against what the server holds now.
    clearSettledPending(appAtomRegistry.get(sidebarUserFoldersSourceAtom));
    stopWatchingSource = subscribeAtomChanges(sidebarUserFoldersSourceAtom, clearSettledPending);
  }
  return () => {
    pendingListeners.delete(listener);
    if (pendingListeners.size === 0) {
      stopWatchingSource?.();
      stopWatchingSource = null;
    }
  };
}

const readPending = () => pending;

function resolveFolders(
  source: { readonly folders: SidebarUserFolders } | null,
  pendingValue: typeof pending,
): SidebarUserFolders {
  return sanitizeSidebarUserFolders(
    pendingValue?.value ?? source?.folders ?? DEFAULT_SIDEBAR_USER_FOLDERS,
  );
}

/** The current tree, for handlers. */
export function readSidebarUserFolders(): SidebarUserFolders {
  return resolveFolders(appAtomRegistry.get(sidebarUserFoldersSourceAtom), pending);
}

export function useSidebarUserFolders(): {
  readonly state: SidebarUserFolders;
  readonly collapsedIds: ReadonlySet<string>;
} {
  const source = useAtomValue(sidebarUserFoldersSourceAtom);
  const pendingValue = useSyncExternalStore(subscribePending, readPending, readPending);
  const expandedById = useUiStateStore((store) => store.projectExpandedById);
  const state = resolveFolders(source, pendingValue);
  return { state, collapsedIds: collapsedUserFolderIds(state, expandedById) };
}

const legacyMigrationAttempts = new Set<string>();

export function useSidebarUserFolderActions() {
  const source = useAtomValue(sidebarUserFoldersSourceAtom);
  const updateSettings = useUpdateEnvironmentSettings(source?.environmentId ?? null);
  // Asks the source environment alone, to tell its failure from another environment's.
  const saveOnSource = useAtomCommand(serverEnvironment.updateSettings, {
    label: "sidebar user folders save",
    reportFailure: false,
  });
  const setProjectExpanded = useUiStateStore((store) => store.setProjectExpanded);

  const update = useStableCallback(
    (change: (current: SidebarUserFolders) => SidebarUserFolders) => {
      const current = readSidebarUserFolders();
      const next = change(current);
      if (next === current) return;
      const write = nextWriteId();
      setPending({ value: next, write, saved: false });
      updateSettings(
        { sidebarUserFolders: next },
        {
          // Also called when only the copy on another environment failed (the hook toasts
          // which). The tree stays pending unless the source environment can't save it.
          onFailed: () => {
            if (pending?.write !== write) return;
            const environmentId = source?.environmentId;
            if (environmentId === undefined) {
              setPending(null);
              return;
            }
            void saveOnSource({
              environmentId,
              input: { patch: { sidebarUserFolders: next } },
            }).then((result) => {
              if (pending?.write !== write) return;
              setPending(resolveFailedFanOut(pending, result._tag === "Success"));
            });
          },
          onSaved: () => {
            if (pending?.write !== write) return;
            const echoed = appAtomRegistry.get(sidebarUserFoldersSourceAtom)?.folders;
            setPending(Equal.equals(echoed, next) ? null : { ...pending, saved: true });
          },
        },
      );
    },
  );

  // Moves folders a prototype build kept in this browser to the server, once, if it has none.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- waits for the server's settings before copying this browser's prototype folders there
  useEffect(() => {
    if (source === null) return;
    const legacy = readLegacyUserFolders();
    if (legacy === null) return;
    if (source.folders.folders.length > 0) {
      clearLegacyUserFolders();
      return;
    }
    if (legacyMigrationAttempts.has(source.environmentId)) return;
    legacyMigrationAttempts.add(source.environmentId);
    update(() => sanitizeSidebarUserFolders(legacy));
  }, [source, update]);

  return {
    update,
    setCollapsed: (folderId: string, collapsed: boolean) =>
      setProjectExpanded(userFolderExpansionKey(folderId), !collapsed),
    /** Opens the folders, e.g. the ancestry of one that just received a project. */
    expand: (folderIds: readonly string[]) =>
      setProjectExpanded(folderIds.map(userFolderExpansionKey), true),
  };
}
