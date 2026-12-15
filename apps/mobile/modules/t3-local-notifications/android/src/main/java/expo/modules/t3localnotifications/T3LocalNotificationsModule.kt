package expo.modules.t3localnotifications

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException
import java.util.concurrent.TimeUnit
import okhttp3.FormBody
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject

class LocalNotificationsException(message: String) :
  CodedException("ERR_T3_LOCAL_NOTIFICATIONS", message, null)

class T3LocalNotificationsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw LocalNotificationsException("No React context")

  override fun definition() = ModuleDefinition {
    Name("T3LocalNotifications")

    Function("start") { scheme: String, labels: Map<String, String> ->
      val store = LocalNotificationStore(context)
      store.scheme = scheme
      store.labels = labels
      store.enabled = true
      LocalNotificationService.start(context)
    }

    Function("stop") {
      LocalNotificationStore(context).enabled = false
      LocalNotificationService.stop(context)
    }

    Function("getStatus") {
      val store = LocalNotificationStore(context)
      mapOf(
        "enabled" to store.enabled,
        "running" to LocalNotificationService.running,
        "ignoringBatteryOptimizations" to ignoringBatteryOptimizations(),
        "environments" to store.environments().map {
          mapOf(
            "id" to it.id,
            "label" to it.label,
            "baseUrl" to it.baseUrl,
            "sessionId" to it.sessionId,
            "expiresAt" to it.expiresAt.toDouble(),
            "unauthorized" to it.unauthorized
          )
        }
      )
    }

    // Trades a one-time pairing code for this service's own read-only session, so the app's
    // session never leaves the JS runtime.
    AsyncFunction("addEnvironment") {
        id: String,
        label: String,
        baseUrl: String,
        pairingCredential: String,
        clientLabel: String
      ->
      val base = baseUrl.trimEnd('/')
      val token = exchangeCredential(base, pairingCredential, clientLabel)
      val session = readSession(base, token.accessToken)
      val store = LocalNotificationStore(context)
      val previous = store.environments().firstOrNull { it.id == id }
      store.putEnvironment(
        LocalEnvironment(
          id = id,
          label = label,
          baseUrl = base,
          token = token.accessToken,
          sessionId = session,
          expiresAt = token.expiresAt
        )
      )
      if (store.enabled) LocalNotificationService.start(context)
      mapOf("sessionId" to session, "previousSessionId" to previous?.sessionId)
    }

    Function("removeEnvironment") { id: String ->
      val removed = LocalNotificationStore(context).removeEnvironment(id)
      if (LocalNotificationService.running) LocalNotificationService.start(context)
      removed?.sessionId
    }

    Function("setThreadOnScreen") { path: String? ->
      LocalAlerts.threadOnScreen = path
    }

    Function("isIgnoringBatteryOptimizations") { ignoringBatteryOptimizations() }

    @SuppressLint("BatteryLife")
    Function("requestIgnoreBatteryOptimizations") {
      val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
        .setData(Uri.parse("package:${context.packageName}"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      runCatching { context.startActivity(intent) }.isSuccess ||
        runCatching {
          context.startActivity(
            Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          )
        }.isSuccess
    }
  }

  private fun ignoringBatteryOptimizations(): Boolean =
    context.getSystemService(PowerManager::class.java)
      ?.isIgnoringBatteryOptimizations(context.packageName) == true

  private data class Token(val accessToken: String, val expiresAt: Long)

  private fun exchangeCredential(base: String, credential: String, clientLabel: String): Token {
    val body = FormBody.Builder()
      .add("grant_type", "urn:ietf:params:oauth:grant-type:token-exchange")
      .add("subject_token", credential)
      .add("subject_token_type", "urn:t3:params:oauth:token-type:environment-bootstrap")
      .add("requested_token_type", "urn:ietf:params:oauth:token-type:access_token")
      .add("scope", "orchestration:read")
      .add("client_label", clientLabel)
      .add("client_device_type", "mobile")
      .add("client_os", "Android")
      .build()
    val json = request(Request.Builder().url("$base/oauth/token").post(body).build())
    val accessToken = json.optString("access_token").takeIf { it.isNotEmpty() }
      ?: throw LocalNotificationsException("The environment returned no access token")
    val expiresIn = json.optLong("expires_in", 0)
    return Token(accessToken, System.currentTimeMillis() + expiresIn * 1000)
  }

  private fun readSession(base: String, token: String): String? {
    val json = request(
      Request.Builder().url("$base/api/auth/session").header("Authorization", "Bearer $token").build()
    )
    return json.optString("sessionId").takeIf { it.isNotEmpty() }
  }

  private fun request(request: Request): JSONObject {
    try {
      httpClient.newCall(request).execute().use { response ->
        val text = response.body?.string().orEmpty()
        if (!response.isSuccessful) {
          throw LocalNotificationsException("HTTP ${response.code} from ${request.url.encodedPath}")
        }
        return JSONObject(text)
      }
    } catch (error: IOException) {
      throw LocalNotificationsException(error.message ?: "Network error")
    }
  }

  companion object {
    private val httpClient: OkHttpClient by lazy {
      OkHttpClient.Builder().callTimeout(20, TimeUnit.SECONDS).build()
    }
  }
}
