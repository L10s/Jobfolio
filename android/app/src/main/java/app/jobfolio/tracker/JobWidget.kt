package app.jobfolio.tracker

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.widget.RemoteViews
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Home screen widget: today's applications against the target, what's ready to auto-apply, what needs you, and the site split. */
class JobWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { mgr.updateAppWidget(it, views(ctx)) }
        Sync.now(ctx)
    }

    companion object {
        const val YELLOW = 0xFFE4F23C.toInt()
        const val DIM = 0xFF333333.toInt()

        fun updateAll(ctx: Context) {
            val mgr = AppWidgetManager.getInstance(ctx)
            val ids = mgr.getAppWidgetIds(ComponentName(ctx, JobWidget::class.java))
            if (ids.isNotEmpty()) ids.forEach { mgr.updateAppWidget(it, views(ctx)) }
        }

        fun views(ctx: Context): RemoteViews {
            val v = RemoteViews(ctx.packageName, R.layout.widget_root)
            val d = Repo.daily(ctx)
            val date = LocalDate.now().format(DateTimeFormatter.ofPattern("d MMM", Locale.ENGLISH)).uppercase()
            v.setTextViewText(R.id.w_date, "TODAY · $date")
            v.setTextViewText(R.id.w_applied, d.applied.toString())
            v.setTextViewText(R.id.w_of, "/${d.max}")
            v.setTextViewText(R.id.w_target, if (Api(ctx).signedIn) d.targetLine else "Open the app to sign in")
            v.setImageViewBitmap(R.id.w_dots, dots(ctx, d.applied, d.min, d.max))
            v.setTextViewText(R.id.w_auto, d.auto.toString())
            v.setTextViewText(R.id.w_you, d.you.toString())
            v.setTextViewText(R.id.w_due, d.dueSoon.toString())
            v.setTextViewText(R.id.w_sites, Stats.SITES.filter { d.sites.getValue(it) > 0 }
                .joinToString("  ·  ") { "$it ${d.sites.getValue(it)}" }.ifEmpty { "No jobs lined up today" })
            val open = PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
            v.setOnClickPendingIntent(R.id.w_root, open)
            return v
        }

        /** One dot per application up to the target: yellow = applied, ringed dot = the daily minimum. */
        fun dots(ctx: Context, applied: Int, min: Int, max: Int): Bitmap {
            val dp = ctx.resources.displayMetrics.density
            val cols = 10
            val rows = (max + cols - 1) / cols
            val r = 3.5f * dp
            val step = 11f * dp
            val bmp = Bitmap.createBitmap((cols * step).toInt(), (rows * step).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
            val c = Canvas(bmp)
            val fill = Paint(Paint.ANTI_ALIAS_FLAG)
            val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 1.5f * dp; color = YELLOW }
            for (i in 0 until max) {
                val x = (i % cols) * step + step / 2
                val y = (i / cols) * step + step / 2
                fill.color = if (i < applied) YELLOW else DIM
                c.drawCircle(x, y, r, fill)
                if (i == min - 1 && i >= applied) c.drawCircle(x, y, r + 1.2f * dp, ring)
            }
            return bmp
        }
    }
}
