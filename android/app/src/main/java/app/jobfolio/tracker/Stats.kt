package app.jobfolio.tracker

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** The few fields of a Jobfolio job that the tracker needs. Same rules as laneOf/dailyStats in Jobfolio's lib.js. */
data class Job(
    val id: String,
    val role: String,
    val company: String,
    val status: String,
    val lane: String?,
    val site: String,
    val link: String,
    val appliedAt: Long,
    val appliedBy: String?,
    val archived: Boolean,
    val deleted: Boolean,
    val deadline: String?,
    val earlyBird: String?,
) {
    val submitted: Boolean get() = appliedAt > 0 || status in SUBMITTED

    /** "auto", "you", or null when the job is not waiting to be applied to. */
    val laneNow: String?
        get() = when {
            archived || deleted || submitted || status in SKIP_LANE -> null
            lane == "auto" -> "auto"
            else -> "you"
        }

    /** Earliest of the deadline and the early-bird date, as yyyy-MM-dd. */
    val due: String? get() = listOfNotNull(deadline, earlyBird).map { it.take(10) }.filter { it.length == 10 }.minOrNull()

    companion object {
        val SUBMITTED = setOf("applied", "hr_contacted", "interview_scheduled", "interview_completed", "offer", "rejected")
        val SKIP_LANE = setOf("not_interested", "on_hold", "withdrawn")

        fun siteOf(source: String): String {
            val s = source.lowercase()
            return when {
                "linkedin" in s -> "LinkedIn"
                "naukri" in s -> "Naukri"
                "indeed" in s -> "Indeed"
                else -> "Other"
            }
        }
    }
}

data class Daily(
    val applied: Int,
    val byClaude: Int,
    val auto: Int,
    val you: Int,
    val dueSoon: Int,
    val sites: Map<String, Int>,
    val min: Int,
    val max: Int,
) {
    /** One line about the target. Only applications that went in count. */
    val targetLine: String
        get() = when {
            applied >= max -> "Target reached: $applied applied today"
            applied >= min -> "Minimum reached. ${max - applied} more to $max"
            else -> "${min - applied} more to reach $min"
        }
}

object Stats {
    val SITES = listOf("LinkedIn", "Naukri", "Indeed", "Other")

    fun daily(jobs: List<Job>, now: Instant, zone: ZoneId, min: Int, max: Int): Daily {
        val today = LocalDate.ofInstant(now, zone)
        val soon = today.plusDays(2).toString()
        var applied = 0; var byClaude = 0; var auto = 0; var you = 0; var dueSoon = 0
        val sites = SITES.associateWith { 0 }.toMutableMap()
        for (j in jobs) {
            if (j.deleted || j.archived) continue  // Jobfolio counts only jobs that are not archived
            if (j.submitted && j.appliedAt > 0 && LocalDate.ofInstant(Instant.ofEpochMilli(j.appliedAt), zone) == today) {
                applied++
                if (j.appliedBy == "claude") byClaude++
                sites[j.site] = sites.getValue(j.site) + 1
                continue
            }
            when (j.laneNow) {
                "auto" -> auto++
                "you" -> {
                    you++
                    val d = j.due
                    if (d != null && d <= soon) dueSoon++
                }
                else -> continue
            }
            sites[j.site] = sites.getValue(j.site) + 1
        }
        return Daily(applied, byClaude, auto, you, dueSoon, sites, min, max)
    }
}
