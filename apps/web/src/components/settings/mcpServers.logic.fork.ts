import type {
  McpServerConfig,
  McpServerProjectOverride,
  McpServerTransport,
  McpServerVariable,
} from "@t3tools/contracts/agentTools";

/** Where a server in a project's list comes from. */
export type McpServerOrigin =
  /** The environment's server, unchanged for the project. */
  | "environment"
  /** Added by the project, or replacing the environment's server of that name. */
  | "project"
  /** The environment's server, switched on or off for the project. */
  | "project-switch";

export interface McpServerRow {
  readonly name: string;
  readonly config: McpServerConfig;
  readonly origin: McpServerOrigin;
  /** The project replaces an environment server of the same name. */
  readonly replacesEnvironment: boolean;
}

/** The servers a project's agents get, from the environment's list and the project's entries. */
export function listMcpServerRows(input: {
  readonly environment: Readonly<Record<string, McpServerConfig>>;
  readonly project: Readonly<Record<string, McpServerProjectOverride>> | undefined;
}): ReadonlyArray<McpServerRow> {
  const rows = new Map<string, McpServerRow>();
  for (const [name, config] of Object.entries(input.environment)) {
    rows.set(name, { name, config, origin: "environment", replacesEnvironment: false });
  }
  for (const [name, entry] of Object.entries(input.project ?? {})) {
    const inherited = Object.hasOwn(input.environment, name) ? input.environment[name] : undefined;
    if (entry.transport !== undefined) {
      rows.set(name, {
        name,
        config: { enabled: entry.enabled, transport: entry.transport },
        origin: "project",
        replacesEnvironment: inherited !== undefined,
      });
    } else if (inherited !== undefined) {
      rows.set(name, {
        name,
        config: { ...inherited, enabled: entry.enabled },
        origin: "project-switch",
        replacesEnvironment: false,
      });
    }
  }
  return [...rows.values()].toSorted((left, right) => left.name.localeCompare(right.name));
}

// `${NAME}`, `${NAME:-default}` or `${env:NAME}`: the server fills these in from its environment.
const ENVIRONMENT_REFERENCE = /\$\{(?:env:)?[A-Za-z_][A-Za-z0-9_]*(?::-[^}]*)?\}/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isServer = (value: unknown): value is Record<string, unknown> =>
  isRecord(value) &&
  ("command" in value || "url" in value || "serverUrl" in value || "httpUrl" in value);

const strings = (value: unknown): ReadonlyArray<string> =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];

/** Values in `env` and `headers` hold keys, so they count as secret unless they name a variable. */
function variablesOf(value: unknown): McpServerVariable[] {
  if (!isRecord(value)) return [];
  return Object.entries(value).map(([name, entry]) => {
    const text = typeof entry === "string" ? entry : String(entry);
    return { name, value: text, sensitive: !ENVIRONMENT_REFERENCE.test(text) };
  });
}

/**
 * Read the JSON snippet MCP vendors publish (`{"mcpServers": {...}}`, a bare `{"name": {...}}`
 * map, or one server object). Null when the text isn't such a snippet.
 */
export function parseMcpServerJson(
  text: string,
): { readonly name: string; readonly transport: McpServerTransport } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  let record = parsed;
  for (const key of ["mcpServers", "servers", "mcp"]) {
    const nested = record[key];
    if (isRecord(nested)) {
      record = nested;
      break;
    }
  }
  const [name, server] = isServer(record)
    ? ["", record]
    : (Object.entries(record).find(([, value]) => isServer(value)) ?? ["", undefined]);
  if (!isServer(server)) return null;
  const url = server.url ?? server.serverUrl ?? server.httpUrl;
  if (typeof url === "string") {
    return {
      name: name.toLowerCase(),
      transport: { type: "http", url, headers: variablesOf(server.headers) },
    };
  }
  const [command = "", ...commandArgs] =
    typeof server.command === "string" ? [server.command] : strings(server.command);
  return {
    name: name.toLowerCase(),
    transport: {
      type: "stdio",
      command,
      args: [...commandArgs, ...strings(server.args)],
      env: variablesOf(server.env ?? server.environment),
    },
  };
}
