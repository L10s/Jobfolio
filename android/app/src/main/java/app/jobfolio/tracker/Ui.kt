package app.jobfolio.tracker

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

private val Bg = Color(Look.BG)
private val Card = Color(Look.CARD)
private val Raised = Color(Look.RAISED)
private val Line = Color(Look.LINE)
private val White = Color(Look.TEXT)
private val Muted = Color(Look.MUTED)
private val Red = Color(Look.RED)
private val Orange = Color(Look.ORANGE)
private val Amber = Color(Look.AMBER)
private val SiteColor = mapOf(
    "LinkedIn" to Color(0xFF3B82F6), "Naukri" to Color(0xFF8B7CF6),
    "Indeed" to Color(0xFF5BC0DE), "Other" to Color(0xFF6B6B72),
)
private val dayFmt = DateTimeFormatter.ofPattern("d MMM", Locale.ENGLISH)

/** Everything the home screen shows, so it can be drawn without a live account. */
data class HomeState(
    val daily: Daily,
    val needsYou: List<Job>,
    val auto: List<Job>,
    val appliedToday: List<Job>,
    val today: LocalDate,
    val status: String,
    val saving: Set<String> = emptySet(),
)

@Composable
fun SignInScreen(busy: Boolean, message: String, onGoogle: () -> Unit, onPassword: (String, String) -> Unit) {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    Column(
        Modifier.fillMaxSize().background(Bg).padding(horizontal = 24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Image(painterResource(R.drawable.ic_logo), null, Modifier.size(88.dp))
        Text("Job Tracker", color = White, fontSize = 32.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 18.dp))
        Text(
            "Your daily applications, synced with Jobfolio.",
            color = Muted, fontSize = 15.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 6.dp, bottom = 36.dp),
        )
        Pill(if (busy) "Signing in…" else "Continue with Google", bg = White, fg = Color.Black, big = true, enabled = !busy, onClick = onGoogle)
        Text("or use your Jobfolio password", color = Muted, fontSize = 13.sp, modifier = Modifier.padding(top = 28.dp, bottom = 12.dp))
        Field(email, { email = it.trim() }, "Email", KeyboardType.Email, secret = false)
        Spacer(Modifier.height(10.dp))
        Field(password, { password = it }, "Password", KeyboardType.Password, secret = true)
        if (message.isNotEmpty()) Text(message, color = Red, fontSize = 13.sp, modifier = Modifier.padding(top = 12.dp))
        Spacer(Modifier.height(14.dp))
        Pill(
            if (busy) "Signing in…" else "Sign in", bg = Raised, fg = White, big = true,
            enabled = !busy && email.isNotEmpty() && password.isNotEmpty(),
        ) { onPassword(email, password) }
    }
}

@Composable
fun HomeScreen(
    s: HomeState,
    onRefresh: () -> Unit,
    onOpen: (Job) -> Unit,
    onApplied: (Job) -> Unit,
    onSignOut: () -> Unit,
) {
    val d = s.daily
    LazyColumn(
        Modifier.fillMaxSize().background(Bg),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Image(painterResource(R.drawable.ic_logo), null, Modifier.size(30.dp))
                Column(Modifier.padding(start = 10.dp).weight(1f)) {
                    Text("Job Tracker", color = White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    if (s.status.isNotEmpty()) Text(s.status, color = Muted, fontSize = 12.sp)
                }
                Pill("Refresh", bg = Raised, fg = White, onClick = onRefresh)
            }
        }
        item { TodayCard(d, s.today) }
        item { GoalCard(d) }
        item { AppliedCard(d) }
        item { Header("Needs you", s.needsYou.size, Amber, "Sign-ins, extra questions or terms. Open the link when you're free.") }
        item {
            JobList(s.needsYou, "Nothing is waiting on you.") { j ->
                JobRow(j, s.today, Amber, trailing = dueChip(j, s.today)) {
                    if (j.link.startsWith("http")) Pill("Open link", bg = Raised, fg = White) { onOpen(j) }
                    Pill(if (j.id in s.saving) "Saving…" else "I applied", bg = Red, fg = White, enabled = j.id !in s.saving) { onApplied(j) }
                }
            }
        }
        item { Header("Ready to auto-apply", s.auto.size, Orange, "Quick-apply forms Claude can send from your Chrome when you're at your PC.") }
        item {
            JobList(s.auto, "No quick-apply jobs lined up.") { j ->
                JobRow(j, s.today, Orange, trailing = dueChip(j, s.today)) {
                    if (j.link.startsWith("http")) Pill("Open link", bg = Raised, fg = White) { onOpen(j) }
                }
            }
        }
        item { Header("Applied today", s.appliedToday.size, Red, null) }
        item {
            JobList(s.appliedToday, "Nothing sent yet today.") { j ->
                JobRow(j, s.today, Red, trailing = (if (j.appliedBy == "claude") "By Claude" else "By you") to White)
            }
        }
        item {
            Text(
                "Sign out", color = Muted, fontSize = 14.sp,
                modifier = Modifier.fillMaxWidth().padding(top = 8.dp).clickable(onClick = onSignOut).padding(12.dp),
                textAlign = TextAlign.Center,
            )
        }
    }
}

