import assert from "node:assert/strict";
import { mergeTaskSets, visibleTasks, normalizeTasks, stableStringify, sameTasks } from "../src/lib/tasks.js";
import { encryptDoc, decryptDoc, generateSyncCode, formatCode, normalizeCode, isValidCode } from "../src/lib/sync.js";
import { createHandler } from "../netlify/functions/sync.mjs";
import { rolloverTasks } from "../src/lib/dates.js";

/**
 * The sync layer is small enough to test without a framework: task merging,
 * encryption round-trips, and the Netlify function's ETag concurrency.
 *
 * Run with `npm test`.
 */

/* ---------------- merge ---------------- */
{
  const local = {
    "2026-12-05": [
      { id: "today", title: "Today", done: false, updatedAt: 10 },
      { id: "moved", title: "Moved", done: false, updatedAt: 50 },
    ],
    "2026-12-04": [{ id: "gone", title: "Gone", done: false, updatedAt: 10 }],
  };
  const remote = {
    "2026-12-03": [
      { id: "moved", title: "Moved", done: false, updatedAt: 100, origin: "2026-12-03" },
    ],
    "2026-12-04": [{ id: "gone", title: "Gone", done: false, updatedAt: 20, deleted: true }],
    "2026-12-06": [{ id: "theirs", title: "Theirs", done: true, updatedAt: 30 }],
  };

  const merged = mergeTaskSets(local, remote);
  assert.deepEqual(merged["2026-12-05"].map((t) => t.id), ["today"]);
  assert.deepEqual(merged["2026-12-03"].map((t) => t.id), ["moved"]);
  assert.equal(merged["2026-12-04"][0].deleted, true);
  assert.equal(merged["2026-12-06"][0].id, "theirs");
  assert.equal(visibleTasks(merged)["2026-12-04"], undefined);
  assert.equal(visibleTasks(merged)["2026-12-05"].length, 1);

  // Stable and idempotent
  assert.equal(stableStringify(mergeTaskSets(merged, merged)), stableStringify(merged));
  console.log("merge: ok");
}

/* ---------------- order does not trigger a re-upload ---------------- */
{
  const a = {
    d: [
      { id: "one", title: "One", done: false, updatedAt: 1 },
      { id: "two", title: "Two", done: false, updatedAt: 2 },
    ],
  };
  const b = {
    d: [
      { id: "two", title: "Two", done: false, updatedAt: 2 },
      { id: "one", title: "One", done: false, updatedAt: 1 },
    ],
  };

  assert.equal(sameTasks(a, b), true, "same set in a different order is equal");
  assert.equal(
    sameTasks(mergeTaskSets(a, b), b),
    true,
    "a merge must not look like a change just because of order",
  );
  assert.equal(
    sameTasks(a, { d: [a.d[0]] }),
    false,
    "a missing task is a change",
  );
  console.log("order-insensitive compare: ok");
}

/* ---------------- tie-break ---------------- */
{
  const local = { d: [{ id: "x", title: "Mine", done: false, updatedAt: 5 }] };
  const remote = { d: [{ id: "x", title: "Mine", done: false, updatedAt: 5, deleted: true }] };
  const merged = mergeTaskSets(local, remote);
  assert.equal(merged.d[0].deleted, undefined);
  console.log("tie-break: ok");
}

/* ---------------- normalize ---------------- */
{
  const old = { d: [{ id: "a", title: "A", done: false }] };
  const normalized = normalizeTasks(old);
  assert.equal(normalized.d[0].updatedAt, 0);
  assert.equal(normalizeTasks(normalized), normalized, "second pass should be a no-op");
  const stale = { d: [{ id: "b", deleted: true, updatedAt: 1 }] };
  assert.deepEqual(normalizeTasks(stale, 1000 * 60 * 60 * 24 * 500), {});
  console.log("normalize: ok");
}

/* ---------------- carry-over ---------------- */
{
  const before = {
    "2026-12-04": [
      { id: "keep", title: "Keep", done: true, updatedAt: 1 },
      { id: "gone", title: "Gone", done: false, deleted: true, updatedAt: 2 },
      { id: "move", title: "Move", done: false, updatedAt: 3 },
    ],
  };

  const after = rolloverTasks(before, "2026-12-05");
  assert.deepEqual(
    after["2026-12-04"].map((task) => task.id).sort(),
    ["gone", "keep"],
    "completed tasks and tombstones stay on the old day",
  );
  assert.equal(after["2026-12-05"][0].id, "move");
  assert.equal(after["2026-12-05"][0].origin, "2026-12-04");
  assert.ok(
    after["2026-12-05"][0].updatedAt > before["2026-12-04"][2].updatedAt,
    "moving a task bumps its timestamp so it wins the next merge",
  );
  console.log("carry-over keeps tombstones: ok");
}

