# Fork: Skills, Benutzerordner, Android-Benachrichtigungen und verpasste Läufe

Dieser Fork von `pingdotgg/t3code` ergänzt vier Funktionen:

- **Skills** (`fork: skills`): eigene Seite Einstellungen > Skills listet Skills, installiert,
  aktualisiert und entfernt sie (`skills`-CLI), bietet T3-MCP-Tools `t3_skills_*` und erlaubt pro
  Thread Schalter für Skills und MCP-Server (`toolOverrides`) über den Tools-Chip im Composer.
  MCP-Server verwaltet seit v0.1.16 die Upstream-Seite Einstellungen > Tools. Der Fork ergänzt sie
  (`McpProjectServers.fork.tsx`, `McpServerTools.fork.tsx`, `mcpServerDialog.fork.ts`): Server
  pro Projekt anlegen, ersetzen und abschalten, Tool-Liste je Server über den Dienst
  `McpServerTools`, Zeile für den eingebauten Server `t3-code` und JSON-Einfügen im Dialog.
- **Benutzerordner in der Sidebar** (`fork: user folders`): verschachtelbare Ordner über den
  Projektordnern der Boring-Sidebar, gespeichert in der Servereinstellung `sidebarUserFolders`.
- **Android-Benachrichtigungen ohne Firebase** (`fork: android notifications`): Einstellungen >
  Benachrichtigungen > „Ohne T3 Connect“. Ein Foreground Service im Expo-Modul
  `apps/mobile/modules/t3-local-notifications` hält pro direkt gekoppelter Umgebung (LAN,
  Tailscale, eigene Adresse, keine Relay-Routen) einen SSE-Strom auf
  `/api/fork/agent-notifications` offen und zeigt daraus Meldungen (Freigabe, Frage, fertig,
  fehlgeschlagen). Die Zustände berechnet der Server mit denselben Funktionen wie das Relay
  (`LocalAgentNotifications.fork.ts`). Die App stellt pro Umgebung einen Pairing-Code aus, den
  der native Dienst gegen eine eigene Sitzung nur mit `orchestration:read` tauscht (30 Tage,
  sichtbar und widerrufbar unter Sharing & access, wird beim App-Start erneuert). Ausschalten
  oder „Beenden“ in der dauerhaften Benachrichtigung stoppt den Dienst, Ausschalten widerruft
  die Sitzungen. Der Firebase-Weg von Upstream bleibt unverändert und wird nur nicht genutzt,
  der Fork-APK hat keine `google-services.json`.
- **Verpasste Läufe nachholen** (`fork: scheduled catch-up`): Schalter „Run once if missed“ bei
  Scheduled Tasks mit fester Uhrzeit (Web und `apps/mobile`, nicht `apps/mobile-nitro`). Feld
  `missedRun: "skip" | "run_once"` im `fixed_time`-Schedule, auch über das MCP-Tool
  `schedule_task`. Mit `run_once` läuft ein Slot, den der Server verpasst hat (Laptop schlief,
  Server aus), einmal nach dem Start oder Aufwachen statt nach 10 Minuten verworfen zu werden;
  mehrere verpasste Slots ergeben einen Lauf. Weglassen beim Speichern behält den gespeicherten
  Wert. `once` und `interval` holen ohnehin nach. Gespeichert in `schedule_json`, also ohne
  Migration: eine Fork-Migration würde mit der nächsten nummerierten Upstream-Migration
  kollidieren. Spiegelt den offenen Upstream-PR pingdotgg/t3code#25930 (gleiche Feldnamen,
  Capability `missedRunSchedules` und Texte). Wird er übernommen, die Fork-Version entfernen und
  die Upstream-Seite nehmen; gespeicherte Tasks und Übersetzungen passen dann weiter.

## Aufbau

