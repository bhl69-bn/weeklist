import { ArrowCounterClockwise } from "@phosphor-icons/react";

export default function Toast({ undo, onUndo }) {
  return (
    <div
      className={`toast${undo ? " is-visible" : ""}`}
      role="status"
      aria-live="polite"
    >
      {undo && (
        <>
          <span className="toast-message">{undo.message}</span>
          <button type="button" className="toast-undo" onClick={onUndo}>
            <ArrowCounterClockwise size={13} weight="bold" aria-hidden="true" />
            Undo
          </button>
        </>
      )}
    </div>
  );
}
