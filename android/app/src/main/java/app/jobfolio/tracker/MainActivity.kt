package app.jobfolio.tracker

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val Bg = Color(0xFF16060A)
private val Card = Color(0xFF240A10)
private val Line = Color(0xFF3E1620)
private val Muted = Color(0xFFC09AA0)
private val Cream = Color(0xFFFBEDEB)
private val Red = Color(0xFFE9343D)       // logo red: brand colour, applied
private val Rose = Color(0xFFF59A94)      // ready to auto-apply
private val Gold = Color(0xFFF3B64A)      // needs you
private val SiteColor = mapOf("LinkedIn" to Red, "Naukri" to Rose, "Indeed" to Gold, "Other" to Color(0xFF7A4A52))

class MainActivity : ComponentActivity() {
    private var signedIn by mutableStateOf(false)
    private var daily by mutableStateOf<Daily?>(null)
    private var jobs by mutableStateOf<List<Job>>(emptyList())
    private var busy by mutableStateOf(false)
    private var error by mutableStateOf("")
    private var synced by mutableStateOf(0L)
    private var signInMsg by mutableStateOf("")

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        signedIn = Api(this).signedIn
        load()
        handleLogin(intent)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(primary = Red, background = Bg, surface = Card)) {
                Surface(Modifier.fillMaxSize(), color = Bg) {
                    if (signedIn) Home() else SignIn()
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleLogin(intent)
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

    override fun onResume() {
        super.onResume()
        refresh()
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

    private fun open(link: String) {
        if (link.startsWith("http")) startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link)))
    }

    @Composable
    private fun SignIn() {
        var email by remember { mutableStateOf("") }
        var password by remember { mutableStateOf("") }
        Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.Center) {
            Text("Job Tracker", fontSize = 30.sp, fontWeight = FontWeight.Bold, color = Cream)
            Text("Sign in to your Jobfolio account. The app reads Jobfolio directly, so it keeps working without Claude.",
                color = Muted, fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp, bottom = 24.dp))
            Button(
                onClick = { signInMsg = ""; startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(Api(this@MainActivity).googleUrl()))) },
                enabled = !busy,
                colors = ButtonDefaults.buttonColors(containerColor = Red, contentColor = Cream),
                modifier = Modifier.fillMaxWidth().height(52.dp),
            ) { Text(if (busy) "Signing in…" else "Continue with Google", fontWeight = FontWeight.Bold) }
            Text("Or use your Jobfolio email and password", color = Muted, fontSize = 13.sp, modifier = Modifier.padding(top = 24.dp, bottom = 8.dp))
            OutlinedTextField(email, { email = it.trim() }, label = { Text("Email") }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email), modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(password, { password = it }, label = { Text("Password") }, singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password), modifier = Modifier.fillMaxWidth())
            if (signInMsg.isNotEmpty()) Text(signInMsg, color = Red, fontSize = 13.sp, modifier = Modifier.padding(top = 10.dp))
            Spacer(Modifier.height(20.dp))
            Button(
                onClick = {
                    busy = true; signInMsg = ""
                    lifecycleScope.launch {
                        val ok = withContext(Dispatchers.IO) {
                            try { Api(this@MainActivity).signIn(email, password); Repo.refresh(this@MainActivity); true }
                            catch (e: Exception) { signInMsg = if (e is Api.HttpError && e.code == 400) "That email and password didn't match Jobfolio." else "Couldn't reach Jobfolio. Check your connection."; false }
                        }
                        busy = false
                        if (ok) { password = ""; signedIn = true; load() }
                    }
                },
                enabled = !busy && email.isNotEmpty() && password.isNotEmpty(),
                colors = ButtonDefaults.buttonColors(containerColor = Card, contentColor = Cream),
                modifier = Modifier.fillMaxWidth().height(52.dp),
            ) { Text(if (busy) "Signing in…" else "Sign in with password", fontWeight = FontWeight.Bold) }
        }
    }

    @Composable
    private fun Home() {
        val d = daily ?: return
        val zone = ZoneId.systemDefault()
        val today = LocalDate.now(zone)
        val needsYou = jobs.filter { it.laneNow == "you" }.sortedWith(compareBy(nullsLast<String>()) { it.due })
        val auto = jobs.filter { it.laneNow == "auto" }.sortedWith(compareBy(nullsLast<String>()) { it.due })
        val appliedToday = jobs.filter { !it.archived && it.submitted && it.appliedAt > 0 && LocalDate.ofInstant(Instant.ofEpochMilli(it.appliedAt), zone) == today }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item { TodayCard(d) }
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(when {
                        busy -> "Syncing with Jobfolio…"
                        error.isNotEmpty() -> "Couldn't sync. Showing the last copy."
                        synced > 0 -> "Synced " + DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH).format(Instant.ofEpochMilli(synced).atZone(zone))
                        else -> ""
                    }, color = Muted, fontSize = 12.sp, modifier = Modifier.weight(1f))
                    TextButton(onClick = { refresh() }) { Text("Refresh", color = Red) }
                }
            }
            item { Section("Needs you", needsYou.size, Gold, "Sign-ins, extra details, declarations or terms. Open the saved link when you're free.") }
            items(needsYou, key = { "y" + it.id }) { j -> JobRow(j, Gold, applyButton = true) }
            item { Section("Ready to auto-apply", auto.size, Rose, "Simple quick-apply forms. Claude can submit these from your Chrome when you're at your PC or on Remote Control. Ask in Claude when you sit down.") }
            items(auto, key = { "a" + it.id }) { j -> JobRow(j, Rose, applyButton = false) }
            item { Section("Applied today", appliedToday.size, Red, null) }
            items(appliedToday, key = { "t" + it.id }) { j -> JobRow(j, Red, applyButton = false, sub = if (j.appliedBy == "claude") "Applied by Claude" else "Applied") }
            item {
                TextButton(onClick = { Api(this@MainActivity).signOut(); signedIn = false; JobWidget.updateAll(this@MainActivity) }) {
                    Text("Sign out", color = Muted)
                }
            }
        }
    }

    @Composable
    private fun TodayCard(d: Daily) {
        val date = LocalDate.now().format(DateTimeFormatter.ofPattern("d MMM", Locale.ENGLISH))
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(28.dp)).background(Brush.linearGradient(listOf(Color(0xFF2C0A12), Color(0xFF14050A)))).padding(20.dp)) {
            Row {
                Column(Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Image(painterResource(R.drawable.ic_logo), contentDescription = null, modifier = Modifier.size(18.dp))
                        Text("  TODAY · ${date.uppercase()}", color = Muted, fontSize = 12.sp, letterSpacing = 1.5.sp)
                    }
                    Row(verticalAlignment = Alignment.Bottom) {
                        Text(d.applied.toString(), color = Cream, fontSize = 56.sp, fontWeight = FontWeight.Light)
                        Text("/${d.max}", color = Muted, fontSize = 20.sp, modifier = Modifier.padding(bottom = 12.dp, start = 4.dp))
                    }
                    Text(d.targetLine, color = Red, fontSize = 13.sp)
                }
                Rings(d, Modifier.size(110.dp))
            }
            Spacer(Modifier.height(14.dp))
            Dots(d)
            Spacer(Modifier.height(16.dp))
            Stat("Ready to auto-apply", d.auto, Rose)
            Stat("Needs you", d.you, Gold)
            Stat("Due in 2 days", d.dueSoon, Red)
            Spacer(Modifier.height(14.dp))
            SiteBar(d)
        }
    }

    /** Three rings, outside in: applied against the target, ready to auto-apply, needs you. */
    @Composable
    private fun Rings(d: Daily, modifier: Modifier) {
        val total = (d.applied + d.auto + d.you).coerceAtLeast(1).toFloat()
        Canvas(modifier) {
            val w = 9.dp.toPx()
            listOf(
                Triple(d.applied / d.max.toFloat(), Red, 0),
                Triple(d.auto / total, Rose, 1),
                Triple(d.you / total, Gold, 2),
            ).forEach { (frac, color, i) ->
                val inset = w / 2 + i * (w + 4.dp.toPx())
                val sz = androidx.compose.ui.geometry.Size(size.width - 2 * inset, size.height - 2 * inset)
                val tl = Offset(inset, inset)
                drawArc(Line, 0f, 360f, false, tl, sz, style = Stroke(w))
                drawArc(color, -90f, 360f * frac.coerceIn(0f, 1f), false, tl, sz, style = Stroke(w, cap = androidx.compose.ui.graphics.StrokeCap.Round))
            }
        }
    }

    @Composable
    private fun Dots(d: Daily) {
        Canvas(Modifier.fillMaxWidth().height((((d.max + 9) / 10) * 16).dp)) {
            val step = size.width / 10
            val r = 4.dp.toPx()
            for (i in 0 until d.max) {
                val c = Offset((i % 10) * step + step / 2, (i / 10) * 16.dp.toPx() + 8.dp.toPx())
                drawCircle(if (i < d.applied) Red else Line, r, c)
                if (i == d.min - 1 && i >= d.applied) drawCircle(Red, r + 2.dp.toPx(), c, style = Stroke(1.5.dp.toPx()))
            }
        }
    }

    @Composable
    private fun Stat(label: String, n: Int, color: Color) {
        Row(Modifier.fillMaxWidth().padding(vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(22.dp).clip(CircleShape).background(color.copy(alpha = 0.22f)), contentAlignment = Alignment.Center) {
                Box(Modifier.size(10.dp).clip(CircleShape).background(color))
            }
            Text(label.uppercase(), color = Cream, fontSize = 12.sp, letterSpacing = 1.2.sp, modifier = Modifier.padding(start = 12.dp).weight(1f))
            Text(n.toString(), color = Cream, fontSize = 22.sp)
        }
        HorizontalDivider(color = Line)
    }

    /** Today's jobs (applied and waiting) by site, as one segmented bar. */
    @Composable
    private fun SiteBar(d: Daily) {
        val total = d.sites.values.sum()
        if (total == 0) { Text("No jobs lined up today", color = Muted, fontSize = 12.sp); return }
        Row(Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(5.dp))) {
            Stats.SITES.filter { d.sites.getValue(it) > 0 }.forEach {
                Box(Modifier.weight(d.sites.getValue(it).toFloat()).fillMaxHeight().background(SiteColor.getValue(it)))
            }
        }
        Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Stats.SITES.filter { d.sites.getValue(it) > 0 }.forEach {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(SiteColor.getValue(it)))
                    Text(" $it ${d.sites.getValue(it)}", color = Muted, fontSize = 12.sp)
                }
            }
        }
    }

    @Composable
    private fun Section(title: String, n: Int, color: Color, note: String?) {
        Column(Modifier.padding(top = 14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(10.dp).clip(CircleShape).background(color))
                Text("  $title", color = Cream, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                Text("  $n", color = Muted, fontSize = 16.sp)
            }
            if (note != null) Text(note, color = Muted, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
        }
    }

    @Composable
    private fun JobRow(j: Job, color: Color, applyButton: Boolean, sub: String? = null) {
        var saving by remember { mutableStateOf(false) }
        val due = j.due?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
        val dueText = due?.let {
            val kind = if (j.earlyBird?.take(10) == it.toString()) "Early-bird" else "Apply by"
            "$kind " + it.format(DateTimeFormatter.ofPattern("d MMM", Locale.ENGLISH))
        }
        val soon = due != null && !due.isAfter(LocalDate.now().plusDays(2))
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Card).padding(14.dp)) {
            Text(j.role.ifEmpty { "Position not captured" }, color = Cream, fontSize = 16.sp, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(listOfNotNull(j.company.ifEmpty { null }, j.site, sub).joinToString(" · "), color = Muted, fontSize = 13.sp)
            if (dueText != null) Text(dueText, color = if (soon) Red else color, fontSize = 13.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(top = 2.dp))
            if (j.link.startsWith("http") || applyButton) Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (j.link.startsWith("http")) OutlinedButton(onClick = { open(j.link) }) { Text("Open link", color = Cream) }
                if (applyButton) Button(
                    onClick = {
                        saving = true
                        lifecycleScope.launch {
                            val ok = withContext(Dispatchers.IO) { runCatching { Repo.markApplied(this@MainActivity, j.id) }.getOrDefault(false) }
                            if (ok) withContext(Dispatchers.IO) { Repo.refresh(this@MainActivity) } else error = "Couldn't save to Jobfolio. Try again."
                            load(); saving = false
                        }
                    },
                    enabled = !saving,
                    colors = ButtonDefaults.buttonColors(containerColor = Red, contentColor = Cream),
                ) { Text(if (saving) "Saving…" else "I applied") }
            }
        }
    }
}
