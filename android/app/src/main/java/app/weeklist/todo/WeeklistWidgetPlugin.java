package app.weeklist.todo;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Receives the task snapshot from the web layer and hands it to the home-screen
 * widget. The widget itself runs in the launcher process, so the list has to be
 * copied into shared storage instead of reading the WebView's localStorage.
 */
@CapacitorPlugin(name = "WeeklistWidget")
public class WeeklistWidgetPlugin extends Plugin {

    @PluginMethod
    public void update(PluginCall call) {
        JSArray tasks = call.getArray("tasks");
        if (tasks == null) {
            call.reject("A tasks array is required");
            return;
        }

        Context context = getContext();
        SharedPreferences prefs =
                context.getSharedPreferences(WeeklistWidgetProvider.PREFS, Context.MODE_PRIVATE);
        prefs.edit().putString(WeeklistWidgetProvider.KEY_TASKS, tasks.toString()).apply();

        WeeklistWidgetProvider.refreshAll(context);
        call.resolve();
    }
}
