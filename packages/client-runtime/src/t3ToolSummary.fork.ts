// fork: skills. Summary labels for the fork's T3 MCP tools; summarizeT3ToolCalls hands these
// actions here with one line, so upstream merges rarely touch fork code.
import { msg, plural, part } from "gt-i18n";
import type { M } from "gt-i18n";
import type { T3McpToolSummaryAction } from "@t3tools/shared/t3McpToolPresentation";

type ForkSummaryAction = Extract<T3McpToolSummaryAction, `skills-${string}`>;

const FORK_SUMMARY_LABELS: Record<
  ForkSummaryAction,
  (count: number, done: boolean, resolve: M) => string
> = {
  "skills-read": (count, done, resolve) =>
    done
      ? resolve(
          msg`${plural({ count }, { one: part`Checked skills ${{ count }} time`, other: part`Checked skills ${{ count }} times` })}`,
        )
      : resolve(
          msg`${plural({ count }, { one: part`Tried to check skills ${{ count }} time`, other: part`Tried to check skills ${{ count }} times` })}`,
        ),
  "skills-update": (count, done, resolve) =>
    done
      ? resolve(
          msg`${plural({ count }, { one: part`Updated skills ${{ count }} time`, other: part`Updated skills ${{ count }} times` })}`,
        )
      : resolve(
          msg`${plural({ count }, { one: part`Tried to update skills ${{ count }} time`, other: part`Tried to update skills ${{ count }} times` })}`,
        ),
  "skills-install": (count, done, resolve) =>
    done
      ? resolve(
          msg`${plural({ count }, { one: part`Installed skills ${{ count }} time`, other: part`Installed skills ${{ count }} times` })}`,
        )
      : resolve(
          msg`${plural({ count }, { one: part`Tried to install skills ${{ count }} time`, other: part`Tried to install skills ${{ count }} times` })}`,
        ),
  "skills-remove": (count, done, resolve) =>
    done
      ? resolve(
          msg`${plural({ count }, { one: part`Removed skills ${{ count }} time`, other: part`Removed skills ${{ count }} times` })}`,
        )
      : resolve(
          msg`${plural({ count }, { one: part`Tried to remove skills ${{ count }} time`, other: part`Tried to remove skills ${{ count }} times` })}`,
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
  resolve: M,
): string {
  return FORK_SUMMARY_LABELS[action](count, done, resolve);
}
