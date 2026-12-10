import { registerPlugin } from "@capacitor/core";
import { isNativeApp } from "./sync.js";
import { snapshotForWidget } from "./widget-data.js";

/**
 * The Android home-screen widget renders outside the WebView, so it cannot read
 * the task list itself. Put a snapshot into shared storage whenever the list
 * changes and the widget redraws from it.
 *
 * Only the Android app has this plugin; in a browser the calls are skipped.
 */
const WeeklistWidget = registerPlugin("WeeklistWidget");

let warned = false;

export async function syncWidget(tasks) {
  if (!isNativeApp()) return;

  try {
    await WeeklistWidget.update({ tasks: snapshotForWidget(tasks) });
  } catch (cause) {
    // Never let a widget problem break the list itself. Warn once so the
    // console is not flooded while the user edits.
    if (!warned) {
      warned = true;
      console.warn("Could not update the Weeklist widget", cause);
    }
  }
}
