import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowsClockwise,
  Bell,
  CloudCheck,
  CloudSlash,
  LockSimple,
} from "@phosphor-icons/react";
import DaySection from "./components/DaySection";
import RemindersPanel from "./components/RemindersPanel";
import SyncPanel from "./components/SyncPanel";
import TopBar from "./components/TopBar";
import Toast from "./components/Toast";
import WeekWorkspace from "./components/WeekWorkspace";
import {
  createSeedTasks,
  createTaskId,
  getWeekDays,
  isoDate,
  parseISODate,
  rolloverTasks,
} from "./lib/dates";
import {
  REMINDERS_KEY,
  dueTasksFor,
  formatReminderTime,
  loadReminderSettings,
  normalizeReminders,
} from "./lib/reminders";
import { defaultServer, readSyncLink, SYNC_KEY } from "./lib/sync";
import { nextStamp, normalizeTasks, visibleTasks } from "./lib/tasks";
import { useMediaQuery } from "./lib/useMediaQuery";
import { useReminders } from "./lib/useReminders";
import { useSync } from "./lib/useSync";
import { syncWidget } from "./lib/widget";
import pkg from "../package.json";

const APP_VERSION = pkg.version;
const TASKS_KEY = "weeklist.tasks.v1";
const THEME_KEY = "weeklist.theme.v1";
const UNDO_TIMEOUT = 6000;

const SYNC_LABEL = {
  off: "Saved on this device",
  idle: "Sync on",
  syncing: "Syncing…",
  synced: "Synced",
  offline: "Offline",
  error: "Sync issue",
};

