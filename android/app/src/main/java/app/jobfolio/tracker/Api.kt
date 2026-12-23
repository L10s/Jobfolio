package app.jobfolio.tracker

import android.content.Context
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * Talks straight to Jobfolio's own Supabase backend, the same one the web app uses.
 * No Claude service sits in between, so the app keeps working without a Claude plan.
 * Only the public URL and publishable key are built in; your data is protected by row-level security.
 */
class Api(ctx: Context) {
    private val prefs = ctx.getSharedPreferences("auth", Context.MODE_PRIVATE)

    val signedIn: Boolean get() = prefs.getString("refresh", null) != null
    val email: String get() = prefs.getString("email", "") ?: ""

    class HttpError(val code: Int, body: String) : Exception("HTTP $code: ${body.take(200)}")

    fun signIn(email: String, password: String) {
        val body = JSONObject().put("email", email).put("password", password)
        saveSession(call("POST", "/auth/v1/token?grant_type=password", body.toString(), auth = false))
    }

    /**
     * Google sign-in through Jobfolio's Supabase (PKCE): open this address in the browser.
     * Supabase sends the browser back to app.jobfolio.tracker://login?code=..., which finishGoogle() exchanges.
     * Google signs you in to the same Jobfolio account when the Gmail address matches.
     */
    fun googleUrl(): String {
        val bytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val verifier = b64(bytes)
        prefs.edit().putString("verifier", verifier).apply()
        val challenge = b64(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
        return Config.SUPABASE_URL + "/auth/v1/authorize?provider=google" +
            "&redirect_to=" + URLEncoder.encode(REDIRECT, "UTF-8") +
            "&code_challenge=$challenge&code_challenge_method=s256"
    }

    fun finishGoogle(code: String) {
        val verifier = prefs.getString("verifier", null) ?: throw HttpError(400, "Sign-in expired. Try again.")
        val body = JSONObject().put("auth_code", code).put("code_verifier", verifier)
        saveSession(call("POST", "/auth/v1/token?grant_type=pkce", body.toString(), auth = false))
        prefs.edit().remove("verifier").apply()
    }

    private fun b64(b: ByteArray) = Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

    fun signOut() = prefs.edit().clear().apply()

    /** All jobs as raw JSON objects (Jobfolio's `data` plus id and rev). */
    fun jobs(): List<JSONObject> {
        val out = mutableListOf<JSONObject>()
        var from = 0
        while (true) {
            val arr = JSONArray(call("GET", "/rest/v1/jobs?select=id,rev,data&order=updated_at.desc&offset=$from&limit=500"))
            for (i in 0 until arr.length()) out += row(arr.getJSONObject(i))
            if (arr.length() < 500) break
            from += 500
        }
        return out
    }

    fun job(id: String): JSONObject? {
        val arr = JSONArray(call("GET", "/rest/v1/jobs?select=id,rev,data&id=eq." + URLEncoder.encode(id, "UTF-8")))
        return if (arr.length() == 0) null else row(arr.getJSONObject(0))
    }

    fun profile(): JSONObject {
        val arr = JSONArray(call("GET", "/rest/v1/profiles?select=data"))
        return if (arr.length() == 0) JSONObject() else arr.getJSONObject(0).getJSONObject("data")
    }

    /** Same optimistic-concurrency call the web app uses. Returns false on a conflict, so the caller re-reads and retries. */
    fun upsertJob(rec: JSONObject, expectedRev: Int): Boolean {
        val body = JSONObject()
            .put("p_id", rec.getString("id"))
            .put("p_data", rec)
            .put("p_expected", expectedRev)
            .put("p_link", rec.optString("linkKey", ""))
        return JSONObject(call("POST", "/rest/v1/rpc/upsert_job", body.toString())).optBoolean("ok")
    }

    private fun row(r: JSONObject): JSONObject =
        r.getJSONObject("data").put("id", r.getString("id")).put("rev", r.getInt("rev"))

    private fun saveSession(json: String) {
        val o = JSONObject(json)
        prefs.edit()
            .putString("access", o.getString("access_token"))
            .putString("refresh", o.getString("refresh_token"))
            .putLong("expires", System.currentTimeMillis() + o.optLong("expires_in", 3600) * 1000 - 60_000)
            .putString("email", o.optJSONObject("user")?.optString("email") ?: email)
            .apply()
    }

    private fun token(): String {
        if (System.currentTimeMillis() > prefs.getLong("expires", 0)) {
            val refresh = prefs.getString("refresh", null) ?: throw HttpError(401, "Not signed in")
            saveSession(call("POST", "/auth/v1/token?grant_type=refresh_token", JSONObject().put("refresh_token", refresh).toString(), auth = false))
        }
        return prefs.getString("access", "") ?: ""
    }

    private fun call(method: String, path: String, body: String? = null, auth: Boolean = true): String {
        val c = URL(Config.SUPABASE_URL + path).openConnection() as HttpURLConnection
        try {
            c.requestMethod = method
            c.connectTimeout = 15_000
            c.readTimeout = 20_000
            c.setRequestProperty("apikey", Config.SUPABASE_KEY)
            if (auth) c.setRequestProperty("Authorization", "Bearer " + token())
            c.setRequestProperty("Accept", "application/json")
            if (body != null) {
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { it.write(body.toByteArray()) }
            }
            val code = c.responseCode
            val text = (if (code < 400) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
            if (code >= 400) throw HttpError(code, text)
            return text
        } finally {
            c.disconnect()
        }
    }
}

const val REDIRECT = "app.jobfolio.tracker://login"

object Config {
    // Public values from Jobfolio's config.js (safe to ship; the data is protected by row-level security).
    const val SUPABASE_URL = "https://uqbclgmnvaituspelqny.supabase.co"
    const val SUPABASE_KEY = "sb_publishable_c3Sne1MVi3V-FahDkg29DA_d5HKueSl"
}