/** The widget, at full size: title and three counts on the left, rings running off the corner on the right. */
@Composable
private fun TodayCard(d: Daily, today: LocalDate) {
    val density = LocalDensity.current
    val ringsDp = 176.dp
    val rings = remember(d) { with(density) { Look.rings(d, ringsDp.roundToPx(), 28.dp.toPx()) }.asImageBitmap() }
    Row(Modifier.fillMaxWidth().height(ringsDp).clip(RoundedCornerShape(28.dp)).background(Card)) {
        Column(Modifier.weight(1f).fillMaxHeight().padding(start = 20.dp, top = 18.dp, bottom = 18.dp)) {
            Text("Today · ${today.format(dayFmt)}", color = White, fontSize = 22.sp, fontWeight = FontWeight.Bold, maxLines = 1)
            Text(d.targetLine, color = Red, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp))
            Spacer(Modifier.weight(1f))
            Stat(R.drawable.ic_dot_applied, d.applied, "applied")
            Stat(R.drawable.ic_dot_auto, d.auto, "auto-ready")
            Stat(R.drawable.ic_dot_you, d.you, "need you")
        }
        Image(rings, null, Modifier.size(ringsDp))
    }
}

@Composable
private fun Stat(icon: Int, n: Int, label: String) {
    Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Image(painterResource(icon), null, Modifier.size(24.dp))
        Text(n.toString(), color = White, fontSize = 19.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(start = 10.dp))
        Text(label, color = Muted, fontSize = 14.sp, modifier = Modifier.padding(start = 6.dp), maxLines = 1)
    }
}

/** A track with stops at zero, the daily minimum and the target, filled up to today's count (third reference). */
@Composable
private fun GoalCard(d: Daily) {
    val max = d.max.coerceAtLeast(1)
    val frac = (d.applied.toFloat() / max).coerceIn(0f, 1f)
    val title = when {
        d.applied >= d.max -> "Target reached"
        d.applied >= d.min -> "Minimum reached"
        else -> "${d.min - d.applied} more to your minimum"
    }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(28.dp)).background(Card).padding(20.dp)) {
        Text(title, color = White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
        Text("${d.applied} of ${d.max} sent today · minimum ${d.min}", color = Muted, fontSize = 14.sp, modifier = Modifier.padding(top = 2.dp, bottom = 16.dp))
        BoxWithConstraints(Modifier.fillMaxWidth().height(34.dp)) {
            val w = maxWidth
            val stop = 34.dp
            Box(Modifier.align(Alignment.CenterStart).fillMaxWidth().height(20.dp).clip(RoundedCornerShape(10.dp)).background(Raised))
            if (frac > 0f) Box(
                Modifier.align(Alignment.CenterStart).width(stop / 2 + (w - stop) * frac).height(20.dp)
                    .clip(RoundedCornerShape(10.dp)).background(Red),
            )
            listOf(0 to "0", d.min to "${d.min}", d.max to "${d.max}").forEach { (at, label) ->
                val reached = d.applied >= at
                Box(
                    Modifier.offset(x = (w - stop) * (at.toFloat() / max)).size(stop).clip(CircleShape)
                        .background(if (reached) Red else Raised),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(Modifier.size(stop - 6.dp).clip(CircleShape).background(if (reached) Color(0xFFFF5A62) else Color(0xFF34343A)), contentAlignment = Alignment.Center) {
                        Text(label, color = if (reached) White else Muted, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 8.dp)) {
            Text("Start", color = Muted, fontSize = 12.sp, modifier = Modifier.weight(1f))
            Text("Minimum", color = Muted, fontSize = 12.sp, modifier = Modifier.weight(1f), textAlign = TextAlign.Center)
            Text("Target", color = Muted, fontSize = 12.sp, modifier = Modifier.weight(1f), textAlign = TextAlign.End)
        }
    }
}

/** Second reference: a big number with a dot grid, and a list of sites with coloured dots. */
@Composable
private fun AppliedCard(d: Daily) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(28.dp)).background(Card).padding(20.dp)) {
        Column(Modifier.weight(1f)) {
            Text("APPLIED TODAY", color = Muted, fontSize = 12.sp, letterSpacing = 1.4.sp)
            Text(d.applied.toString(), color = White, fontSize = 64.sp, fontWeight = FontWeight.Light, lineHeight = 70.sp)
            Text(if (d.byClaude > 0) "${d.byClaude} by Claude" else " ", color = Muted, fontSize = 13.sp)
            Spacer(Modifier.height(10.dp))
            Dots(d)
        }
        Column(Modifier.weight(1.2f).padding(start = 16.dp)) {
            Text("TODAY BY SITE", color = Muted, fontSize = 12.sp, letterSpacing = 1.4.sp, modifier = Modifier.padding(bottom = 6.dp))
            Stats.SITES.forEachIndexed { i, site ->
                if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
                Row(Modifier.fillMaxWidth().height(38.dp), verticalAlignment = Alignment.CenterVertically) {
                    Initial(site, SiteColor.getValue(site), 24.dp)
                    Text(site.uppercase(), color = White, fontSize = 12.sp, letterSpacing = 1.2.sp, modifier = Modifier.padding(start = 10.dp).weight(1f))
                    Text(d.sites.getValue(site).toString(), color = White, fontSize = 18.sp)
                }
            }
        }
    }
}

