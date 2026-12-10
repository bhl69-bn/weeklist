import { LocalNotifications } from "@capacitor/local-notifications";
import { isoDate } from "./dates.js";
import { isNativeApp } from "./sync.js";

export const REMINDERS_KEY = "weeklist.reminders.v2";
const LEGACY_REMINDERS_KEY = "weeklist.reminders.v1";
export const LAST_REMINDER_KEY = "weeklist.reminder.sent.v1";
export const DEFAULT_REMINDERS = { enabled: false, time: "" };

/**
 * Reads the saved reminder switch. The previous build forced a clock time, so
 * the stored time is dropped during the one-time migration and the automatic
 * midday check takes over; only the on/off choice carries over.
 */
export function loadReminderSettings() {
  try {
    const stored = window.localStorage.getItem(REMINDERS_KEY);
    if (stored !== null) return normalizeReminders(JSON.parse(stored));

    const legacy = window.localStorage.getItem(LEGACY_REMINDERS_KEY);
    if (legacy !== null) {
      return normalizeReminders({ enabled: JSON.parse(legacy)?.enabled, time: "" });
    }
  } catch {
    // Unreadable or blocked storage falls back to the default below.
  }

  return DEFAULT_REMINDERS;
}

// The check itself is the interesting part: a task is nudged once it has been
// due for half a day and is still open. Midday is when a calendar day is half
// over, so that is the default check time. A custom time is optional.
export const HALF_DAY_HOURS = 12;
export const DEFAULT_REMINDER_TIME = "12:00";

// Notification ids are stable so re-scheduling replaces the previous batch
// instead of stacking duplicates. One check per day for 30 days keeps the
// reminders going for a month even if the app is never opened again.
export const REMINDER_DAYS = 30;
export const REMINDER_COUNT = REMINDER_DAYS;
export const REMINDER_IDS = Array.from(
  { length: REMINDER_COUNT },
  (_, index) => 1001 + index,
);
export const TEST_REMINDER_ID = 1099;
// A dedicated channel gives reminders heads-up importance, but a channel the
// user muted (or one the system refused to create) makes Android drop the
// notification while every JS call still succeeds. So the channel is only used
// when it demonstrably exists with a non-zero importance.
const CHANNEL_ID = "weeklist-reminders-v2";
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * A plugin call that never answers would otherwise leave the panel stuck on
 * "Working…" forever, which is exactly what a broken notification feature
 * looks like. Every bridge call gets a deadline so the UI can recover and say
 * what happened.
 */
function withTimeout(promise, ms, label) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            `${label} did not answer. Close Weeklist and open it again, then retry.`,
          ),
        ),
      ms,
    );
  });

  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

export function normalizeReminders(value) {
  return {
    enabled: Boolean(value?.enabled),
    // An empty time means "use the automatic midday check"; a valid clock time
    // is an optional override.
    time: TIME_RE.test(value?.time ?? "") ? value.time : "",
  };
}

/** The time the daily check actually runs at, automatic when unset. */
export function effectiveReminderTime(value) {
  return TIME_RE.test(value ?? "") ? value : DEFAULT_REMINDER_TIME;
}

export function parseReminderTime(value) {
  const match = TIME_RE.exec(effectiveReminderTime(value));
  return match
    ? { hour: Number(match[1]), minute: Number(match[2]) }
    : { hour: 12, minute: 0 };
}

