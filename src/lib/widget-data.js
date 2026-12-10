/**
 * Flattens the day → tasks map into the small, serialisable list the native
 * widget understands. Deleted tasks are dropped; done tasks are kept so the
 * widget can show how many are finished today.
 */
export function snapshotForWidget(tasks) {
  const snapshot = [];

  for (const [date, list] of Object.entries(tasks ?? {})) {
    for (const task of list ?? []) {
      if (task.deleted) continue;
      snapshot.push({
        title: String(task.title ?? ""),
        done: Boolean(task.done),
        date,
        origin: typeof task.origin === "string" ? task.origin : "",
      });
    }
  }

  return snapshot;
}
