// fork: skills. What the fork adds to upstream's Settings → Tools: a project's own MCP servers
// and switches, the tools a server offers, T3's built-in server, and pasting a vendor's JSON.
import { mcpServerTransportSummary } from "@t3tools/contracts/agentTools";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ServerSettingsPatch } from "@t3tools/contracts/settings";
import { useAtomValue } from "@effect/atom-react";
import { mcpServerEnabledPatch, mcpServerProjectPatch } from "@t3tools/shared/agentToolsPatches";
import { T, useGT } from "gt-react";
import { EllipsisIcon, PlusIcon, WrenchIcon } from "lucide-react";

import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Switch } from "../ui/switch";
import { useMcpServerDialog } from "./McpServerDialog";
import { listMcpServerRows, type McpServerRow } from "./mcpServers.logic.fork";
import { useMcpServerToolsDialog } from "./McpServerTools.fork";
import { SettingsRow, SettingsSection } from "./settingsLayout";
import { useSettingsScope } from "./SettingsScopeContext";

const T3_SERVER_NAME = "t3-code";

function ShowToolsMenuItem({ onClick }: { readonly onClick: () => void }) {
  return (
    <MenuItem onClick={onClick}>
      <T context="opens the list of tools an MCP server offers">Show tools</T>
    </MenuItem>
  );
}

/** The row button on upstream's server list. */
export function ShowToolsButton({
  server,
  onClick,
}: {
  readonly server: string;
  readonly onClick: () => void;
}) {
  const gt = useGT();
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={gt`Show tools of ${{ server }}`}
      title={gt`Show tools of ${{ server }}`}
      onClick={onClick}
    >
      <WrenchIcon aria-hidden />
    </Button>
  );
}

/** Below upstream's lists: the selected project's servers, then T3's own server. */
export function McpServerForkSections({
  environmentId,
  canEdit,
}: {
  readonly environmentId: EnvironmentId;
  /** Changing servers needs providers:manage and settings:write. */
  readonly canEdit: boolean;
}) {
  const gt = useGT();
  const { scope } = useSettingsScope();
  const tools = useMcpServerToolsDialog(environmentId);
  const member =
    scope.kind === "project" || scope.kind === "checkout"
      ? scope.members.find((candidate) => candidate.environmentId === environmentId)
      : undefined;
  return (
    <>
      {member === undefined ? null : (
        <ProjectMcpServers
          environmentId={environmentId}
          projectId={member.id}
          cwd={member.workspaceRoot}
          canEdit={canEdit}
          onShowTools={tools.open}
        />
      )}
      <SettingsSection id="built-in-mcp-server" title={gt`Built into T3 Code`}>
        <SettingsRow
          title={<span className="font-mono">{T3_SERVER_NAME}</span>}
          description={
            <T>
              T3 Code's own tools: threads, tasks, the browser and devices. Every agent session gets
              this server.
            </T>
          }
          control={
            canEdit ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => tools.open(T3_SERVER_NAME, member?.workspaceRoot ?? null)}
              >
                <T context="opens the list of tools an MCP server offers">Show tools</T>
              </Button>
            ) : null
          }
        />
      </SettingsSection>
      {tools.dialog}
    </>
  );
}

function ProjectMcpServers({
  environmentId,
  projectId,
  cwd,
  canEdit,
  onShowTools,
}: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly cwd: string;
  readonly canEdit: boolean;
  readonly onShowTools: (name: string, cwd: string | null) => void;
}) {
  const gt = useGT();
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    label: "update project MCP servers",
  });
  const entries = settings?.projectSettingsOverrides[projectId]?.mcpServers;
  const rows = listMcpServerRows({ environment: settings?.mcpServers ?? {}, project: entries });
  const servers = useMcpServerDialog({ environmentId, projectId });
  const write = (patch: ServerSettingsPatch | null) => {
    if (patch !== null) void updateSettings({ environmentId, input: { patch } });
  };

  return (
    <>
      <SettingsSection
        id="project-mcp-servers"
        title={gt`Servers in this project`}
        description={
          <T>
            Turn the environment's servers off for this project, or add servers only its agents get.
          </T>
        }
        headerAction={
          canEdit ? (
            <Button size="sm" variant="outline" onClick={servers.add}>
              <PlusIcon aria-hidden />
              <T>Add server</T>
            </Button>
          ) : null
        }
      >
        {rows.length === 0 ? (
          <SettingsRow title={<T>No MCP servers</T>} />
        ) : (
          rows.map((row) => (
            <SettingsRow
              key={row.name}
              title={
                <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className={row.config.enabled ? undefined : "text-muted-foreground"}>
                    {row.name}
                  </span>
                  <OriginBadge row={row} />
                </span>
              }
              description={
                <span className="block truncate font-mono text-xs">
                  {mcpServerTransportSummary(row.config.transport)}
                </span>
              }
              control={
                <span className="flex items-center gap-2">
                  <Switch
                    aria-label={gt`${{ server: row.name }} in this project`}
                    checked={row.config.enabled}
                    disabled={!canEdit || settings === null}
                    onCheckedChange={(enabled) =>
                      settings !== null &&
                      write(
                        row.origin === "project"
                          ? mcpServerProjectPatch(settings, projectId, row.name, {
                              ...row.config,
                              enabled,
                            })
                          : mcpServerEnabledPatch(settings, projectId, row.name, enabled),
                      )
                    }
                  />
                  <Menu>
                    <MenuTrigger
                      render={
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          disabled={!canEdit}
                          aria-label={gt`More for ${{ server: row.name }}`}
                        />
                      }
                    >
                      <EllipsisIcon aria-hidden />
                    </MenuTrigger>
                    <MenuPopup align="end">
                      <ShowToolsMenuItem onClick={() => onShowTools(row.name, cwd)} />
                      {row.origin === "project" ? (
                        <MenuItem onClick={() => servers.edit(row.name, row.config, projectId)}>
                          <T>Edit</T>
                        </MenuItem>
                      ) : null}
                      {row.origin !== "environment" && settings !== null ? (
                        <MenuItem
                          variant={row.replacesEnvironment ? "default" : "destructive"}
                          onClick={() =>
                            write(mcpServerProjectPatch(settings, projectId, row.name, null))
                          }
                        >
                          {row.origin === "project" && !row.replacesEnvironment ? (
                            <T>Remove</T>
                          ) : (
                            <T context="drops this project's setting for an MCP server">
                              Use the environment's
                            </T>
                          )}
                        </MenuItem>
                      ) : null}
                    </MenuPopup>
                  </Menu>
                </span>
              }
            />
          ))
        )}
      </SettingsSection>
      {servers.dialog}
    </>
  );
}

function OriginBadge({ row }: { readonly row: McpServerRow }) {
  if (row.origin === "environment") return null;
  return (
    <Badge variant="info" size="sm">
      {row.origin === "project-switch" ? (
        row.config.enabled ? (
          <T>On for this project</T>
        ) : (
          <T>Off for this project</T>
        )
      ) : row.replacesEnvironment ? (
        <T context="a project's MCP server replaces the environment's server of the same name">
          Replaces environment's
        </T>
      ) : (
        <T context="an MCP server only this project's agents get">Project only</T>
      )}
    </Badge>
  );
}