/* ---------------- crypto ---------------- */
{
  const code = generateSyncCode();
  assert.equal(code.length, 16);
  assert.equal(normalizeCode(formatCode(code)), code);
  assert.ok(isValidCode(code));

  const doc = { "2026-12-05": [{ id: "a", title: "Secret dentist appointment", done: false, updatedAt: 1 }] };
  const encrypted = await encryptDoc(doc, code);
  assert.equal(encrypted.v, 1);
  assert.ok(!JSON.stringify(encrypted).includes("dentist"));

  const decrypted = await decryptDoc(encrypted, code);
  assert.deepEqual(decrypted, doc);

  const other = generateSyncCode();
  await assert.rejects(() => decryptDoc(encrypted, other));
  console.log("crypto: ok");
}

/* ---------------- netlify handler ---------------- */
{
  const map = new Map();
  let etagCounter = 0;
  const store = {
    async getWithMetadata(key) {
      const entry = map.get(key);
      if (!entry) return null;
      return {
        data: JSON.parse(JSON.stringify(entry.data)),
        metadata: { ...entry.metadata },
        etag: entry.etag,
      };
    },
    async setJSON(key, value, options = {}) {
      const current = map.get(key);
      if (options.onlyIfNew && current) return { modified: false };
      if (options.onlyIfMatch && (!current || current.etag !== options.onlyIfMatch)) {
        return { modified: false };
      }
      const etag = `etag-${++etagCounter}`;
      map.set(key, {
        data: JSON.parse(JSON.stringify(value)),
        metadata: options.metadata ?? {},
        etag,
      });
      return { modified: true, etag };
    },
  };

  const handler = createHandler(store);
  const id = "a".repeat(64);
  const otherId = "b".repeat(64);
  const data = { v: 1, iv: "aXY=", ct: "Y3Q=" };

  const opts = await handler({ httpMethod: "OPTIONS" });
  assert.equal(opts.statusCode, 204);
  assert.equal(opts.headers["access-control-allow-origin"], "*");

  const empty = await handler({
    httpMethod: "GET",
    headers: { "x-weeklist-id": id },
  });
  assert.equal(empty.statusCode, 200);
  assert.deepEqual(JSON.parse(empty.body), { version: 0, data: null });

  const create = await handler({
    httpMethod: "PUT",
    body: JSON.stringify({ id, baseVersion: 0, data }),
  });
  assert.equal(create.statusCode, 200);
  assert.deepEqual(JSON.parse(create.body), { version: 1 });

  const read = await handler({
    httpMethod: "GET",
    headers: { "x-weeklist-id": id },
  });
  assert.deepEqual(JSON.parse(read.body), { version: 1, data });

  const stale = await handler({
    httpMethod: "PUT",
    body: JSON.stringify({ id, baseVersion: 0, data: { ...data, ct: "bmV3" } }),
  });
  assert.equal(stale.statusCode, 200);
  assert.equal(JSON.parse(stale.body).conflict, true);
  assert.equal(JSON.parse(stale.body).version, 1);

  const update = await handler({
    httpMethod: "PUT",
    body: JSON.stringify({ id, baseVersion: 1, data: { ...data, ct: "bmV3" } }),
  });
  assert.equal(update.statusCode, 200);
  assert.deepEqual(JSON.parse(update.body), { version: 2 });

  const badId = await handler({
    httpMethod: "GET",
    headers: { "x-weeklist-id": "nope" },
  });
  assert.equal(badId.statusCode, 400);

  const badData = await handler({
    httpMethod: "PUT",
    body: JSON.stringify({ id, baseVersion: 0, data: { v: 1 } }),
  });
  assert.equal(badData.statusCode, 400);

  const wrongMethod = await handler({ httpMethod: "DELETE" });
  assert.equal(wrongMethod.statusCode, 405);

  // Different ids are isolated
  const isolated = await handler({
    httpMethod: "GET",
    headers: { "x-weeklist-id": otherId },
  });
  assert.deepEqual(JSON.parse(isolated.body), { version: 0, data: null });

  console.log("handler: ok");
}

console.log("ALL TESTS PASSED");

