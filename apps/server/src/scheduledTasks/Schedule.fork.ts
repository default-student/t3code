// fork: scheduled catch-up
import type {
  ScheduledTaskSchedule,
  ScheduledTaskUpsertSchedule,
} from "@t3tools/contracts/scheduledTask";

type FixedTimeOrInterval = Exclude<
  ScheduledTaskUpsertSchedule,
  { readonly type: "webhook" | "once" }
>;

/** Omitted keeps the stored choice, so clients and MCP updates that leave it out do not clear it. */
export function keepMissedRun(
  next: FixedTimeOrInterval,
  existing: ScheduledTaskSchedule | undefined,
): FixedTimeOrInterval {
  return next.type === "fixed_time" &&
    next.missedRun === undefined &&
    existing?.type === "fixed_time" &&
    existing.missedRun !== undefined
    ? { ...next, missedRun: existing.missedRun }
    : next;
}
