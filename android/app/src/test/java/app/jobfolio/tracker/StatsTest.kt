package app.jobfolio.tracker

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

// Same cases as test/daily.test.js in Jobfolio, so the widget and the web app agree.
class StatsTest {
    private val zone = ZoneId.of("Asia/Kolkata")
    private val now = LocalDateTime.of(2026, 12, 22, 18, 0).atZone(zone).toInstant()
    private val today = now.toEpochMilli() - 3_600_000
    private val yday = now.toEpochMilli() - 30 * 3_600_000L

    private fun job(
        id: String, status: String, lane: String? = null, source: String = "", appliedAt: Long = 0,
        by: String? = null, archived: Boolean = false, deadline: String? = null, earlyBird: String? = null,
    ) = Job(id, "", "", status, lane, Job.siteOf(source), "", appliedAt, by, archived, false, deadline, earlyBird)

    @Test
    fun countsMatchTheWebApp() {
        val jobs = listOf(
            job("a", "applied", source = "Naukri", appliedAt = today, by = "claude"),
            job("b", "applied", source = "LinkedIn", appliedAt = today),
            job("c", "applied", source = "Indeed", appliedAt = yday),
            job("d", "ready", lane = "auto", source = "Naukri"),
            job("e", "ready", lane = "you", source = "Indeed", earlyBird = "2026-12-23"),
            job("f", "new", source = "Company website", deadline = "2027-01-30"),
            job("g", "not_interested", lane = "auto"),
            job("h", "ready", lane = "auto", archived = true),
            job("i", "interview_scheduled", appliedAt = today),
        )
        val d = Stats.daily(jobs, now, zone, 10, 20)
        assertEquals(3, d.applied)
        assertEquals(1, d.byClaude)
        assertEquals(1, d.auto)
        assertEquals(2, d.you)
        assertEquals(1, d.dueSoon)
        assertEquals(mapOf("LinkedIn" to 1, "Naukri" to 2, "Indeed" to 1, "Other" to 2), d.sites)
        assertEquals("7 more to reach 10", d.targetLine)
    }

    @Test
    fun reminderTimes() {
        val j = job("e", "ready", lane = "you", earlyBird = "2026-12-24")
        val times = Reminders.timesFor(j, zone).map { Instant.ofEpochMilli(it.second).atZone(zone).toLocalDateTime().toString() }
        assertEquals(listOf("2026-12-23T09:00", "2026-12-24T09:00"), times)
    }
}
