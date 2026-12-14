import { T, useGT, plural, part } from "gt-react";
import { BlocksIcon, RotateCcwIcon, SettingsIcon } from "lucide-react";
import { memo, type ReactNode } from "react";

import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemDetail,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ComposerControl, ComposerControlIcon } from "./ComposerControl";
import { useComposerMenuProps } from "./composerEventScope";
import type { ComposerToolRow } from "./composerTools.logic";
import { useComposerMenuState } from "./useComposerMenuState";
import type { ComposerTools } from "./useComposerTools";

export type { ComposerTools } from "./useComposerTools";
export { useComposerTools } from "./useComposerTools";

function ComposerToolSwitch({ tools, row }: { tools: ComposerTools; row: ComposerToolRow }) {
  return (
    <MenuCheckboxItem
      variant="switch"
      checked={row.on}
      disabled={tools.disabledReason !== null}
      onCheckedChange={(checked) => tools.onToggle(row, checked)}
    >
      <span className="block max-w-56 truncate">{row.name}</span>
      {row.overridden ? (
        <span className="block text-muted-foreground text-xs">
          <T>Changed for this thread</T>
        </span>
      ) : null}
    </MenuCheckboxItem>
  );
}

/** The thread's MCP servers and skills as switches, for the chip's menu or the overflow menu. */
function ComposerToolsSection({ tools }: { tools: ComposerTools }) {
  const gt = useGT();
  const composerFloatingLayerProps = useComposerMenuProps();
  const skillsOn = tools.skills.filter((row) => row.on).length;
  const skillRows = tools.skills.map((row) => (
    <ComposerToolSwitch key={row.name} tools={tools} row={row} />
  ));
  return (
    <>
      {tools.mcpServers.length > 0 ? (
        <MenuGroup>
          <MenuGroupLabel>
            <T>MCP servers</T>
          </MenuGroupLabel>
          {tools.mcpServers.map((row) => (
            <ComposerToolSwitch key={row.name} tools={tools} row={row} />
          ))}
        </MenuGroup>
      ) : null}
      {tools.skills.length === 0 ? null : tools.mcpServers.length === 0 ? (
        <MenuGroup>
          <MenuGroupLabel>
            <T>Skills</T>
          </MenuGroupLabel>
          {skillRows}
        </MenuGroup>
      ) : (
        // Skills can run to dozens, so they get their own scrolling list.
        <MenuSub>
          <MenuSubTrigger>
            <T>Skills</T>
            <MenuItemDetail>
              {gt`${{ on: skillsOn }} of ${{ total: tools.skills.length }} on`}
            </MenuItemDetail>
          </MenuSubTrigger>
          <MenuSubPopup {...composerFloatingLayerProps}>{skillRows}</MenuSubPopup>
        </MenuSub>
      )}
      {tools.disabledReason !== null ? (
        <p className="max-w-64 px-2 py-1 text-muted-foreground text-xs">{tools.disabledReason}</p>
      ) : null}
      <MenuSeparator />
      {tools.overriddenCount > 0 ? (
        <MenuItem disabled={tools.disabledReason !== null} onClick={tools.onReset}>
          <RotateCcwIcon aria-hidden />
          <T>Follow settings</T>
        </MenuItem>
      ) : null}
      <MenuItem onClick={tools.onOpenSettings}>
        <SettingsIcon aria-hidden />
        <T>Manage tools…</T>
      </MenuItem>
    </>
  );
}

/** The composer's Tools chip: an icon, labelled once the thread changes what settings give. */
const ComposerToolsChip = memo(function ComposerToolsChip(props: {
  tools: ComposerTools;
  size?: "sm" | "xs";
  hidden?: boolean;
}) {
  const gt = useGT();
  const size = props.size ?? "sm";
  const composerFloatingLayerProps = useComposerMenuProps();
  const [open, setOpen] = useComposerMenuState(props.hidden);
  const { tools } = props;
  const total = tools.mcpServers.length + tools.skills.length;
  const tooltip = gt`Tools: ${{ on: tools.onCount }} of ${{ total }} on for this thread`;
  return (
    <Menu open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <ComposerControl
                  size={size}
                  className="shrink-0 whitespace-nowrap"
                  aria-label={tooltip}
                />
              }
            />
          }
        >
          <ComposerControlIcon icon={BlocksIcon} size={size} />
          {tools.overriddenCount > 0 ? (
            <span data-composer-control-label className="max-w-32 truncate">
              {gt`${plural({ count: tools.overriddenCount }, { one: part`${{ count: tools.overriddenCount }} change`, other: part`${{ count: tools.overriddenCount }} changes` })}`}
            </span>
          ) : null}
        </TooltipTrigger>
        <TooltipPopup side="top">{tooltip}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="start" {...composerFloatingLayerProps}>
        <ComposerToolsSection tools={tools} />
      </MenuPopup>
    </Menu>
  );
});

/** The overflow menu's Tools section, after a separator when Permissions sit above it. */
export function ComposerToolsMenuSection(props: {
  tools: ComposerTools | null | undefined;
  afterPermissions: boolean;
}) {
  if (!props.tools) return null;
  return (
    <>
      {props.afterPermissions ? <MenuSeparator /> : null}
      <ComposerToolsSection tools={props.tools} />
    </>
  );
}

/** The composer footer's resting block for the Tools chip, while there is something to switch. */
export function toolsRestingBlockDefs(
  tools: ComposerTools | null,
  size: "sm" | "xs",
  hidden: boolean,
): { id: string; content: ReactNode }[] {
  return tools === null
    ? []
    : [{ id: "tools", content: <ComposerToolsChip tools={tools} size={size} hidden={hidden} /> }];
}
