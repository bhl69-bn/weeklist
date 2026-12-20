// Development smoke test for the packaged desktop bundle.
//
//   npx electron tests/desktop-smoke.cjs
//
// It loads dist-desktop/index.html in a hidden window with the same web
// preferences the real app uses, checks that React rendered, checks that
// localStorage survives a reload, and checks the responsive layout: the
// desktop workspace (side panel + day lanes) on wide windows and the
// accordion on narrow ones.

const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "weeklist-smoke-"));
app.setPath("userData", profile);

let failed = false;

function check(label, ok, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` â€” ${detail}` : ""}`);
  if (!ok) failed = true;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Hidden Electron windows can deliver a resize a little late; wait until the
// renderer actually reports the new width before inspecting the layout.
async function waitForWidth(win, maxWidth) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const width = await win.webContents.executeJavaScript("innerWidth");
    if (width <= maxWidth) return;
    await wait(100);
  }
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      partition: "persist:weeklist",
    },
  });

  try {
    await win.loadFile(
      path.join(__dirname, "..", "dist-desktop", "index.html"),
    );

    const info = await win.webContents.executeJavaScript(`({
      title: document.title,
      days: document.querySelectorAll(".day").length,
      theme: document.documentElement.dataset.theme,
      electron: navigator.userAgent.includes("Electron/"),
      origin: location.protocol,
    })`);

    check("page loads from disk", info.origin === "file:");
    check("window title", info.title.startsWith("Weeklist"), info.title);
    check("week rendered", info.days === 7, `${info.days} days`);
    check("desktop detected", info.electron === true);
    check("theme applied", info.theme === "light" || info.theme === "dark", info.theme);

    await win.webContents.executeJavaScript(
      `localStorage.setItem("weeklist.theme.v1", JSON.stringify("dark")); true`,
    );
    await win.reload();
    await wait(400);

    const after = await win.webContents.executeJavaScript(`({
      theme: document.documentElement.dataset.theme,
      stored: localStorage.getItem("weeklist.theme.v1"),
      days: document.querySelectorAll(".day").length,
    })`);

    check(
      "localStorage persists after reload",
      after.stored === '"dark"' && after.theme === "dark",
      after.stored,
    );
    check("UI still renders after reload", after.days === 7, `${after.days} days`);

    // Desktop workspace: a side panel with the month calendar, week progress
    // and preferences sits beside a stack of seven open day lanes.
    const work = await win.webContents.executeJavaScript(`(() => {
      const days = [...document.querySelectorAll(".day")];
      const panels = days.map((day) => day.querySelector(".day-panel"));
      const sidebar = document.querySelector(".sidebar");
      const sideStyle = getComputedStyle(sidebar);
      const tops = days.map((day) => Math.round(day.getBoundingClientRect().top));
      return {
        width: innerWidth,
        direction: getComputedStyle(document.querySelector(".days")).flexDirection,
        tops,
        inert: panels.filter((panel) => panel.inert).length,
        visible: panels.filter((panel) => panel.getBoundingClientRect().height > 40).length,
        toggles: [...document.querySelectorAll(".day-toggle")].map((el) => el.tagName),
        laneHeads: document.querySelectorAll(".day-lane-head").length,
        dayProgress: document.querySelectorAll(".day-progress").length,
        sidebar: sideStyle.display,
        sidebarPosition: sideStyle.position,
        sideBrand: getComputedStyle(document.querySelector(".side-brand-mark")).display,
        topBrand: getComputedStyle(document.querySelector(".topbar .brand")).display,
        themeBtn: getComputedStyle(document.querySelector(".topbar-theme")).display,
        footer: getComputedStyle(document.querySelector(".app-footer")).display,
        calCells: document.querySelectorAll(".cal-day").length,
        calWeek: document.querySelectorAll(".cal-day.is-week").length,
        calToday: document.querySelectorAll(".cal-day.is-today").length,
        tallyLong: getComputedStyle(document.querySelector(".tally-long")).display,
        tallyShort: getComputedStyle(document.querySelector(".tally-short")).display,
      };
    })()`);

    check("day lanes stack in one column at 1440px", work.direction === "column", work.direction);
    check(
      "seven day lanes are stacked top to bottom",
      work.tops.length === 7 && work.tops.every((top, i) => i === 0 || top > work.tops[i - 1]),
      work.tops.join(","),
    );
    check("lane panels are all interactive", work.inert === 0, `${work.inert} inert`);
    check("lane panels are all visible", work.visible === 7, `${work.visible}/7`);
    check("lane headings are static, not accordion buttons", work.toggles.every((tag) => tag === "DIV"), work.toggles.join(","));
    check("every lane has a heading block and progress", work.laneHeads === 7 && work.dayProgress === 7, `${work.laneHeads}/${work.dayProgress}`);
    check("side panel shown on desktop", work.sidebar === "flex" && work.sidebarPosition === "sticky", `${work.sidebar}/${work.sidebarPosition}`);
    check("side panel wordmark visible", work.sideBrand !== "none", work.sideBrand);
    check("top bar wordmark hidden (lives in side panel)", work.topBrand === "none", work.topBrand);
    check("theme toggle moved to side panel on desktop", work.themeBtn === "none", work.themeBtn);
    check("mobile footer hidden on desktop", work.footer === "none", work.footer);
    check("mini calendar has six weeks of days", work.calCells === 42, `${work.calCells} cells`);
    check("mini calendar marks this week and today", work.calWeek === 7 && work.calToday === 1, `${work.calWeek}/${work.calToday}`);
    check(
      "spelled-out tally shown on desktop",
      work.tallyLong === "inline" && work.tallyShort === "none",
      `${work.tallyLong}/${work.tallyShort}`,
    );

    // Adding a task straight from the first lane updates the tally and the
    // side panel's week progress.
    const added = await win.webContents.executeJavaScript(`(() => {
      const form = document.querySelector(".day .add-task");
      const input = form.querySelector("input");
      const before = document.querySelectorAll(".day .task").length;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "Plan the desktop week");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      form.requestSubmit();
      return new Promise((resolve) => setTimeout(() => resolve({
        before,
        after: document.querySelectorAll(".day .task").length,
        total: document.querySelector(".tally-long").textContent,
        side: document.querySelector(".side-stat-value").textContent,
      }), 200));
    })()`);

    check(
      "adding a task from a lane works",
      added.after === added.before + 1 && /^\d+ of 24 done$/.test(added.total),
      `${added.before}->${added.after}, ${added.total}`,
    );
    check(
      "side panel progress follows the new total",
      added.side === added.total,
      `${added.side} / ${added.total}`,
    );

    // The side panel's appearance switch changes the theme.
    const theme = await win.webContents.executeJavaScript(`(async () => {
      const buttons = [...document.querySelectorAll(".seg-btn")];
      const light = buttons.find((b) => b.textContent.includes("Light"));
      const dark = buttons.find((b) => b.textContent.includes("Dark"));
      light.click();
      await new Promise((r) => setTimeout(r, 120));
      const afterLight = document.documentElement.dataset.theme;
      dark.click();
      await new Promise((r) => setTimeout(r, 120));
      const afterDark = document.documentElement.dataset.theme;
      const darkActive = dark.getAttribute("aria-pressed");
      return { afterLight, afterDark, darkActive };
    })()`);

    check(
      "appearance switch in the side panel toggles the theme",
      theme.afterLight === "light" && theme.afterDark === "dark" && theme.darkActive === "true",
      JSON.stringify(theme),
    );

    // Jump to the next week from the week bar, then back via the side
    // calendar's today cell.
    const jump = await win.webContents.executeJavaScript(`(async () => {
      const buttons = document.querySelectorAll(".week-switcher .icon-btn");
      const month = document.querySelector(".cal-month").textContent;
      document.querySelectorAll(".cal-head .cal-btn")[0].click();
      await new Promise((r) => setTimeout(r, 120));
      const prevMonth = document.querySelector(".cal-month").textContent;
      document.querySelectorAll(".cal-head .cal-btn")[1].click();
      await new Promise((r) => setTimeout(r, 120));
      buttons[buttons.length - 1].click();
      await new Promise((r) => setTimeout(r, 350));
      const nextSub = document.querySelector(".week-sub").textContent;
      const nextTasks = document.querySelectorAll(".day .task").length;
      document.querySelector(".cal-day.is-today").click();
      await new Promise((r) => setTimeout(r, 600));
      return {
        month,
        prevMonth,
        nextSub,
        nextTasks,
        backSub: document.querySelector(".week-sub").textContent,
        backTasks: document.querySelectorAll(".day .task").length,
      };
    })()`);

    check(
      "mini calendar arrows browse months",
      jump.prevMonth !== jump.month && /^[A-Z][a-z]+ \d{4}$/.test(jump.prevMonth),
      `${jump.month} -> ${jump.prevMonth}`,
    );
    check(
      "next week shows seven empty, editable lanes",
      jump.nextSub === "Next week" && jump.nextTasks === 0,
      `${jump.nextSub}, ${jump.nextTasks} tasks`,
    );
    check(
      "clicking today in the mini calendar returns to this week",
      jump.backSub === "This week" && jump.backTasks >= 23,
      `${jump.backSub}, ${jump.backTasks} tasks`,
    );

    // The saved 1085px window still gets the workspace, with fewer task cells
    // per row, and adding a task from a lane keeps working.
    win.setSize(1085, 816);
    await waitForWidth(win, 1085);
    const mid = await win.webContents.executeJavaScript(`(() => {
      const form = document.querySelector(".day .add-task");
      const input = form.querySelector("input");
      const before = Number(document.querySelector(".tally-long").textContent.match(/of (\\d+)/)[1]);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "Check the smaller window");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      form.requestSubmit();
      return new Promise((resolve) => setTimeout(() => resolve({
        direction: getComputedStyle(document.querySelector(".days")).flexDirection,
        sidebar: getComputedStyle(document.querySelector(".sidebar")).display,
        cells: [...document.querySelectorAll(".task-list")].map(
          (list) => getComputedStyle(list).gridTemplateColumns.split(" ").length,
        ),
        before,
        after: Number(document.querySelector(".tally-long").textContent.match(/of (\\d+)/)[1]),
      }), 200));
    })()`);

    check(
      "saved 1085px window still uses the workspace",
      mid.direction === "column" && mid.sidebar === "flex",
      `${mid.direction}/${mid.sidebar}`,
    );
    check(
      "task cells wrap into at least two columns",
      mid.cells.length === 7 && mid.cells.every((count) => count >= 2),
      mid.cells.join(","),
    );
    check(
      "adding a task in the narrower workspace works",
      mid.after === mid.before + 1 && mid.after === 25,
      `${mid.before}->${mid.after}`,
    );

    // Narrow window keeps the original accordion.
    win.setSize(600, 800);
    await waitForWidth(win, 600);
    const compact = await win.webContents.executeJavaScript(`(() => {
      const toggles = [...document.querySelectorAll(".day-toggle")];
      const closed = [...document.querySelectorAll(".day:not(.is-open) .day-panel")];
      return {
        width: innerWidth,
        matches: matchMedia("(min-width: 1000px)").matches,
        toggles: toggles.map((el) => el.tagName),
        inert: closed.filter((panel) => panel.inert).length,
        closed: closed.length,
        sidebar: getComputedStyle(document.querySelector(".sidebar")).display,
        brand: getComputedStyle(document.querySelector(".topbar .brand")).display,
        themeBtn: getComputedStyle(document.querySelector(".topbar-theme")).display,
        footer: getComputedStyle(document.querySelector(".app-footer")).display,
        tallyLong: getComputedStyle(document.querySelector(".tally-long")).display,
        tallyShort: getComputedStyle(document.querySelector(".tally-short")).display,
      };
    })()`);

    check(
      "narrow window restores accordion buttons",
      compact.toggles.every((tag) => tag === "BUTTON") && compact.closed === 6,
      `${compact.toggles.join(",")} @ ${compact.width}px, mq=${compact.matches}`,
    );
    check(
      "closed days are inert again",
      compact.inert === compact.closed,
      `${compact.inert}/${compact.closed}`,
    );
    check("side panel hidden on narrow window", compact.sidebar === "none", compact.sidebar);
    check("top bar wordmark stays hidden", compact.brand === "none", compact.brand);
    check("top bar theme toggle restored", compact.themeBtn !== "none", compact.themeBtn);
    check("mobile footer restored", compact.footer === "flex", compact.footer);
    check(
      "compact tally restored on narrow window",
      compact.tallyLong === "none" && compact.tallyShort === "inline",
      `${compact.tallyLong}/${compact.tallyShort}`,
    );

    check(
      "profile folder used",
      fs.readdirSync(profile).length > 0,
      profile,
    );
  } catch (error) {
    check("smoke run", false, error?.stack ?? String(error));
  } finally {
    win.destroy();
  }

  console.log(failed ? "DESKTOP SMOKE FAILED" : "DESKTOP SMOKE PASSED");
  app.exit(failed ? 1 : 0);
});