@Composable
private fun Dots(d: Daily) {
    val cols = 5
    val rows = (d.max + cols - 1) / cols
    Canvas(Modifier.width(100.dp).height((rows * 14).dp)) {
        val step = 14.dp.toPx()
        val r = 4.dp.toPx()
        for (i in 0 until d.max) {
            val c = Offset((i % cols) * step + step / 2, (i / cols) * step + step / 2)
            drawCircle(if (i < d.applied) Red else Raised, r, c)
            if (i == d.min - 1 && i >= d.applied) drawCircle(Red, r, c, style = Stroke(1.5.dp.toPx()))
        }
    }
}

@Composable
private fun Header(title: String, n: Int, color: Color, note: String?) {
    Column(Modifier.padding(top = 14.dp, start = 4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(title, color = White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            Box(Modifier.padding(start = 10.dp).clip(RoundedCornerShape(50)).background(color).padding(horizontal = 10.dp, vertical = 2.dp)) {
                Text(n.toString(), color = Color.Black, fontSize = 14.sp, fontWeight = FontWeight.Bold)
            }
        }
        if (note != null) Text(note, color = Muted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp))
    }
}

@Composable
private fun JobList(jobs: List<Job>, empty: String, row: @Composable (Job) -> Unit) {
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(28.dp)).background(Card)) {
        if (jobs.isEmpty()) Text(empty, color = Muted, fontSize = 15.sp, modifier = Modifier.padding(20.dp))
        jobs.forEachIndexed { i, j ->
            if (i > 0) Box(Modifier.padding(start = 72.dp).fillMaxWidth().height(1.dp).background(Line))
            row(j)
        }
    }
}

/** Fourth reference: round badge, two lines of text, a grey pill at the end. */
@Composable
private fun JobRow(j: Job, today: LocalDate, accent: Color, trailing: Pair<String, Color>?, actions: (@Composable RowScope.() -> Unit)? = null) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Initial(j.site, SiteColor.getValue(j.site), 42.dp)
            Column(Modifier.padding(start = 14.dp).weight(1f)) {
                Text(j.role.ifEmpty { "Position not captured" }, color = White, fontSize = 17.sp, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(listOfNotNull(j.company.ifEmpty { null }, j.site).joinToString(" · "), color = Muted, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (trailing != null) Box(Modifier.padding(start = 8.dp).clip(RoundedCornerShape(50)).background(Raised).padding(horizontal = 12.dp, vertical = 6.dp)) {
                Text(trailing.first, color = trailing.second, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        if (actions != null) Row(Modifier.padding(start = 56.dp, top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), content = actions)
    }
}

/** "24 Dec" in a pill, amber when it's within two days. */
private fun dueChip(j: Job, today: LocalDate): Pair<String, Color>? {
    val due = j.due?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: return null
    val early = j.earlyBird?.take(10) == due.toString()
    val text = (if (early) "Early " else "Due ") + due.format(dayFmt)
    return text to (if (!due.isAfter(today.plusDays(2))) Amber else White)
}

@Composable
private fun Initial(site: String, color: Color, size: Dp) {
    Box(Modifier.size(size).clip(CircleShape).background(color), contentAlignment = Alignment.Center) {
        Text(site.take(1), color = White, fontSize = (size.value * 0.42f).sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun Pill(text: String, bg: Color, fg: Color, big: Boolean = false, enabled: Boolean = true, onClick: () -> Unit) {
    Box(
        (if (big) Modifier.fillMaxWidth().height(56.dp) else Modifier.height(36.dp))
            .clip(RoundedCornerShape(50)).background(if (enabled) bg else bg.copy(alpha = 0.4f))
            .clickable(enabled = enabled, onClick = onClick).padding(horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, color = if (enabled) fg else fg.copy(alpha = 0.6f), fontSize = if (big) 17.sp else 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun Field(value: String, onChange: (String) -> Unit, hint: String, type: KeyboardType, secret: Boolean) {
    Box(Modifier.fillMaxWidth().height(56.dp).clip(RoundedCornerShape(28.dp)).background(Card).padding(horizontal = 22.dp), contentAlignment = Alignment.CenterStart) {
        if (value.isEmpty()) Text(hint, color = Muted, fontSize = 16.sp)
        BasicTextField(
            value, onChange, singleLine = true,
            textStyle = TextStyle(color = White, fontSize = 16.sp),
            cursorBrush = SolidColor(Red),
            visualTransformation = if (secret) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
            keyboardOptions = KeyboardOptions(keyboardType = type),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}
