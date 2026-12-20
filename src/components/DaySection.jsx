import { useEffect, useRef, useState } from "react";
import { Plus } from "@phosphor-icons/react";
import TaskRow from "./TaskRow";
import {
  formatClock,
  formatLongDate,
  isoDate,
  relativeDay,
  weekdayName,
} from "../lib/dates";
import { useMediaQuery } from "../lib/useMediaQuery";

export default function DaySection({
  day,
  tasks,
  isToday,
  isExpanded,
  now,
  onToggleExpand,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onRenameTask,
  onClearCompleted,
  onClearDay,
}) {
  const [newTask, setNewTask] = useState("");
  const sectionRef = useRef(null);
  const inputRef = useRef(null);
  // On a desktop screen the week is a stack of open day lanes, so every
  // panel is visible and interactive; narrow screens keep the accordion.
  const board = useMediaQuery("(min-width: 1000px)");

  const dateKey = isoDate(day);
  const name = weekdayName(day);
  const doneCount = tasks.filter((task) => task.done).length;
  const total = tasks.length;
  const isComplete = total > 0 && doneCount === total;

  useEffect(() => {
    if (!isExpanded) return;

    const section = sectionRef.current;
    if (!section) return;

    const frame = requestAnimationFrame(() => {
      const topbar = document.querySelector(".topbar");
      const threshold = topbar
        ? topbar.getBoundingClientRect().height
        : 72;

      if (section.getBoundingClientRect().top < threshold) {
        const reduceMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        section.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "start",
        });
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [isExpanded]);

  function submitTask(event) {
    event.preventDefault();
    const title = newTask.trim();
    if (!title) return;
    onAddTask(title);
    setNewTask("");
    inputRef.current?.focus();
  }

  const meta = (
    <p className="day-meta">
      <span>{formatLongDate(day)}</span>
      <span className="meta-dash" aria-hidden="true">
        –
      </span>
      <span>{isToday ? formatClock(now) : relativeDay(day, now)}</span>
    </p>
  );

  return (
    <section
      ref={sectionRef}
      className={[
        "day",
        isExpanded ? "is-open" : "",
        isToday ? "is-today" : "",
        isComplete ? "is-complete" : "",
        board ? "is-lane" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-labelledby={`day-${dateKey}-title`}
    >
      {board ? (
        <div className="day-lane-head">
          <h2 id={`day-${dateKey}-title`} className="day-heading">
            <div className="day-toggle">
              <span className="day-title-row">
                <span className="day-name">{name}</span>
                {isToday && <span className="today-dot" aria-hidden="true" />}
              </span>
            </div>
          </h2>
          {meta}
          {total > 0 && (
            <div
              className="day-progress"
              role="progressbar"
              aria-label={`${name} progress`}
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={doneCount}
            >
              <span className="day-progress-track" aria-hidden="true">
                <span
                  className="day-progress-fill"
                  style={{ transform: `scaleX(${doneCount / total})` }}
                />
              </span>
              <span className="day-progress-label">
                {doneCount} of {total} done
              </span>
            </div>
          )}
        </div>
      ) : (
        <h2 id={`day-${dateKey}-title`} className="day-heading">
          <button
            type="button"
            className="day-toggle"
            aria-expanded={isExpanded}
            aria-controls={`day-${dateKey}-panel`}
            aria-label={`${name}${isToday ? ", today" : ""}, ${
              total > 0 ? `${doneCount} of ${total} tasks done` : "no tasks"
            }`}
            onClick={onToggleExpand}
          >
            <span className="day-title-row">
              <span className="day-name">{name}</span>
              {isToday && <span className="today-dot" aria-hidden="true" />}
              {total > 0 && (
                <span className="day-count" aria-hidden="true">
                  {doneCount}/{total}
                </span>
              )}
            </span>
          </button>
        </h2>
      )}

      <div
        id={`day-${dateKey}-panel`}
        className="day-panel"
        role="region"
        aria-labelledby={`day-${dateKey}-title`}
        inert={!board && !isExpanded}
      >
        <div className="day-panel-inner">
          <div className="day-body">
            {!board && meta}

            {total > 0 ? (
              <ul className="task-list">
                {tasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    onToggle={() => onToggleTask(task.id)}
                    onDelete={() => onDeleteTask(task)}
                    onRename={(title) => onRenameTask(task.id, title)}
                  />
                ))}
              </ul>
            ) : (
              !board && <p className="day-empty">Nothing planned yet.</p>
            )}

            <form className="add-task" onSubmit={submitTask}>
              <Plus size={16} weight="bold" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={newTask}
                onChange={(event) => setNewTask(event.target.value)}
                placeholder={
                  board ? `Add a task for ${name}...` : "Add a new task..."
                }
                aria-label={`Add a task for ${name}`}
                maxLength={160}
                autoComplete="off"
                enterKeyHint="done"
              />
            </form>

            {total > 0 && (
              <div className="day-actions">
                <button
                  type="button"
                  className="text-action"
                  onClick={onClearDay}
                >
                  Clear day
                </button>
                {doneCount > 0 && (
                  <button
                    type="button"
                    className="text-action"
                    onClick={onClearCompleted}
                  >
                    Clear completed ({doneCount})
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
