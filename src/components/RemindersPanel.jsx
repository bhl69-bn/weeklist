import { useEffect, useRef, useState } from "react";
import { Bell, BellSlash, PaperPlaneTilt, X } from "@phosphor-icons/react";
import { relativeDay } from "../lib/dates";
import { formatReminderTime, nextReminderAt } from "../lib/reminders";
import { isNativeApp } from "../lib/sync";

const PERMISSION_TEXT = {
  granted: "Notifications allowed",
  denied: "Notifications blocked in system settings",
  prompt: "Permission will be requested when you turn this on",
  unsupported: "This browser cannot show notifications",
};

export default function RemindersPanel({
  open,
  settings,
  permission,
  error,
  dueCount,
  nextAt,
  inexact,
  onClose,
  onChange,
  onRequestPermission,
  onTest,
}) {
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const [sent, setSent] = useState(false);
  const dialogRef = useRef(null);
  const native = isNativeApp();

  useEffect(() => {
    if (!open) return undefined;

    setLocalError("");
    setSent(false);

    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      dialogRef.current
        ?.querySelector("input, button:not(.sync-close)")
        ?.focus();
    }, 40);

    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const upcoming = settings.enabled
    ? nextAt ?? nextReminderAt(new Date(), settings.time)
    : null;

  async function toggle() {
    if (busy) return;
    setLocalError("");
    setSent(false);

    if (settings.enabled) {
      onChange({ ...settings, enabled: false });
      return;
    }

    setBusy(true);
    const result = await onRequestPermission();
    setBusy(false);

    if (result !== "granted") {
      setLocalError(
        result === "unsupported"
          ? "This browser cannot show notifications. The Android app can."
          : "Notifications are blocked. Allow them in your browser or Android settings, then try again.",
      );
      return;
    }

    onChange({ ...settings, enabled: true });
  }

  async function sendTest() {
    if (busy) return;
    setBusy(true);
    setLocalError("");
    const ok = await onTest();
    setBusy(false);
    setSent(ok);
  }

  return (
    <div
      className="sync-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="sync-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reminders-title"
      >
        <header className="sync-head">
          <h2 id="reminders-title">Reminders</h2>
          <button
            type="button"
            className="icon-btn sync-close"
            onClick={onClose}
            aria-label="Close reminder settings"
          >
            <X size={18} weight="bold" aria-hidden="true" />
          </button>
        </header>

        <p className="sync-lede">
          Get a notification at a set time when tasks are waiting for you.
        </p>

        <div className="reminder-switch-row">
          <div className="reminder-switch-text">
            <span className="reminder-switch-title">
              {settings.enabled ? "Daily reminder on" : "Daily reminder off"}
            </span>
            <span className="reminder-switch-sub">
              {settings.enabled
                ? `Every day at ${formatReminderTime(settings.time)}`
                : "Turn on to get a nudge for due tasks"}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.enabled}
            aria-label="Daily reminder"
            className="reminder-toggle"
            onClick={toggle}
            disabled={busy}
          >
            <span aria-hidden="true" />
          </button>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="reminder-time">
            Reminder time
          </label>
          <input
            id="reminder-time"
            type="time"
            className="field-input reminder-time"
            value={settings.time}
            onChange={(event) =>
              onChange({ ...settings, time: event.target.value })
            }
            disabled={!settings.enabled}
          />
          {upcoming && (
            <p className="sync-hint">
              Next: {relativeDay(upcoming)} at{" "}
              {formatReminderTime(settings.time)}
            </p>
          )}
        </div>

        <p className={`reminder-permission is-${permission}`}>
          {permission === "granted" ? (
            <Bell size={13} weight="bold" aria-hidden="true" />
          ) : (
            <BellSlash size={13} weight="bold" aria-hidden="true" />
          )}
          {PERMISSION_TEXT[permission] ?? PERMISSION_TEXT.prompt}
        </p>

        <p className="sync-hint reminder-due">
          {dueCount === 0
            ? "Nothing is due today."
            : `${dueCount} ${dueCount === 1 ? "task is" : "tasks are"} due today.`}
        </p>

        {(localError || error) && (
          <p className="sync-error">{localError || error}</p>
        )}
        {sent && !localError && (
          <p className="reminder-sent">Test sent. It should appear shortly.</p>
        )}

        <div className="sync-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={sendTest}
            disabled={busy}
          >
            <PaperPlaneTilt size={15} weight="bold" aria-hidden="true" />
            {busy ? "Working…" : "Send test"}
          </button>
        </div>

        {inexact && (
          <p className="sync-hint">
            Android may deliver reminders a few minutes late. Allow exact
            alarms in system settings for an on-time nudge.
          </p>
        )}

        <p className="sync-note">
          {native
            ? "Works while the app is closed. Android keeps the schedule."
            : "On the web, keep this tab open. Install the Android app for reminders while it is closed."}
        </p>
      </div>
    </div>
  );
}
