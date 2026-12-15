package expo.modules.t3localnotifications

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/** An environment the service connects to, with the session it minted for itself there. */
data class LocalEnvironment(
  val id: String,
  val label: String,
  val baseUrl: String,
  val token: String,
  val sessionId: String?,
  val expiresAt: Long,
  val unauthorized: Boolean = false
) {
  fun toJson(): JSONObject = JSONObject()
    .put("id", id)
    .put("label", label)
    .put("baseUrl", baseUrl)
    .put("token", token)
    .put("sessionId", sessionId)
    .put("expiresAt", expiresAt)
    .put("unauthorized", unauthorized)

  companion object {
    fun fromJson(json: JSONObject) = LocalEnvironment(
      id = json.getString("id"),
      label = json.optString("label"),
      baseUrl = json.getString("baseUrl"),
      token = json.getString("token"),
      sessionId = json.optString("sessionId").takeIf { it.isNotEmpty() && it != "null" },
      expiresAt = json.optLong("expiresAt"),
      unauthorized = json.optBoolean("unauthorized")
    )
  }
}

/** App-private state, so the service can start after a reboot without the JS runtime. */
class LocalNotificationStore(context: Context) {
  private val prefs: SharedPreferences =
    context.getSharedPreferences(STORE, Context.MODE_PRIVATE)

  var enabled: Boolean
    get() = prefs.getBoolean("enabled", false)
    set(value) = prefs.edit().putBoolean("enabled", value).apply()

  var scheme: String
    get() = prefs.getString("scheme", null) ?: "t3code"
    set(value) = prefs.edit().putString("scheme", value).apply()

  var labels: Map<String, String>
    get() {
      val json = prefs.getString("labels", null) ?: return emptyMap()
      val obj = JSONObject(json)
      return obj.keys().asSequence().associateWith { obj.getString(it) }
    }
    set(value) = prefs.edit().putString("labels", JSONObject(value).toString()).apply()

  @Synchronized
  fun environments(): List<LocalEnvironment> {
    val json = prefs.getString("environments", null) ?: return emptyList()
    val array = JSONArray(json)
    return (0 until array.length()).mapNotNull {
      runCatching { LocalEnvironment.fromJson(array.getJSONObject(it)) }.getOrNull()
    }
  }

  @Synchronized
  fun putEnvironment(environment: LocalEnvironment) {
    save(environments().filter { it.id != environment.id } + environment)
  }

  @Synchronized
  fun removeEnvironment(id: String): LocalEnvironment? {
    val all = environments()
    save(all.filter { it.id != id })
    return all.firstOrNull { it.id == id }
  }

  @Synchronized
  fun markUnauthorized(id: String) {
    environments().firstOrNull { it.id == id }?.let { putEnvironment(it.copy(unauthorized = true)) }
  }

  private fun save(environments: List<LocalEnvironment>) {
    val array = JSONArray()
    environments.forEach { array.put(it.toJson()) }
    prefs.edit().putString("environments", array.toString()).apply()
  }

  /** Remembers alerts already shown, so a reconnect's catch-up does not repeat them. */
  @Synchronized
  fun markAlertSeen(alertId: String): Boolean {
    val seen = prefs.getString("seen", null)?.split('\n')?.filter { it.isNotEmpty() } ?: emptyList()
    if (alertId in seen) return false
    val next = (seen + alertId).takeLast(MAX_SEEN)
    prefs.edit().putString("seen", next.joinToString("\n")).apply()
    return true
  }

  companion object {
    private const val STORE = "t3-local-notifications"
    private const val MAX_SEEN = 300
  }
}
