// fork: skills. Settings search entries for Settings > Tools; settingsSearch.ts spreads these
// into SETTINGS_SEARCH_ITEMS with one line.
import { msg } from "gt-react";

import type { SettingsSearchItem } from "./settingsSearch";

export const FORK_SETTINGS_SEARCH_ITEMS = [
  {
    id: "tools-skills",
    title: msg("Skills"),
    to: "/settings/tools",
    scope: "project-defaults",
    searchTerms: [
      msg(
        "agent skills SKILL.md disable enable hide turn off slash commands .agents claude codex cursor install add npx skills github repo update remove scripts conflict",
      ),
    ],
  },
  {
    id: "tools-mcp-servers",
    title: msg("MCP servers"),
    to: "/settings/tools",
    scope: "project-defaults",
    searchTerms: [
      msg("model context protocol mcp add server command url stdio http headers env tools agents"),
    ],
  },
] as const satisfies ReadonlyArray<SettingsSearchItem>;
