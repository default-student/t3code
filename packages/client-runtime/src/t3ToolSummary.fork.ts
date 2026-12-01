// fork: skills. Summary labels for the fork's T3 MCP tools; summarizeT3ToolCalls hands these
// actions here with one line, so upstream merges rarely touch fork code.
import { msg } from "gt-i18n";
import type { MFunctionType } from "gt-i18n/types";
import type { T3McpToolSummaryAction } from "@t3tools/shared/t3McpToolPresentation";

type ForkSummaryAction = Extract<T3McpToolSummaryAction, `skills-${string}`>;

const FORK_SUMMARY_LABELS: Record<
  ForkSummaryAction,
  (count: number, done: boolean, resolve: MFunctionType) => string
> = {
  "skills-read": (count, done, resolve) =>
    done
      ? resolve(
          msg(
            "{count, plural, one {Checked skills {count} time} other {Checked skills {count} times}}",
            { count },
          ),
        )
      : resolve(
          msg(
            "{count, plural, one {Tried to check skills {count} time} other {Tried to check skills {count} times}}",
            { count },
          ),
        ),
  "skills-update": (count, done, resolve) =>
    done
      ? resolve(
          msg(
            "{count, plural, one {Updated skills {count} time} other {Updated skills {count} times}}",
            { count },
          ),
        )
      : resolve(
          msg(
            "{count, plural, one {Tried to update skills {count} time} other {Tried to update skills {count} times}}",
            { count },
          ),
        ),
  "skills-install": (count, done, resolve) =>
    done
      ? resolve(
          msg(
            "{count, plural, one {Installed skills {count} time} other {Installed skills {count} times}}",
            { count },
          ),
        )
      : resolve(
          msg(
            "{count, plural, one {Tried to install skills {count} time} other {Tried to install skills {count} times}}",
            { count },
          ),
        ),
  "skills-remove": (count, done, resolve) =>
    done
      ? resolve(
          msg(
            "{count, plural, one {Removed skills {count} time} other {Removed skills {count} times}}",
            { count },
          ),
        )
      : resolve(
          msg(
            "{count, plural, one {Tried to remove skills {count} time} other {Tried to remove skills {count} times}}",
            { count },
          ),
        ),
};

export function isForkT3ToolSummaryAction(
  action: T3McpToolSummaryAction,
): action is ForkSummaryAction {
  return Object.hasOwn(FORK_SUMMARY_LABELS, action);
}

/** One call per selected call, like upstream's count-only labels. */
export function summarizeForkT3ToolCalls(
  action: ForkSummaryAction,
  count: number,
  done: boolean,
  resolve: MFunctionType,
): string {
  return FORK_SUMMARY_LABELS[action](count, done, resolve);
}
