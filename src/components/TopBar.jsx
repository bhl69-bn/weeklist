import { CaretLeft, CaretRight, MoonStars, Sun } from "@phosphor-icons/react";
import { formatWeekRange, weekPositionLabel } from "../lib/dates";

export default function TopBar({
  days,
  offset,
  theme,
  done,
  total,
  onPrevWeek,
  onNextWeek,
  onToday,
  onToggleTheme,
}) {
  const ratio = total > 0 ? done / total : 0;

  return (
    <header className="topbar">
      <span className="brand" aria-hidden="true">
        Weeklist
      </span>

      <div className="week-switcher">
        <button
          type="button"
          className="icon-btn"
          onClick={onPrevWeek}
          aria-label="Previous week"
          title="Previous week ( [ )"
        >
          <CaretLeft size={17} weight="bold" aria-hidden="true" />
        </button>

        <div className="week-label">
          <span className="week-range">{formatWeekRange(days)}</span>
          <span className="week-sub">{weekPositionLabel(offset)}</span>
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={onNextWeek}
          aria-label="Next week"
          title="Next week ( ] )"
        >
          <CaretRight size={17} weight="bold" aria-hidden="true" />
        </button>
      </div>

      <div className="topbar-actions">
        <span className="week-tally" aria-hidden="true">
          <span className="tally-short">
            {done}/{total}
          </span>
          <span className="tally-long">
            {done} of {total} done
          </span>
        </span>

        {offset !== 0 && (
          <button
            type="button"
            className="today-btn"
            onClick={onToday}
            title="Jump to today (T)"
          >
            Today
          </button>
        )}

        <button
          type="button"
          className="icon-btn topbar-theme"
          onClick={onToggleTheme}
          aria-label={
            theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
          }
          title={
            theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
          }
        >
          {theme === "dark" ? (
            <Sun size={18} weight="bold" aria-hidden="true" />
          ) : (
            <MoonStars size={18} weight="bold" aria-hidden="true" />
          )}
        </button>
      </div>

      <div
        className="week-progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={Math.max(total, 1)}
        aria-valuenow={done}
        aria-valuetext={
          total === 0
            ? "No tasks this week"
            : `${done} of ${total} tasks done this week`
        }
      >
        <span style={{ transform: `scaleX(${ratio})` }} />
      </div>
    </header>
  );
}
