import { useEffect, useRef, useState } from "react";
import { Plus } from "@phosphor-icons/react";
import TaskRow from "./TaskRow";
import {
  formatClock,
  isoDate,
  relativeDay,
  weekdayName,
} from "../lib/dates";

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

function titleCase(word) {
  return word.charAt(0) + word.slice(1).toLowerCase();
}

/**
 * The PC-only workspace: a quiet typographic index of the seven days on the
 * left, and one spacious day in focus on the right. Nothing else competes for
 * attention — no cards, no columns, no side panel.
 */
export default function WeekWorkspace({
  days,
  visible,
  selectedIso,
  todayIso,
  now,
  onSelectDay,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onRenameTask,
  onClearCompleted,
  onClearDay,
}) {
  const [newTask, setNewTask] = useState("");
  const inputRef = useRef(null);

  const focusDay = days.find((day) => isoDate(day) === selectedIso) ?? days[0];
  const focusIso = isoDate(focusDay);
  const focusTasks = visible[focusIso] ?? [];
  const doneCount = focusTasks.filter((task) => task.done).length;
  const total = focusTasks.length;
  const isToday = focusIso === todayIso;
  const isComplete = total > 0 && doneCount === total;
  const name = weekdayName(focusDay);

  // A half-typed task belongs to the day it was started on.
  useEffect(() => {
    setNewTask("");
  }, [focusIso]);

  function submitTask(event) {
    event.preventDefault();
    const title = newTask.trim();
    if (!title) return;
    onAddTask(focusIso, title);
    setNewTask("");
    inputRef.current?.focus();
  }

  const anchor = days[3];
  const monthLabel = `${MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`;
  const focusDate = `${MONTHS[focusDay.getMonth()]} ${focusDay.getDate()}, ${focusDay.getFullYear()}`;

  return (
    <main className="workspace">
      <nav className="week-index" aria-label="Days of this week">
        <p className="index-month">{monthLabel}</p>
        <div className="index-list">
          {days.map((day) => {
            const iso = isoDate(day);
            const dayTasks = visible[iso] ?? [];
            const dayDone = dayTasks.filter((task) => task.done).length;
            const dayTotal = dayTasks.length;
            const dayName = weekdayName(day);
            const dayIsToday = iso === todayIso;
            const dayIsComplete = dayTotal > 0 && dayDone === dayTotal;
            const selected = iso === focusIso;

            return (
              <button
                key={iso}
                type="button"
                className={[
                  "index-day",
                  selected ? "is-selected" : "",
                  dayIsToday ? "is-today" : "",
                  dayIsComplete ? "is-complete" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-current={selected ? "true" : undefined}
                aria-label={`${dayName}${dayIsToday ? ", today" : ""}, ${
                  dayTotal > 0
                    ? `${dayDone} of ${dayTotal} tasks done`
                    : "no tasks"
                }`}
                onClick={() => onSelectDay(iso)}
              >
                <span className="index-day-name">
                  {dayName}
                  {dayIsToday && <span className="today-dot" aria-hidden="true" />}
                </span>
                <span className="index-day-meta">
                  <span className="index-day-date">
                    {MONTHS_SHORT[day.getMonth()]} {day.getDate()}
                  </span>
                  {dayTotal > 0 && (
                    <span className="index-day-count">
                      {dayDone}/{dayTotal}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <section
        className={[
          "focus-day",
          isToday ? "is-today" : "",
          isComplete ? "is-complete" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        aria-labelledby="focus-day-title"
      >
        <header className="focus-head">
          <p className="focus-meta">
            <span>{focusDate}</span>
            <span className="focus-sep" aria-hidden="true">
              ·
            </span>
            <span>{isToday ? formatClock(now) : relativeDay(focusDay, now)}</span>
          </p>
          <h2 id="focus-day-title" className="focus-title">
            {name}
            {isToday && <span className="today-dot" aria-hidden="true" />}
          </h2>
          {total > 0 && (
            <div
              className="focus-progress"
              role="progressbar"
              aria-label={`${name} progress`}
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={doneCount}
            >
              <span className="focus-progress-track" aria-hidden="true">
                <span
                  className="focus-progress-fill"
                  style={{ transform: `scaleX(${doneCount / total})` }}
                />
              </span>
              <span className="focus-progress-label">
                {doneCount} of {total} done
              </span>
            </div>
          )}
        </header>

        {total > 0 ? (
          <ul className="task-list focus-tasks">
            {focusTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                onToggle={() => onToggleTask(focusIso, task.id)}
                onDelete={() => onDeleteTask(focusIso, task)}
                onRename={(title) => onRenameTask(focusIso, task.id, title)}
              />
            ))}
          </ul>
        ) : (
          <p className="focus-empty">Nothing planned yet.</p>
        )}

        <form className="add-task" onSubmit={submitTask}>
          <Plus size={16} weight="bold" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={newTask}
            onChange={(event) => setNewTask(event.target.value)}
            placeholder={`Add a task for ${titleCase(name)}...`}
            aria-label={`Add a task for ${titleCase(name)}`}
            maxLength={160}
            autoComplete="off"
            enterKeyHint="done"
          />
        </form>

        {total > 0 && (
          <div className="focus-actions">
            {doneCount > 0 && (
              <button
                type="button"
                className="text-action"
                onClick={() => onClearCompleted(focusIso)}
              >
                Clear completed ({doneCount})
              </button>
            )}
            <button
              type="button"
              className="text-action"
              onClick={() => onClearDay(focusIso)}
            >
              Clear day
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
