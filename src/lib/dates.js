import { nextStamp } from "./tasks.js";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

// The week runs Saturday → Friday, so Saturday is index 0.
export const WEEKDAY_NAMES = [
  "SATURDAY",
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
];

/** 0 for Saturday, 1 for Sunday, … 6 for Friday. */
function weekdayIndex(date) {
  return (date.getDay() + 1) % 7;
}

const SEED_TASKS = {
  MONDAY: [
    { title: "5km run", done: true },
    { title: "Read 10 pages" },
    { title: "Walk the dog" },
    { title: "Get groceries" },
    { title: "Design a to-do app(?)" },
  ],
  TUESDAY: [
    { title: "Reply to emails", done: true },
    { title: "Team meeting" },
    { title: "Finish project notes" },
  ],
  WEDNESDAY: [
    { title: "Morning workout" },
    { title: "Call the dentist" },
    { title: "Review app screens" },
  ],
  THURSDAY: [
    { title: "Pay utility bills", done: true },
    { title: "Buy office supplies" },
    { title: "Plan next week" },
  ],
  FRIDAY: [
    { title: "Submit weekly report" },
    { title: "Clean the workspace" },
    { title: "Movie night" },
  ],
  SATURDAY: [
    { title: "Do the laundry" },
    { title: "Meet friends for lunch" },
    { title: "Read a book" },
  ],
  SUNDAY: [
    { title: "Go for a morning walk" },
    { title: "Prepare meals for the week" },
    { title: "Call family" },
  ],
};

function pad2(value) {
  return String(value).padStart(2, "0");
}

export function isoDate(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseISODate(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(date, amount) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

/** Saturday-first start of the week, at local midnight. */
export function startOfWeek(date = new Date()) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (day.getDay() + 1) % 7;
  day.setDate(day.getDate() - offset);
  return day;
}

export function getWeekDays(offset = 0, now = new Date()) {
  const start = addDays(startOfWeek(now), offset * 7);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function weekdayName(date) {
  return WEEKDAY_NAMES[weekdayIndex(date)];
}

/** Matches the reference layout: "December, 2 2026". */
export function formatLongDate(date) {
  return `${MONTHS[date.getMonth()]}, ${date.getDate()} ${date.getFullYear()}`;
}

/** Matches the reference layout: "9:41am". */
export function formatClock(date) {
  const hour = date.getHours() % 12 === 0 ? 12 : date.getHours() % 12;
  const minutes = pad2(date.getMinutes());
  const period = date.getHours() < 12 ? "am" : "pm";
  return `${hour}:${minutes}${period}`;
}

export function formatWeekRange(days) {
  const first = days[0];
  const last = days[6];

  if (first.getFullYear() !== last.getFullYear()) {
    return `${MONTHS_SHORT[first.getMonth()]} ${first.getDate()}, ${first.getFullYear()} – ${MONTHS_SHORT[last.getMonth()]} ${last.getDate()}, ${last.getFullYear()}`;
  }

  if (first.getMonth() !== last.getMonth()) {
    return `${MONTHS_SHORT[first.getMonth()]} ${first.getDate()} – ${MONTHS_SHORT[last.getMonth()]} ${last.getDate()}, ${last.getFullYear()}`;
  }

  return `${MONTHS_SHORT[first.getMonth()]} ${first.getDate()} – ${last.getDate()}, ${last.getFullYear()}`;
}

export function weekPositionLabel(offset) {
  if (offset === 0) return "This week";
  if (offset === 1) return "Next week";
  if (offset === -1) return "Last week";
  if (offset > 1) return `In ${offset} weeks`;
  return `${Math.abs(offset)} weeks ago`;
}

export function daysApart(date, now = new Date()) {
  const a = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / 86400000);
}

export function relativeDay(date, now = new Date()) {
  const diff = daysApart(date, now);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1) return `In ${diff} days`;
  return `${Math.abs(diff)} days ago`;
}

export function createTaskId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `task-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/** "Sat, Dec 5" — used for the "From ..." label on carried tasks. */
export function formatTaskOrigin(iso, now = new Date()) {
  const date = parseISODate(iso);
  const weekday = WEEKDAY_NAMES[weekdayIndex(date)];
  const shortDay = `${weekday[0]}${weekday.slice(1, 3).toLowerCase()}`;
  const year =
    date.getFullYear() === now.getFullYear() ? "" : `, ${date.getFullYear()}`;

  return `${shortDay}, ${MONTHS_SHORT[date.getMonth()]} ${date.getDate()}${year}`;
}

/**
 * Move every unfinished task from a past day to the following day, repeating
 * until it reaches today. Completed tasks stay on the day they were finished.
 * The first day a task was carried from is stored as `origin`.
 */
export function rolloverTasks(tasks, todayIso) {
  const pastKeys = Object.keys(tasks)
    .filter((key) => key < todayIso)
    .sort();

  if (pastKeys.length === 0) return tasks;

  const today = parseISODate(todayIso);
  const next = { ...tasks };
  let cursor = parseISODate(pastKeys[0]);
  let changed = false;

  while (cursor < today) {
    const dateKey = isoDate(cursor);
    const list = next[dateKey] ?? [];
    const carried = list.filter((task) => !task.done && !task.deleted);

    if (carried.length > 0) {
      const targetKey = isoDate(addDays(cursor, 1));
      // Completed tasks stay put, and tombstones stay too: if this device has
      // not synced yet, the deletion still has to reach the other device.
      const remaining = list.filter((task) => task.done || task.deleted);

      if (remaining.length > 0) next[dateKey] = remaining;
      else delete next[dateKey];

      next[targetKey] = [
        ...(next[targetKey] ?? []),
        ...carried.map((task) => ({
          ...task,
          origin: task.origin ?? dateKey,
          // Moving days is a change like any other, so it has to win the next
          // merge against a device that still has the task on the old day.
          updatedAt: nextStamp(),
        })),
      ];
      changed = true;
    }

    cursor = addDays(cursor, 1);
  }

  return changed ? next : tasks;
}

/** First-run sample week, mirroring the reference template. */
export function createSeedTasks(now = new Date()) {
  const days = getWeekDays(0, now);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const seeded = {};

  days.forEach((day, index) => {
    const name = WEEKDAY_NAMES[index];
    seeded[isoDate(day)] = (SEED_TASKS[name] ?? []).map((task, taskIndex) => ({
      // Include the date so sample tasks from different weeks can never
      // collide when two devices merge their first-run data.
      id: `seed-${isoDate(day)}-${taskIndex}`,
      title: task.title,
      // Sample tasks in the past are shown as already done so they do not
      // all pile up on today when the app opens for the first time.
      done: Boolean(task.done) || day < today,
      updatedAt: 0,
    }));
  });

  return seeded;
}

