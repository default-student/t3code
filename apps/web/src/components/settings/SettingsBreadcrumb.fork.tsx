// fork: skills. On a skill's or MCP server's page the breadcrumb reads `Settings / Tools / name`,
// where Tools leads back to the list it came from. SettingsBreadcrumb renders this with one
// line per hook point.
import { Link, useSearch } from "@tanstack/react-router";
import { useMessages } from "gt-react";
import type { ReactNode } from "react";

import { WorkspaceBreadcrumbItem, WorkspaceBreadcrumbSeparator } from "../WorkspaceBreadcrumb";
import { SETTINGS_SECTION_LABELS } from "./settingsSearch";

/** The page's name and the linked Tools crumb before it, or undefined off such a page. */
export function useToolsBreadcrumbPage(
  pathname: string,
): { readonly name: string; readonly parent: ReactNode } | undefined {
  const m = useMessages();
  const skill = useSearch({ strict: false, select: (search) => search.skill });
  const server = useSearch({ strict: false, select: (search) => search.server });
  const name = pathname === "/settings/tools" ? (skill ?? server) : undefined;
  if (name === undefined) return undefined;
  return {
    name,
    parent: (
      <>
        <WorkspaceBreadcrumbItem>
          {/* The settings route keeps the scope on a link without search. */}
          <Link
            to="/settings/tools"
            search={skill === undefined && server !== undefined ? { tab: "mcp" } : {}}
            replace
            className="rounded-sm transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            {m(SETTINGS_SECTION_LABELS["/settings/tools"])}
          </Link>
        </WorkspaceBreadcrumbItem>
        <WorkspaceBreadcrumbSeparator />
      </>
    ),
  };
}
