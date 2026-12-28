import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/shell";
import type { ThreadToolOverrides } from "@t3tools/contracts/agentTools";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";

import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useThreadShell } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { useStableCallback } from "../../hooks/useStableCallback";
import {
  type ComposerToolRow,
  type ComposerToolRows,
  deriveComposerToolRows,
  nextComposerToolOverrides,
} from "./composerTools.logic";

export interface ComposerTools extends ComposerToolRows {
  /** Why the switches can't change right now, if they can't. */
  readonly disabledReason: string | null;
  readonly onToggle: (row: ComposerToolRow, on: boolean) => void;
  /** Drops the thread's switches so it follows settings again. */
  readonly onReset: () => void;
  readonly onOpenSettings: () => void;
}

/**
 * The MCP servers and skills one thread gets, with its own switches. A server
 * thread's switch is saved at once and reaches its next session; a draft's
 * waits in the draft until the thread starts. Null while there is nothing to
 * switch.
 */
export function useComposerTools(input: {
  readonly routeKind: "server" | "draft";
  readonly routeThreadRef: ScopedThreadRef;
  readonly draftId: DraftId | null;
}): ComposerTools | null {
  const gt = useGT();
  const navigate = useNavigate();
  const shell = useThreadShell(input.routeKind === "server" ? input.routeThreadRef : null);
  const draft = useComposerDraftStore((store) =>
    input.routeKind === "draft" && input.draftId
      ? (store.draftThreadsByThreadKey[input.draftId] ?? null)
      : null,
  );
  const setDraftThreadContext = useComposerDraftStore((store) => store.setDraftThreadContext);
  const setThreadToolOverrides = useOrchestrationCommand(threadEnvironment.setToolOverrides, {
    label: "set thread tool overrides",
  });
  const environmentId: EnvironmentId | null = shell?.environmentId ?? draft?.environmentId ?? null;
  const canChange = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  // Settings only differ per project; a worktree can add the skills its checkout holds.
  const listInput = shell
    ? shell.worktreePath
      ? { threadId: shell.id }
      : { projectId: shell.projectId }
    : draft
      ? { projectId: draft.projectId }
      : null;
  const query = useEnvironmentQuery(
    environmentId !== null && listInput !== null
      ? serverEnvironment.toolsList({ environmentId, input: listInput })
      : null,
  );
  const overrides: ThreadToolOverrides | undefined = shell
    ? shell.toolOverrides
    : draft?.toolOverrides;
  const save = useStableCallback((next: ThreadToolOverrides) => {
    if (shell && environmentId !== null) {
      void setThreadToolOverrides({
        environmentId,
        input: { threadId: shell.id, toolOverrides: next },
      });
    } else if (input.draftId) {
      setDraftThreadContext(input.draftId, { toolOverrides: next });
    }
  });
  const onToggle = useStableCallback((row: ComposerToolRow, on: boolean) =>
    save(nextComposerToolOverrides(overrides, row, on)),
  );
  const onReset = useStableCallback(() => save({}));
  const onOpenSettings = useStableCallback(() => void navigate({ to: "/settings/skills" }));
  if (environmentId === null || query.data === null) return null;
  if (query.data.mcpServers.length === 0 && query.data.skills.length === 0) return null;
  const rows = deriveComposerToolRows(query.data, overrides);
  const busy =
    shell !== null &&
    (threadRuntimeIsActive(shell.runtime) ||
      shell.hasPendingApprovals ||
      shell.hasPendingUserInput);
  // The result feeds memoized menus: it changes only with the rows and the reason, not with
  // every shell update (a running thread's shell changes often), so the handlers are stable.
  return {
    ...rows,
    disabledReason: !canChange
      ? gt`This connection can't change threads.`
      : busy
        ? gt`Tools can change once the thread is idle.`
        : null,
    onToggle,
    onReset,
    onOpenSettings,
  };
}
