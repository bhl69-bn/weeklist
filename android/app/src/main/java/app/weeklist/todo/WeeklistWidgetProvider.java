package app.weeklist.todo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * The "Weeklist today" home-screen widget. It shows the tasks that are still
 * open for today, plus anything carried over from earlier days, without opening
 * the app.
 *
 * The snapshot arrives from the WebView through WeeklistWidgetPlugin and lives
 * in SharedPreferences. Only unfinished tasks up to the current date are shown,
 * so the widget moves on at midnight by itself.
 */
public class WeeklistWidgetProvider extends AppWidgetProvider {

    public static final String PREFS = "weeklist_widget";
    public static final String KEY_TASKS = "tasks";

    private static final int DEFAULT_ROWS = 3;
    private static final int TALL_ROWS = 4;
    private static final int[] ROW_IDS = {
        R.id.widget_task_1,
        R.id.widget_task_2,
        R.id.widget_task_3,
        R.id.widget_task_4
    };

    private static final DateTimeFormatter DATE_FORMAT =
            DateTimeFormatter.ofPattern("EEE, MMM d", Locale.getDefault());

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            manager.updateAppWidget(id, build(context, rowsFor(manager, id)));
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);

        String action = intent.getAction();
        if (Intent.ACTION_DATE_CHANGED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            refreshAll(context);
        }
    }

    /** Redraw every placed widget from the latest snapshot. */
    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(
                new ComponentName(context, WeeklistWidgetProvider.class));

        for (int id : ids) {
            manager.updateAppWidget(id, build(context, rowsFor(manager, id)));
        }
    }

    private static int rowsFor(AppWidgetManager manager, int appWidgetId) {
        Bundle options = manager.getAppWidgetOptions(appWidgetId);
        int minHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
        return minHeight >= 250 ? TALL_ROWS : DEFAULT_ROWS;
    }

    private static RemoteViews build(Context context, int maxRows) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.weeklist_widget);
        LocalDate today = LocalDate.now();
        List<WidgetTasks.Task> tasks = readTasks(context);

        List<WidgetTasks.Task> due = WidgetTasks.dueToday(tasks, today);
        int doneToday = WidgetTasks.doneToday(tasks, today);

        views.setTextViewText(R.id.widget_date, today.format(DATE_FORMAT));

        boolean empty = due.isEmpty();
        String count;
        if (empty) {
            count = doneToday > 0 ? "All done for today" : "All clear";
            views.setTextColor(R.id.widget_count, context.getColor(R.color.widget_muted));
        } else {
            count = due.size() + (due.size() == 1 ? " task left" : " tasks left");
            if (doneToday > 0) count += " \u00B7 " + doneToday + " done";
            views.setTextColor(R.id.widget_count, context.getColor(R.color.widget_accent));
        }
        views.setTextViewText(R.id.widget_count, count);

        views.setViewVisibility(R.id.widget_empty, empty ? View.VISIBLE : View.GONE);
        if (empty) {
            views.setTextViewText(
                    R.id.widget_empty,
                    doneToday > 0 ? "Everything is done" : "Nothing due today");
        }

        int shown = 0;
        for (int index = 0; index < ROW_IDS.length; index++) {
            int id = ROW_IDS[index];

            if (empty || index >= maxRows || index >= due.size()) {
                views.setViewVisibility(id, View.GONE);
                continue;
            }

            views.setTextViewText(id, WidgetTasks.rowLabel(due.get(index), today));
            views.setViewVisibility(id, View.VISIBLE);
            shown += 1;
        }

        int remaining = empty ? 0 : due.size() - shown;
        if (remaining > 0) {
            views.setTextViewText(R.id.widget_more, "+" + remaining + " more");
            views.setViewVisibility(R.id.widget_more, View.VISIBLE);
        } else {
            views.setViewVisibility(R.id.widget_more, View.GONE);
        }

        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pending = PendingIntent.getActivity(
                context,
                0,
                open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, pending);

        return views;
    }

    private static List<WidgetTasks.Task> readTasks(Context context) {
        SharedPreferences prefs =
                context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_TASKS, "[]");
        List<WidgetTasks.Task> tasks = new ArrayList<>();

        try {
            JSONArray array = new JSONArray(raw);
            for (int index = 0; index < array.length(); index += 1) {
                JSONObject item = array.optJSONObject(index);
                if (item == null) continue;

                String title = item.optString("title", "").trim();
                String date = item.optString("date", "");
                if (title.isEmpty() || date.length() != 10) continue;

                tasks.add(new WidgetTasks.Task(
                        title,
                        item.optBoolean("done", false),
                        date,
                        item.optString("origin", "")));
            }
        } catch (Exception ignored) {
            // A broken snapshot should leave the widget empty, not crash it.
        }

        return tasks;
    }
}
