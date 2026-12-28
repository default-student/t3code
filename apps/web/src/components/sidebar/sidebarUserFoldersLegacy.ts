/**
 * Fork: user folders. Prototype builds kept the folder tree in the UI store blob. The UI
 * store imports this module first, so the tree moves to its own key (until it reaches the
 * server) before the store reads the blob and its next write drops the field.
 */
import { SidebarUserFolders } from "@t3tools/contracts/sidebarFolders";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  LEGACY_SIDEBAR_USER_FOLDERS_KEY,
  LEGACY_UI_STATE_KEY,
  splitLegacyUiState,
} from "./SidebarUserFolders.logic";

const decodeLegacyFolders = Schema.decodeUnknownOption(SidebarUserFolders);

function stashLegacyUserFolders(storage: Storage): void {
  const raw = storage.getItem(LEGACY_UI_STATE_KEY);
  if (!raw) return;
  const split = splitLegacyUiState(JSON.parse(raw));
  if (split === null) return;
  if (
    split.folders.folders.length > 0 &&
    storage.getItem(LEGACY_SIDEBAR_USER_FOLDERS_KEY) === null
  ) {
    storage.setItem(LEGACY_SIDEBAR_USER_FOLDERS_KEY, JSON.stringify(split.folders));
  }
  storage.setItem(LEGACY_UI_STATE_KEY, JSON.stringify(split.uiState));
}

export function readLegacyUserFolders(): SidebarUserFolders | null {
  try {
    const raw = window.localStorage.getItem(LEGACY_SIDEBAR_USER_FOLDERS_KEY);
    if (!raw) return null;
    return Option.getOrNull(decodeLegacyFolders(JSON.parse(raw)));
  } catch {
    return null;
  }
}

export function clearLegacyUserFolders(): void {
  try {
    window.localStorage.removeItem(LEGACY_SIDEBAR_USER_FOLDERS_KEY);
  } catch {}
}

if (typeof window !== "undefined") {
  try {
    stashLegacyUserFolders(window.localStorage);
  } catch {}
}
