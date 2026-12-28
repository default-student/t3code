import type { AgentToolsList, ThreadToolOverrides } from "@t3tools/contracts/agentTools";

export type ComposerToolKind = keyof ThreadToolOverrides;

export interface ComposerToolRow {
  readonly kind: ComposerToolKind;
  readonly name: string;
  /** On for this thread: its own switch, else settings. */
  readonly on: boolean;
  readonly settingsEnabled: boolean;
  /** The thread's switch differs from what settings give. */
  readonly overridden: boolean;
}

export interface ComposerToolRows {
  readonly mcpServers: ReadonlyArray<ComposerToolRow>;
  readonly skills: ReadonlyArray<ComposerToolRow>;
  readonly onCount: number;
  readonly overriddenCount: number;
}

function threadSwitch(
  overrides: ThreadToolOverrides | undefined,
  kind: ComposerToolKind,
  name: string,
): boolean | undefined {
  const switches = overrides?.[kind];
  if (switches === undefined) return undefined;
  if (Object.hasOwn(switches, name)) return switches[name];
  if (kind !== "skills") return undefined;
  const lowered = name.toLowerCase();
  return Object.entries(switches).find(([key]) => key.toLowerCase() === lowered)?.[1];
}

/**
 * The menu's rows, read from the thread's live overrides rather than the
 * list's `enabled`, which only reflects them as of its last fetch.
 */
export function deriveComposerToolRows(
  list: AgentToolsList,
  overrides: ThreadToolOverrides | undefined,
): ComposerToolRows {
  const toRow = (
    kind: ComposerToolKind,
    tool: { readonly name: string; readonly settingsEnabled: boolean },
  ): ComposerToolRow => {
    const on = threadSwitch(overrides, kind, tool.name) ?? tool.settingsEnabled;
    return {
      kind,
      name: tool.name,
      on,
      settingsEnabled: tool.settingsEnabled,
      overridden: on !== tool.settingsEnabled,
    };
  };
  const byName = (left: ComposerToolRow, right: ComposerToolRow) =>
    left.name.localeCompare(right.name);
  const mcpServers = list.mcpServers.map((server) => toRow("mcpServers", server)).toSorted(byName);
  const skills = list.skills.map((skill) => toRow("skills", skill)).toSorted(byName);
  const rows = [...mcpServers, ...skills];
  return {
    mcpServers,
    skills,
    onCount: rows.filter((row) => row.on).length,
    overriddenCount: rows.filter((row) => row.overridden).length,
  };
}

export function nextComposerToolOverrides(
  overrides: ThreadToolOverrides | undefined,
  row: Pick<ComposerToolRow, "kind" | "name" | "settingsEnabled">,
  on: boolean,
): ThreadToolOverrides {
  return withThreadToolOverride(overrides, row.kind, row.name, on, row.settingsEnabled);
}

/**
 * A thread's overrides with one switch set. A switch that matches what
 * settings give is dropped, so the thread follows settings again.
 */
function withThreadToolOverride(
  overrides: ThreadToolOverrides | undefined,
  kind: ComposerToolKind,
  name: string,
  on: boolean,
  settingsEnabled: boolean,
): ThreadToolOverrides {
  // Skill names match ignoring case, so a reset clears every spelling of one.
  const same = (key: string) =>
    kind === "skills" ? key.toLowerCase() === name.toLowerCase() : key === name;
  const rest = Object.fromEntries(
    Object.entries(overrides?.[kind] ?? {}).filter(([key]) => !same(key)),
  );
  const switches = on === settingsEnabled ? rest : { ...rest, [name]: on };
  const { [kind]: _kind, ...others } = overrides ?? {};
  return Object.keys(switches).length === 0 ? others : { ...others, [kind]: switches };
}
