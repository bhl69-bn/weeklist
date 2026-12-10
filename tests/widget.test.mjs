import assert from "node:assert/strict";
import { snapshotForWidget } from "../src/lib/widget-data.js";

/**
 * The home-screen widget gets a flat snapshot of the list. These checks pin the
 * shape the native WeeklistWidgetProvider reads.
 */

{
  const snapshot = snapshotForWidget({
    "2026-12-09": [
      { id: "a", title: "Walk the dog", done: false, updatedAt: 1 },
      { id: "b", title: "Pay bills", done: true, updatedAt: 2 },
    ],
    "2026-12-11": [
      { id: "c", title: "Read", done: false, updatedAt: 3 },
      { id: "gone", title: "Deleted", done: false, deleted: true, updatedAt: 4 },
    ],
  });

  assert.deepEqual(snapshot, [
    { title: "Walk the dog", done: false, date: "2026-12-09", origin: "" },
    { title: "Pay bills", done: true, date: "2026-12-09", origin: "" },
    { title: "Read", done: false, date: "2026-12-11", origin: "" },
  ]);
  console.log("widget snapshot: ok");
}

{
  assert.deepEqual(snapshotForWidget(undefined), []);
  assert.deepEqual(snapshotForWidget({}), []);

  const coerced = snapshotForWidget({
    "2026-12-11": [{ title: 42, done: 1, updatedAt: 1 }],
  });
  assert.deepEqual(coerced, [
    { title: "42", done: true, date: "2026-12-11", origin: "" },
  ]);

  const carried = snapshotForWidget({
    "2026-12-11": [
      { title: "Still here", done: false, origin: "2026-12-05", updatedAt: 2 },
    ],
  });
  assert.equal(carried[0].origin, "2026-12-05", "carry-over start is kept");
  console.log("widget snapshot edge cases: ok");
}

console.log("ALL WIDGET TESTS PASSED");
