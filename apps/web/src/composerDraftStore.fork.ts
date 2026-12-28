// fork: skills. A draft keeps the MCP servers and skills its thread will start with switched on
// or off (`toolOverrides`), until it moves to another project. composerDraftStore.ts calls these
// with one line per hook point.
import { ThreadToolOverrides } from "@t3tools/contracts/agentTools";
import * as Schema from "effect/Schema";

export { threadToolOverridesEqual } from "@t3tools/shared/agentTools";
export type { ThreadToolOverrides } from "@t3tools/contracts/agentTools";

/** The persisted draft's field. */
export const PersistedToolOverrides = Schema.optionalKey(ThreadToolOverrides);

const isThreadToolOverrides = Schema.is(ThreadToolOverrides);

/** `{ toolOverrides }` to spread into a draft, or nothing without overrides. */
export function withToolOverrides(toolOverrides: ThreadToolOverrides | undefined): {
  toolOverrides?: ThreadToolOverrides;
} {
  return toolOverrides ? { toolOverrides } : {};
}

/** Like `withToolOverrides`, for a stored draft whose shape is not yet checked. */
export function withPersistedToolOverrides(candidate: unknown): {
  toolOverrides?: ThreadToolOverrides;
} {
  return isThreadToolOverrides(candidate) ? { toolOverrides: candidate } : {};
}
