import { useCallback, useEffect, useRef, useState } from "react";
import { mergeTaskSets, sameTasks, stableStringify } from "./tasks.js";
import { syncTasks } from "./sync.js";

const PUSH_DELAY = 1200;
const FAST_PULL = 6000;
const FAST_PULL_WINDOW = 60000;
const PULL_EVERY = 25000;

function messageFor(error) {
  if (error?.name === "AbortError") return "Sync timed out. Try again.";
  if (error instanceof TypeError) return "Can't reach the sync server.";
  return error?.message ?? "Sync failed.";
}

/**
 * Keeps a local task document and a remote copy in step. It is deliberately
 * best-effort: if the network is down the app keeps working from localStorage
 * and tries again on the next focus, edit, or timer tick.
 */
export function useSync(tasks, setTasks, config) {
  const [state, setState] = useState({
    status: config ? "idle" : "off",
    lastSyncedAt: null,
    error: null,
  });

  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  const configRef = useRef(config);
  configRef.current = config;

  const syncingRef = useRef(false);
  const pendingRef = useRef(false);
  const lastSigRef = useRef(stableStringify(tasks));
  const startedAtRef = useRef(0);

  const run = useCallback(async () => {
    const active = configRef.current;
    if (!active) return null;

    if (syncingRef.current) {
      pendingRef.current = true;
      return null;
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setState((current) => ({ ...current, status: "offline", error: null }));
      return null;
    }

    syncingRef.current = true;
    setState((current) => ({ ...current, status: "syncing", error: null }));

    const local = tasksRef.current;

    try {
      const result = await syncTasks(active, local);

      // The user may have turned sync off or switched codes while the request
      // was in flight. In that case this answer belongs to the old config.
      if (configRef.current !== active) return null;

      // If the user kept editing while the request was in flight, fold those
      // edits back in and let the change effect schedule another push.
      const latest = tasksRef.current;
      const next =
        latest === local ? result.tasks : mergeTaskSets(latest, result.tasks);

      lastSigRef.current = stableStringify(result.tasks);
      if (!sameTasks(next, latest)) setTasks(next);

      setState({
        status: "synced",
        lastSyncedAt: Date.now(),
        error: null,
      });
      return next;
    } catch (error) {
      if (configRef.current !== active) return null;

      const offline =
        typeof navigator !== "undefined" && navigator.onLine === false;
      setState((current) => ({
        status: offline ? "offline" : "error",
        lastSyncedAt: current.lastSyncedAt,
        error: offline ? null : messageFor(error),
      }));
      return null;
    } finally {
      syncingRef.current = false;

      if (pendingRef.current) {
        pendingRef.current = false;
        setTimeout(() => run(), 80);
      }
    }
  }, [setTasks]);

  // Connecting or swapping a code starts a sync immediately.
  useEffect(() => {
    if (!config) {
      setState({ status: "off", lastSyncedAt: null, error: null });
      return;
    }

    lastSigRef.current = stableStringify(tasksRef.current);
    startedAtRef.current = Date.now();
    setState((current) => ({
      ...current,
      status: current.lastSyncedAt ? "synced" : "idle",
      error: null,
    }));
    run();
  }, [config, run]);

  // Local edits are pushed shortly after the user stops typing/clicking.
  useEffect(() => {
    if (!config) return;

    const signature = stableStringify(tasks);
    if (signature === lastSigRef.current) return;

    const timer = setTimeout(() => run(), PUSH_DELAY);
    return () => clearTimeout(timer);
  }, [tasks, config, run]);

  // Catch up when the app regains focus, comes back online, or has been open
  // for a while. Polling only happens while the tab is visible, and runs more
  // often for the first minute so two devices converge quickly when paired.
  useEffect(() => {
    if (!config) return undefined;

    let disposed = false;
    let timer;

    const refresh = () => {
      if (!document.hidden) run();
    };

    const schedule = () => {
      const early = Date.now() - startedAtRef.current < FAST_PULL_WINDOW;
      timer = setTimeout(() => {
        refresh();
        if (!disposed) schedule();
      }, early ? FAST_PULL : PULL_EVERY);
    };

    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    schedule();

    return () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [config, run]);

  return {
    ...state,
    syncNow: run,
  };
}

