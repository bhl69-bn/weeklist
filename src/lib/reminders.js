import { isoDate } from "./dates.js";
import { isNativeApp } from "./sync.js";

export const REMINDERS_KEY = "weeklist.reminders.v1";
export const DEFAULT_REMINDERS = { enabled: false, time: "09:00" };

// Notification ids are stable so re-scheduling replaces the previous batch
// instead of stacking duplicates. 1001–1007 covers the next seven days.
export const REMINDER_IDS = [1001, 1002, 1003, 1004, 1005, 1006, 1007];
export const TEST_REMINDER_ID = 1099;
const CHANNEL_ID = "weeklist-reminders";
const REMINDER_DAYS = 7;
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

/** The next time the reminder should fire, today or tomorrow. */
export function nextReminderAt(now, time) {
  const { hour, minute } = parseReminderTime(time);
  const next = new Date(now);
  next.setHours(hour, minute, 0, 0);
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
 * when nothing is due, so a quiet day never produces an empty reminder.
 */
export function buildReminderDigest(tasks, dateIso) {
  const due = dueTasksFor(tasks, dateIso);
  if (due.length === 0) return null;

  const preview = due
    .slice(0, 3)
    .map((task) => task.title)
    .join(" · ");
  const more =
    due.length > 3 ? ` · +${due.length - 3} more` : "";

  return {
    count: due.length,
    title: `${due.length} task${due.length === 1 ? "" : "s"} due today`,
    body: `${preview}${more}`,
  };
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

function notificationBase(digest) {
  return {
    title: digest.title,
    body: digest.body,
    channelId: CHANNEL_ID,
    smallIcon: "ic_stat_weeklist",
    iconColor: "#3f6b57",
  };
}

/**
 * Android keeps its own alarm queue, so schedule the next seven days up front.
 * Each entry carries the tasks already planned for that day, which keeps the
 * notification meaningful even if the app is never opened that morning.
 */
export async function scheduleNativeReminders(settings, tasks, now = new Date()) {
  const LocalNotifications = await nativeNotifications();

  await LocalNotifications.cancel({
    notifications: REMINDER_IDS.map((id) => ({ id })),
  });

  if (!settings?.enabled) return { nextAt: null, count: 0, inexact: false };

  const { hour, minute } = parseReminderTime(settings.time);
  const first = new Date(now);
  first.setHours(hour, minute, 0, 0);
  if (first <= now) first.setDate(first.getDate() + 1);

  const notifications = [];
  for (let index = 0; index < REMINDER_DAYS; index += 1) {
    const at = new Date(first);
    at.setDate(first.getDate() + index);
    const digest = buildReminderDigest(tasks, isoDate(at));
    if (!digest) continue;

    notifications.push({
      ...notificationBase(digest),
      id: REMINDER_IDS[index],
      schedule: { at, allowWhileIdle: true },
      extra: { date: isoDate(at) },
    });
  }

  if (notifications.length === 0) {
    return { nextAt: null, count: 0, inexact: false };
  }

  await ensureChannel(LocalNotifications);
  const result = await LocalNotifications.schedule({ notifications });

  return {
    nextAt: notifications[0].schedule.at,
    count: notifications.length,
    inexact: Boolean(result?.warning),
  };
}

export async function showTestReminder(tasks) {
  const digest =
    buildReminderDigest(tasks, isoDate(new Date())) ?? {
      title: "Reminders are on",
      body: "Weeklist will let you know when tasks are due.",
    };

  if (isNativeApp()) {
    const LocalNotifications = await nativeNotifications();
    await ensureChannel(LocalNotifications);
    await LocalNotifications.schedule({
      notifications: [
        {
          ...notificationBase(digest),
          id: TEST_REMINDER_ID,
          schedule: { at: new Date(Date.now() + 2500) },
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
