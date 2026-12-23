package app.jobfolio.tracker

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

class MainActivity : ComponentActivity() {
    private var signedIn by mutableStateOf(false)
    private var daily by mutableStateOf<Daily?>(null)
    private var jobs by mutableStateOf<List<Job>>(emptyList())
    private var busy by mutableStateOf(false)
    private var error by mutableStateOf("")
    private var synced by mutableStateOf(0L)
    private var signInMsg by mutableStateOf("")
    private var saving by mutableStateOf(emptySet<String>())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        signedIn = Api(this).signedIn
        load()
        handleLogin(intent)
        setContent {
            Box(Modifier.fillMaxSize().background(Color(Look.BG)).safeDrawingPadding()) {
                val d = daily
                if (!signedIn || d == null) SignInScreen(busy, signInMsg, ::startGoogle, ::passwordSignIn)
                else HomeScreen(homeState(d), ::refresh, { open(it.link) }, ::markApplied, ::signOut)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleLogin(intent)
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }

    private fun homeState(d: Daily): HomeState {
        val zone = ZoneId.systemDefault()
        val today = LocalDate.now(zone)
        val byDue = compareBy<Job, String?>(nullsLast()) { it.due }
        val status = when {
            busy -> "Syncing with Jobfolio…"
            error.isNotEmpty() -> "Couldn't sync. Showing the last copy."
            synced > 0 -> "Synced " + DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH).format(Instant.ofEpochMilli(synced).atZone(zone))
            else -> ""
        }
        return HomeState(
            daily = d,
            needsYou = jobs.filter { it.laneNow == "you" }.sortedWith(byDue),
            auto = jobs.filter { it.laneNow == "auto" }.sortedWith(byDue),
            appliedToday = jobs.filter { !it.archived && it.submitted && it.appliedAt > 0 && LocalDate.ofInstant(Instant.ofEpochMilli(it.appliedAt), zone) == today },
            today = today,
            status = status,
            saving = saving,
        )
    }

    private fun startGoogle() {
        signInMsg = ""
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(Api(this).googleUrl())))
    }

    private fun passwordSignIn(email: String, password: String) {
        busy = true; signInMsg = ""
        lifecycleScope.launch {
            val ok = withContext(Dispatchers.IO) {
                try { Api(this@MainActivity).signIn(email, password); Repo.refresh(this@MainActivity); true }
                catch (e: Exception) { signInMsg = if (e is Api.HttpError && e.code == 400) "That email and password didn't match Jobfolio." else "Couldn't reach Jobfolio. Check your connection."; false }
            }
            busy = false
            if (ok) { signedIn = true; load() }
        }
    }

    /** Google sign-in returns here as app.jobfolio.tracker://login?code=... (or ?error_description=...). */
    private fun handleLogin(intent: Intent?) {
        val uri = intent?.data ?: return
        if (uri.scheme != "app.jobfolio.tracker") return
        val code = uri.getQueryParameter("code")
        if (code == null) {
            signInMsg = uri.getQueryParameter("error_description") ?: uri.fragment?.let { Uri.parse("x://h?$it").getQueryParameter("error_description") } ?: "Google sign-in didn't finish. Try again."
            return
        }
        busy = true; signInMsg = ""
        lifecycleScope.launch {
            val ok = withContext(Dispatchers.IO) {
                try { Api(this@MainActivity).finishGoogle(code); Repo.refresh(this@MainActivity); true }
                catch (e: Exception) { signInMsg = "Google sign-in didn't finish. Try again."; false }
            }
            busy = false
            if (ok) { signedIn = true; load() }
        }
    }

    private fun load() {
        daily = Repo.daily(this)
        jobs = Repo.jobs(this)
        synced = Repo.lastSync(this)
        error = Repo.lastError(this)
    }

    private fun refresh() {
        if (!signedIn || busy) return
        busy = true
        lifecycleScope.launch {
            withContext(Dispatchers.IO) { Repo.refresh(this@MainActivity) }
            load(); busy = false
        }
    }

    private fun markApplied(j: Job) {
        saving = saving + j.id
        lifecycleScope.launch {
            val ok = withContext(Dispatchers.IO) { runCatching { Repo.markApplied(this@MainActivity, j.id) }.getOrDefault(false) }
            if (ok) withContext(Dispatchers.IO) { Repo.refresh(this@MainActivity) } else error = "Couldn't save to Jobfolio. Try again."
            load(); saving = saving - j.id
        }
    }

    private fun signOut() {
        Api(this).signOut(); signedIn = false; JobWidget.updateAll(this)
    }

    private fun open(link: String) {
        if (link.startsWith("http")) startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link)))
    }
}
