import { isoDate } from "./dates.js";
import { isNativeApp } from "./sync.js";

export const REMINDERS_KEY = "weeklist.reminders.v1";
export const LAST_REMINDER_KEY = "weeklist.reminder.sent.v1";
export const DEFAULT_REMINDERS = { enabled: false, time: "09:00" };

// Notification ids are stable so re-scheduling replaces the previous batch
// instead of stacking duplicates. 1001–1030 covers the next 30 days, which
// keeps reminders running for a month even if the app is never opened again.
export const REMINDER_DAYS = 30;
export const REMINDER_IDS = Array.from(
  { length: REMINDER_DAYS },
  (_, index) => 1001 + index,
);
export const TEST_REMINDER_ID = 1099;
const CHANNEL_ID = "weeklist-reminders";
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function normalizeReminders(value) {
  return {
    enabled: Boolean(value?.enabled),
    time: TIME_RE.test(value?.time ?? "")
      ? value.time
      : DEFAULT_REMINDERS.time,
  };
}

export function parseReminderTime(value) {
  const match = TIME_RE.exec(value ?? "");
  return match
    ? { hour: Number(match[1]), minute: Number(match[2]) }
    : { hour: 9, minute: 0 };
}

/** "09:00" → "9:00am", matching the clock style used in the day headings. */
export function formatReminderTime(value) {
  const { hour, minute } = parseReminderTime(value);
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return `${display}:${String(minute).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
}

/** Today's reminder moment, whether or not it has already passed. */
export function reminderTimeToday(now, time) {
  const { hour, minute } = parseReminderTime(time);
  const at = new Date(now);
  at.setHours(hour, minute, 0, 0);
  return at;
}

/** The next time the reminder should fire, today or tomorrow. */
export function nextReminderAt(now, time) {
  const next = reminderTimeToday(now, time);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next;
}

/**
 * Tasks that will be due on `dateIso`: everything still unfinished on that day
 * or on any earlier day. The app carries those earlier tasks forward when it
 * opens, so the reminder should count them even when the phone has been asleep.
 */
export function dueTasksFor(tasks, dateIso) {
  const due = [];

  for (const [key, list] of Object.entries(tasks ?? {}).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (key > dateIso) continue;
    for (const task of list) {
      if (!task.done && !task.deleted) due.push(task);
    }
  }

  return due;
}

/**
 * A short notification payload for the tasks due on a given day. Returns null
 * when nothing is due, so callers can decide whether to stay quiet.
 */
export function buildReminderDigest(tasks, dateIso) {
  const due = dueTasksFor(tasks, dateIso);
  if (due.length === 0) return null;

  const preview = due
    .slice(0, 3)
    .map((task) => task.title)
    .join(" · ");
  const more = due.length > 3 ? ` · +${due.length - 3} more` : "";

  return {
    count: due.length,
    title: `${due.length} task${due.length === 1 ? "" : "s"} due today`,
    body: `${preview}${more}`,
  };
}

/**
 * The payload for the daily reminder. It always returns something so a day
 * without tasks still produces the notification the user asked for — an empty
 * schedule is indistinguishable from a broken one.
 */
export function buildDailyReminder(tasks, dateIso) {
  return (
    buildReminderDigest(tasks, dateIso) ?? {
      count: 0,
      title: "Nothing due today",
      body: "Your list is clear. Open Weeklist to plan the week.",
    }
  );
}

function normalizePermission(state) {
  if (state === "granted" || state === "denied") return state;
  if (state === "unsupported") return "unsupported";
  return "prompt";
}

export async function getReminderPermission() {
  if (isNativeApp()) {
    const { LocalNotifications } = await import(
      "@capacitor/local-notifications"
    );
    const status = await LocalNotifications.checkPermissions();
    return normalizePermission(status.display);
  }

  if (typeof Notification === "undefined") return "unsupported";
  return normalizePermission(Notification.permission);
}

export async function requestReminderPermission() {
  if (isNativeApp()) {
    const { LocalNotifications } = await import(
      "@capacitor/local-notifications"
    );
    const status = await LocalNotifications.requestPermissions();
    return normalizePermission(status.display);
  }

  if (typeof Notification === "undefined") return "unsupported";
  return normalizePermission(await Notification.requestPermission());
}

/**
 * Android 12+ keeps exact alarms behind a separate "Alarms & reminders"
 * switch. Without it the system is free to delay a reminder, which feels like
 * a broken notification, so the panel offers to turn it on.
 */
export async function getExactAlarmPermission() {
  if (!isNativeApp()) return "unsupported";

  try {
    const { LocalNotifications } = await import(
      "@capacitor/local-notifications"
    );
    const status = await LocalNotifications.checkExactNotificationSetting();
    return status?.exact_alarm === "granted" ? "granted" : "denied";
  } catch {
    return "unsupported";
  }
}

export async function openExactAlarmSettings() {
  if (!isNativeApp()) return "unsupported";

  const { LocalNotifications } = await import(
    "@capacitor/local-notifications"
  );
  const status = await LocalNotifications.changeExactNotificationSetting();
  return status?.exact_alarm === "granted" ? "granted" : "denied";
}

async function nativeNotifications() {
  const { LocalNotifications } = await import(
    "@capacitor/local-notifications"
  );
  return LocalNotifications;
}

async function ensureChannel(LocalNotifications) {
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: "Daily reminders",
      description: "A daily note about the tasks due today",
      importance: 4,
      visibility: 1,
      vibration: true,
    });
  } catch {
    // Channels are Android-only; other platforms ignore this call.
  }
}

function notificationBase(digest, exact) {
  return {
    title: digest.title,
    body: digest.body,
    channelId: CHANNEL_ID,
    smallIcon: "ic_stat_weeklist",
    iconColor: "#3f6b57",
    // Scheduling an exact alarm while the permission is missing makes the
    // plugin jump into system settings mid-schedule. Stay inexact unless the
    // user has explicitly allowed exact alarms.
    isExactNotification: exact,
  };
}

/**
 * Android keeps its own alarm queue, so schedule the next month up front. Each
 * entry carries the tasks already planned for that day, which keeps the
 * notification meaningful even if the app is never opened that morning.
 */
export async function scheduleNativeReminders(
  settings,
  tasks,
  now = new Date(),
  { exact = false } = {},
) {
  const LocalNotifications = await nativeNotifications();

  await LocalNotifications.cancel({
    notifications: REMINDER_IDS.map((id) => ({ id })),
  });

  if (!settings?.enabled) return { nextAt: null, count: 0, inexact: false };

  const first = nextReminderAt(now, settings.time);

  const notifications = [];
  for (let index = 0; index < REMINDER_DAYS; index += 1) {
    const at = new Date(first);
    at.setDate(first.getDate() + index);
    const digest = buildDailyReminder(tasks, isoDate(at));

    notifications.push({
      ...notificationBase(digest, exact),
      id: REMINDER_IDS[index],
      schedule: { at, allowWhileIdle: true },
      extra: { date: isoDate(at) },
    });
  }

  await ensureChannel(LocalNotifications);

  try {
    const result = await LocalNotifications.schedule({ notifications });

    return {
      nextAt: notifications[0].schedule.at,
      count: notifications.length,
      inexact: Boolean(result?.warning) || !exact,
    };
  } catch (cause) {
    // Persist whatever the OS accepted before the failure; a permission
    // problem should reach the panel instead of an empty queue.
    throw cause;
  }
}

export async function showTestReminder(tasks) {
  const digest = buildDailyReminder(tasks, isoDate(new Date()));

  if (isNativeApp()) {
    const LocalNotifications = await nativeNotifications();
    await ensureChannel(LocalNotifications);
    await LocalNotifications.schedule({
      notifications: [
        {
          ...notificationBase(digest, false),
          id: TEST_REMINDER_ID,
          schedule: { at: new Date(Date.now() + 3000) },
        },
      ],
    });
    return;
  }

  await showWebNotification(digest);
}

export async function showWebNotification(digest) {
  if (
    typeof Notification === "undefined" ||
    Notification.permission !== "granted"
  ) {
    throw new Error("Notifications are not allowed in this browser.");
  }

  const options = {
    body: digest.body,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: "weeklist-due",
    renotify: true,
  };

  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) {
      await registration.showNotification(digest.title, options);
      return;
    }
  } catch {
    // Fall through to the plain constructor below.
  }

  new Notification(digest.title, options);
}
