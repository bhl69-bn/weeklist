const { app, BrowserWindow, Menu, screen, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

// Keep the same identity the Android app uses so notifications and the
// taskbar entry line up.
app.setName("Weeklist");
app.setAppUserModelId("app.weeklist.todo");

// Tests and portable installs can point the profile somewhere else.
if (process.env.WEEKLIST_USER_DATA) {
  app.setPath("userData", process.env.WEEKLIST_USER_DATA);
}

const DEFAULT_WIDTH = 1280;
const DEFAULT_HEIGHT = 860;

let mainWindow = null;

function windowStateFile() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function readWindowState() {
  try {
    return JSON.parse(fs.readFileSync(windowStateFile(), "utf8"));
  } catch {
    return {};
  }
}

function usableBounds(state) {
  if (
    typeof state.width !== "number" ||
    typeof state.height !== "number" ||
    state.width < 420 ||
    state.height < 560
  ) {
    return null;
  }

  if (typeof state.x === "number" && typeof state.y === "number") {
    const display = screen.getDisplayMatching({
      x: state.x,
      y: state.y,
      width: state.width,
      height: state.height,
    });
    const area = display.workArea;

    // Do not restore a window onto a monitor that has been unplugged.
    if (
      state.x < area.x - 80 ||
      state.y < area.y - 80 ||
      state.x > area.x + area.width - 120 ||
      state.y > area.y + area.height - 80
    ) {
      return null;
    }
  }

  return state;
}

function saveWindowState(win) {
  if (!win || win.isMinimized() || win.isMaximized() || win.isFullScreen()) {
    return;
  }

  try {
    fs.writeFileSync(windowStateFile(), JSON.stringify(win.getBounds()));
  } catch {
    // A missing state file only costs the remembered window size.
  }
}

function createWindow() {
  const saved = usableBounds(readWindowState()) ?? {};

  mainWindow = new BrowserWindow({
    width: saved.width ?? DEFAULT_WIDTH,
    height: saved.height ?? DEFAULT_HEIGHT,
    x: saved.x,
    y: saved.y,
    minWidth: 420,
    minHeight: 560,
    title: "Weeklist",
    backgroundColor: "#f1f1ef",
    icon: path.join(__dirname, "icon.png"),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      // Named partition so tasks keep their own storage area, separate from
      // any other Electron app on the machine.
      partition: "persist:weeklist",
    },
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.loadFile(path.join(__dirname, "..", "dist-desktop", "index.html"));

  // Never leave the user with an invisible window if the bundle is missing.
  mainWindow.webContents.on("did-fail-load", (_event, code, description) => {
    console.error(`Weeklist failed to load (${code}): ${description}`);
    mainWindow.show();
  });

  // Links open in the normal browser; the app window stays on its own bundle.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith("file://")) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  });

  mainWindow.on("close", () => saveWindowState(mainWindow));
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

const hasLock = app.requestSingleInstanceLock();

if (!hasLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createWindow();
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
