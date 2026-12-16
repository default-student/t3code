// fork: scheduled catch-up. Switch under the fixed-time row of the scheduled task editor.
import { T } from "gt-react";

import { Label } from "../ui/label";
import { Switch } from "../ui/switch";

export function ScheduledTaskMissedRunSwitch(props: {
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <Label htmlFor="scheduled-task-missed-run">
          <T>Run once if missed</T>
        </Label>
        <p id="scheduled-task-missed-run-description" className="text-sm text-muted-foreground">
          <T>
            If T3 Code was off or asleep at that time, run once when it is back instead of waiting
            for the next time.
          </T>
        </p>
      </div>
      <Switch
        id="scheduled-task-missed-run"
        aria-describedby="scheduled-task-missed-run-description"
        checked={props.checked}
        onCheckedChange={props.onCheckedChange}
      />
    </div>
  );
}