/** "09:00" → "9:00am", matching the clock style used in the day headings. */
export function formatReminderTime(value) {
  const { hour, minute } = parseReminderTime(value);
  const display = hour % 12 === 0 ? 12 : hour % 12;
  return `${display}:${String(minute).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
}

/** The clock time of a Date, in the same style as the reminder setting. */
export function formatClockTime(at) {
  return formatReminderTime(
    `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`,
  );
}

/** Today's check moment, whether or not it has already passed. */
export function reminderTimeToday(now, time) {
  const { hour, minute } = parseReminderTime(time);
  const at = new Date(now);
  at.setHours(hour, minute, 0, 0);
  return at;
}

/** The next daily check, today or tomorrow. */
export function nextReminderAt(now, time) {
  const next = reminderTimeToday(now, time);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next;
}

/** Stable key for "this particular check already fired". */
export function reminderKey(at) {
  return `${isoDate(at)}T${String(at.getHours()).padStart(2, "0")}:${String(
    at.getMinutes(),
  ).padStart(2, "0")}`;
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
 * A payload that always says something, used by the Send test button so the
 * test works even on a clear day. Real reminders stay quiet when nothing is
 * waiting.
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
    const status = await withTimeout(
      LocalNotifications.checkPermissions(),
      15000,
      "Checking notification permission",
    );
    return normalizePermission(status.display);
  }

  if (typeof Notification === "undefined") return "unsupported";
  return normalizePermission(Notification.permission);
}

export async function requestReminderPermission() {
  if (isNativeApp()) {
    // The system dialog waits for the user, so allow plenty of time here.
    const status = await withTimeout(
      LocalNotifications.requestPermissions(),
      60000,
      "Requesting notification permission",
    );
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
    const status = await withTimeout(
      LocalNotifications.checkExactNotificationSetting(),
      15000,
      "Checking exact alarms",
    );
    return status?.exact_alarm === "granted" ? "granted" : "denied";
  } catch {
    return "unsupported";
  }
}

export async function openExactAlarmSettings() {
  if (!isNativeApp()) return "unsupported";

  const status = await withTimeout(
    LocalNotifications.changeExactNotificationSetting(),
    120000,
    "Opening exact alarm settings",
  );
  return status?.exact_alarm === "granted" ? "granted" : "denied";
}

/** Whether the native plugin can actually be reached from the WebView. */
export function hasNotificationPlugin() {
  const cap = globalThis.Capacitor;
  if (!cap) return false;

  return Boolean(
    cap.PluginHeaders?.some?.(
      (header) => header.name === "LocalNotifications",
    ),
  );
}

/**
 * What the device really has queued. The result is always reported back so the
 * panel can distinguish "nothing is queued" from "the bridge did not answer".
 */
export async function getScheduledReminders() {
  if (!isNativeApp()) {
    return { ok: false, items: [], error: "Not the Android app." };
  }

  try {
    const result = await withTimeout(
      LocalNotifications.getPending(),
      15000,
      "Reading Android's queue",
    );
    const items = (result?.notifications ?? [])
      .map((item) => ({
        id: item.id,
        date: item.extra?.date ?? null,
        at: item.schedule?.at ?? null,
      }))
      .sort((a, b) => a.id - b.id);

    return { ok: true, items, error: "" };
  } catch (cause) {
    return {
      ok: false,
      items: [],
      error: cause?.message ?? "Could not read the queue.",
    };
  }
}

/** Whether Android still allows Weeklist to post notifications at all. */
export async function areNotificationsEnabled() {
  if (!isNativeApp()) return true;

  try {
    const result = await withTimeout(
      LocalNotifications.areEnabled(),
      10000,
      "Checking Android notifications",
    );
    return result?.value !== false;
  } catch {
    // A failed probe should not block the reminder flow.
    return true;
  }
}

/**
 * Pick the channel to post on. `undefined` means "let the plugin use its own
 * default channel", which always exists. Android silently drops a notification
 * whose channel is missing or muted, so a channel is only returned after the
 * system confirms it is real and audible.
 */
async function selectChannel() {
  try {
    await withTimeout(
      LocalNotifications.createChannel({
        id: CHANNEL_ID,
        name: "Daily reminders",
        description: "A daily note about the tasks due today",
        importance: 4,
        visibility: 1,
        vibration: true,
      }),
      15000,
      "Creating the notification channel",
    );

    const result = await withTimeout(
      LocalNotifications.listChannels(),
      15000,
      "Reading notification channels",
    );
    const channel = (result?.channels ?? []).find(
      (item) => item.id === CHANNEL_ID,
    );

    if (channel && Number(channel.importance) > 0) return CHANNEL_ID;
  } catch {
    // Any channel trouble falls back to the default channel below.
  }

  return undefined;
}

function notificationBase(digest, exact, channelId) {
  return {
    title: digest.title,
    body: digest.body,
    ...(channelId ? { channelId } : {}),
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
  await withTimeout(
    LocalNotifications.cancel({
      notifications: REMINDER_IDS.map((id) => ({ id })),
    }),
    15000,
    "Clearing the old reminder queue",
  );

  if (!settings?.enabled) return { nextAt: null, count: 0, inexact: false };

  const channelId = await selectChannel();
  const first = nextReminderAt(now, settings.time);

  const notifications = [];
  for (let index = 0; index < REMINDER_COUNT; index += 1) {
    // One check a day, halfway through it. Days with nothing open get no
    // notification at all - a nudge only ever means "this is still waiting".
    const at = new Date(first);
    at.setDate(first.getDate() + index);
    const digest = buildReminderDigest(tasks, isoDate(at));
    if (!digest) continue;

    notifications.push({
      ...notificationBase(digest, exact, channelId),
      id: REMINDER_IDS[index],
      schedule: { at, allowWhileIdle: true },
      extra: { date: isoDate(at) },
    });
  }

  const result = await withTimeout(
    LocalNotifications.schedule({ notifications }),
    45000,
    "Scheduling the reminders",
  );

  return {
    nextAt: notifications[0]?.schedule.at ?? null,
    count: notifications.length,
    inexact: Boolean(result?.warning) || !exact,
  };
}

export async function showTestReminder(tasks) {
  const digest = buildDailyReminder(tasks, isoDate(new Date()));

  if (isNativeApp()) {
    const channelId = await selectChannel();
    // No `schedule` means "show it now" in the Android plugin. Going through
    // AlarmManager for a test is what made it look broken: an inexact alarm
    // can be held back for many minutes.
    await withTimeout(
      LocalNotifications.schedule({
        notifications: [
          {
            ...notificationBase(digest, false, channelId),
            id: TEST_REMINDER_ID,
          },
        ],
      }),
      20000,
      "Sending the test notification",
    );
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
