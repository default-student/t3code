// fork: skills. On a skill's page the breadcrumb reads `Settings / Skills / name`, where Skills
// leads back to the list. SettingsBreadcrumb renders this with one
// line per hook point.
import { Link, useSearch } from "@tanstack/react-router";
import { useMessages } from "gt-react";
import type { ReactNode } from "react";

import { WorkspaceBreadcrumbItem, WorkspaceBreadcrumbSeparator } from "../WorkspaceBreadcrumb";
import { SETTINGS_SECTION_LABELS } from "./settingsSearch";

/** The page's name and the linked Skills crumb before it, or undefined off such a page. */
export function useToolsBreadcrumbPage(
  pathname: string,
): { readonly name: string; readonly parent: ReactNode } | undefined {
  const m = useMessages();
  const skill = useSearch({ strict: false, select: (search) => search.skill });
  const name = pathname === "/settings/skills" ? skill : undefined;
  if (name === undefined) return undefined;
  return {
    name,
    parent: (
      <>
        <WorkspaceBreadcrumbItem>
          {/* The settings route keeps the scope on a link without search. */}
          <Link
            to="/settings/skills"
            search={{}}
            replace
            className="rounded-sm transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            {m(SETTINGS_SECTION_LABELS["/settings/skills"])}
          </Link>
        </WorkspaceBreadcrumbItem>
        <WorkspaceBreadcrumbSeparator />
      </>
    ),
  };
}
