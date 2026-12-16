#!/usr/bin/env bash
# Run after merging upstream: fails when a fork hook point in an upstream file went missing
# (merge dropped it) or multiplied (merge duplicated it), or a fork-owned file is gone.
# A hook point is a line with a `// fork: <feature>` or `/* fork: <feature> */` comment.
set -euo pipefail
cd "$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"

FEATURES=("skills" "user folders" "android notifications" "scheduled catch-up")
marker_pattern() { printf '(//|/\\*) fork: %s' "$1"; }

# "<feature>|<upstream file>|<expected count of lines with the marker>"
EXPECTED=(
  "skills|apps/server/integration/wireTransferBenchmark.integration.test.ts|4"
  "skills|apps/server/src/auth/RpcAuthorization.ts|2"
  "skills|apps/server/src/binCli.ts|2"
  "skills|apps/server/src/binMain.ts|1"
  "skills|apps/server/src/device/DeviceService.test.ts|1"
  "skills|apps/server/src/mcp/McpHttpServer.ts|2"
  "skills|apps/server/src/observability/RpcInstrumentation.ts|2"
  "skills|apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.test.ts|2"
  "skills|apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts|1"
  "skills|apps/server/src/orchestration-v2/ThreadSettlementService.test.ts|1"
  "skills|apps/server/src/provider/AgentContextBudget.test.ts|4"
  "skills|apps/server/src/provider/ProviderRegistry.test.ts|1"
  "skills|apps/server/src/server.ts|2"
  "skills|apps/server/src/serverSettings.ts|4"
  "skills|apps/server/src/ws.test.ts|2"
  "skills|apps/server/src/ws.ts|3"
  "user folders|apps/web/src/components/Sidebar.tsx|10"
  "skills|apps/web/src/components/chat/CompactComposerControlsMenu.tsx|3"
  "skills|apps/web/src/components/chat/ComposerControlsBar.tsx|10"
  "skills|apps/web/src/components/chat/useComposerSend.ts|2"
  "skills|apps/web/src/components/chat/useMultipleModelSend.ts|4"
  "skills|apps/web/src/components/chat/useProviderWorkspaceSnapshotRefresh.ts|1"
  "skills|apps/web/src/components/settings/McpServerDialog.tsx|13"
  "skills|apps/web/src/components/settings/SettingsBreadcrumb.tsx|4"
  "skills|apps/web/src/components/settings/SettingsSidebarNav.tsx|2"
  "skills|apps/web/src/components/settings/settingsSearch.ts|6"
  "skills|apps/web/src/components/settings/ToolsSettingsPanel.tsx|6"
  "skills|apps/web/src/composerDraftStore.ts|11"
  "user folders|apps/web/src/uiStateStore.ts|1"
  "skills|packages/client-runtime/src/operations/commands.ts|2"
  "skills|packages/client-runtime/src/providerSkills.ts|1"
  "skills|packages/client-runtime/src/state/models.ts|2"
  "skills|packages/client-runtime/src/state/server.ts|2"
  "user folders|packages/client-runtime/src/state/sharedSettings.ts|1"
  "skills|packages/client-runtime/src/t3ToolSummary.ts|2"
  "skills|packages/contracts/src/agentTools.ts|1"
  "skills|packages/contracts/src/clientRpcPermissions.ts|2"
  "skills|packages/contracts/src/index.ts|1"
  "user folders|packages/contracts/src/index.ts|1"
  "skills|packages/contracts/src/orchestrationV2.ts|1"
  "skills|packages/contracts/src/rpc.ts|3"
  "user folders|packages/contracts/src/settings.ts|3"
  "skills|packages/shared/src/t3McpToolPresentation.ts|3"
  "android notifications|apps/server/src/relay/AgentAwarenessRelay.ts|1"
  "android notifications|apps/server/src/server.ts|2"
  "android notifications|apps/mobile/src/App.tsx|2"
  "android notifications|apps/mobile/src/features/agent-awareness/androidNotifications.ts|2"
  "android notifications|apps/mobile/src/features/settings/SettingsNotificationsRouteScreen.tsx|5"
  "android notifications|apps/mobile/src/features/settings/SettingsRouteScreen.tsx|2"
  "scheduled catch-up|packages/contracts/src/scheduledTask.ts|2"
  "scheduled catch-up|packages/contracts/src/environment.ts|1"
  "scheduled catch-up|packages/contracts/src/orchestratorMcp.ts|1"
  "scheduled catch-up|apps/server/src/environment/ServerEnvironment.ts|1"
  "scheduled catch-up|apps/server/src/scheduledTasks/Schedule.ts|1"
  "scheduled catch-up|apps/server/src/scheduledTasks/ScheduledTaskService.ts|2"
  "scheduled catch-up|apps/web/src/components/settings/scheduledTasksSettings.logic.ts|4"
  "scheduled catch-up|apps/web/src/components/settings/ScheduledTasksSettings.tsx|3"
  "scheduled catch-up|apps/mobile/src/features/settings/scheduledTaskDraft.ts|6"
  "scheduled catch-up|apps/mobile/src/features/settings/SettingsScheduledTasksRouteScreen.tsx|2"
)