Fork-Code liegt in eigenen Dateien. Upstream-Dateien enthalten nur kurze Einhängepunkte, jeweils mit
`// fork: <feature>` (etwa `// fork: skills`, in JSX `{/* fork: ... */}`) markiert. Sie sitzen an
stabilen Stellen: eine Importzeile, ein Spread in einer Liste oder einem Objekt, ein Feld.

Eigene Dateien: alle `*.fork.ts(x)` und `*.fork.test.ts` sowie die in `check-fork-markers.sh`
unter `FORK_FILES` gelisteten Dateien (Skills-Dienste, Settings-Seiten, Sidebar-Ordner, Verträge).

### Einhängepunkte (Upstream-Datei: Fork-Datei)

| Upstream-Datei                                                                                                                                        | Einhängepunkt                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `packages/contracts/src/rpc.ts`, `clientRpcPermissions.ts`                                                                                            | Spread von `rpc.fork.ts` (Methoden, RPCs, Scopes)                                                     |
| `packages/contracts/src/index.ts`                                                                                                                     | Re-Exporte `skills.ts`, `mcpServerTools.ts`, `sidebarFolders.ts`                                      |
| `packages/contracts/src/settings.ts`                                                                                                                  | Feld `sidebarUserFolders` (Settings und Patch)                                                        |
| `packages/contracts/src/orchestrationV2.ts`                                                                                                           | Feld `toolOverrides` im Thread-Launch                                                                 |
| `packages/contracts/src/agentTools.ts`                                                                                                                | `T3_MCP_SERVER_NAME` exportiert                                                                       |
| `packages/shared/src/t3McpToolPresentation.ts`                                                                                                        | Spread von `t3McpToolPresentation.fork.ts`                                                            |
| `packages/client-runtime/src/t3ToolSummary.ts`                                                                                                        | eine Weiche zu `t3ToolSummary.fork.ts`                                                                |
| `packages/client-runtime/src/state/server.ts`                                                                                                         | Spread von `state/server.fork.ts` (Atome)                                                             |
| `packages/client-runtime/src/state/models.ts`, `operations/commands.ts`                                                                               | `toolOverrides` durchreichen                                                                          |
| `packages/client-runtime/src/state/sharedSettings.ts`                                                                                                 | Schlüssel `sidebarUserFolders`                                                                        |
| `packages/client-runtime/src/providerSkills.ts`                                                                                                       | Typ exportiert                                                                                        |
| `apps/server/src/ws.ts`                                                                                                                               | Handler und Launch-Felder aus `ws.fork.ts`                                                            |
| `apps/server/src/serverSettings.ts`                                                                                                                   | `updateSkills` aus `serverSettings.fork.ts`                                                           |
| `apps/server/src/auth/RpcAuthorization.ts`                                                                                                            | Spread von `RpcAuthorization.fork.ts`                                                                 |
| `apps/server/src/observability/RpcInstrumentation.ts`                                                                                                 | Spread von `RpcInstrumentation.fork.ts`                                                               |
| `apps/server/src/mcp/McpHttpServer.ts`                                                                                                                | Toolkit aus `McpHttpServer.fork.ts`                                                                   |
| `apps/server/src/server.ts`                                                                                                                           | Layer `SkillLibrary`, `McpServerTools`                                                                |
| `apps/server/src/binCli.ts`, `binMain.ts`                                                                                                             | Befehl `skills-cli`                                                                                   |
| `apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts`                                                                                        | `t3_skills_read` als Nur-Lese-Tool                                                                    |
| Server-Tests (`ws`, `wireTransferBenchmark`, `AgentContextBudget`, `ClaudeAdapterV2`, `DeviceService`, `ThreadSettlementService`, `ProviderRegistry`) | Mocks für die neuen Dienste; ein Fork-Testfall in `AgentContextBudget.test.ts` (braucht dessen Layer) |
| `apps/web/src/components/chat/ComposerControlsBar.tsx`                                                                                                | Tools-Chip über `composerControlsOwnership.fork.ts` und `ComposerToolsChip.tsx`                       |
| `apps/web/src/components/chat/CompactComposerControlsMenu.tsx`                                                                                        | `ComposerToolsMenuSection`                                                                            |
| `apps/web/src/components/chat/useComposerSend.ts`, `useMultipleModelSend.ts`                                                                          | `toolOverrides` beim Start                                                                            |
| `apps/web/src/components/chat/useProviderWorkspaceSnapshotRefresh.ts`                                                                                 | Atom exportiert                                                                                       |
| `apps/web/src/composerDraftStore.ts`                                                                                                                  | `toolOverrides` über `composerDraftStore.fork.ts`                                                     |
| `apps/web/src/components/settings/settingsSearch.ts`                                                                                                  | Pfad `/settings/skills`, Spread von `settingsSearch.fork.ts`                                          |
| `apps/web/src/components/settings/SettingsBreadcrumb.tsx`                                                                                             | `SettingsBreadcrumb.fork.tsx`                                                                         |
| `apps/web/src/components/settings/SettingsSidebarNav.tsx`                                                                                             | Icon für `/settings/skills`                                                                           |
| `apps/web/src/components/settings/McpServerDialog.tsx`                                                                                                | `projectId` speichert pro Projekt, JSON-Einfügen im Namensfeld                                        |
| `apps/web/src/components/settings/ToolsSettingsPanel.tsx`                                                                                             | Fork-Abschnitte unter den Listen, Menüpunkt und Dialog „Show tools“                                   |
| `apps/web/src/components/Sidebar.tsx`                                                                                                                 | Benutzerordner über `sidebar/SidebarUserFolders.tsx`                                                  |
| `apps/web/src/uiStateStore.ts`                                                                                                                        | Import der Altdaten-Migration                                                                         |
| `apps/server/src/relay/AgentAwarenessRelay.ts`                                                                                                        | Re-Export der Zustandsfunktionen für `LocalAgentNotifications.fork.ts`                                |
| `apps/server/src/server.ts`                                                                                                                           | Route `LocalAgentNotifications.layer`                                                                 |
| `apps/mobile/src/App.tsx`                                                                                                                             | `installLocalNotificationsRefresh` (Sitzungen erneuern)                                               |
| `apps/mobile/src/features/agent-awareness/androidNotifications.ts`                                                                                    | sichtbarer Thread an den nativen Dienst                                                               |
| `apps/mobile/src/features/settings/SettingsNotificationsRouteScreen.tsx`                                                                              | `LocalNotificationsSection.fork.tsx` in beiden Varianten, T3-Connect-Hinweis aus                      |
| `apps/mobile/src/features/settings/SettingsRouteScreen.tsx`                                                                                           | Eintrag „Notifications“ auch in Builds ohne T3 Connect                                                |
| `packages/contracts/src/scheduledTask.ts`, `environment.ts`, `orchestratorMcp.ts`                                                                     | Feld `missedRun` aus `scheduledTask.fork.ts`, Capability, Trigger-Beschreibung                        |
| `apps/server/src/scheduledTasks/Schedule.ts`, `ScheduledTaskService.ts`, `environment/ServerEnvironment.ts`                                           | `run_once` gilt nie als verpasst, `keepMissedRun` aus `Schedule.fork.ts`, Capability                  |
| `apps/web/src/components/settings/scheduledTasksSettings.logic.ts`, `ScheduledTasksSettings.tsx`                                                      | Draft-Felder aus `scheduledTaskMissedRun.fork.ts`, Schalter `ScheduledTaskMissedRun.fork.tsx`         |
| `apps/mobile/src/features/settings/scheduledTaskDraft.ts`, `SettingsScheduledTasksRouteScreen.tsx`                                                    | Draft-Felder aus `scheduledTaskMissedRun.fork.ts`, Zeile `ScheduledTaskMissedRunRow.fork.tsx`         |

