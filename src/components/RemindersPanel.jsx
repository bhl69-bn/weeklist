import { useEffect, useRef, useState } from "react";
import {
  ArrowsClockwise,
  Bell,
  BellSlash,
  PaperPlaneTilt,
  X,
} from "@phosphor-icons/react";
import { parseISODate, relativeDay } from "../lib/dates";
import {
  formatClockTime,
  formatReminderTime,
  hasNotificationPlugin,
  nextReminderAt,
} from "../lib/reminders";
import { isDesktopApp, isNativeApp } from "../lib/sync";
import pkg from "../../package.json";

const PERMISSION_TEXT = {
  granted: "Notifications allowed",
  denied: "Blocked — allow Weeklist in Android settings",
  prompt: "Permission will be requested when you turn this on",
  unsupported: "This device cannot show notifications",
};

export default function RemindersPanel({
  open,
  settings,
  permission,
  exact,
  error,
  dueCount,
  nextAt,
  scheduled,
  systemEnabled = true,
  onClose,
  onChange,
  onRequestPermission,
  onAllowExact,
  onTest,
  onRefresh,
}) {
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const [sent, setSent] = useState(false);
  const [exactBusy, setExactBusy] = useState(false);
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const native = isNativeApp();
  const desktop = isDesktopApp();

  // App passes a fresh arrow for onClose on every render. Reading it from a
  // ref keeps the open effect from re-running (which would wipe the "Test
  // sent" note and any error the moment they appear).
  onCloseRef.current = onClose;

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
        onCloseRef.current();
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
  }, [open]);

  if (!open) return null;

  const upcoming = !settings.enabled
    ? null
    : native
      ? nextAt
      : (nextAt ?? nextReminderAt(new Date(), settings.time));

  async function toggle() {
    if (busy) return;
    setLocalError("");
    setSent(false);

    if (settings.enabled) {
      onChange({ ...settings, enabled: false });
      return;
    }

    setBusy(true);
    try {
      const result = await onRequestPermission();

      if (result !== "granted") {
        setLocalError(
          result === "unsupported"
            ? "This device cannot show notifications."
            : "Notifications are blocked. Allow them in Android settings, then tap Refresh.",
        );
        return;
      }

      onChange({ ...settings, enabled: true });
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    if (busy) return;
    setBusy(true);
    setLocalError("");
    try {
      setSent(await onTest());
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    if (busy) return;
    setBusy(true);
    setLocalError("");
    try {
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function allowExact() {
    if (exactBusy) return;
    setExactBusy(true);
    try {
      await onAllowExact();
    } finally {
      setExactBusy(false);
    }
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
          Weeklist checks once a day and tells you when a task has been due for
          half a day and is still not done.
        </p>

        {!native && !desktop && (
          <p className="reminder-platform" role="note">
            This is the website, and a browser tab cannot schedule a reminder
            for later. Install the Weeklist Android app to be notified while it
            is closed.
          </p>
        )}

        <div className="reminder-switch-row">
          <div className="reminder-switch-text">
            <span className="reminder-switch-title">
              {settings.enabled ? "Overdue reminder on" : "Overdue reminder off"}
            </span>
            <span className="reminder-switch-sub">
              {settings.enabled
                ? `Checks every day at ${formatReminderTime(settings.time)}`
                : "Turn on to be nudged about tasks left undone"}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.enabled}
            aria-label="Overdue reminder"
            className="reminder-toggle"
            onClick={toggle}
            disabled={busy}
          >
            <span aria-hidden="true" />
          </button>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="reminder-time">
            Check time (optional)
          </label>
          <input
            id="reminder-time"
            type="time"
            className="field-input reminder-time"
            value={settings.time}
            placeholder="12:00"
            onChange={(event) =>
              onChange({ ...settings, time: event.target.value })
            }
            disabled={!settings.enabled}
          />
          <p className="sync-hint">
            {settings.time
              ? "Clear the time to go back to the automatic midday check."
              : "Automatic: midday, half a day after the task's date starts."}
          </p>
          {settings.time && (
            <button
              type="button"
              className="btn btn-ghost reminder-midday"
              onClick={() => onChange({ ...settings, time: "" })}
              disabled={!settings.enabled}
            >
              Use midday (automatic)
            </button>
          )}
          {upcoming && (
            <p className="sync-hint">
              Next: {relativeDay(upcoming)} at {formatClockTime(upcoming)}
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

        <p className="sync-hint reminder-diag">
          {native
            ? `Android app v${pkg.version} · notification service ${
                hasNotificationPlugin() ? "ready" : "missing"
              }`
            : desktop
              ? `Desktop app v${pkg.version} · reminders need the app open`
              : `Browser v${pkg.version} · reminders need this tab open`}
        </p>

        {native && !systemEnabled && (
          <p className="sync-error reminder-error" role="alert">
            Android is blocking Weeklist notifications. Open Settings → Apps →
            Weeklist → Notifications and allow them, then tap Refresh.
          </p>
        )}

        <p className="sync-hint reminder-due">
          {dueCount === 0
            ? "Nothing is due today."
            : `${dueCount} ${dueCount === 1 ? "task is" : "tasks are"} due today.`}
        </p>

        {native && settings.enabled && (
          <p
            className={`reminder-queue${
              scheduled?.ok && scheduled.items.length > 0 ? "" : " is-empty"
            }`}
          >
            {!scheduled
              ? "Reading Android's notification queue…"
              : !scheduled.ok
                ? `Could not read Android's queue: ${scheduled.error}`
                : scheduled.items.length > 0
                  ? `${scheduled.items.length} reminder${
                      scheduled.items.length === 1 ? "" : "s"
                    } queued · next ${
                      scheduled.items[0].date
                        ? relativeDay(parseISODate(scheduled.items[0].date))
                        : "soon"
                    } at ${
                      scheduled.items[0].at
                        ? formatClockTime(new Date(scheduled.items[0].at))
                        : formatReminderTime(settings.time)
                    }`
                  : "No tasks are waiting, so no reminder is scheduled."}
          </p>
        )}

        {(localError || error) && (
          <p className="sync-error reminder-error" role="alert">
            {localError || error}
          </p>
        )}
        {sent && !localError && (
          <p className="reminder-sent">
            Test sent. Look for the Weeklist notification in the tray now.
          </p>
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
          <button
            type="button"
            className="btn btn-ghost"
            onClick={refresh}
            disabled={busy}
          >
            <ArrowsClockwise size={15} weight="bold" aria-hidden="true" />
            Refresh
          </button>
        </div>

        {native && settings.enabled && exact === "denied" && (
          <div className="reminder-exact">
            <p className="sync-hint">
              Android may hold a reminder back unless Weeklist is allowed to set
              exact alarms.
            </p>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={allowExact}
              disabled={exactBusy}
            >
              {exactBusy ? "Opening…" : "Allow exact alarms"}
            </button>
          </div>
        )}

        <p className="sync-note">
          {native
            ? "Android checks once a day and only notifies you about tasks that are still open, so a finished day stays quiet."
            : desktop
              ? "The desktop app can only notify while it is open. Install the Android app for reminders when it is closed."
              : "This is the browser version: it can only notify while this tab stays open, and Chrome must be allowed to notify in your system settings. Install the Android app for reminders when it is closed."}
        </p>
      </div>
    </div>
  );
}
