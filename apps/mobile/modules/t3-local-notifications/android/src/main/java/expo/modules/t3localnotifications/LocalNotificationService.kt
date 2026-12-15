package expo.modules.t3localnotifications

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.io.IOException
import java.util.concurrent.TimeUnit
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Keeps one server-sent-events stream open per environment and turns its activity states into
 * notifications. The ongoing notification is required for a foreground service; its action stops
 * the service and turns the feature off, which the app's settings show.
 */
class LocalNotificationService : Service() {
  private lateinit var store: LocalNotificationStore
  private val policy = AlertPolicy()
  private val connections = mutableMapOf<String, EnvironmentConnection>()
  private var networkCallback: ConnectivityManager.NetworkCallback? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    store = LocalNotificationStore(this)
    running = true
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      store.enabled = false
      stopSelf()
      return START_NOT_STICKY
    }
    if (!store.enabled) {
      stopSelf()
      return START_NOT_STICKY
    }
    LocalAlerts.channels(this, store.labels)
    val type = if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0
    ServiceCompat.startForeground(this, ONGOING_ID, ongoingNotification(), type)
    syncConnections()
    watchNetwork()
    return START_STICKY
  }

  override fun onDestroy() {
    running = false
    networkCallback?.let {
      runCatching { getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(it) }
    }
    networkCallback = null
    synchronized(connections) {
      connections.values.forEach { it.close() }
      connections.clear()
    }
    super.onDestroy()
  }

  private fun syncConnections() {
    val wanted = store.environments().filter { !it.unauthorized }.associateBy { it.id }
    synchronized(connections) {
      connections.keys.filter { id -> wanted[id]?.token != connections[id]?.environment?.token }
        .forEach { id ->
          connections.remove(id)?.close()
          policy.forgetEnvironment(id)
        }
      wanted.values.filter { it.id !in connections }.forEach { environment ->
        connections[environment.id] = EnvironmentConnection(environment).also { it.start() }
      }
    }
    refreshOngoing()
  }

  private fun watchNetwork() {
    if (networkCallback != null) return
    val callback = object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) {
        synchronized(connections) { connections.values.forEach { it.retryNow() } }
      }
    }
    runCatching {
      getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(callback)
      networkCallback = callback
    }
  }

  private fun onEvent(environment: LocalEnvironment, data: String) {
    val state = AgentState.parse(environment.id, data) ?: return
    val action = policy.decide(state, LocalAlerts.visibleThread(), store::markAlertSeen)
    LocalAlerts.apply(this, store, action)
    refreshOngoing()
  }

  private fun refreshOngoing() {
    if (!running) return
    runCatching { NotificationManagerCompat.from(this).notify(ONGOING_ID, ongoingNotification()) }
  }

  private fun ongoingNotification(): Notification {
    val labels = store.labels
    val (connected, total) = synchronized(connections) {
      connections.values.count { it.connected } to connections.size
    }
    val working = policy.workingCount
    val text = when {
      total == 0 -> labels["serviceNoEnvironments"] ?: "No environments to watch"
      working > 0 -> (labels["serviceWorking"] ?: "Agents working: {count}")
        .replace("{count}", working.toString())
      connected == total -> labels["serviceConnected"] ?: "Connected"
      else -> (labels["serviceConnecting"] ?: "Connecting ({connected} of {total})")
        .replace("{connected}", connected.toString()).replace("{total}", total.toString())
    }
    val stop = PendingIntent.getService(
      this,
      1,
      Intent(this, LocalNotificationService::class.java).setAction(ACTION_STOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    return NotificationCompat.Builder(this, LocalAlerts.SERVICE_CHANNEL)
      .setSmallIcon(R.drawable.local_agent_mark)
      .setContentTitle(labels["serviceTitle"] ?: "Watching agents")
      .setContentText(text)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setPriority(NotificationCompat.PRIORITY_MIN)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      // Its own group keeps Android from bundling it with the agent alerts.
      .setGroup("t3-local-connection")
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setContentIntent(LocalAlerts.openIntent(this, store.scheme, null, 0))
      .addAction(0, labels["serviceStop"] ?: "Stop", stop)
      .build()
  }

  private inner class EnvironmentConnection(val environment: LocalEnvironment) {
    @Volatile var connected = false
    @Volatile private var closed = false
    @Volatile private var call: Call? = null
    private val lock = Object()
    private var thread: Thread? = null

    fun start() {
      thread = Thread({ loop() }, "t3-local-notifications-${environment.id}").also {
        it.isDaemon = true
        it.start()
      }
    }

    fun close() {
      closed = true
      call?.cancel()
      synchronized(lock) { lock.notifyAll() }
    }

    fun retryNow() {
      if (!connected) synchronized(lock) { lock.notifyAll() }
    }

    private fun loop() {
      var backoffMs = INITIAL_BACKOFF_MS
      while (!closed) {
        try {
          val request = Request.Builder()
            .url(environment.baseUrl.trimEnd('/') + STREAM_PATH)
            .header("Authorization", "Bearer ${environment.token}")
            .header("Accept", "text/event-stream")
            .build()
          val current = streamClient.newCall(request)
          call = current
          current.execute().use { response ->
            if (response.code == 401 || response.code == 403) {
              Log.w(TAG, "environment ${environment.id} refused the session (${response.code})")
              store.markUnauthorized(environment.id)
              closed = true
              return@use
            }
            if (!response.isSuccessful) throw IOException("HTTP ${response.code}")
            val source = response.body?.source() ?: throw IOException("empty body")
            connected = true
            backoffMs = INITIAL_BACKOFF_MS
            refreshOngoing()
            val data = StringBuilder()
            while (!closed) {
              val line = source.readUtf8Line() ?: break
              when {
                line.startsWith("data:") -> data.append(line.removePrefix("data:").trimStart())
                line.isEmpty() && data.isNotEmpty() -> {
                  onEvent(environment, data.toString())
                  data.clear()
                }
              }
            }
          }
        } catch (error: Exception) {
          if (!closed) Log.i(TAG, "environment ${environment.id} stream ended: ${error.message}")
        } finally {
          call = null
          if (connected) {
            connected = false
            refreshOngoing()
          }
        }
        if (closed) break
        synchronized(lock) { lock.wait(backoffMs) }
        backoffMs = (backoffMs * 2).coerceAtMost(MAX_BACKOFF_MS)
      }
      refreshOngoing()
    }
  }

  companion object {
    private const val TAG = "T3LocalNotifications"
    const val ACTION_STOP = "expo.modules.t3localnotifications.STOP"
    private const val ONGOING_ID = 73101
    const val STREAM_PATH = "/api/fork/agent-notifications"
    private const val INITIAL_BACKOFF_MS = 2_000L
    private const val MAX_BACKOFF_MS = 5 * 60_000L

    @Volatile var running = false
      private set

    // The server pings every 60 s; three missed pings mean the socket died silently.
    private val streamClient: OkHttpClient by lazy {
      OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(180, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()
    }

    // Android 12+ refuses a start from the background unless the app is exempt from battery
    // optimization; the next start from the foreground or after boot picks the change up.
    fun start(context: Context) {
      runCatching {
        ContextCompat.startForegroundService(context, Intent(context, LocalNotificationService::class.java))
      }.onFailure { Log.w(TAG, "could not start the service: ${it.message}") }
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, LocalNotificationService::class.java))
    }
  }
}

class LocalNotificationBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (LocalNotificationStore(context).enabled) LocalNotificationService.start(context)
  }
}
