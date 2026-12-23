package app.jobfolio.tracker

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** Fetches Jobfolio, keeps a copy on the phone for the widget and for offline use, and writes back "I applied". */
object Repo {
    private fun cache(ctx: Context) = File(ctx.filesDir, "jobs.json")
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("repo", Context.MODE_PRIVATE)

    fun lastSync(ctx: Context): Long = prefs(ctx).getLong("lastSync", 0)
    fun lastError(ctx: Context): String = prefs(ctx).getString("lastError", "") ?: ""

    /** Pull everything from Jobfolio, then refresh the widget and check reminders. Safe to call from a background thread only. */
    fun refresh(ctx: Context): Boolean {
        val api = Api(ctx)
        if (!api.signedIn) return false
        return try {
            val jobs = api.jobs()
            val profile = api.profile()
            cache(ctx).writeText(JSONObject().put("jobs", JSONArray(jobs)).put("profile", profile).toString())
            prefs(ctx).edit().putLong("lastSync", System.currentTimeMillis()).putString("lastError", "").apply()
            true
        } catch (e: Exception) {
            prefs(ctx).edit().putString("lastError", e.message ?: "Could not reach Jobfolio").apply()
            false
        } finally {
            JobWidget.updateAll(ctx)
            Reminders.check(ctx)
        }
    }

    fun jobs(ctx: Context): List<Job> = raw(ctx).first.map(::parse)

    fun daily(ctx: Context): Daily {
        val (jobs, profile) = raw(ctx)
        val min = profile.optString("dailyMin").toIntOrNull()?.coerceAtLeast(1) ?: 10
        val max = profile.optString("dailyMax").toIntOrNull()?.coerceAtLeast(min) ?: maxOf(20, min)
        return Stats.daily(jobs.map(::parse), Instant.now(), ZoneId.systemDefault(), min, max)
    }

    private fun raw(ctx: Context): Pair<List<JSONObject>, JSONObject> {
        val f = cache(ctx)
        if (!f.exists()) return emptyList<JSONObject>() to JSONObject()
        return try {
            val o = JSONObject(f.readText())
            val arr = o.optJSONArray("jobs") ?: JSONArray()
            List(arr.length()) { arr.getJSONObject(it) } to (o.optJSONObject("profile") ?: JSONObject())
        } catch (e: Exception) {
            emptyList<JSONObject>() to JSONObject()
        }
    }

    fun parse(o: JSONObject): Job {
        // Earliest "applied" time, from appliedAt or the status history (same as Jobfolio's appliedTime).
        val times = mutableListOf<Long>()
        o.optJSONArray("history")?.let { h ->
            for (i in 0 until h.length()) {
                val e = h.optJSONObject(i) ?: continue
                val s = e.optString("s").ifEmpty { e.optString("label") }
                if (e.optString("t") == "status" && s.equals("applied", true)) times += e.optLong("at")
            }
        }
        val a = o.opt("appliedAt")
        when (a) {
            is Number -> times += a.toLong()
            is String -> a.toLongOrNull()?.let { times += it } ?: runCatching { times += Instant.parse(a).toEpochMilli() }
        }
        val submitted = o.optString("status") in Job.SUBMITTED
        return Job(
            id = o.optString("id"),
            role = o.optString("role"),
            company = o.optString("company"),
            status = o.optString("status"),
            lane = o.optString("lane").ifEmpty { null },
            site = Job.siteOf(o.optString("source").ifEmpty { o.optString("applyOn") }),
            link = o.optString("link"),
            appliedAt = if (submitted || (a != null && a != JSONObject.NULL)) times.filter { it > 0 }.minOrNull() ?: 0 else 0,
            appliedBy = o.optString("appliedBy").ifEmpty { null },
            archived = o.optBoolean("archived"),
            deleted = o.optBoolean("deleted"),
            deadline = o.optString("deadline").ifEmpty { null },
            earlyBird = o.optString("earlyBird").ifEmpty { null },
        )
    }

    /**
     * Mark a job as applied by you, the way Jobfolio's "I applied" button does.
     * Each changed field gets a fresh edit time (ft), so Jobfolio's field-by-field merge keeps it.
     */
    fun markApplied(ctx: Context, id: String): Boolean {
        val api = Api(ctx)
        repeat(3) {
            val rec = api.job(id) ?: return false
            val rev = rec.getInt("rev")
            val now = System.currentTimeMillis()
            val ft = rec.optJSONObject("ft") ?: JSONObject()
            fun set(k: String, v: Any) { rec.put(k, v); ft.put(k, now) }
            set("status", "applied")
            set("appliedBy", "you")
            if (rec.opt("appliedAt") == null || rec.optString("appliedAt").isEmpty()) set("appliedAt", now)
            if (rec.optString("followUpAt").isEmpty()) set("followUpAt", LocalDate.now().plusDays(7).toString())
            rec.optJSONObject("agent")?.let { set("agent", it.put("state", "Applied by you")) }
            set("updatedAt", now)
            val history = rec.optJSONArray("history") ?: JSONArray()
            history.put(JSONObject().put("t", "status").put("label", "Applied").put("s", "Applied").put("note", "Applied by you (Job Tracker app)").put("at", now))
            rec.put("history", history)
            rec.put("ft", ft)
            rec.remove("rev"); rec.remove("id")
            rec.put("id", id)
            if (api.upsertJob(rec, rev)) return true
        }
        return false
    }
}
