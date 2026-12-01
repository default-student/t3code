// fork: skills. Upstream's composer controls ownership with the Tools chip as a second resting
// block after the mode block. Being last, the chip overflows first; the mode block then follows
// upstream's rule for the remaining measured count. ComposerControlsBar imports this instead.
import { resolveComposerControlsOwnership as resolveUpstreamOwnership } from "./composerControlsOwnership";

export function resolveComposerControlsOwnership(
  input: Parameters<typeof resolveUpstreamOwnership>[0] & {
    /** The Tools chip, which follows the mode block and so overflows first. */
    readonly toolsBlock?: boolean;
  },
) {
  const { toolsBlock = false, ...upstreamInput } = input;
  const toolsHidden = toolsBlock && input.measuredHiddenBlockCount > 0;
  const upstream = resolveUpstreamOwnership({
    ...upstreamInput,
    measuredHiddenBlockCount: Math.max(0, input.measuredHiddenBlockCount - (toolsBlock ? 1 : 0)),
  });
  const hiddenBlockIds: ReadonlyArray<"mode" | "tools"> = [
    ...upstream.hiddenBlockIds,
    ...(toolsHidden ? (["tools"] as const) : []),
  ];
  return {
    ...upstream,
    hiddenBlockCount: hiddenBlockIds.length,
    hiddenBlockIds,
    modeHidden: upstream.hiddenBlockIds.length > 0,
    toolsHidden,
  };
}
