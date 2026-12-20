// Development smoke test for the packaged desktop bundle.
//
//   npx electron tests/desktop-smoke.cjs
//
// It loads dist-desktop/index.html in a hidden window with the same web
// preferences the real app uses, checks that React rendered, and checks that
// localStorage survives a reload in the persistent partition.

const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "weeklist-smoke-"));
app.setPath("userData", profile);

let failed = false;

function check(label, ok, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed = true;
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
    await new Promise((resolve) => win.webContents.once("did-finish-load", resolve));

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

    // Desktop board: every day card is open and editable, with no accordion
    // button or inert panel. A 1440px window fits all seven days in one row.
    const board = await win.webContents.executeJavaScript(`(() => {
      const days = [...document.querySelectorAll(".day")];
      const panels = days.map((day) => day.querySelector(".day-panel"));
      const columns = getComputedStyle(document.querySelector(".days"))
        .gridTemplateColumns.split(" ").length;
      return {
        width: innerWidth,
        columns,
        inert: panels.filter((panel) => panel.inert).length,
        visible: panels.filter((panel) => panel.getBoundingClientRect().height > 40).length,
        toggles: [...document.querySelectorAll(".day-toggle")].map((el) => el.tagName),
        brand: getComputedStyle(document.querySelector(".brand")).display,
        tallyLong: getComputedStyle(document.querySelector(".tally-long")).display,
        tallyShort: getComputedStyle(document.querySelector(".tally-short")).display,
      };
    })()`);

    check("board shows seven day columns at 1440px", board.columns === 7, `${board.columns} columns`);
    check("board panels are all interactive", board.inert === 0, `${board.inert} inert`);
    check("board panels are all visible", board.visible === 7, `${board.visible}/7`);
    check(
      "board headings are static, not accordion buttons",
      board.toggles.every((tag) => tag === "DIV"),
      board.toggles.join(","),
    );
    check("brand visible on desktop", board.brand !== "none", board.brand);
    check(
      "spelled-out tally shown on desktop",
      board.tallyLong === "inline" && board.tallyShort === "none",
      `${board.tallyLong}/${board.tallyShort}`,
    );

    // A mid-sized window wraps the board into four columns, and tasks can
    // still be added straight from the card.
    win.setSize(1200, 800);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const added = await win.webContents.executeJavaScript(`(() => {
      const form = document.querySelector(".day .add-task");
      const input = form.querySelector("input");
      const before = document.querySelectorAll(".day .task").length;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "Plan the desktop week");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      form.requestSubmit();
      return new Promise((resolve) => setTimeout(() => resolve({
        columns: getComputedStyle(document.querySelector(".days"))
          .gridTemplateColumns.split(" ").length,
        before,
        after: document.querySelectorAll(".day .task").length,
        total: document.querySelector(".tally-long").textContent,
      }), 200));
    })()`);

    check("mid-size window shows four columns", added.columns === 4, `${added.columns} columns`);
    check(
      "adding a task from the board works",
      added.after === added.before + 1 && /^\d+ of 24 done$/.test(added.total),
      `${added.before}->${added.after}, ${added.total}`,
    );

    // Narrow window keeps the original accordion.
    win.setSize(600, 800);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const compact = await win.webContents.executeJavaScript(`(() => {
      const toggles = [...document.querySelectorAll(".day-toggle")];
      const closed = [...document.querySelectorAll(".day:not(.is-open) .day-panel")];
      return {
        toggles: toggles.map((el) => el.tagName),
        inert: closed.filter((panel) => panel.inert).length,
        closed: closed.length,
        brand: getComputedStyle(document.querySelector(".brand")).display,
        tallyLong: getComputedStyle(document.querySelector(".tally-long")).display,
        tallyShort: getComputedStyle(document.querySelector(".tally-short")).display,
      };
    })()`);

    check(
      "narrow window restores accordion buttons",
      compact.toggles.every((tag) => tag === "BUTTON") && compact.closed === 6,
      compact.toggles.join(","),
    );
    check(
      "closed days are inert again",
      compact.inert === compact.closed,
      `${compact.inert}/${compact.closed}`,
    );
    check("brand hidden on narrow window", compact.brand === "none", compact.brand);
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