Ohne Marker (Daten, Abhängigkeiten, Doku): `apps/server/package.json` (`@modelcontextprotocol/sdk`,
`skills`), `pnpm-workspace.yaml` (Katalog), `packages/{shared,provider-core}/package.json`
(Exporte), `apps/server/src/provider/agentContextBudget.json` (Budget),
`docs/user/{README,tools,thread-sidebar,project-settings}.md`, die i18n-Kataloge und die generierten Dateien.

## Generierte Dateien

- `apps/web/src/routeTree.gen.ts`: Upstream-Version nehmen, dann
  `node .agents/fork/regenerate-route-tree.mjs`. Das nimmt `routes/_chat.settings.skills.tsx`
  wieder auf, ohne Build.
- `pnpm-lock.yaml`: Upstream-Version nehmen (`git checkout --theirs pnpm-lock.yaml`), dann `vp i`.
- i18n-Kataloge (`apps/{web,mobile}/src/i18n/translations/*.json`): Upstream-Version nehmen, dann
  `node .agents/fork/regenerate-fork-i18n.mjs`. Das Skript setzt die Fork-Schlüssel aus
  `.agents/fork/i18n/<app>/<locale>.json` oben auf den Upstream-Katalog und ist idempotent.
  `--check` prüft nur. Neue Fork-Texte: `vp run i18n:generate` in `apps/web`, übersetzen, dann
  `node .agents/fork/regenerate-fork-i18n.mjs save` speichert sie im Fork-Speicher.
