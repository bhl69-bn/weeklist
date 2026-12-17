import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The desktop app is a thin Electron shell around the same React build. These
 * checks pin the parts that are easy to break silently: the main entry, the
 * packaged files, the Windows targets, and the baked-in sync server.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

{
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.main, "electron/main.cjs");
  assert.ok(fs.existsSync(path.join(root, pkg.main)), "main entry exists");

  const build = pkg.build;
  assert.equal(build.appId, "app.weeklist.todo");
  assert.equal(build.productName, "Weeklist");
  assert.ok(build.files.includes("dist-desktop/**/*"));
  assert.ok(build.files.includes("electron/**/*"));

  const targets = build.win.target.map((entry) =>
    typeof entry === "string" ? entry : entry.target,
  );
  assert.deepEqual(targets.sort(), ["nsis", "portable"]);
  assert.equal(build.win.icon, "build/icon.ico");
  assert.ok(fs.existsSync(path.join(root, build.win.icon)), "installer icon exists");
  assert.ok(
    fs.statSync(path.join(root, build.win.icon)).size > 1000,
    "installer icon is not a stub",
  );

  assert.match(pkg.scripts["build:desktop"], /--base=\.\//);
  assert.match(pkg.scripts["build:desktop"], /--outDir=dist-desktop/);
  assert.match(pkg.scripts["desktop:dist"], /electron-builder/);
  console.log("desktop package config: ok");
}

{
  const main = read("electron/main.cjs");
  assert.match(main, /"dist-desktop", "index\.html"/);
  assert.match(main, /partition: "persist:weeklist"/);
  assert.match(main, /contextIsolation: true/);
  assert.match(main, /nodeIntegration: false/);
  assert.match(main, /requestSingleInstanceLock/);
  assert.match(main, /setWindowOpenHandler/);
  console.log("desktop main process: ok");
}

{
  const env = read(".env.desktop");
  const server = /^VITE_SYNC_SERVER=(\S+)$/m.exec(env)?.[1] ?? "";
  assert.match(server, /^https:\/\/[^/]+$/, "desktop ships a sync server");
  assert.ok(
    fs.existsSync(path.join(root, ".github/workflows/desktop.yml")),
    "desktop workflow exists",
  );
  console.log("desktop release wiring: ok");
}

console.log("ALL DESKTOP TESTS PASSED");
