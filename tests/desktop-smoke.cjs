// Development smoke test for the packaged desktop bundle.
//
//   npx electron tests/desktop-smoke.cjs
//
// It loads dist-desktop/index.html in a hidden window with the same web
// preferences the real app uses, checks that React rendered, checks that
// localStorage survives a reload, and checks the responsive layout: the
// calm desktop workspace (week index + one day in focus) on wide windows
// and the accordion on narrow ones.

const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "weeklist-smoke-"));
app.setPath("userData", profile);

let failed = false;

function check(label, ok, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` -- ${detail}` : ""}`);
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

// Hidden windows can throttle media-query updates; wait until React has
// swapped to the layout for the new width before asserting on it.
async function waitFor(win, expression, timeout = 4000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await win.webContents.executeJavaScript(expression)) return true;
    await wait(100);
  }
  return false;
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
      indexDays: document.querySelectorAll(".index-day").length,
      theme: document.documentElement.dataset.theme,
      electron: navigator.userAgent.includes("Electron/"),
      origin: location.protocol,
    })`);

    check("page loads from disk", info.origin === "file:");
    check("window title", info.title.startsWith("Weeklist"), info.title);
    check("week rendered", info.indexDays === 7, `${info.indexDays} days`);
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
      indexDays: document.querySelectorAll(".index-day").length,
    })`);

    check(
      "localStorage persists after reload",
      after.stored === '"dark"' && after.theme === "dark",
      after.stored,
    );
    check("UI still renders after reload", after.indexDays === 7, `${after.indexDays} days`);

    // Desktop workspace: a quiet week index on the left and one spacious
    // day in focus on the right. No side panel, day lanes, or mini calendar.
    const work = await win.webContents.executeJavaScript(`(() => {
      const indexDays = [...document.querySelectorAll(".index-day")];
      const selected = indexDays.filter((day) => day.classList.contains("is-selected"));
      const workspace = document.querySelector(".workspace");
      const legacy = [".sidebar", ".day", ".day-lane-head", ".day-progress", ".cal-day"]
        .map((selector) => document.querySelectorAll(selector).length);
      return {
        width: innerWidth,
        workspace: getComputedStyle(workspace).display,
        columns: getComputedStyle(workspace).gridTemplateColumns.split(" ").length,
        indexCount: indexDays.length,
        indexSticky: getComputedStyle(document.querySelector(".week-index")).position,
        selectedCount: selected.length,
        selectedName: selected[0]?.querySelector(".index-day-name").textContent.trim(),
        todayMarkers: document.querySelectorAll(".index-day.is-today").length,
        focusTitle: document.querySelector(".focus-title").textContent.trim(),
        focusTasks: document.querySelectorAll(".focus-day .task").length,
        focusProgress: document.querySelector(".focus-progress-label")?.textContent ?? "",
        addForms: document.querySelectorAll(".add-task").length,
        legacy,
        brand: getComputedStyle(document.querySelector(".topbar .brand")).display,
        themeBtn: getComputedStyle(document.querySelector(".topbar-theme")).display,
        footer: getComputedStyle(document.querySelector(".app-footer")).display,
        tallyLong: getComputedStyle(document.querySelector(".tally-long")).display,
        tallyShort: getComputedStyle(document.querySelector(".tally-short")).display,
      };
    })()`);

    check("calm workspace is a two-column grid at 1440px", work.workspace === "grid" && work.columns === 2, `${work.workspace}/${work.columns}`);
    check("week index lists all seven days", work.indexCount === 7, `${work.indexCount} days`);
    check("week index stays sticky beside the focus day", work.indexSticky === "sticky", work.indexSticky);
    check("one day is selected in the index and in focus", work.selectedCount === 1 && work.selectedName === work.focusTitle, `${work.selectedName} / ${work.focusTitle}`);
    check("today is marked once in the index", work.todayMarkers === 1, `${work.todayMarkers} markers`);
    check("today's tasks and progress are in focus", work.focusTasks === 3 && work.focusProgress === "0 of 3 done", `${work.focusTasks} tasks, ${work.focusProgress}`);
    check("only one add-task box is on screen", work.addForms === 1, `${work.addForms} forms`);
    check("old workspace chrome is gone", work.legacy.every((count) => count === 0), work.legacy.join(","));
    check("top bar wordmark visible on desktop", work.brand !== "none", work.brand);
    check("theme toggle visible in the top bar", work.themeBtn !== "none", work.themeBtn);
    check("footer with reminders and sync stays available", work.footer === "flex", work.footer);
    check(
      "spelled-out tally shown on desktop",
      work.tallyLong === "inline" && work.tallyShort === "none",
      `${work.tallyLong}/${work.tallyShort}`,
    );

    // Adding a task from the focus day updates the task list and the tally.
    const added = await win.webContents.executeJavaScript(`(() => {
      const form = document.querySelector(".focus-day .add-task");
      const input = form.querySelector("input");
      const before = document.querySelectorAll(".focus-day .task").length;
      const beforeTotal = Number(document.querySelector(".tally-long").textContent.match(/of (\\d+)/)[1]);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "Plan the desktop week");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      form.requestSubmit();
      return new Promise((resolve) => setTimeout(() => resolve({
        before,
        after: document.querySelectorAll(".focus-day .task").length,
        titles: [...document.querySelectorAll(".focus-day .task-title")].map((el) => el.textContent),
        beforeTotal,
        total: document.querySelector(".tally-long").textContent,
        progress: document.querySelector(".focus-progress-label").textContent,
      }), 200));
    })()`);

    check(
      "adding a task from the focus day works",
      added.after === added.before + 1 &&
        added.titles.includes("Plan the desktop week") &&
        added.total === `${added.total.split(" ")[0]} of ${added.beforeTotal + 1} done`,
      `${added.before}->${added.after}, ${added.total}`,
    );
    check(
      "focus day progress follows the new total",
      added.progress === `0 of ${added.after} done`,
      added.progress,
    );

    // The top bar theme button toggles light and dark on desktop.
    const theme = await win.webContents.executeJavaScript(`(async () => {
      const button = document.querySelector(".topbar-theme");
      const before = document.documentElement.dataset.theme;
      button.click();
      await new Promise((r) => setTimeout(r, 160));
      const afterOne = document.documentElement.dataset.theme;
      button.click();
      await new Promise((r) => setTimeout(r, 160));
      const afterTwo = document.documentElement.dataset.theme;
      return { before, afterOne, afterTwo };
    })()`);

    check(
      "top bar theme toggle switches light and dark",
      theme.before === "dark" && theme.afterOne === "light" && theme.afterTwo === "dark",
      JSON.stringify(theme),
    );

    // Clicking another day in the index swaps the whole focus day.
    const picked = await win.webContents.executeJavaScript(`(async () => {
      const items = [...document.querySelectorAll(".index-day")];
      const other = items.find((item) => !item.classList.contains("is-selected"));
      const otherName = other.querySelector(".index-day-name").textContent.trim();
      other.click();
      await new Promise((r) => setTimeout(r, 200));
      const selected = [...document.querySelectorAll(".index-day.is-selected")];
      return {
        otherName,
        title: document.querySelector(".focus-title").textContent.trim(),
        selectedCount: selected.length,
        selectedName: selected[0]?.querySelector(".index-day-name").textContent.trim(),
        placeholder: document.querySelector(".focus-day .add-task input").placeholder,
      };
    })()`);

    check(
      "clicking an index day brings it into focus",
      picked.title === picked.otherName &&
        picked.selectedCount === 1 &&
        picked.selectedName === picked.otherName &&
        picked.placeholder === `Add a task for ${picked.otherName.charAt(0) + picked.otherName.slice(1).toLowerCase()}...`,
      `${picked.otherName} -> ${picked.title}`,
    );

    // Jump to the next week and come back with the Today button.
    const jump = await win.webContents.executeJavaScript(`(async () => {
      const buttons = document.querySelectorAll(".week-switcher .icon-btn");
      buttons[1].click();
      await new Promise((r) => setTimeout(r, 350));
      const nextSub = document.querySelector(".week-sub").textContent;
      const nextTitle = document.querySelector(".focus-title").textContent.trim();
      const firstIndexName = document.querySelector(".index-day .index-day-name").textContent.trim();
      const nextTasks = document.querySelectorAll(".focus-day .task").length;
      const empty = document.querySelector(".focus-empty")?.textContent ?? "";
      const todayBtn = document.querySelector(".today-btn");
      todayBtn?.click();
      await new Promise((r) => setTimeout(r, 600));
      return {
        nextSub,
        nextTitle,
        firstIndexName,
        nextTasks,
        empty,
        hadTodayBtn: Boolean(todayBtn),
        backSub: document.querySelector(".week-sub").textContent,
        backTitle: document.querySelector(".focus-title").textContent.trim(),
        backTasks: document.querySelectorAll(".focus-day .task").length,
        todaySelected: document.querySelector(".index-day.is-today")?.classList.contains("is-selected"),
      };
    })()`);

    check(
      "next week opens an empty focus day on the first day",
      jump.nextSub === "Next week" &&
        jump.nextTasks === 0 &&
        jump.nextTitle === jump.firstIndexName &&
        jump.empty === "Nothing planned yet.",
      `${jump.nextSub}, ${jump.nextTitle}, ${jump.nextTasks} tasks`,
    );
    check(
      "Today button returns to this week's today",
      jump.hadTodayBtn &&
        jump.backSub === "This week" &&
        jump.backTasks >= 3 &&
        jump.todaySelected === true,
      `${jump.backSub}, ${jump.backTitle}, ${jump.backTasks} tasks`,
    );

    // The saved 1085px window still gets the workspace, and adding a task
    // from the focus day keeps working.
    win.setSize(1085, 816);
    await waitForWidth(win, 1085);
    const mid = await win.webContents.executeJavaScript(`(() => {
      const form = document.querySelector(".focus-day .add-task");
      const input = form.querySelector("input");
      const before = Number(document.querySelector(".tally-long").textContent.match(/of (\\d+)/)[1]);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "Check the smaller window");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      form.requestSubmit();
      return new Promise((resolve) => setTimeout(() => resolve({
        width: innerWidth,
        workspace: getComputedStyle(document.querySelector(".workspace")).display,
        columns: getComputedStyle(document.querySelector(".workspace")).gridTemplateColumns.split(" ").length,
        indexCount: document.querySelectorAll(".index-day").length,
        sidebar: document.querySelector(".sidebar"),
        before,
        after: Number(document.querySelector(".tally-long").textContent.match(/of (\\d+)/)[1]),
      }), 200));
    })()`);

    check(
      "saved 1085px window still uses the workspace",
      mid.width <= 1085 && mid.workspace === "grid" && mid.columns === 2 && mid.indexCount === 7 && mid.sidebar === null,
      `${mid.width}px ${mid.workspace}/${mid.columns}, ${mid.indexCount} days`,
    );
    check(
      "adding a task in the narrower workspace works",
      mid.after === mid.before + 1 && mid.after === 25,
      `${mid.before}->${mid.after}`,
    );

    // Narrow window keeps the original accordion.
    win.setSize(600, 800);
    await waitForWidth(win, 600);
    await waitFor(
      win,
      `document.querySelectorAll(".day").length === 7 && !document.querySelector(".workspace")`,
    );
    const compact = await win.webContents.executeJavaScript(`(() => {
      const toggles = [...document.querySelectorAll(".day-toggle")];
      const closed = [...document.querySelectorAll(".day:not(.is-open) .day-panel")];
      return {
        width: innerWidth,
        matches: matchMedia("(min-width: 1000px)").matches,
        workspace: document.querySelector(".workspace") !== null,
        days: document.querySelectorAll(".day").length,
        toggles: toggles.map((el) => el.tagName),
        inert: closed.filter((panel) => panel.inert).length,
        closed: closed.length,
        brand: getComputedStyle(document.querySelector(".topbar .brand")).display,
        themeBtn: getComputedStyle(document.querySelector(".topbar-theme")).display,
        footer: getComputedStyle(document.querySelector(".app-footer")).display,
        tallyLong: getComputedStyle(document.querySelector(".tally-long")).display,
        tallyShort: getComputedStyle(document.querySelector(".tally-short")).display,
      };
    })()`);

    check(
      "narrow window restores accordion buttons",
      compact.workspace === false &&
        compact.days === 7 &&
        compact.toggles.every((tag) => tag === "BUTTON") &&
        compact.closed === 6,
      `${compact.toggles.join(",")} @ ${compact.width}px, mq=${compact.matches}, workspace=${compact.workspace}, days=${compact.days}, closed=${compact.closed}`,
    );
    check(
      "closed days are inert again",
      compact.inert === compact.closed,
      `${compact.inert}/${compact.closed}`,
    );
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