# Files the fork owns outright; upstream does not have them.
FORK_FILES=(
  .agents/fork/sync-upstream.sh
  .agents/fork/regenerate-route-tree.mjs
  .agents/fork/regenerate-fork-i18n.mjs
  .github/workflows/fork-upstream-sync.yml
  .github/workflows/fork-release.yml
  apps/server/src/auth/RpcAuthorization.fork.test.ts
  apps/server/src/auth/RpcAuthorization.fork.ts
  apps/server/src/cli/skillsCli.ts
  apps/server/src/mcp/McpHttpServer.fork.ts
  apps/server/src/mcpServers/McpServerTools.test.ts
  apps/server/src/mcpServers/McpServerTools.ts
  apps/server/src/mcpServers/testFixtures/two-tool-mcp-server.mjs
  apps/server/src/mcp/toolkits/skills/handlers.test.ts
  apps/server/src/mcp/toolkits/skills/handlers.ts
  apps/server/src/mcp/toolkits/skills/tools.ts
  apps/server/src/observability/RpcInstrumentation.fork.ts
  apps/server/src/serverSettings.fork.ts
  apps/server/src/skills/SkillLibrary.test.ts
  apps/server/src/skills/SkillLibrary.ts
  apps/server/src/skills/SkillsCli.ts
  apps/server/src/ws.fork.ts
  apps/web/src/components/chat/composerControlsOwnership.fork.test.ts
  apps/web/src/components/chat/composerControlsOwnership.fork.ts
  apps/web/src/components/chat/ComposerToolsChip.tsx
  apps/web/src/components/chat/composerTools.logic.test.ts
  apps/web/src/components/chat/composerTools.logic.ts
  apps/web/src/components/chat/useComposerTools.ts
  apps/web/src/components/settings/AddSkillsDialog.tsx
  apps/web/src/components/settings/SettingsBreadcrumb.fork.tsx
  apps/web/src/components/settings/settingsSearch.fork.ts
  apps/web/src/components/settings/SkillAgents.tsx
  apps/web/src/components/settings/SkillDetail.tsx
  apps/web/src/components/settings/SkillEnvironments.tsx
  apps/web/src/components/settings/SkillFiles.tsx
  apps/web/src/components/settings/SkillList.tsx
  apps/web/src/components/settings/SkillsSettings.tsx
  apps/web/src/components/settings/skillsSettings.logic.fork.test.ts
  apps/web/src/components/settings/McpProjectServers.fork.tsx
  apps/web/src/components/settings/McpServerTools.fork.tsx
  apps/web/src/components/settings/mcpServerDialog.fork.ts
  apps/web/src/components/settings/mcpServers.logic.fork.ts
  apps/web/src/components/settings/mcpServers.logic.fork.test.ts
  apps/web/src/components/settings/skillsSettings.logic.fork.ts
  apps/web/src/components/settings/TruncatedText.tsx
  apps/web/src/components/settings/useEscapeToList.ts
  apps/web/src/components/sidebar/sidebarUserFoldersLegacy.ts
  apps/web/src/components/sidebar/SidebarUserFolders.logic.test.ts
  apps/web/src/components/sidebar/SidebarUserFolders.logic.ts
  apps/web/src/components/sidebar/SidebarUserFolders.tsx
  apps/web/src/components/sidebar/useSidebarUserFolders.ts
  apps/web/src/composerDraftStore.fork.test.ts
  apps/web/src/composerDraftStore.fork.ts
  apps/web/src/hooks/useAfterDelay.ts
  apps/web/src/routes/_chat.settings.skills.tsx
  packages/client-runtime/src/state/server.fork.ts
  packages/client-runtime/src/t3ToolSummary.fork.ts
  packages/contracts/src/mcpServerTools.ts
  packages/contracts/src/rpc.fork.ts
  packages/contracts/src/sidebarFolders.test.ts
  packages/contracts/src/sidebarFolders.ts
  packages/contracts/src/skills.ts
  packages/provider-core/src/server/AgentSkillFolders.ts
  packages/shared/src/agentToolsPatches.test.ts
  packages/shared/src/agentToolsPatches.ts
  packages/shared/src/serverSettings.sidebarFolders.test.ts
  packages/shared/src/t3McpToolPresentation.fork.ts
  .agents/fork/README.md
  .agents/fork/regenerate-fork-i18n.mjs
  .github/workflows/fork-android-apk.yml
  apps/server/src/relay/LocalAgentNotifications.fork.ts
  apps/server/src/relay/LocalAgentNotifications.fork.test.ts
  apps/mobile/src/features/agent-awareness/localNotifications.fork.ts
  apps/mobile/src/features/agent-awareness/localNotificationsNative.fork.ts
  apps/mobile/src/features/settings/LocalNotificationsSection.fork.tsx
  apps/mobile/modules/t3-local-notifications/expo-module.config.json
  apps/mobile/modules/t3-local-notifications/android/build.gradle
  apps/mobile/modules/t3-local-notifications/android/src/main/AndroidManifest.xml
  apps/mobile/modules/t3-local-notifications/android/src/main/res/drawable/local_agent_mark.xml
  apps/mobile/modules/t3-local-notifications/android/src/main/java/expo/modules/t3localnotifications/LocalAlerts.kt
  apps/mobile/modules/t3-local-notifications/android/src/main/java/expo/modules/t3localnotifications/LocalNotificationService.kt
  apps/mobile/modules/t3-local-notifications/android/src/main/java/expo/modules/t3localnotifications/LocalNotificationStore.kt
  apps/mobile/modules/t3-local-notifications/android/src/main/java/expo/modules/t3localnotifications/T3LocalNotificationsModule.kt
  apps/mobile/modules/t3-local-notifications/android/src/test/java/expo/modules/t3localnotifications/AlertPolicyTest.kt
  packages/contracts/src/scheduledTask.fork.ts
  apps/server/src/scheduledTasks/Schedule.fork.ts
  apps/server/src/scheduledTasks/ScheduledTaskService.fork.test.ts
  apps/web/src/components/settings/scheduledTaskMissedRun.fork.ts
  apps/web/src/components/settings/ScheduledTaskMissedRun.fork.tsx
  apps/mobile/src/features/settings/scheduledTaskMissedRun.fork.ts
  apps/mobile/src/features/settings/ScheduledTaskMissedRunRow.fork.tsx
)

