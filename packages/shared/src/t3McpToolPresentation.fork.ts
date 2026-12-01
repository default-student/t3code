// fork: skills. The fork's T3 MCP tools; t3McpToolPresentation.ts spreads these in with one
// line each, so upstream merges rarely touch fork code.
import type { T3McpToolDefinition } from "./t3McpToolPresentation.ts";

export type ForkT3McpToolSummaryAction =
  | "skills-read"
  | "skills-update"
  | "skills-install"
  | "skills-remove";

function tool(
  labels: T3McpToolDefinition["labels"],
  summaryAction: ForkT3McpToolSummaryAction,
): T3McpToolDefinition {
  return { displayName: `${labels[0]} ${labels[3]}`, labels, icon: "t3-code", summaryAction };
}

export const FORK_T3_MCP_TOOLS: Readonly<Record<string, T3McpToolDefinition>> = {
  t3_skills_read: tool(["Read", "Reading", "Read", "skills"], "skills-read"),
  t3_skills_update: tool(["Update", "Updating", "Updated", "skills"], "skills-update"),
  t3_skills_install: tool(["Install", "Installing", "Installed", "skills"], "skills-install"),
  t3_skills_remove: tool(["Remove", "Removing", "Removed", "a skill"], "skills-remove"),
};
