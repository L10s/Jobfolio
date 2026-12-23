package app.jobfolio.tracker

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime

/**
 * Reminders for jobs still waiting to be applied to:
 * - 9 AM the day before and 9 AM on the day of each deadline or early-bird date,
 * - one evening summary at 7 PM when anything is waiting or today's minimum isn't reached.
 * Checked every time the app syncs (about every 30 minutes), so a reminder can arrive up to that much later.
 */
object Reminders {
    private const val CHANNEL = "deadlines"
    private val NINE = LocalTime.of(9, 0)
    private val EVENING = LocalTime.of(19, 0)

    /** (key, time) pairs for one job, earliest first. */
    fun timesFor(j: Job, zone: ZoneId): List<Pair<String, Long>> =
        listOfNotNull(j.deadline, j.earlyBird).map { it.take(10) }.distinct()
            .mapNotNull { runCatching { LocalDate.parse(it) }.getOrNull() }
            .flatMap { d -> listOf(d.minusDays(1), d).map { day -> "${j.id}|$d|$day" to day.atTime(NINE).atZone(zone).toInstant().toEpochMilli() } }
            .sortedBy { it.second }

    fun check(ctx: Context) {
        if (!Api(ctx).signedIn) return
        val zone = ZoneId.systemDefault()
        val now = ZonedDateTime.now(zone)
        val nowMs = now.toInstant().toEpochMilli()
        val prefs = ctx.getSharedPreferences("reminders", Context.MODE_PRIVATE)
        val fired = prefs.getStringSet("fired", emptySet())!!.toMutableSet()
        val today = now.toLocalDate()

        for (j in Repo.jobs(ctx)) {
            val lane = j.laneNow ?: continue
            // the latest reminder that is due and not shown yet, as long as its date hasn't passed
            val due = timesFor(j, zone).filter { (key, t) ->
                t <= nowMs && key !in fired && LocalDate.parse(key.split("|")[1]) >= today
            }
            val last = due.lastOrNull() ?: continue
            fired += due.map { it.first }
            val date = LocalDate.parse(last.first.split("|")[1])
            val kind = if (j.earlyBird?.take(10) == date.toString()) "Early-bird closes" else "Apply by"
            val whenText = if (date == today) "today" else "tomorrow"
            val who = if (lane == "auto") "Claude can apply when you're at your PC." else "This one needs you."
            notify(ctx, j.id.hashCode(), "$kind $whenText: ${j.role.ifEmpty { "a saved job" }}",
                listOf(j.company, who).filter { it.isNotEmpty() }.joinToString(" · "), j.link)
        }

        val dailyKey = "daily|$today"
        if (now.toLocalTime() >= EVENING && dailyKey !in fired) {
            val d = Repo.daily(ctx)
            if (d.you + d.auto > 0 || d.applied < d.min) {
                notify(ctx, 1, "Today ${d.applied} of ${d.max} applied",
                    "${d.auto} ready to auto-apply · ${d.you} need you · ${d.targetLine}", "")
            }
            fired += dailyKey
        }
        // keep only recent keys
        val keep = today.minusDays(7).toString()
        fired.retainAll { it.split("|").getOrNull(1)?.let { d -> d >= keep } ?: false }
        prefs.edit().putStringSet("fired", fired).apply()
    }

    private fun notify(ctx: Context, id: Int, title: String, text: String, link: String) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Job deadlines", NotificationManager.IMPORTANCE_HIGH))
        val open = if (link.startsWith("http")) Intent(Intent.ACTION_VIEW, Uri.parse(link))
        else Intent(ctx, MainActivity::class.java)
        val pi = PendingIntent.getActivity(ctx, id, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n = NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build()
        if (NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
            try { NotificationManagerCompat.from(ctx).notify(id, n) } catch (_: SecurityException) { }
        }
    }
}
