// fork: scheduled catch-up. Draft mapping for the fixed-time `missedRun` switch.
import type { ScheduledTaskSchedule } from "@t3tools/contracts/scheduledTask";

export interface MissedRunDraft {
  readonly runMissedOnce: boolean;
  /** The stored choice, so a save sends the field only when the switch changed. */
  readonly savedRunMissedOnce?: boolean | undefined;
}

export function missedRunDraft(schedule: ScheduledTaskSchedule): MissedRunDraft {
  const runMissedOnce = schedule.type === "fixed_time" && schedule.missedRun === "run_once";
  return {
    runMissedOnce,
    savedRunMissedOnce: schedule.type === "fixed_time" ? runMissedOnce : undefined,
  };
}

export function missedRunFromDraft(draft: MissedRunDraft) {
  return draft.runMissedOnce === draft.savedRunMissedOnce
    ? {}
    : { missedRun: draft.runMissedOnce ? ("run_once" as const) : ("skip" as const) };
}
