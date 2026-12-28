import Constants from "expo-constants";
import { AuthOrchestrationReadScope } from "@t3tools/contracts/auth";
import { AuthSessionId, type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { getMessages, mSource, msg } from "gt-react-native";
import { AppState } from "react-native";

import type { SavedRemoteConnection } from "../../lib/connection";
import { runtime } from "../../lib/runtime";
import { appAtomRegistry } from "../../state/atom-registry";
import { authEnvironment } from "../../state/auth";
import { savedConnectionsByIdAtom } from "../../state/use-remote-environment-registry";
import { localNotificationsNative as native } from "./localNotificationsNative.fork";
import { requestAgentNotificationPermission } from "./notificationPermissions";

// Fork: agent notifications from the app's own background connection to each directly paired
// environment (LAN, Tailscale, own domain). No T3 Connect account, relay or Firebase involved.

// A session lives 30 days; renewing a week early survives a phone left alone for a while.
const RENEW_BEFORE_MS = 7 * 24 * 60 * 60 * 1000;

function appScheme(): string {
  const scheme = Constants.expoConfig?.scheme;
  return (Array.isArray(scheme) ? scheme[0] : scheme) ?? "t3code";
}

/** Copy for the native service, resolved in the language on screen when the service starts. */
async function nativeLabels(): Promise<Record<string, string>> {
  const m = await getMessages();
  return {
    waiting_for_approval: m(msg("Approval needed")),
    waiting_for_input: m(msg("Waiting for input")),
    completed: m(msg("Agent finished")),
    failed: m(msg("Agent failed")),
    channelAlerts: m(msg("Agent alerts")),
    channelService: m(msg("Background connection")),
    serviceTitle: m(msg("Watching your agents")),
    serviceConnected: m(msg("Connected")),
    // The native service fills in the placeholders.
    serviceWorking: m(msg`Agents working: ${{ count: "{count}" }}`),
    serviceConnecting: m(
      msg`Connecting (${{ connected: "{connected}" }} of ${{ total: "{total}" }})`,
    ),
    serviceNoEnvironments: m(msg("No environments to watch")),
    serviceStop: m(msg("Stop")),
  };
}

/** Relay routes would send everything through T3 Connect, which this mode exists to avoid. */
export function localNotificationConnections(
  connectionsById: Record<EnvironmentId, SavedRemoteConnection>,
): ReadonlyArray<SavedRemoteConnection> {
  return Object.values(connectionsById).filter((connection) => connection.relayManaged !== true);
}

const revokeSession = (environmentId: EnvironmentId, sessionId: string | null) =>
  sessionId === null
    ? Effect.void
    : authEnvironment.revokeClient
        .run(appAtomRegistry, {
          environmentId,
          input: { sessionId: AuthSessionId.make(sessionId) },
        })
        .pipe(Effect.ignore);

export class LocalNotificationSetupError extends Schema.TaggedError<LocalNotificationSetupError>()(
  "LocalNotificationSetupError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return mSource(msg("Could not set up background notifications for this environment."));
  }
}

/** Mints a read-only session on the environment for the native service alone. */
const registerEnvironment = Effect.fn("localNotifications.registerEnvironment")(function* (
  connection: SavedRemoteConnection,
) {
  const bridge = native;
  if (bridge === null) return;
  const m = yield* Effect.promise(() => getMessages());
  const pairing = yield* authEnvironment.createPairingCredential.run(appAtomRegistry, {
    environmentId: connection.environmentId,
    input: { label: m(msg("Android notifications")), scopes: [AuthOrchestrationReadScope] },
  });
  const result = yield* Effect.tryPromise({
    try: () =>
      bridge.addEnvironment(
        connection.environmentId,
        connection.environmentLabel,
        connection.httpBaseUrl,
        pairing.credential,
        m(msg("Android notifications")),
      ),
    catch: (cause) => new LocalNotificationSetupError({ cause }),
  });
  if (result.previousSessionId !== result.sessionId) {
    yield* revokeSession(connection.environmentId, result.previousSessionId);
  }
});

export interface LocalNotificationSyncResult {
  readonly failed: ReadonlyArray<string>;
}

/** Brings the service's environments in line with the paired ones and renews old sessions. */
export const syncLocalNotifications = Effect.fn("localNotifications.sync")(function* (
  connections: ReadonlyArray<SavedRemoteConnection>,
) {
  if (native === null) return { failed: [] } satisfies LocalNotificationSyncResult;
  const status = native.getStatus();
  const now = yield* Clock.currentTimeMillis;
  const failed: string[] = [];
  for (const connection of connections) {
    const current = status.environments.find((entry) => entry.id === connection.environmentId);
    const fresh =
      current !== undefined &&
      !current.unauthorized &&
      current.baseUrl === connection.httpBaseUrl.replace(/\/+$/, "") &&
      current.expiresAt - now > RENEW_BEFORE_MS;
    if (fresh) continue;
    const exit = yield* Effect.exit(registerEnvironment(connection));
    if (exit._tag === "Failure") failed.push(connection.environmentLabel);
  }
  const wanted = new Set<string>(connections.map((connection) => connection.environmentId));
  for (const entry of status.environments) {
    if (wanted.has(entry.id)) continue;
    native.removeEnvironment(entry.id);
    yield* revokeSession(entry.id as EnvironmentId, entry.sessionId);
  }
  if (native.getStatus().enabled) {
    const labels = yield* Effect.promise(nativeLabels);
    native.start(appScheme(), labels);
  }
  return { failed } satisfies LocalNotificationSyncResult;
});

export const enableLocalNotifications = Effect.fn("localNotifications.enable")(function* (
  connections: ReadonlyArray<SavedRemoteConnection>,
) {
  const permission = yield* requestAgentNotificationPermission;
  if (permission.type !== "granted" || native === null) {
    return { permission, failed: [] as ReadonlyArray<string> };
  }
  native.start(appScheme(), yield* Effect.promise(nativeLabels));
  const { failed } = yield* syncLocalNotifications(connections);
  return { permission, failed };
});

/** Stops the service and revokes the sessions it held, so nothing keeps reading from here. */
export const disableLocalNotifications = Effect.fn("localNotifications.disable")(function* () {
  if (native === null) return;
  native.stop();
  for (const entry of native.getStatus().environments) {
    native.removeEnvironment(entry.id);
    yield* revokeSession(entry.id as EnvironmentId, entry.sessionId);
  }
});

/** Renews sessions on launch and on each return to the app while the feature is on. */
export function installLocalNotificationsRefresh(): () => void {
  const bridge = native;
  if (bridge === null) return () => undefined;
  const refresh = () => {
    if (!bridge.getStatus().enabled) return;
    const connections = localNotificationConnections(appAtomRegistry.get(savedConnectionsByIdAtom));
    if (connections.length === 0) return;
    void runtime.runPromise(syncLocalNotifications(connections).pipe(Effect.ignore));
  };
  // Environments connect after launch; minting needs a live session on each.
  const timer = setTimeout(refresh, 10_000);
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") refresh();
  });
  return () => {
    clearTimeout(timer);
    subscription.remove();
  };
}
