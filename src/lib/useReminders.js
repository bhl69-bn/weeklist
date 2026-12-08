import { useCallback, useEffect, useRef, useState } from "react";
import { isoDate } from "./dates.js";
import {
  buildReminderDigest,
  getReminderPermission,
  nextReminderAt,
  requestReminderPermission,
  scheduleNativeReminders,
  showTestReminder,
  showWebNotification,
} from "./reminders.js";
import { isNativeApp } from "./sync.js";

const native = isNativeApp();

/**
 * Keeps the reminder schedule in sync with the task list.
 *
 * Android gets a real OS-level schedule, so reminders arrive while the app is
 * closed. A browser cannot wake itself without push, so the web build arms a
 * timer for as long as the page is open.
 */
export function useReminders(tasks, settings) {
  const [permission, setPermission] = useState("prompt");
  const [error, setError] = useState("");
  const [nextAt, setNextAt] = useState(null);
  const [inexact, setInexact] = useState(false);

  const tasksRef = useRef(tasks);
  const settingsRef = useRef(settings);
  tasksRef.current = tasks;
  settingsRef.current = settings;

  const refreshPermission = useCallback(async () => {
    try {
      setPermission(await getReminderPermission());
    } catch {
      // Keep the previous value when the platform cannot be asked.
    }
  }, []);

  useEffect(() => {
    refreshPermission();
  }, [refreshPermission]);

  useEffect(() => {
    function onVisibilityChange() {
      if (!document.hidden) refreshPermission();
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [refreshPermission]);

  // Android: replace the seven-day alarm queue whenever options or tasks change.
  useEffect(() => {
    if (!native) return undefined;

    let cancelled = false;
    (async () => {
      try {
        const result = await scheduleNativeReminders(settings, tasks);
        if (cancelled) return;
        setNextAt(result.nextAt);
        setInexact(result.inexact);
        setError("");
      } catch (cause) {
        if (cancelled) return;
        setNextAt(null);
        setError(cause?.message ?? "Could not schedule reminders.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tasks, settings.enabled, settings.time]);

  // Web: one timer for the next occurrence. Re-armed after each delivery.
  useEffect(() => {
    if (native || !settings.enabled) return undefined;

    let stopped = false;
    let timer;
    let next = nextReminderAt(new Date(), settings.time);

    const arm = () => {
      if (stopped) return;
      const delay = Math.max(1000, next.getTime() - Date.now());

      timer = window.setTimeout(async () => {
        const digest = buildReminderDigest(
          tasksRef.current,
          isoDate(new Date()),
        );
        if (digest) {
          try {
            await showWebNotification(digest);
          } catch {
            // Permission can be revoked between arming and delivery.
          }
        }

        next = nextReminderAt(
          new Date(Date.now() + 60000),
          settingsRef.current.time,
        );
        arm();
      }, delay);
    };

    arm();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [settings.enabled, settings.time]);

  const requestPermission = useCallback(async () => {
    try {
      const result = await requestReminderPermission();
      setPermission(result);
      if (result === "granted") setError("");
      return result;
    } catch (cause) {
      setError(cause?.message ?? "Could not ask for notification permission.");
      return "denied";
    }
  }, []);

  const sendTest = useCallback(async () => {
    const result = await requestReminderPermission();
    setPermission(result);

    if (result !== "granted") {
      setError("Allow notifications first, then try again.");
      return false;
    }

    try {
      await showTestReminder(tasksRef.current);
      setError("");
      return true;
    } catch (cause) {
      setError(cause?.message ?? "Could not send the notification.");
      return false;
    }
  }, []);

  return {
    permission,
    error,
    nextAt,
    inexact,
    requestPermission,
    sendTest,
    refreshPermission,
  };
}
