// fork: scheduled catch-up. Switch under the fixed-time rows of the scheduled task form.
import { T, useGT } from "gt-react-native";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { ThemedSwitch } from "../../components/ui/ThemedSwitch";

export function ScheduledTaskMissedRunRow(props: {
  readonly value: boolean;
  readonly onValueChange: (value: boolean) => void;
}) {
  const gt = useGT();
  return (
    <View className="border-t border-border-subtle px-4 py-3">
      <View className="min-h-8 flex-row items-center gap-3">
        <Text textRole="body" className="min-w-0 flex-1 text-foreground">
          <T>Run once if missed</T>
        </Text>
        <ThemedSwitch
          accessibilityLabel={gt`Run once if missed`}
          value={props.value}
          onValueChange={props.onValueChange}
        />
      </View>
      <Text className="pt-1 text-sm text-foreground-muted">
        <T>
          If T3 Code was off or asleep at that time, run once when it is back instead of waiting for
          the next time.
        </T>
      </Text>
    </View>
  );
}