status=0
for entry in "${EXPECTED[@]}"; do
  IFS="|" read -r feature file expected <<<"$entry"
  if [[ ! -f "$file" ]]; then
    echo "MISSING FILE  $file (expected $expected x 'fork: $feature')"
    status=1
    continue
  fi
  actual=$(grep -cE -- "$(marker_pattern "$feature")" "$file" || true)
  if [[ "$actual" != "$expected" ]]; then
    echo "MISMATCH      $file: 'fork: $feature' found $actual, expected $expected"
    status=1
  else
    echo "ok            $file ($feature: $actual)"
  fi
done

merging=false
git rev-parse -q --verify MERGE_HEAD >/dev/null && merging=true
for file in "${FORK_FILES[@]}"; do
  if [[ ! -f "$file" ]]; then
    echo "MISSING FILE  $file (fork-owned)"
    status=1
  elif $merging && git cat-file -e "MERGE_HEAD:$file" 2>/dev/null; then
    echo "COLLISION     $file is fork-owned but upstream now has a file at this path"
    status=1
  fi
done
echo "ok            ${#FORK_FILES[@]} fork-owned files present"

# Markers in upstream files this script does not know about mean the list above is stale.
known=$(printf '%s\n' "${EXPECTED[@]}" | cut -d"|" -f1,2 | sort -u)
owned=$(printf '%s\n' "${FORK_FILES[@]}")
for feature in "${FEATURES[@]}"; do
  while IFS= read -r file; do
    grep -qxF -- "$file" <<<"$owned" && continue
    if ! grep -qxF -- "$feature|$file" <<<"$known"; then
      echo "UNLISTED      $file has 'fork: $feature' markers; add it to EXPECTED"
      status=1
    fi
  done < <(git grep -lE -- "$(marker_pattern "$feature")" -- apps packages | sort -u)
done

if [[ $status -ne 0 ]]; then
  echo "Fork hook points need attention (see above)." >&2
fi
exit $status
