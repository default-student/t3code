import { describe, expect, it } from "vite-plus/test";

import { resolveComposerControlsOwnership } from "./composerControlsOwnership.fork";

const base = { matchesDefault: true, collapsed: false, measuredHiddenBlockCount: 0 };

describe("resolveComposerControlsOwnership with the Tools chip (fork: skills)", () => {
  it("overflows the Tools chip before the mode block", () => {
    const tools = { ...base, matchesDefault: false, toolsBlock: true };
    expect(
      resolveComposerControlsOwnership({ ...tools, measuredHiddenBlockCount: 1 }),
    ).toMatchObject({
      hiddenBlockIds: ["tools"],
      modeHidden: false,
      toolsHidden: true,
      overflowShowsPermissions: false,
    });
    expect(
      resolveComposerControlsOwnership({ ...tools, measuredHiddenBlockCount: 2 }),
    ).toMatchObject({ hiddenBlockIds: ["mode", "tools"], overflowShowsPermissions: true });
  });

  it("overflows a lone Tools chip at the default mode", () => {
    expect(
      resolveComposerControlsOwnership({ ...base, toolsBlock: true, measuredHiddenBlockCount: 1 }),
    ).toMatchObject({ hiddenBlockIds: ["tools"], toolsHidden: true, pickerOwnsModeShortcut: true });
  });

  it("matches upstream without the Tools chip", () => {
    expect(
      resolveComposerControlsOwnership({
        ...base,
        matchesDefault: false,
        measuredHiddenBlockCount: 1,
      }),
    ).toMatchObject({ hiddenBlockIds: ["mode"], modeHidden: true, toolsHidden: false });
  });
});
