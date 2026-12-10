import assert from "node:assert/strict";
import {
  WEEKDAY_NAMES,
  formatWeekRange,
  getWeekDays,
  isoDate,
  startOfWeek,
  weekdayName,
} from "../src/lib/dates.js";
import {
  buildDailyReminder,
  buildReminderDigest,
  dueTasksFor,
  formatClockTime,
  formatReminderSchedule,
  formatReminderTime,
  nextReminderAt,
  normalizeReminders,
  parseReminderTime,
  reminderKey,
  reminderMoments,
  reminderTimeToday,
} from "../src/lib/reminders.js";

/**
 * Saturday-first week geometry plus the pure reminder helpers. Both are
 * timezone-sensitive, so every date is built from local calendar parts.
 *
 * Run with `npm test`.
 */

/* ---------------- Saturday-first week ---------------- */
{
  const wednesday = new Date(2026, 11, 9, 15, 30); // Wed, Dec 9 2026
  const start = startOfWeek(wednesday);
  assert.equal(isoDate(start), "2026-12-05", "week starts on Saturday");
  assert.equal(start.getHours(), 0);
  assert.equal(start.getMinutes(), 0);

  const days = getWeekDays(0, wednesday);
  assert.deepEqual(
    days.map(isoDate),
    [
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
    ],
  );
  assert.deepEqual(
    days.map(weekdayName),
    [
      "SATURDAY",
      "SUNDAY",
      "MONDAY",
      "TUESDAY",
      "WEDNESDAY",
      "THURSDAY",
      "FRIDAY",
    ],
  );
  assert.deepEqual(WEEKDAY_NAMES, days.map(weekdayName));
  assert.equal(formatWeekRange(days), "Dec 5 – 11, 2026");

  const nextWeek = getWeekDays(1, wednesday);
  assert.equal(isoDate(nextWeek[0]), "2026-12-12");
  assert.equal(isoDate(nextWeek[6]), "2026-12-18");

  // On a Saturday the current week still starts that same day.
  const saturday = new Date(2026, 11, 5, 9, 0);
  assert.equal(isoDate(startOfWeek(saturday)), "2026-12-05");

  // On a Friday it is the last day of the current week.
  const friday = new Date(2026, 11, 11, 23, 59);
  assert.equal(isoDate(startOfWeek(friday)), "2026-12-05");
  console.log("saturday-first week: ok");
}

/* ---------------- reminder settings ---------------- */
{
  assert.deepEqual(normalizeReminders({ enabled: true, time: "18:45" }), {
    enabled: true,
    time: "18:45",
  });
  assert.deepEqual(normalizeReminders({ enabled: 1, time: "99:99" }), {
    enabled: true,
    time: "09:00",
  });
  assert.deepEqual(normalizeReminders(null), {
    enabled: false,
    time: "09:00",
  });

  assert.deepEqual(parseReminderTime("07:05"), { hour: 7, minute: 5 });
  assert.deepEqual(parseReminderTime("nope"), { hour: 9, minute: 0 });
  assert.equal(formatReminderTime("07:05"), "7:05am");
  assert.equal(formatReminderTime("00:00"), "12:00am");
  assert.equal(formatReminderTime("12:30"), "12:30pm");
  assert.equal(formatReminderTime("18:45"), "6:45pm");
  console.log("reminder settings: ok");
}

/* ---------------- next occurrence ---------------- */
{
  const morning = new Date(2026, 11, 9, 8, 0);
  const firstUp = nextReminderAt(morning, "09:00");
  assert.equal(isoDate(firstUp), "2026-12-09", "later today");
  assert.equal(firstUp.getHours(), 9);

  const between = new Date(2026, 11, 9, 12, 0);
  const afternoon = nextReminderAt(between, "09:00");
  assert.equal(isoDate(afternoon), "2026-12-09");
  assert.equal(afternoon.getHours(), 21, "the second nudge is 12 hours later");

  const evening = new Date(2026, 11, 9, 21, 15);
  const tomorrow = nextReminderAt(evening, "09:00");
  assert.equal(isoDate(tomorrow), "2026-12-10");
  assert.equal(tomorrow.getHours(), 9, "tomorrow's first nudge");

  const exact = new Date(2026, 11, 9, 9, 0, 0, 0);
  const afterExact = nextReminderAt(exact, "09:00");
  assert.equal(
    isoDate(afterExact),
    "2026-12-09",
    "the current minute has already started",
  );
  assert.equal(afterExact.getHours(), 21);

  const later = reminderTimeToday(new Date(2026, 11, 9, 21, 15), "09:00");
  assert.equal(isoDate(later), "2026-12-09");
  assert.equal(later.getHours(), 9);

  const moments = reminderMoments(new Date(2026, 11, 9, 8, 0), "09:00");
  assert.deepEqual(
    moments.map((at) => at.getHours()),
    [9, 21],
    "two nudges a day",
  );
  assert.equal(
    moments[1].getTime() - moments[0].getTime(),
    12 * 3600 * 1000,
    "twelve hours apart",
  );

  // A late time pushes the second nudge past midnight, which is fine.
  const late = reminderMoments(new Date(2026, 11, 9, 8, 0), "20:00");
  assert.equal(isoDate(late[0]), "2026-12-09");
  assert.equal(isoDate(late[1]), "2026-12-10");
  assert.equal(late[1].getHours(), 8);

  assert.equal(formatReminderSchedule("09:00"), "9:00am and 9:00pm");
  assert.equal(formatReminderSchedule("20:30"), "8:30pm and 8:30am");
  assert.equal(formatClockTime(new Date(2026, 11, 9, 21, 0)), "9:00pm");
  assert.equal(
    reminderKey(new Date(2026, 11, 9, 9, 0)),
    "2026-12-09T09:00",
    "each nudge has its own dedupe key",
  );
  console.log("next reminder: ok");
}

