import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

/** Fork: the native side of background notifications; kept light so hook points can import it. */
export interface NativeEnvironmentStatus {
  readonly id: string;
  readonly label: string;
  readonly baseUrl: string;
  readonly sessionId: string | null;
  readonly expiresAt: number;
  readonly unauthorized: boolean;
}

export interface LocalNotificationStatus {
  readonly enabled: boolean;
  readonly running: boolean;
  readonly ignoringBatteryOptimizations: boolean;
  readonly environments: ReadonlyArray<NativeEnvironmentStatus>;
}

export interface T3LocalNotificationsModule {
  start(scheme: string, labels: Record<string, string>): void;
  stop(): void;
  getStatus(): LocalNotificationStatus;
  addEnvironment(
    id: string,
    label: string,
    baseUrl: string,
    pairingCredential: string,
    clientLabel: string,
  ): Promise<{ readonly sessionId: string | null; readonly previousSessionId: string | null }>;
  removeEnvironment(id: string): string | null;
  setThreadOnScreen(path: string | null): void;
  requestIgnoreBatteryOptimizations(): boolean;
}

export const localNotificationsNative =
  Platform.OS === "android"
    ? requireOptionalNativeModule<T3LocalNotificationsModule>("T3LocalNotifications")
    : null;

export function supportsLocalNotifications(): boolean {
  return localNotificationsNative !== null;
}

export function readLocalNotificationStatus(): LocalNotificationStatus | null {
  return localNotificationsNative?.getStatus() ?? null;
}

export function setLocalThreadOnScreen(path: string | null): void {
  localNotificationsNative?.setThreadOnScreen(path);
}

export function requestIgnoreBatteryOptimizations(): boolean {
  return localNotificationsNative?.requestIgnoreBatteryOptimizations() ?? false;
}
