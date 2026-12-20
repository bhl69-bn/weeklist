import { useEffect, useMemo, useState } from "react";
import {
  ArrowsClockwise,
  Bell,
  CaretLeft,
  CaretRight,
  CloudCheck,
  CloudSlash,
  LockSimple,
  MoonStars,
  Sun,
} from "@phosphor-icons/react";
import { addDays, isoDate } from "../lib/dates";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTH_NAMES = [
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

function SyncGlyph({ status }) {
  if (status === "syncing") {
    return (
      <ArrowsClockwise
        size={14}
        weight="bold"
        className="spin"
        aria-hidden="true"
      />
    );
  }
  if (status === "off") {
    return <LockSimple size={13} weight="bold" aria-hidden="true" />;
  }
  if (status === "synced") {
    return <CloudCheck size={14} weight="bold" aria-hidden="true" />;
  }
  if (status === "offline" || status === "error") {
    return <CloudSlash size={14} weight="bold" aria-hidden="true" />;
  }
  return <CloudCheck size={14} weight="bold" aria-hidden="true" />;
}

/**
 * The PC-only side panel: a small month calendar for jumping around the
 * year, this week's progress, and the handful of preferences that used to
 * hide in the footer. Hidden entirely on phones and narrow windows.
 */
export default function Sidebar({
  visible,
  days,
  todayIso,
  theme,
  stats,
  syncStatus,
  syncError,
  syncLabel,
  remindersOn,
  reminderTime,
  onPickDate,
  onThemeChange,
  onOpenReminders,
  onOpenSync,
  version,
}) {
  // Follow the week being viewed (its middle day decides the month when a
  // week straddles two months), but still let the arrows browse freely.
  const weekAnchor = isoDate(days[3]);

  const [cursor, setCursor] = useState(() => {
    const anchor = days[3];
    return new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  });

  useEffect(() => {
    const anchor = days[3];
    setCursor(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekAnchor]);

  const selected = useMemo(() => new Set(days.map(isoDate)), [days]);

  const cells = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const first = new Date(year, month, 1);
    const lead = (first.getDay() + 6) % 7;
    const start = addDays(first, -lead);

    return Array.from({ length: 42 }, (_, index) => {
      const date = addDays(start, index);
      const iso = isoDate(date);
      return {
        date,
        iso,
        inMonth: date.getMonth() === month,
        inWeek: selected.has(iso),
        isToday: iso === todayIso,
        hasTasks: (visible[iso]?.length ?? 0) > 0,
      };
    });
  }, [cursor, selected, todayIso, visible]);

  const monthLabel = `${MONTH_NAMES[cursor.getMonth()]} ${cursor.getFullYear()}`;
  const shiftMonth = (amount) => {
    setCursor((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  };

  const ratio = stats.total > 0 ? stats.done / stats.total : 0;

  return (
    <aside className="sidebar" aria-label="Week overview and preferences">
      <div className="side-brand">
        <span className="brand side-brand-mark" aria-hidden="true">
          Weeklist
        </span>
      </div>

      <section className="side-card mini-cal" aria-label="Month calendar">
        <header className="cal-head">
          <span className="cal-month">{monthLabel}</span>
          <div className="cal-nav">
            <button
              type="button"
              className="cal-btn"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
            >
              <CaretLeft size={13} weight="bold" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="cal-btn"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
            >
              <CaretRight size={13} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="cal-weekdays" aria-hidden="true">
          {WEEKDAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div className="cal-grid">
          {cells.map((cell) => (
            <button
              key={cell.iso}
              type="button"
              className={[
                "cal-day",
                cell.inMonth ? "" : "is-out",
                cell.inWeek ? "is-week" : "",
                cell.isToday ? "is-today" : "",
                cell.hasTasks ? "has-tasks" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => onPickDate(cell.iso)}
              aria-label={`${cell.date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}${cell.hasTasks ? ", has tasks" : ""}`}
              aria-current={cell.isToday ? "date" : undefined}
            >
              <span className="cal-num">{cell.date.getDate()}</span>
              {cell.hasTasks && <span className="cal-dot" aria-hidden="true" />}
            </button>
          ))}
        </div>
      </section>

      <section className="side-card side-week" aria-label="This week's progress">
        <span className="side-label">This week</span>
        <strong className="side-stat-value">
          {stats.total === 0
            ? "Nothing planned yet"
            : `${stats.done} of ${stats.total} done`}
        </strong>
        <div
          className="side-bar"
          role="progressbar"
          aria-label="Tasks done this week"
          aria-valuemin={0}
          aria-valuemax={Math.max(stats.total, 1)}
          aria-valuenow={stats.done}
        >
          <span style={{ transform: `scaleX(${ratio})` }} />
        </div>
      </section>

      <section className="side-prefs" aria-label="Preferences">
        <span className="side-label">Appearance</span>
        <div className="seg" role="group" aria-label="Theme">
          <button
            type="button"
            className={`seg-btn${theme === "light" ? " is-active" : ""}`}
            aria-pressed={theme === "light"}
            onClick={() => onThemeChange("light")}
          >
            <Sun size={13} weight="bold" aria-hidden="true" />
            Light
          </button>
          <button
            type="button"
            className={`seg-btn${theme === "dark" ? " is-active" : ""}`}
            aria-pressed={theme === "dark"}
            onClick={() => onThemeChange("dark")}
          >
            <MoonStars size={13} weight="bold" aria-hidden="true" />
            Dark
          </button>
        </div>

        <div className="side-links">
          <button
            type="button"
            className="side-link"
            onClick={onOpenReminders}
            title="Reminder settings"
          >
            <Bell size={14} weight="bold" aria-hidden="true" />
            <span className="side-link-label">Reminders</span>
            <span className="side-link-value">
              {remindersOn ? reminderTime : "Off"}
            </span>
          </button>
          <button
            type="button"
            className="side-link"
            onClick={onOpenSync}
            title={syncError ?? "Sync across devices"}
          >
            <SyncGlyph status={syncStatus} />
            <span className="side-link-label">Sync</span>
            <span className="side-link-value">{syncLabel}</span>
          </button>
        </div>
      </section>

      <footer className="side-foot">
        <span>Stored locally</span>
        <span className="app-version-tag">v{version}</span>
      </footer>
    </aside>
  );
}
