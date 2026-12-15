import { useFocusEffect } from "@react-navigation/native";
import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { AppState, Linking } from "react-native";

import * as Dialog from "../../components/ui/Dialog";
import { runtime } from "../../lib/runtime";
import { savedConnectionsByIdAtom } from "../../state/use-remote-environment-registry";
import {
  disableLocalNotifications,
  enableLocalNotifications,
  localNotificationConnections,
} from "../agent-awareness/localNotifications.fork";
import {
  readLocalNotificationStatus,
  requestIgnoreBatteryOptimizations,
  supportsLocalNotifications,
} from "../agent-awareness/localNotificationsNative.fork";
import { SettingsRow } from "./components/SettingsRow";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";

/** The settings list hides Notifications in builds without T3 Connect; this mode needs it there. */
export function localNotificationsSettingsRows(label: string) {
  return supportsLocalNotifications()
    ? [
        {
          id: "SettingsNotifications",
          icon: "bell.badge",
          label,
          target: "SettingsNotifications",
        } as const,
      ]
    : [];
}

/** Fork: notifications over the app's own connection, without T3 Connect or Firebase. */
export function LocalNotificationsSection() {
  if (!supportsLocalNotifications()) return null;
  return <LocalNotificationsSettings />;
}

function LocalNotificationsSettings() {
  const gt = useGT();
  const connectionsById = useAtomValue(savedConnectionsByIdAtom);
  const connections = localNotificationConnections(connectionsById);
  const [status, setStatus] = useState(readLocalNotificationStatus);
  const [busy, setBusy] = useState(false);
  // The ongoing notification's Stop action and the battery dialog change state outside the app.
  useFocusEffect(() => {
    setStatus(readLocalNotificationStatus());
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setStatus(readLocalNotificationStatus());
    });
    return () => subscription.remove();
  });
  if (status === null) return null;

  const unauthorized = status.environments.filter((entry) => entry.unauthorized);
  const subtitle = !status.enabled
    ? gt`Keeps a connection to your environments and notifies you without ${{ product: "T3 Connect" }}. Shows an ongoing notification.`
    : connections.length === 0
      ? gt`No directly paired environments. Environments reached through ${{ product: "T3 Connect" }} are skipped.`
      : unauthorized.length > 0
        ? gt`Sign-in expired for ${{ environments: unauthorized.map((entry) => entry.label).join(", ") }}. Open the app while connected to renew it.`
        : gt`Watching ${{ count: String(status.environments.length) }} of ${{ total: String(connections.length) }} environments.`;

  const toggle = async (enabled: boolean) => {
    if (busy) return;
    setBusy(true);
    if (!enabled) {
      await runtime.runPromise(disableLocalNotifications()).catch(() => undefined);
      setStatus(readLocalNotificationStatus());
      setBusy(false);
      return;
    }
    const result = await runtime
      .runPromiseExit(enableLocalNotifications(connections))
      .finally(() => setBusy(false));
    setStatus(readLocalNotificationStatus());
    if (result._tag === "Failure") {
      Dialog.alert(gt`Notifications unavailable`, gt`Could not start background notifications.`);
      return;
    }
    const { permission, failed } = result.value;
    if (permission.type === "denied") {
      Dialog.alert(
        gt`Notification permission needed`,
        gt`Enable notifications in system Settings to receive agent alerts.`,
        [
          { text: gt`Cancel`, style: "cancel" },
          { text: gt`Open Settings`, onPress: () => void Linking.openSettings() },
        ],
      );
      return;
    }
    if (failed.length > 0) {
      Dialog.alert(
        gt`Some environments were skipped`,
        gt`Could not set up notifications for ${{ environments: failed.join(", ") }}. Your session there may not be allowed to create pairing codes, or the environment is offline.`,
      );
    }
    if (!readLocalNotificationStatus()?.ignoringBatteryOptimizations) {
      Dialog.alert(
        gt`Allow background use`,
        gt`Android pauses network access for apps in battery optimization, so alerts arrive late while the phone rests. Allow ${{ product: "T3 Code" }} to run unrestricted.`,
        [
          { text: gt`Later`, style: "cancel" },
          { text: gt`Allow`, onPress: () => void requestIgnoreBatteryOptimizations() },
        ],
      );
    }
  };

  return (
    <SettingsSection title={gt`Without ${{ product: "T3 Connect" }}`}>
      <SettingsSwitchRow
        icon="bell.badge"
        label={gt`Background Notifications`}
        subtitle={subtitle}
        disabled={busy}
        value={status.enabled}
        onValueChange={(enabled) => void toggle(enabled)}
      />
      {status.enabled ? (
        <SettingsRow
          icon="bolt.horizontal.circle"
          label={gt`Battery Optimization`}
          value={
            status.ignoringBatteryOptimizations
              ? gt`Unrestricted`
              : gt`Restricted, alerts may be late`
          }
          valuePosition="below"
          onPress={
            status.ignoringBatteryOptimizations
              ? undefined
              : () => {
                  requestIgnoreBatteryOptimizations();
                }
          }
        />
      ) : null}
    </SettingsSection>
  );
}
