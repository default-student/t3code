// fork: scheduled catch-up. Mirrors upstream PR pingdotgg/t3code#25930 (open) so stored tasks and
// translations carry over if it merges. Lives in the fixed-time schedule (`schedule_json`), so it
// needs no migration that could collide with upstream's numbered ones.
import * as Schema from "effect/Schema";

export const ScheduledTaskMissedRunFields = {
  missedRun: Schema.optional(
    Schema.Literals(["skip", "run_once"]).annotate({
      description:
        "If the environment was off or asleep at the time. 'skip' (default) waits for the next time; 'run_once' runs once when it is back. Omitted: keep stored.",
    }),
  ),
};