/* ---------------- digest ---------------- */
{
  const tasks = {
    "2026-12-09": [
      { id: "a", title: "Walk the dog", done: false, updatedAt: 1 },
      { id: "b", title: "Pay bills", done: false, updatedAt: 2 },
      { id: "c", title: "Read", done: false, updatedAt: 3 },
      { id: "d", title: "Stretch", done: false, updatedAt: 4 },
      { id: "e", title: "Water plants", done: false, updatedAt: 5 },
      { id: "done", title: "Finished", done: true, updatedAt: 6 },
      { id: "gone", title: "Deleted", done: false, deleted: true, updatedAt: 7 },
    ],
  };

  assert.equal(dueTasksFor(tasks, "2026-12-09").length, 5);
  assert.equal(
    dueTasksFor(tasks, "2026-12-10").length,
    5,
    "unfinished tasks carry into the next day",
  );
  assert.equal(
    dueTasksFor(tasks, "2026-12-08").length,
    0,
    "future tasks are not due yet",
  );

  const digest = buildReminderDigest(tasks, "2026-12-09");
  assert.equal(digest.count, 5);
  assert.equal(digest.title, "5 tasks due today");
  assert.equal(
    digest.body,
    "Walk the dog · Pay bills · Read · +2 more",
  );

  const tomorrow = buildReminderDigest(tasks, "2026-12-10");
  assert.equal(tomorrow.count, 5, "the reminder includes carried tasks");
  assert.equal(tomorrow.body, "Walk the dog · Pay bills · Read · +2 more");

  const overdue = buildReminderDigest(
    {
      "2026-12-07": [
        { id: "old", title: "Older task", done: false, updatedAt: 0 },
      ],
      "2026-12-09": [
        { id: "new", title: "Today task", done: false, updatedAt: 1 },
      ],
    },
    "2026-12-09",
  );
  assert.equal(overdue.body, "Older task · Today task");
  assert.equal(overdue.title, "2 tasks due today");

  const one = buildReminderDigest(
    {
      "2026-12-09": [
        { id: "a", title: "Only one", done: false, updatedAt: 1 },
      ],
    },
    "2026-12-09",
  );
  assert.equal(one.title, "1 task due today");
  assert.equal(one.body, "Only one");

  assert.equal(buildReminderDigest(tasks, "2026-12-08"), null);
  assert.equal(
    buildReminderDigest(
      {
        "2026-12-11": [
          { id: "later", title: "Later", done: false, updatedAt: 1 },
        ],
      },
      "2026-12-09",
    ),
    null,
    "tasks planned for a later day are not in today's reminder",
  );
  assert.equal(
    buildReminderDigest(
      { "2026-12-09": [{ id: "x", title: "Done", done: true, updatedAt: 1 }] },
      "2026-12-09",
    ),
    null,
  );
  console.log("reminder digest: ok");
}

/* ---------------- daily reminder always has content ---------------- */
{
  const quiet = buildDailyReminder({}, "2026-12-09");
  assert.equal(quiet.count, 0);
  assert.equal(quiet.title, "Nothing due today");
  assert.ok(quiet.body.length > 0, "the notification still says something");

  const allDone = buildDailyReminder(
    { "2026-12-09": [{ id: "a", title: "Done", done: true, updatedAt: 1 }] },
    "2026-12-09",
  );
  assert.equal(allDone.count, 0);

  const busy = buildDailyReminder(
    {
      "2026-12-08": [
        { id: "a", title: "Carried", done: false, updatedAt: 1 },
      ],
      "2026-12-11": [
        { id: "b", title: "Later", done: false, updatedAt: 2 },
      ],
    },
    "2026-12-09",
  );
  assert.equal(busy.count, 1);
  assert.equal(busy.body, "Carried");
  console.log("daily reminder: ok");
}

console.log("ALL WEEK AND REMINDER TESTS PASSED");