function useStoredState(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const stored = window.localStorage.getItem(key);
      if (stored !== null) return JSON.parse(stored);
    } catch {
      // Fall through to the initial value if storage is unavailable.
    }
    return typeof initialValue === "function" ? initialValue() : initialValue;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // The app keeps working in memory when storage is blocked.
    }
  }, [key, value]);

  return [value, setValue];
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function App() {
  const [tasks, setTasks] = useStoredState(TASKS_KEY, () => createSeedTasks());
  const [syncConfig, setSyncConfig] = useStoredState(SYNC_KEY, null);
  const [reminderValue, setReminderValue] = useStoredState(
    REMINDERS_KEY,
    loadReminderSettings,
  );
  const [syncOpen, setSyncOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [theme, setTheme] = useStoredState(THEME_KEY, () =>
    window.matchMedia?.("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light",
  );
  const [now, setNow] = useState(() => new Date());
  const [weekOffset, setWeekOffset] = useState(0);
  const [expanded, setExpanded] = useState(() => isoDate(new Date()));
  const [undo, setUndo] = useState(null);
  const reminders = useMemo(
    () => normalizeReminders(reminderValue),
    [reminderValue],
  );
  const sync = useSync(tasks, setTasks, syncConfig);
  const reminder = useReminders(tasks, reminders);
  // Wide screens get the calm focus workspace; phones and narrow windows
  // keep the seven-day accordion.
  const desktop = useMediaQuery("(min-width: 1000px)");

  const visible = useMemo(() => visibleTasks(tasks), [tasks]);

  const todayIso = isoDate(now);
  const days = useMemo(
    () => getWeekDays(weekOffset, parseISODate(todayIso)),
    [weekOffset, todayIso],
  );

  const stats = useMemo(() => {
    let done = 0;
    let total = 0;
    for (const day of days) {
      for (const task of visible[isoDate(day)] ?? []) {
        total += 1;
        if (task.done) done += 1;
      }
    }
    return { done, total };
  }, [days, visible]);

  const dueToday = useMemo(
    () => dueTasksFor(tasks, todayIso).length,
    [tasks, todayIso],
  );

  // Bring older saved data up to the shape sync expects, without touching
  // anything when it already is.
  useEffect(() => {
    setTasks((current) => {
      const normalized = normalizeTasks(current);
      return normalized === current ? current : normalized;
    });
  }, [setTasks]);

  // A `#sync=CODE` invite link connects this device automatically.
  useEffect(() => {
    const code = readSyncLink();
    if (!code) return;

    const server = defaultServer();
    setSyncOpen(true);
    // The Android app has no default server, so the panel asks for one instead
    // of saving a config that could never reach the relay.
    if (server) setSyncConfig({ server, code });
  }, [setSyncConfig]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", theme === "dark" ? "#191919" : "#ffffff");
    }
  }, [theme]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  // A task that was not completed moves to the next day until it reaches
  // today. Runs on load, at midnight, and when the app comes back to focus.
  useEffect(() => {
    setTasks((current) => rolloverTasks(current, todayIso));
  }, [todayIso, setTasks]);

  // Keep the Android home-screen widget in step with the list. The short delay
  // batches the multiple state writes that one edit can produce.
  useEffect(() => {
    const timer = window.setTimeout(() => syncWidget(tasks), 250);
    return () => window.clearTimeout(timer);
  }, [tasks]);

  // Coming back to the app may have crossed midnight, so refresh the widget's
  // date and task set even when the list itself did not change.
  useEffect(() => {
    function refreshWidget() {
      if (!document.hidden) syncWidget(tasks);
    }

    document.addEventListener("visibilitychange", refreshWidget);
    return () => document.removeEventListener("visibilitychange", refreshWidget);
  }, [tasks]);

  useEffect(() => {
    function refreshNow() {
      if (!document.hidden) setNow(new Date());
    }

    document.addEventListener("visibilitychange", refreshNow);
    window.addEventListener("focus", refreshNow);
    return () => {
      document.removeEventListener("visibilitychange", refreshNow);
      window.removeEventListener("focus", refreshNow);
    };
  }, []);

  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(null), UNDO_TIMEOUT);
    return () => window.clearTimeout(timer);
  }, [undo]);

  // Open on the user's actual day when it sits below the fold.
  useEffect(() => {
    const todaySection = document.querySelector(".day.is-today");
    if (!todaySection) return;
    if (todaySection.getBoundingClientRect().top > window.innerHeight * 0.55) {
      const timer = window.setTimeout(() => {
        todaySection.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "start",
        });
      }, 120);
      return () => window.clearTimeout(timer);
    }
  }, []);

  const changeWeek = useCallback((delta) => {
    const nextOffset = weekOffset + delta;
    const behavior = prefersReducedMotion() ? "auto" : "smooth";

    setWeekOffset(nextOffset);

    if (nextOffset === 0) {
      setExpanded(isoDate(new Date()));
      window.setTimeout(() => {
        const todaySection = document.querySelector(".day.is-today");
        if (todaySection) {
          todaySection.scrollIntoView({ behavior, block: "start" });
        } else {
          window.scrollTo({ top: 0, behavior });
        }
      }, 100);
    } else {
      setExpanded(isoDate(getWeekDays(nextOffset)[0]));
      window.scrollTo({ top: 0, behavior });
    }
  }, [weekOffset]);

  const goToday = useCallback(() => {
    const behavior = prefersReducedMotion() ? "auto" : "smooth";
    setWeekOffset(0);
    setExpanded(isoDate(new Date()));
    window.setTimeout(() => {
      const todaySection = document.querySelector(".day.is-today");
      if (todaySection) {
        todaySection.scrollIntoView({ behavior, block: "start" });
      } else {
        window.scrollTo({ top: 0, behavior });
      }
    }, 80);
  }, []);

  // Picking a day in the desktop week index brings that day into focus and
  // returns to the top of the page so its heading is visible.
  const selectDay = useCallback((iso) => {
    setExpanded(iso);
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, []);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const target = event.target;
      const isTyping =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (isTyping) return;

      if (event.key === "n" || event.key === "N") {
        const findInput = () =>
          document.querySelector(".focus-day .add-task input") ??
          document.querySelector(".day.is-open .add-task input");
        const input = findInput();
        if (input) {
          event.preventDefault();
          input.focus();
          return;
        }

        const target =
          weekOffset === 0 ? todayIso : isoDate(getWeekDays(weekOffset)[0]);
        setExpanded(target);
        event.preventDefault();
        window.setTimeout(() => {
          findInput()?.focus();
        }, 80);
        return;
      }

      if (event.key === "t" || event.key === "T") {
        event.preventDefault();
        goToday();
        return;
      }

      if (event.key === "[") {
        event.preventDefault();
        changeWeek(-1);
      } else if (event.key === "]") {
        event.preventDefault();
        changeWeek(1);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [changeWeek, goToday, todayIso, weekOffset]);

  const addTask = useCallback((dateKey, title) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    setTasks((current) => ({
      ...current,
      [dateKey]: [
        ...(current[dateKey] ?? []),
        {
          id: createTaskId(),
          title: cleanTitle,
          done: false,
          updatedAt: nextStamp(),
        },
      ],
    }));
  }, [setTasks]);

  const toggleTask = useCallback((dateKey, id) => {
    setTasks((current) => ({
      ...current,
      [dateKey]: (current[dateKey] ?? []).map((task) =>
        task.id === id
          ? { ...task, done: !task.done, updatedAt: nextStamp() }
          : task,
      ),
    }));
  }, [setTasks]);

  const renameTask = useCallback((dateKey, id, title) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    setTasks((current) => ({
      ...current,
      [dateKey]: (current[dateKey] ?? []).map((task) =>
        task.id === id
          ? { ...task, title: cleanTitle, updatedAt: nextStamp() }
          : task,
      ),
    }));
  }, [setTasks]);

  const deleteTask = useCallback((dateKey, task) => {
    const list = (tasks[dateKey] ?? []).filter((item) => !item.deleted);
    const index = list.findIndex((item) => item.id === task.id);
    if (index === -1) return;

    // Deleting leaves a tombstone so the removal also reaches other devices.
    const stamp = nextStamp();
    setUndo({
      kind: "delete",
      dateKey,
      task,
      index,
      message: `Deleted “${task.title}”`,
    });
    setTasks((current) => ({
      ...current,
      [dateKey]: (current[dateKey] ?? []).map((item) =>
        item.id === task.id
          ? { ...item, deleted: true, updatedAt: stamp }
          : item,
      ),
    }));
  }, [tasks, setTasks]);

  const clearCompleted = useCallback((dateKey) => {
    const list = (tasks[dateKey] ?? []).filter((item) => !item.deleted);
    const cleared = list
      .map((task, index) => ({ task, index }))
      .filter(({ task }) => task.done);
    if (cleared.length === 0) return;

    const stamp = nextStamp();
    setUndo({
      kind: "restore",
      dateKey,
      items: cleared,
      message: `Cleared ${cleared.length} completed ${cleared.length === 1 ? "task" : "tasks"}`,
    });
    setTasks((current) => ({
      ...current,
      [dateKey]: (current[dateKey] ?? []).map((task) =>
        task.done && !task.deleted
          ? { ...task, deleted: true, updatedAt: stamp }
          : task,
      ),
    }));
  }, [tasks, setTasks]);

  const clearDay = useCallback((dateKey) => {
    const list = (tasks[dateKey] ?? []).filter((item) => !item.deleted);
    if (list.length === 0) return;

    const stamp = nextStamp();
    setUndo({
      kind: "restore",
      dateKey,
      items: list.map((task, index) => ({ task, index })),
      message: `Cleared all ${list.length} ${list.length === 1 ? "task" : "tasks"}`,
    });
    setTasks((current) => ({
      ...current,
      [dateKey]: (current[dateKey] ?? []).map((task) =>
        task.deleted ? task : { ...task, deleted: true, updatedAt: stamp },
      ),
    }));
  }, [tasks, setTasks]);

  const applyUndo = useCallback(() => {
    if (!undo) return;

    const stamp = nextStamp();
    setTasks((current) => {
      const next = [...(current[undo.dateKey] ?? [])];
      const restored =
        undo.kind === "delete"
          ? [{ task: undo.task, index: undo.index }]
          : undo.items;
      const ids = new Set(restored.map(({ task }) => task.id));

      // Undo in place so the task returns to its old position.
      for (let index = 0; index < next.length; index += 1) {
        if (ids.has(next[index].id)) {
          next[index] = { ...next[index], deleted: false, updatedAt: stamp };
        }
      }

      const present = new Set(next.map((task) => task.id));
      for (const { task, index } of [...restored].sort(
        (a, b) => a.index - b.index,
      )) {
        if (!present.has(task.id)) {
          next.splice(Math.min(index, next.length), 0, {
            ...task,
            deleted: false,
            updatedAt: stamp,
          });
        }
      }

      return { ...current, [undo.dateKey]: next };
    });

    setUndo(null);
  }, [undo, setTasks]);

  return (
    <div className="app">
      <div className="sheet">
        <div className="main">
        <TopBar
          days={days}
          offset={weekOffset}
          theme={theme}
          done={stats.done}
          total={stats.total}
          onPrevWeek={() => changeWeek(-1)}
          onNextWeek={() => changeWeek(1)}
          onToday={goToday}
          onToggleTheme={() =>
            setTheme((current) => (current === "dark" ? "light" : "dark"))
          }
        />

        {desktop ? (
          <WeekWorkspace
            days={days}
            visible={visible}
            selectedIso={expanded}
            todayIso={todayIso}
            now={now}
            onSelectDay={selectDay}
            onAddTask={addTask}
            onToggleTask={toggleTask}
            onDeleteTask={deleteTask}
            onRenameTask={renameTask}
            onClearCompleted={clearCompleted}
            onClearDay={clearDay}
          />
        ) : (
          <main className="days">
            {days.map((day) => {
              const dateKey = isoDate(day);
              return (
                <DaySection
                  key={dateKey}
                  day={day}
                  tasks={visible[dateKey] ?? []}
                  isToday={dateKey === todayIso}
                  isExpanded={expanded === dateKey}
                  now={now}
                  onToggleExpand={() =>
                    setExpanded((current) =>
                      current === dateKey ? null : dateKey,
                    )
                  }
                  onAddTask={(title) => addTask(dateKey, title)}
                  onToggleTask={(id) => toggleTask(dateKey, id)}
                  onDeleteTask={(task) => deleteTask(dateKey, task)}
                  onRenameTask={(id, title) => renameTask(dateKey, id, title)}
                  onClearCompleted={() => clearCompleted(dateKey)}
                  onClearDay={() => clearDay(dateKey)}
                />
              );
            })}
          </main>
        )}

        <footer className="app-footer">
          <span className="app-version">
            {stats.total === 0
              ? "No tasks this week"
              : `${stats.done} of ${stats.total} done this week`}
            <span className="app-version-tag">v{APP_VERSION}</span>
          </span>
          <div className="footer-actions">
            <button
              type="button"
              className={`reminder-status${reminders.enabled ? " is-on" : ""}`}
              onClick={() => setRemindersOpen(true)}
              title="Reminder settings"
            >
              <Bell size={12} weight="bold" aria-hidden="true" />
              {reminders.enabled
                ? formatReminderTime(reminders.time)
                : "Remind"}
            </button>
            <button
              type="button"
              className={`sync-status is-${sync.status}`}
              onClick={() => setSyncOpen(true)}
              title={sync.error ?? "Sync across devices"}
            >
              {sync.status === "off" ? (
                <LockSimple size={11} weight="bold" aria-hidden="true" />
              ) : sync.status === "synced" ? (
                <CloudCheck size={12} weight="bold" aria-hidden="true" />
              ) : sync.status === "offline" || sync.status === "error" ? (
                <CloudSlash size={12} weight="bold" aria-hidden="true" />
              ) : (
                <ArrowsClockwise
                  size={12}
                  weight="bold"
                  className="spin"
                  aria-hidden="true"
                />
              )}
              {SYNC_LABEL[sync.status] ?? "Sync"}
            </button>
          </div>
        </footer>
        </div>
      </div>

      <SyncPanel
        open={syncOpen}
        config={syncConfig}
        status={sync.status}
        lastSyncedAt={sync.lastSyncedAt}
        error={sync.error}
        onClose={() => setSyncOpen(false)}
        onConnect={(next) => setSyncConfig(next)}
        onDisable={() => setSyncConfig(null)}
        onSyncNow={() => sync.syncNow()}
      />

      <RemindersPanel
        open={remindersOpen}
        settings={reminders}
        permission={reminder.permission}
        exact={reminder.exact}
        error={reminder.error}
        dueCount={dueToday}
        nextAt={reminder.nextAt}
        scheduled={reminder.scheduled}
        systemEnabled={reminder.systemEnabled}
        onClose={() => setRemindersOpen(false)}
        onChange={setReminderValue}
        onRequestPermission={reminder.requestPermission}
        onAllowExact={reminder.allowExactAlarms}
        onTest={reminder.sendTest}
        onRefresh={reminder.refresh}
      />

      <Toast undo={undo} onUndo={applyUndo} />
    </div>
  );
}
