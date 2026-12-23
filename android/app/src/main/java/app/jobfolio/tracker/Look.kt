package app.jobfolio.tracker

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/**
 * The look shared by the app and the widget, taken from Elton's four reference widgets:
 * true black cards, white type, grey secondary text, solid colour dots, and the
 * "rings around a white disc" from the first reference. Red comes from the griffin logo.
 */
object Look {
    const val BG = 0xFF000000.toInt()
    const val CARD = 0xFF141416.toInt()
    const val RAISED = 0xFF232327.toInt()
    const val LINE = 0xFF2A2A2F.toInt()
    const val TEXT = 0xFFFFFFFF.toInt()
    const val MUTED = 0xFF8E8E93.toInt()
    const val RED = 0xFFE9343D.toInt()     // logo red: applied
    const val ORANGE = 0xFFFF8A3D.toInt()  // ready to auto-apply
    const val AMBER = 0xFFFFC531.toInt()   // needs you

    /**
     * Three arcs around a white disc, drawn so they run off the bottom and right edges
     * like the first reference. Outside in: applied, ready to auto-apply, needs you,
     * each against the daily target, with its number in a badge at the arc's end.
     * [cornerPx] rounds the bottom-right corner so it sits inside a rounded card.
     */
    fun rings(d: Daily, sizePx: Int, cornerPx: Float): Bitmap {
        val s = sizePx.toFloat()
        val bmp = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        if (cornerPx > 0) {
            val clip = Path().apply {
                addRoundRect(RectF(0f, 0f, s, s), floatArrayOf(0f, 0f, 0f, 0f, cornerPx, cornerPx, 0f, 0f), Path.Direction.CW)
            }
            c.clipPath(clip)
        }
        val cx = 0.64f * s
        val cy = 0.68f * s
        val w = 0.095f * s
        val gap = 0.03f * s
        val start = 165f
        val range = 255f
        val max = d.max.coerceAtLeast(1).toFloat()
        val arcs = listOf(
            Triple(d.applied, RED, 0.56f * s),
            Triple(d.auto, ORANGE, 0.56f * s - (w + gap)),
            Triple(d.you, AMBER, 0.56f * s - 2 * (w + gap)),
        )
        val track = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = w; color = LINE; strokeCap = Paint.Cap.ROUND }
        val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = w; strokeCap = Paint.Cap.ROUND }
        val dot = Paint(Paint.ANTI_ALIAS_FLAG)
        val num = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = 0xFF000000.toInt(); textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD); textSize = 0.058f * s
        }
        for ((n, color, r) in arcs) {
            val box = RectF(cx - r, cy - r, cx + r, cy + r)
            c.drawArc(box, start, range, false, track)
            val sweep = range * min(n / max, 1f)
            fill.color = color
            if (n > 0) c.drawArc(box, start, sweep, false, fill)
            // Badge at the arc's end, kept where it can be seen.
            val a = Math.toRadians(min(start + sweep, 335f).toDouble())
            val bx = cx + r * cos(a).toFloat()
            val by = cy + r * sin(a).toFloat()
            dot.color = 0xFF000000.toInt()
            c.drawCircle(bx, by, 0.072f * s, dot)
            dot.color = color
            c.drawCircle(bx, by, 0.062f * s, dot)
            c.drawText(n.toString(), bx, by - (num.descent() + num.ascent()) / 2, num)
        }
        val disc = 0.56f * s - 2 * (w + gap) - w / 2 - gap
        dot.color = TEXT
        c.drawCircle(cx, cy, disc, dot)
        val big = Paint(num).apply { textSize = 0.20f * s }
        c.drawText(d.applied.toString(), cx, cy + 0.02f * s, big)
        val small = Paint(num).apply { textSize = 0.062f * s; letterSpacing = 0.08f }
        c.drawText("OF ${d.max}", cx, cy + 0.11f * s, small)
        return bmp
    }
}
