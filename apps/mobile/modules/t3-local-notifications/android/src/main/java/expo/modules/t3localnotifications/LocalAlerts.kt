package expo.modules.t3localnotifications

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import java.net.URLDecoder
import java.time.Instant
import org.json.JSONObject

/** One thread's activity as the environment's feed reports it. */
data class AgentState(
  val environmentId: String,
  val threadId: String,
  val phase: String?,
  val threadTitle: String,
  val projectTitle: String,
  val updatedAt: String,
  val deepLink: String?
) {
  val key get() = "$environmentId|$threadId"
  val alertId get() = "$key|$phase|$updatedAt"

  companion object {
    fun parse(environmentId: String, data: String): AgentState? {
      val event = runCatching { JSONObject(data) }.getOrNull() ?: return null
      val threadId = event.optString("threadId").takeIf { it.isNotEmpty() } ?: return null
      val state = event.optJSONObject("state")
        ?: return AgentState(environmentId, threadId, null, "", "", "", null)
      return AgentState(
        environmentId = environmentId,
        threadId = threadId,
        phase = state.optString("phase").takeIf { it.isNotEmpty() },
        threadTitle = state.optString("threadTitle"),
        projectTitle = state.optString("projectTitle"),
        updatedAt = state.optString("updatedAt"),
        deepLink = state.optString("deepLink").takeIf { it.isNotEmpty() }
      )
    }
  }
}

sealed interface AlertAction {
  data class Post(val state: AgentState) : AlertAction
  data class Cancel(val key: String) : AlertAction
  data object None : AlertAction
}

/** Decides what a state change shows; kept free of Android so it can be tested directly. */
class AlertPolicy(private val now: () -> Long = System::currentTimeMillis) {
  private val waitingAlerts = mutableSetOf<String>()
  private val phases = mutableMapOf<String, String>()

  val workingCount get() = phases.values.count { it == "running" || it == "starting" }

  @Synchronized
  fun decide(state: AgentState, onScreenPath: String?, markSeen: (String) -> Boolean): AlertAction {
    if (state.phase == null) phases.remove(state.key) else phases[state.key] = state.phase
    val waiting = state.phase == "waiting_for_approval" || state.phase == "waiting_for_input"
    val terminal = state.phase == "completed" || state.phase == "failed"
    if (!waiting && !terminal) {
      // Answered elsewhere: the question no longer needs the user.
      return if (waitingAlerts.remove(state.key)) AlertAction.Cancel(state.key) else AlertAction.None
    }
    if (!markSeen(state.alertId)) return AlertAction.None
    if (terminal && isOlderThan(state.updatedAt, MAX_TERMINAL_AGE_MS)) return AlertAction.None
    if (onScreenPath != null && samePath(onScreenPath, state.deepLink)) {
      return if (waitingAlerts.remove(state.key)) AlertAction.Cancel(state.key) else AlertAction.None
    }
    if (waiting) waitingAlerts.add(state.key) else waitingAlerts.remove(state.key)
    return AlertAction.Post(state)
  }

  @Synchronized
  fun forgetEnvironment(environmentId: String) {
    phases.keys.removeAll { it.startsWith("$environmentId|") }
  }

  // The server encodes ids in links (`mcp%3A…`); the app reports the decoded route.
  private fun samePath(onScreen: String, deepLink: String?): Boolean =
    deepLink != null && decode(onScreen) == decode(deepLink)

  private fun decode(path: String): String =
    runCatching { URLDecoder.decode(path.replace("+", "%2B"), "UTF-8") }.getOrDefault(path)

  private fun isOlderThan(isoTime: String, ageMs: Long): Boolean {
    val at = runCatching { Instant.parse(isoTime).toEpochMilli() }.getOrNull() ?: return false
    return now() - at > ageMs
  }

  companion object {
    // Catch-up after a long disconnect should not replay a day of finished runs.
    const val MAX_TERMINAL_AGE_MS = 30 * 60 * 1000L
  }
}

object LocalAlerts {
  const val ALERT_CHANNEL = "local-agent-alerts"
  const val SERVICE_CHANNEL = "local-agent-connection"
  private const val TAG_PREFIX = "t3-local-alert:"

  @Volatile var threadOnScreen: String? = null

  fun channels(context: Context, labels: Map<String, String>) {
    if (Build.VERSION.SDK_INT < 26) return
    context.getSystemService(NotificationManager::class.java).createNotificationChannels(
      listOf(
        NotificationChannel(
          ALERT_CHANNEL,
          labels["channelAlerts"] ?: "Agent alerts",
          NotificationManager.IMPORTANCE_HIGH
        ),
        NotificationChannel(
          SERVICE_CHANNEL,
          labels["channelService"] ?: "Background connection",
          NotificationManager.IMPORTANCE_MIN
        ).apply { setShowBadge(false) }
      )
    )
  }

  /** The thread on screen only counts while the app is in the foreground. */
  fun visibleThread(): String? {
    val resumed = ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
    return if (resumed) threadOnScreen else null
  }

  fun apply(context: Context, store: LocalNotificationStore, action: AlertAction) {
    val manager = NotificationManagerCompat.from(context)
    when (action) {
      is AlertAction.Cancel -> manager.cancel(TAG_PREFIX + action.key, 0)
      AlertAction.None -> Unit
      is AlertAction.Post -> {
        if (!manager.areNotificationsEnabled()) return
        val labels = store.labels
        val state = action.state
        val status = labels[state.phase] ?: state.phase.orEmpty()
        val body = if (state.projectTitle.isBlank()) status else "$status: ${state.projectTitle}"
        val notification = NotificationCompat.Builder(context, ALERT_CHANNEL)
          .setSmallIcon(R.drawable.local_agent_mark)
          .setContentTitle(state.threadTitle.take(120))
          .setContentText(body.take(240))
          .setPriority(NotificationCompat.PRIORITY_HIGH)
          .setCategory(NotificationCompat.CATEGORY_MESSAGE)
          .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
          .setAutoCancel(true)
          .setContentIntent(openIntent(context, store.scheme, state.deepLink, state.key.hashCode()))
          .build()
        runCatching { manager.notify(TAG_PREFIX + state.key, 0, notification) }
      }
    }
  }

  fun openIntent(context: Context, scheme: String, path: String?, requestCode: Int): PendingIntent? {
    val threadPath = path?.takeIf { it.startsWith("/threads/") && !it.contains('?') && !it.contains('#') }
    val intent = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    intent.setAction(Intent.ACTION_VIEW).setData(Uri.parse("$scheme:/${threadPath ?: "/"}"))
      .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }
}
