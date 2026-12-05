/**
 * Tasks are stored as `{ "YYYY-MM-DD": [task, ...] }`.
 *
 * Every task may carry two extra fields that make cross-device sync possible:
 *   - `updatedAt` — millisecond timestamp of the last local change
 *   - `deleted`   — a tombstone, kept around so deletions also propagate
 *
 * The UI never sees tombstones; it renders `visibleTasks()`.
 */

const TOMBSTONE_TTL = 120 * 24 * 60 * 60 * 1000;

let lastStamp = 0;

/** Strictly increasing local timestamp, even for rapid successive edits. */
export function nextStamp(now = Date.now()) {
  lastStamp = now > lastStamp ? now : lastStamp + 1;
  return lastStamp;
}

function isValidTask(task) {
  return Boolean(task) && typeof task === "object" && typeof task.id === "string";
}

/**
 * Adds missing metadata, drops malformed records, and forgets very old
 * tombstones. Returns the same object when nothing had to change.
 */
export function normalizeTasks(tasks, now = Date.now()) {
  if (!tasks || typeof tasks !== "object" || Array.isArray(tasks)) return {};

  let changed = false;
  const next = {};

  for (const [date, list] of Object.entries(tasks)) {
    if (!Array.isArray(list)) {
      changed = true;
      continue;
    }

    const cleaned = [];
    for (const task of list) {
      if (!isValidTask(task)) {
        changed = true;
        continue;
      }

      if (
        task.deleted &&
        typeof task.updatedAt === "number" &&
        now - task.updatedAt > TOMBSTONE_TTL
      ) {
        changed = true;
        continue;
      }

      if (typeof task.updatedAt !== "number") {
        // Data written before sync existed. A zero stamp keeps it stable and
        // lets any edit made after this point win the merge.
        cleaned.push({ ...task, updatedAt: 0 });
        changed = true;
      } else {
        cleaned.push(task);
      }
    }

    if (cleaned.length > 0) next[date] = cleaned;
    else if (list.length > 0) changed = true;
  }

  return changed ? next : tasks;
}

/** The tasks a human should see, with tombstones and empty days removed. */
export function visibleTasks(tasks) {
  const out = {};
  for (const [date, list] of Object.entries(tasks ?? {})) {
    if (!Array.isArray(list)) continue;
    const visible = list.filter((task) => task && !task.deleted);
    if (visible.length > 0) out[date] = visible;
  }
  return out;
}

function collect(tasks) {
  const entries = new Map();
  for (const date of Object.keys(tasks).sort()) {
    for (const task of tasks[date] ?? []) {
      if (!isValidTask(task) || entries.has(task.id)) continue;
      entries.set(task.id, { task, date });
    }
  }
  return entries;
}

function stampOf(task) {
  return typeof task.updatedAt === "number" ? task.updatedAt : 0;
}

/**
 * Last-write-wins merge by task id, using each task's own timestamp. A task
 * that moved between days (carry-over) keeps its id, so the newer copy wins
 * together with its date. Order within a day is preserved: local tasks first,
 * then anything that only exists on the other side.
 */
export function mergeTaskSets(local = {}, remote = {}) {
  const localEntries = collect(local);
  const remoteEntries = collect(remote);
  const winners = new Map();

  for (const id of new Set([...localEntries.keys(), ...remoteEntries.keys()])) {
    const mine = localEntries.get(id);
    const theirs = remoteEntries.get(id);

    if (!mine) {
      winners.set(id, theirs);
      continue;
    }
    if (!theirs) {
      winners.set(id, mine);
      continue;
    }

    const mineStamp = stampOf(mine.task);
    const theirStamp = stampOf(theirs.task);

    let winner;
    if (mineStamp !== theirStamp) {
      winner = mineStamp > theirStamp ? mine : theirs;
    } else if (Boolean(mine.task.deleted) !== Boolean(theirs.task.deleted)) {
      // Same tick: a real task beats a tombstone.
      winner = mine.task.deleted ? theirs : mine;
    } else {
      winner = mine;
    }

    winners.set(id, winner);
  }

  const dates = [
    ...new Set([...Object.keys(local), ...Object.keys(remote)]),
  ].sort();
  const merged = {};

  for (const date of dates) {
    const seen = new Set();
    const list = [];

    for (const source of [local[date] ?? [], remote[date] ?? []]) {
      for (const task of source) {
        if (!isValidTask(task) || seen.has(task.id)) continue;
        seen.add(task.id);
        const winner = winners.get(task.id);
        if (winner && winner.date === date) list.push(winner.task);
      }
    }

    if (list.length > 0) merged[date] = list;
  }

  return merged;
}

/**
 * Whole-document signature that does not depend on object key insertion order.
 * Used to detect "did anything actually change?" without re-syncing.
 */
export function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item) ?? "null").join(",")}]`;
  }

  const keys = Object.keys(value).sort();
  const fields = [];
  for (const key of keys) {
    const serialized = stableStringify(value[key]);
    if (serialized === undefined) continue;
    fields.push(`${JSON.stringify(key)}:${serialized}`);
  }
  return `{${fields.join(",")}}`;
}

/**
 * True when two task documents hold the same tasks on the same days.
 *
 * Array order is ignored on purpose. Two devices can merge the same set in a
 * different order (each keeps its own ordering), and treating that as a change
 * would make them overwrite each other on every pull, forever.
 */
export function sameTasks(a, b) {
  const signature = (tasks) =>
    stableStringify(
      Object.keys(tasks ?? {})
        .sort()
        .map((date) => [
          date,
          (tasks[date] ?? [])
            .map((task) => stableStringify(task))
            .sort(),
        ])
        .filter(([, list]) => list.length > 0),
    );

  return signature(a) === signature(b);
}
