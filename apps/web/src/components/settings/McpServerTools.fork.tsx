import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { McpServerTool } from "@t3tools/contracts/mcpServerTools";
import { T, useGT, useMessages, part, plural } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { memo, useState } from "react";

import { useAfterDelay } from "../../hooks/useAfterDelay";
import { cn } from "../../lib/utils";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { RefreshIcon } from "../ui/refresh-icon";
import { Skeleton } from "../ui/skeleton";
import { SettingsGroup } from "./SettingsGroup";
import { TruncatedText } from "./TruncatedText";

/** A start that finishes sooner than this shows no placeholder at all. */
const SKELETON_DELAY_MS = 150;

interface ToolsTarget {
  readonly name: string;
  /** The project checkout whose settings apply, or null for the environment's. */
  readonly cwd: string | null;
}

/**
 * The tools an MCP server offers, read by starting it as an agent would. Listing needs
 * `providers:manage`, which the Tools page already requires to manage servers.
 */
export function useMcpServerToolsDialog(environmentId: EnvironmentId) {
  const [target, setTarget] = useState<ToolsTarget | null>(null);
  const dialog = (
    <Dialog
      open={target !== null}
      onOpenChange={(next) => {
        if (!next) setTarget(null);
      }}
    >
      <DialogPopup className="max-w-2xl">
        {target === null ? null : (
          <McpServerToolList
            key={`${target.name}:${target.cwd}`}
            {...target}
            environmentId={environmentId}
          />
        )}
      </DialogPopup>
    </Dialog>
  );
  return {
    open: (name: string, cwd: string | null = null) => setTarget({ name, cwd }),
    dialog,
  };
}

function McpServerToolList({
  environmentId,
  name,
  cwd,
}: ToolsTarget & { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const query = useEnvironmentQuery(
    serverEnvironment.listMcpServerTools({
      environmentId,
      input: { name, ...(cwd === null ? {} : { cwd }) },
    }),
    useMessages(),
  );
  const tools = query.data?.tools ?? null;
  const showSkeleton = useAfterDelay(tools === null && query.error === null, SKELETON_DELAY_MS);
  const serverInfo = query.data?.serverInfo;

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {tools === null
            ? gt`Tools of ${{ server: name }}`
            : gt`${plural(
                { count: tools.length },
                {
                  one: part`${{ count: tools.length }} tool of ${{ server: name }}`,
                  other: part`${{ count: tools.length }} tools of ${{ server: name }}`,
                },
              )}`}
        </DialogTitle>
        <div className="flex items-center gap-2">
          <DialogDescription className="min-w-0 flex-1">
            {serverInfo === undefined ? (
              <T>Started the way an agent starts it.</T>
            ) : (
              `${serverInfo.name}${serverInfo.version === undefined ? "" : ` ${serverInfo.version}`}`
            )}
          </DialogDescription>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={query.isPending ? gt`Listing tools` : gt`List tools again`}
            disabled={query.isPending}
            onClick={() => query.refresh()}
          >
            <RefreshIcon refreshing={query.isPending} />
          </Button>
        </div>
      </DialogHeader>
      <DialogPanel>
        {query.error !== null ? (
          <p role="alert" className="mb-3 text-sm text-destructive-foreground">
            {tools === null
              ? gt`Couldn't list this server's tools. ${{ error: query.error }}`
              : gt`Couldn't list them again. ${{ error: query.error }}`}
          </p>
        ) : null}
        {tools !== null ? (
          <SettingsGroup>
            {tools.length === 0 ? (
              <p className="px-3 py-5 text-sm text-muted-foreground sm:px-4">
                <T>This server offers no tools.</T>
              </p>
            ) : (
              <ul className="divide-y divide-border/50">
                {tools.map((tool) => (
                  <McpToolItem key={tool.name} tool={tool} />
                ))}
              </ul>
            )}
          </SettingsGroup>
        ) : showSkeleton ? (
          <ToolsSkeleton />
        ) : null}
      </DialogPanel>
    </>
  );
}

/** A tool on one dense line; it opens to its full description and parameters. */
const McpToolItem = memo(function McpToolItem({ tool }: { tool: McpServerTool }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const count = tool.parameters.length;
  const noDescription = gt`No description.`;
  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-4"
      >
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="truncate font-mono text-sm font-medium">{tool.name}</span>
            {tool.title !== undefined && tool.title !== tool.name ? (
              <span className="min-w-0 truncate text-xs text-muted-foreground">{tool.title}</span>
            ) : null}
          </span>
          {open ? null : (
            <TruncatedText
              className="text-xs text-muted-foreground"
              text={tool.description ?? noDescription}
            />
          )}
        </span>
        <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
          {count === 0
            ? gt`No parameters`
            : gt`${plural(
                { count },
                { one: part`${{ count }} parameter`, other: part`${{ count }} parameters` },
              )}`}
        </span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>
      {open ? (
        <div className="space-y-2.5 px-3 pb-3 sm:px-4">
          <p className="text-xs whitespace-pre-line text-muted-foreground">
            {tool.description ?? noDescription}
          </p>
          {count === 0 ? (
            <p className="text-xs text-muted-foreground">
              <T>Takes no parameters.</T>
            </p>
          ) : (
            <dl className="divide-y divide-border/50 rounded-lg border border-border/60">
              {tool.parameters.map((parameter) => (
                <div
                  key={parameter.name}
                  className="grid gap-x-4 gap-y-0.5 px-3 py-1.5 sm:grid-cols-[minmax(7rem,auto)_minmax(0,1fr)]"
                >
                  <dt className="flex min-w-0 items-center gap-1.5">
                    <code className="truncate font-mono text-xs text-foreground">
                      {parameter.name}
                    </code>
                    {parameter.required ? (
                      <Badge variant="outline" size="sm">
                        <T context="badge, a tool parameter the agent must pass">Required</T>
                      </Badge>
                    ) : null}
                  </dt>
                  <dd className="min-w-0 text-xs break-words text-muted-foreground">
                    {parameter.type !== undefined ? (
                      <code className="font-mono text-foreground/80">{parameter.type}</code>
                    ) : null}
                    {parameter.type !== undefined && parameter.description !== undefined
                      ? " · "
                      : null}
                    {parameter.description}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      ) : null}
    </li>
  );
});

/** Placeholder rows while the server starts, laid out like the list they stand in for. */
function ToolsSkeleton() {
  return (
    <SettingsGroup aria-hidden>
      <ul className="divide-y divide-border/50">
        {[0, 1, 2, 3].map((row) => (
          <li key={row} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
            <span className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-3 w-3/4" />
            </span>
            <Skeleton className="h-3 w-16" />
          </li>
        ))}
      </ul>
    </SettingsGroup>
  );
}
