import { useCallback, useEffect, useRef, useState } from "react";
import { isoDate } from "./dates.js";
import {
  areNotificationsEnabled,
  buildReminderDigest,
  getExactAlarmPermission,
  getReminderPermission,
  getScheduledReminders,
  LAST_REMINDER_KEY,
  nextReminderAt,
  openExactAlarmSettings,
  reminderKey,
  reminderTimeToday,
  requestReminderPermission,
  scheduleNativeReminders,
  showTestReminder,
  showWebNotification,
} from "./reminders.js";
import { isNativeApp } from "./sync.js";

// A missed browser reminder is still useful for a few hours after the fact.
const CATCH_UP_MS = 6 * 60 * 60 * 1000;

function readLastSent() {
  try {
    return window.localStorage.getItem(LAST_REMINDER_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeLastSent(key) {
  try {
    window.localStorage.setItem(LAST_REMINDER_KEY, key);
  } catch {
    // Storage can be blocked; reminders still work for this session.
  }
}

/**
 * Keeps the reminder schedule in sync with the task list.
 *
 * Android gets a real OS-level schedule, so reminders arrive while the app is
 * closed. A browser cannot wake itself without push, so the web build arms a
 * timer while the page is open and delivers a missed reminder when the tab
 * comes back after the chosen time.
 */
export function useReminders(tasks, settings) {
  // Read the platform per render: the Capacitor bridge is injected into the
  // WebView and can land just after the first module evaluation.
  const native = isNativeApp();

  const [permission, setPermission] = useState("prompt");
  const [exact, setExact] = useState(native ? "unknown" : "unsupported");
  const [scheduled, setScheduled] = useState(null);
  const [systemEnabled, setSystemEnabled] = useState(true);
  const [error, setError] = useState("");
  const [nextAt, setNextAt] = useState(null);
  const [wakeTick, setWakeTick] = useState(0);

  const tasksRef = useRef(tasks);
  const settingsRef = useRef(settings);
  const permissionRef = useRef("prompt");
  const lastSentRef = useRef("");

  tasksRef.current = tasks;
  settingsRef.current = settings;
  permissionRef.current = permission;

  useEffect(() => {
    lastSentRef.current = readLastSent();
  }, []);

  const refreshPermission = useCallback(async () => {
    try {
      const state = await getReminderPermission();
      permissionRef.current = state;
      setPermission(state);
      return state;
    } catch {
      // Keep the previous value when the platform cannot be asked.
      return permissionRef.current;
    }
  }, []);

  useEffect(() => {
    refreshPermission();
  }, [refreshPermission]);

  // Coming back to the app is the best moment to repair a stale schedule and
  // to deliver a reminder the browser could not show while it was asleep.
  useEffect(() => {
    function onWake() {
      if (document.hidden) return;
      refreshPermission();
      setWakeTick((tick) => tick + 1);
    }

    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, [refreshPermission]);

  // Android: replace the month-long alarm queue whenever options or tasks
  // change, and again whenever the app returns to the foreground.
  useEffect(() => {
    if (!native) return undefined;

    let cancelled = false;
    (async () => {
      try {
        const exactState = await getExactAlarmPermission();
        if (cancelled) return;
        setExact(exactState);

        const enabledAtSystem = await areNotificationsEnabled();
        if (cancelled) return;
        setSystemEnabled(enabledAtSystem);

        const result = await scheduleNativeReminders(settings, tasks, new Date(), {
          exact: exactState === "granted",
        });
        if (cancelled) return;

        setNextAt(result.nextAt);
        setScheduled(await getScheduledReminders());
        setError("");
      } catch (cause) {
        if (cancelled) return;
        setNextAt(null);
        setScheduled(await getScheduledReminders());
        setError(cause?.message ?? "Could not schedule reminders.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [native, tasks, settings.enabled, settings.time, wakeTick]);

  // Web: one timer for the next occurrence, plus a catch-up pass when the tab
  // wakes up after the reminder time has already gone by.
  useEffect(() => {
    if (native || !settings.enabled) return undefined;

    let stopped = false;
    let timer;

    // Returns true only when a notification was actually shown. Nothing is
    // shown on a day where every task is already done.
    async function deliver(date) {
      const digest = buildReminderDigest(tasksRef.current, isoDate(date));
      if (!digest) return false;

      try {
        await showWebNotification(digest);
        return true;
      } catch {
        // Permission can be revoked between arming and delivery.
        return false;
      }
    }

    async function catchUp() {
      if (stopped) return;

      const now = new Date();
      const at = reminderTimeToday(now, settingsRef.current.time);

      // Only the most recent check can be caught up, and only for a few hours.
      if (at > now) return;
      if (now.getTime() - at.getTime() > CATCH_UP_MS) return;

      const key = reminderKey(at);
      if (lastSentRef.current === key) return;

      // `deliver` checks the live browser permission, so this also works
      // before the async permission refresh has landed.
      if (await deliver(now)) {
        lastSentRef.current = key;
        writeLastSent(key);
      }
    }

    function arm() {
      if (stopped) return;

      const next = nextReminderAt(new Date(), settingsRef.current.time);
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        const now = new Date();
        if (await deliver(now)) {
          const key = reminderKey(now);
          lastSentRef.current = key;
          writeLastSent(key);
        }
        arm();
      }, Math.max(1000, next.getTime() - Date.now()));
    }

    catchUp().finally(arm);

    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [settings.enabled, settings.time, wakeTick]);

  const requestPermission = useCallback(async () => {
    try {
      const result = await requestReminderPermission();
      permissionRef.current = result;
      setPermission(result);
      if (result === "granted") setError("");
      return result;
    } catch (cause) {
      setError(cause?.message ?? "Could not ask for notification permission.");
      return "denied";
    }
  }, []);

  const allowExactAlarms = useCallback(async () => {
    try {
      const state = await openExactAlarmSettings();
      setExact(state);
      setError("");
      setWakeTick((tick) => tick + 1);
      return state;
    } catch (cause) {
      setError(cause?.message ?? "Could not open the alarm settings.");
      return exact;
    }
  }, [exact]);

  const sendTest = useCallback(async () => {
    try {
      const result = await requestReminderPermission();
      permissionRef.current = result;
      setPermission(result);

      if (result !== "granted") {
        setError("Allow notifications first, then try again.");
        return false;
      }

      if (!(await areNotificationsEnabled())) {
        setSystemEnabled(false);
        setError(
          "Android is blocking Weeklist notifications. Open Settings → Apps → Weeklist → Notifications, allow them, then tap Send test again.",
        );
        return false;
      }

      setSystemEnabled(true);
      await showTestReminder(tasksRef.current);
      setScheduled(await getScheduledReminders());
      setError("");
      return true;
    } catch (cause) {
      setError(cause?.message ?? "Could not send the notification.");
      return false;
    }
  }, []);

  /** Re-read permission, exact alarms, and what Android actually has queued. */
  const refresh = useCallback(async () => {
    await refreshPermission();
    if (!native) return null;

    try {
      setExact(await getExactAlarmPermission());
    } catch {
      // Keep the last known value.
    }

    setSystemEnabled(await areNotificationsEnabled());

    const list = await getScheduledReminders();
    setScheduled(list);
    return list;
  }, [native, refreshPermission]);

  return {
    permission,
    exact,
    error,
    nextAt,
    scheduled,
    systemEnabled,
    requestPermission,
    allowExactAlarms,
    sendTest,
    refresh,
    refreshPermission,
  };
}