- Ändert Upstream die Berechnung der Schlüssel (v0.1.16: GT v12), passen die gespeicherten
  Fork-Schlüssel nicht mehr. Dann nach `vp run i18n:generate`
  `node .agents/fork/rekey-fork-i18n.cjs <web|mobile>` und danach `save`.

## Automatik auf GitHub

- Im Fork gibt es nur noch drei Workflows: `fork-upstream-sync.yml`, `fork-release.yml` und
  `fork-android-apk.yml`. Alle Upstream-Workflows sind gelöscht. Der Fork besitzt
  `.github/workflows/`: `sync-upstream.sh` setzt den Ordner bei jedem Merge auf den Stand vor dem
  Merge zurück (neue oder geänderte Upstream-Workflows fallen weg, Konflikte dort lösen sich so
  von selbst). Die Upstream-Tests `scripts/notify-discord-release.test.ts` und
  `scripts/build-desktop-artifact.test.ts` lesen gelöschte Workflows und schlagen im Fork fehl;
  der Sync führt sie nicht aus.
- `.github/workflows/fork-upstream-sync.yml` läuft alle zwei Tage um 06:29 UTC (ungerade Tage,
  gestaffelt mit den anderen Forks). Vor Checkout und Setup prüft es per API, ob `fork/main` das
  neueste stabile Upstream-Release schon enthält. Gibt es ein neues, führt es
  `.agents/fork/sync-upstream.sh <tag>` aus:
  - Merge-Commit, generierte Dateien (Lockfile, `routeTree.gen.ts`, i18n-Kataloge) und
    `agentContextBudget.json` werden automatisch aufgelöst.
  - Andere Konflikte: Draft-PR „Upstream <tag> übernehmen (Merge-Konflikte)“ aus dem Branch
    `sync/<tag>` (zeigt auf den Upstream-Tag), der Lauf schlägt einmal mit `::error::` fehl.
    Issues sind im Fork abgeschaltet, deshalb ein PR. Er schließt sich, sobald der gelöste Merge
    auf `fork/main` liegt. Nicht über GitHub mergen.
  - Konfliktfrei, aber Typecheck oder Tests rot: Pull Request aus `sync/<tag>`, Lauf schlägt fehl.
  - Alles grün: Push auf `fork/main` und Start von `fork-release.yml`.
  - Existiert `sync/<tag>` schon, gilt der Tag als bekannt: spätere Läufe überspringen ihn mit
    `::warning::` und enden erfolgreich. Zum erneuten Versuch den Branch löschen.
  - Ohne neues Upstream-Release startet ein geplanter Lauf `fork-release.yml` nur, wenn
    `fork/main` seit dem Commit des letzten Releases Code-Änderungen hat. Änderungen nur unter
    `.github/`, `docs/` oder an `*.md` lösen keinen Build aus.
