package app.jobfolio.tracker

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Home screen widget: today's applications against the target, what's ready to auto-apply and what needs you. */
class JobWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { mgr.updateAppWidget(it, views(ctx)) }
        Sync.now(ctx)
    }

    companion object {
        fun updateAll(ctx: Context) {
            val mgr = AppWidgetManager.getInstance(ctx)
            val ids = mgr.getAppWidgetIds(ComponentName(ctx, JobWidget::class.java))
            if (ids.isNotEmpty()) ids.forEach { mgr.updateAppWidget(it, views(ctx)) }
        }

        fun views(ctx: Context): RemoteViews = build(ctx, Repo.daily(ctx), Api(ctx).signedIn, LocalDate.now())

        fun build(ctx: Context, d: Daily, signedIn: Boolean, today: LocalDate, tap: Boolean = true): RemoteViews {
            val v = RemoteViews(ctx.packageName, R.layout.widget_root)
            val dp = ctx.resources.displayMetrics.density
            v.setTextViewText(R.id.w_date, "Today · " + today.format(DateTimeFormatter.ofPattern("d MMM", Locale.ENGLISH)))
            v.setTextViewText(R.id.w_target, if (signedIn) d.targetLine else "Open the app to sign in")
            v.setTextViewText(R.id.w_applied, d.applied.toString())
            v.setTextViewText(R.id.w_auto, d.auto.toString())
            v.setTextViewText(R.id.w_you, d.you.toString())
            v.setTextViewText(R.id.w_you_lbl, if (d.dueSoon > 0) "need you · ${d.dueSoon} due" else "need you")
            v.setImageViewBitmap(R.id.w_rings, Look.rings(d, (180 * dp).toInt(), 26 * dp))
            if (tap) {
                val open = PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
                v.setOnClickPendingIntent(android.R.id.background, open)
            }
            return v
        }
    }
}
