import { useEffect, useRef, useState } from "react";
import { PencilSimple, X } from "@phosphor-icons/react";
import { formatTaskOrigin } from "../lib/dates";

export default function TaskRow({ task, onToggle, onDelete, onRename }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task.title);
  const inputRef = useRef(null);
  const skipBlurRef = useRef(false);
  const carriedFrom = task.origin ? formatTaskOrigin(task.origin) : null;

  useEffect(() => {
    if (!editing) return;
    const input = inputRef.current;
    input?.focus();
    input?.select();
  }, [editing]);

  function startEditing() {
    skipBlurRef.current = false;
    setDraft(task.title);
    setEditing(true);
  }

  function commit() {
    if (skipBlurRef.current) {
      skipBlurRef.current = false;
      return;
    }

    const nextTitle = draft.trim();
    setEditing(false);
    if (nextTitle && nextTitle !== task.title) onRename(nextTitle);
  }

  function cancel() {
    skipBlurRef.current = true;
    setDraft(task.title);
    setEditing(false);
  }

  return (
    <li className={`task${task.done ? " is-done" : ""}`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={task.done}
        className="checkbox"
        onClick={onToggle}
        aria-label={`${task.done ? "Mark as not done" : "Mark as done"}: ${task.title}`}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M5 12.6l4.4 4.4L19 7.4" />
        </svg>
      </button>

      <div className="task-main">
        {editing ? (
          <input
            ref={inputRef}
            className="task-edit"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commit();
              }
              if (event.key === "Escape") {
                event.preventDefault();
                cancel();
              }
            }}
            maxLength={160}
            aria-label="Task name"
          />
        ) : (
          <span className="task-title" onClick={onToggle}>
            {task.title}
          </span>
        )}

        {!editing && carriedFrom && (
          <span
            className="task-origin"
            title={`Carried over from ${carriedFrom}`}
          >
            From {carriedFrom}
          </span>
        )}
      </div>

      {!editing && (
        <span className="task-actions">
          <button
            type="button"
            className="task-action"
            onClick={startEditing}
            aria-label={`Rename ${task.title}`}
          >
            <PencilSimple size={14} weight="bold" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="task-action task-action--delete"
            onClick={onDelete}
            aria-label={`Delete ${task.title}`}
          >
            <X size={14} weight="bold" aria-hidden="true" />
          </button>
        </span>
      )}
    </li>
  );
}