- `.github/workflows/fork-release.yml` baut die Linux-AppImage als Version `<upstream>-fork.<n>`
  und veröffentlicht sie als Release dieses Repos. Der Updater der App liest dieses Repo.
  Parallel dazu baut `fork-android-apk.yml` ein signiertes APK (arm64, Paket `com.t3tools.t3code`,
  ohne Firebase, ohne OTA-Updates), das ein letzter Job an dasselbe Release hängt. Gradle- und
  ccache-Cache beschleunigen spätere Läufe; im öffentlichen Repo kosten Minuten und Cache nichts.
  Einzeln startbar mit `gh workflow run fork-android-apk.yml -f tag=<tag>`. Braucht die Secrets
  `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
  `ANDROID_KEY_PASSWORD`; immer derselbe Keystore, sonst lässt sich das APK nicht über das
  vorige installieren.
- Das Secret `FORK_SYNC_TOKEN` (Fine-grained Token, nur dieses Repo, Contents und Workflows
  schreiben) ist nötig, weil `GITHUB_TOKEN` keine Upstream-Commits pushen darf, die Workflows
  ändern. Der Merge-Commit selbst ändert keine Workflows, die Upstream-Historie aber schon.

## Upstream übernehmen

1. `git fetch upstream --tags`
2. Upstream-Tag per Merge-Commit übernehmen, nie squashen oder rebasen:
   `git merge --no-ff <tag>`. So bleibt die Merge-Basis für spätere Merges erhalten.
3. Konflikte lösen:
   - `.github/workflows/` immer auf den Fork-Stand: `git rm -r -q -f .github/workflows &&
     git checkout HEAD -- .github/workflows` (macht `sync-upstream.sh` selbst).
   - Generierte Dateien und Kataloge wie oben: Upstream-Version nehmen und neu erzeugen.
   - In Upstream-Dateien die Upstream-Seite übernehmen und die markierten Fork-Zeilen wieder
     einsetzen.
4. `node .agents/fork/regenerate-fork-i18n.mjs` (findet `MERGE_HEAD` während des Merges selbst).
5. `.agents/fork/check-fork-markers.sh`: prüft Anzahl der Marker je Upstream-Datei, ob alle
   Fork-Dateien vorhanden sind und ob Upstream eine gleichnamige Datei eingeführt hat.
6. `vp run check` im Repo-Wurzelverzeichnis (Format, Lint und Typen).
7. Tests: `vp test run` in `apps/web`, `packages/contracts`, `packages/shared`,
   `packages/client-runtime`; im Server `vp test run src/skills src/mcpServers src/mcp
   src/serverSettings.test.ts src/auth src/ws.test.ts src/provider src/relay`.
8. `node scripts/i18n-check.ts`, dann den Merge committen.

Erfahrungen aus v0.1.16:

- Upstream kann ein Fork-Feature selbst bauen (dort: MCP-Server in Settings > Tools). Dann die
  Upstream-Version nehmen und nur das Fehlende als Fork-Ergänzung behalten, nicht beide pflegen.
- Bei API-Brüchen in Upstream-Bibliotheken (GT v12, neue Lint-Regeln) zeigt `vp run check`
  alle Stellen auf einmal. Zuerst die Fork-Dateien migrieren, dann neu prüfen.

Kommt ein neuer Einhängepunkt hinzu: Marker setzen und `EXPECTED` in `check-fork-markers.sh`
anpassen. Neue Fork-Dateien in `FORK_FILES` eintragen.
