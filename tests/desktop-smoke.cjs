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
