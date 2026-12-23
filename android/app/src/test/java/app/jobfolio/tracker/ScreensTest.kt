package app.jobfolio.tracker

import android.widget.FrameLayout
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import org.junit.Rule
import org.junit.Test
import java.time.LocalDate

/** Renders the screens and the widget to PNGs so they can be checked against the reference widgets before release. */
class ScreensTest {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, theme = "android:Theme.Material.NoActionBar")

    private val today = LocalDate.of(2026, 12, 23)
    private val day = Daily(applied = 7, byClaude = 3, auto = 4, you = 3, dueSoon = 1,
        sites = mapOf("LinkedIn" to 6, "Naukri" to 4, "Indeed" to 2, "Other" to 2), min = 10, max = 20)

    private fun job(id: String, role: String, company: String, site: String, lane: String?, due: String? = null, by: String? = null) =
        Job(id, role, company, if (lane == null) "applied" else "ready", lane, site, "https://example.com/$id",
            if (lane == null) 1 else 0, by, false, false, due, null)

    private val state = HomeState(
        daily = day,
        needsYou = listOf(
            job("1", "Network Security Engineer", "Palo Alto Networks", "LinkedIn", "you", "2026-12-24"),
            job("2", "Cloud Security Engineer (AWS)", "Zscaler", "Naukri", "you", "2027-01-05"),
            job("3", "Senior TAC Engineer", "Fortinet", "Other", "you"),
        ),
        auto = listOf(
            job("4", "Firewall Engineer L3", "Infosys", "Naukri", "auto"),
            job("5", "SOC Analyst II", "Wipro", "Indeed", "auto", "2026-12-28"),
        ),
        appliedToday = listOf(
            job("6", "Security Engineer", "Cisco", "LinkedIn", null, by = "claude"),
            job("7", "Network Engineer", "HCL", "Naukri", null),
        ),
        today = today,
        status = "Synced 6:42 PM",
    )

    @Test
    fun home() {
        paparazzi.snapshot { HomeScreen(state, {}, {}, {}, {}) }
    }

    @Test
    fun homeFull() {
        paparazzi.unsafeUpdateConfig(deviceConfig = DeviceConfig.PIXEL_5.copy(screenHeight = 5200))
        paparazzi.snapshot { HomeScreen(state, {}, {}, {}, {}) }
    }

    @Test
    fun signIn() {
        paparazzi.snapshot { SignInScreen(false, "", {}, { _, _ -> }) }
    }

    @Test
    fun widget() {
        val dp = paparazzi.context.resources.displayMetrics.density
        val frame = FrameLayout(paparazzi.context).apply { setBackgroundColor(0xFF3A3A3C.toInt()); setPadding((16 * dp).toInt(), (40 * dp).toInt(), (16 * dp).toInt(), 0) }
        listOf(Triple(day, 380, 180), Triple(day.copy(applied = 14, auto = 2, you = 1, dueSoon = 0), 320, 150)).forEachIndexed { i, (d, w, h) ->
            val v = JobWidget.build(paparazzi.context, d, true, today, tap = false).apply(paparazzi.context, frame)
            v.layoutParams = FrameLayout.LayoutParams((w * dp).toInt(), (h * dp).toInt()).apply { topMargin = (i * 210 * dp).toInt() }
            frame.addView(v)
        }
        paparazzi.snapshot(frame)
    }
}
