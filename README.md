# Weeklist

A calm, weekly to-do list for Android, Windows, and the web. The whole week lives
on one page: seven stacked days on a phone, one open at a time, and a quiet PC
workspace on a wide screen — a list of the seven days on the left with one
spacious day in focus on the right — with today marked by a small orange dot.
Everything is stored on your device, and an optional encrypted sync keeps your
laptop and phone on the same list — no account, no tracking.

Built from the design of the
[Best Flutter UI Templates to-do screen](https://github.com/junaidjamel/Best-Flutter-UI-Templates/tree/main/lib/features/todo).

<p align="center">
  <img src="docs/screenshot-light.png" width="270" alt="Weeklist in light mode" />
  <img src="docs/screenshot-dark.png" width="270" alt="Weeklist in dark mode" />
</p>

## Download for Android

**[Download the latest APK](../../releases/latest)**

1. Open the link on your Android phone and download the `.apk` file.
2. Tap the downloaded file.
3. If Android asks, allow your browser or file manager to install unknown apps.
4. Open Weeklist. It works offline from then on.

The APK is built and attached automatically by GitHub Actions whenever a
version tag is pushed. Android 8.0 (API 26) or newer is required.

> Weeklist is not on Google Play. The APK is distributed directly from GitHub
> Releases, so you install it yourself. Every release is signed with the same
> key, which means updates install over the previous version without losing
> your tasks.

## Download for Windows

Weeklist for Windows is a real desktop app, not a browser tab: its own window,
its own icon in the taskbar, and its tasks saved on the PC. It runs on Windows
10 and 11 (64-bit).

The window is laid out for a PC screen rather than a phone, and it keeps things
simple: a quiet list of the seven days sits on the left, and the day you pick
opens in focus on the right. One big heading, one task list, one add box, and a
single progress line — no side panels, cards, or walls of controls. Clicking a
day in the list switches the focus day; the footer still holds reminders, sync
and your stored-on-this-device status.

1. Download `Weeklist-Setup-<version>.exe` from the Releases page and run it.
2. Windows SmartScreen may warn you because the installer is not code-signed.
   Choose **More info → Run anyway**.
3. Open Weeklist from the Start menu or the desktop shortcut.

There is also `Weeklist-<version>-portable.exe` for a USB stick or a PC where
you cannot install anything. It keeps tasks in the same profile folder as the
installed build (`%APPDATA%\Weeklist`), so both variants show the same list and
one sync pairing covers both.

To move tasks between the PC and the phone, open **Saved on this device** in the
footer, then either **Create a sync code** on one device and **Connect** with the
same code on the other. Sync works out of the box against the default server, so
no setup is needed beyond the code.

<p align="center">
  <img src="docs/screenshot-desktop.png" width="860" alt="Weeklist running as the Windows desktop app, with a quiet list of the seven days on the left and today's tasks in focus on the right" />
</p>

## Features

- **Weekly view** — Saturday to Friday, with previous/next week navigation and a
  "Today" jump.
- **One day at a time on phones** — tap a day header to expand it; tap again to
  collapse.
- **Minimal PC workspace** — in the Windows app and in any browser window 1000px
  or wider, the week becomes a quiet typographic index of seven days beside one
  spacious focus day, with a big heading, a single task list, one add box and
  one progress line. Edit and delete buttons appear on hover or focus, and the
  whole week is one click away in the index. Phones and narrow windows keep the
  classic accordion.
- **Tasks** — add, complete, rename, delete, or clear the whole day. Every
  destructive action can be undone from the toast.
- **Automatic carry-over** — anything left unfinished moves to the next day
  until you complete it. Carried tasks keep a small `From Sat, Dec 5` label
  showing the day they started, so nothing silently disappears.
- **Live details** — today's time updates while the app is open; other days show
  "Tomorrow", "Yesterday", or how far away they are.
- **Progress** — a done/total count on each day in the index, a progress line for
  the focus day, and a thin week-progress bar under the week bar.
- **Reminders (optional)** — Weeklist checks once a day and nudges you about
  tasks that have been due for half a day and are still not done. Android
  reminders arrive even when the app is closed; in a browser they work while the
  tab is open.
- **Home-screen widget (Android)** — a 4×2 widget listing the tasks still due
  today, including anything carried over from earlier days. It updates as soon
  as you change the list.
- **Desktop app (Windows)** — the same list in its own window, using the PC
  workspace layout, with an installer and a portable EXE, remembering its size
  and position. Tasks live in the app's own profile folder, and sync pairs it
  with the phone the same way.
- **Light and dark** — follows the system on first run, then remembers your
  choice.
- **Offline first** — the Android app bundles the whole UI; the web version
  installs a service worker, so it keeps working with no connection after the
  first visit and can be added to your home screen as a PWA.
- **Sync across devices (optional)** — pair your laptop and phone with a
  16-character code. Tasks are encrypted before they leave the device, and
  everything keeps working offline until the next connection.
- **Keyboard shortcuts** — `N` new task, `T` today, `[` previous week,
  `]` next week.

## Run the web version

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173).

```bash
npm run build     # static build in dist/
npm run preview   # serve the production build
npm test          # sync merge, encryption, and function tests
```

The production build includes a service worker (`dist/sw.js`). Open the preview
once, then stop the server or go offline and reload — the app still opens and
your tasks are still there. On Android Chrome you can also use **Install app**
to add the web version to your home screen.

## Sync across devices

Without sync, your tasks never leave your device. Sync is opt-in and free if the
site is hosted on Netlify.

- Tasks are encrypted on the device with AES-256-GCM **before** upload. The key
  is derived from your sync code with PBKDF2 (150,000 rounds).
- The server only receives ciphertext, addressed by an opaque SHA-256 id. It
  never sees the sync code or the task text.
- Changes merge task by task (last write wins), so edits, completions, and
  deletions from one device reach the other. Deletions use tombstones, so a
  removed task does not come back.
- The app stays local-first. Offline edits are kept and pushed when the device
  reconnects. A device that was away catches up on reconnect or when the tab
  regains focus.
- Changes usually reach the other device within a few seconds. Netlify's blob
  storage is eventually consistent, so in rare cases a device can take up to a
  minute to catch up; it retries automatically and nothing is lost.

<p align="center">
  <img src="docs/screenshot-sync.png" width="300" alt="The Weeklist sync panel, showing a code and an invite link" />
</p>

### Pair your devices

1. Deploy the site on Netlify (see below) and open it.
2. Click **Saved on this device** in the footer, then **Create a sync code**.
3. On the other device, open the same site and paste the code, or open the
   **invite link** — the link fills in the code automatically. The code lives
   in the URL fragment and is never sent to a server.
4. In the Android app, open the same panel once, enter your site URL (for
   example `https://your-site.netlify.app`) and the code.

The code is the only key. Keep it somewhere safe. Losing it does not delete your
tasks — you can create a new code and pair again.

## Reminders

Open **Remind** in the footer and turn the overdue reminder on. Weeklist checks
once a day at midday — half a day after the task's day starts — and notifies you
about tasks that are still open. A check time is optional; leave it empty for
midday or pick your own.

<p align="center">
  <img src="docs/screenshot-reminders.png" width="300" alt="The Weeklist reminder panel, with a time picker and notification permission" />
</p>

- On Android the schedule is kept by the system, so notifications arrive even
  when the app is closed. Weeklist queues the next 30 daily checks, so it keeps
  reminding you for a month without opening the app. Each notification names up
  to three tasks that are still waiting and adds a “+N more” count.
- Only unfinished tasks are included. A day where everything is done produces
  no notification at all, and the panel says "No tasks are waiting".
- In the browser, notifications work while the Weeklist tab is open. If you
  open the tab after a check time, the missed reminder is shown then.
  Browsers cannot wake a closed tab without a push service, so the Android app
  is the reliable option for reminders.
- Completing or deleting tasks rebuilds the Android queue, so the next reminder
  always matches the list.
- Android 13+ asks for notification permission the first time. Weeklist declares
  `USE_EXACT_ALARM`, so the system grants exact timing automatically and the
  reminder is not held back by Doze. If your Android build still hides exact
  alarms behind a switch, the panel shows **Allow exact alarms** — tap it once.
- The panel shows what Android actually has queued ("12 reminders queued · next
  Today at 12:00pm") and any error from the system. **Refresh** re-reads that
  state after you change a system setting. If it says nothing is queued, no
  tasks are waiting and the message says so.
- **Send test** posts the notification immediately instead of scheduling one
  three seconds out, so it cannot be swallowed by an inexact alarm. Every
  plugin call has a deadline too: if Android stops answering, the panel shows
  an error instead of sitting on "Working…" forever.
- The panel names the running build and whether the Android notification
  service was reached ("Android app v1.1.8 · notification service ready"), and
  the footer shows the same version, so a stale APK is obvious at a glance.

## Home-screen widget (Android)

The app ships a "Weeklist today" widget. Add it from the launcher:

1. Long-press an empty spot on the home screen.
2. Tap **Widgets**, find **Weeklist**, then drag **Weeklist today** onto the home
   screen.
3. Resize it taller to see one more task; a 4×2 tile shows three.

What it shows:

- The date, how many tasks are left today, and how many are already done.
- Up to three unfinished tasks for today (four in a taller tile), with anything
  carried over labelled "from Dec 9".
- A "+N more" line when the list is longer than the tile.

It updates the moment you add, complete, rename, or delete a task in the app.
At midnight it rolls over by itself (the system's date-change broadcast), so
yesterday's leftovers keep showing as due today. Tapping the widget opens
Weeklist. It follows the system light/dark setting.

The widget is drawn by Android from a plain-text snapshot the app writes to its
private `SharedPreferences`; no task text leaves the device. Checking tasks off
still happens in the app, and the widget follows immediately.

## Deploy on Netlify

`netlify.toml` already contains the build settings, the `/api/sync` function
route, and the single-page-app fallback.

### From GitHub (recommended)

1. Push this repository to GitHub.
2. In Netlify: **Add new site → Import an existing project**, then pick the
   repository.
3. Netlify reads `netlify.toml`: build command `npm run build`, publish
   directory `dist`, functions in `netlify/functions`.
4. Deploy. Every push to the production branch rebuilds the site and the sync
   function.

No environment variables or database setup are needed — Netlify Blobs is
available to functions automatically.

### From the CLI

```bash
npx netlify-cli login
npx netlify-cli link          # connect this folder to a Netlify site
npx netlify-cli deploy --prod --build
```

`--build` matters: it compiles `dist/` and uploads the sync function.
A drag-and-drop deploy uploads static files only, so sync will not work there.

### Updating the live site

Push to the connected branch, or run the CLI command again. Netlify rebuilds in
about a minute. The service worker is served with `must-revalidate`, so visitors
pick up the new version on their next load. The Android APK is separate — it
only changes when you publish a new GitHub release.

## Build the Android app

The Android app is a [Capacitor](https://capacitorjs.com/) shell around the same
web build, so the interface and data stay in sync.

**Requirements:** Node 24+, JDK 21, and Android Studio (or the Android SDK).
Gradle downloads a matching JDK 21 automatically when one is missing (the
Foojay resolver is configured in `android/settings.gradle`), so the newer JDK
bundled with Android Studio is fine.

```bash
npm install
npm run build
npx cap sync android
npx cap open android
```

Then press **Run** in Android Studio. To build an APK from the command line:

```bash
cd android
./gradlew assembleDebug
# android/app/build/outputs/apk/debug/app-debug.apk
```

After changing web code, run `npm run build && npx cap sync android` again
before rebuilding.

The web build is embedded in the APK. To pre-fill the sync server so the app only
asks for a code, set `VITE_SYNC_SERVER` while building:

```powershell
$env:VITE_SYNC_SERVER = "https://your-site.netlify.app"
npm run android:sync
```

```bash
VITE_SYNC_SERVER=https://your-site.netlify.app npm run android:sync
```

Without it, the sync panel asks for the site URL once.

## Build the desktop app

The Windows app is an [Electron](https://www.electronjs.org/) window around the
same web build. It needs Node 24+ and nothing else — Electron and
electron-builder are in `devDependencies`.

```bash
npm install
npm run desktop        # build + open the app from the source tree
npm run desktop:dist   # build the installer and the portable EXE
```

`npm run desktop` builds into `dist-desktop/` with relative asset paths (so the
page loads from `file://`) and starts Electron. `npm run desktop:dist` then
produces, in `release/`:

- `Weeklist-Setup-<version>.exe` — NSIS installer with Start-menu and desktop
  shortcuts
- `Weeklist-<version>-portable.exe` — single-file portable build

The desktop build has no service worker: assets ship inside the app and
`localStorage` is stored in the app's profile folder
(`%APPDATA%\Weeklist`). Window size and position are remembered in
`window-state.json` in that folder.

The window opens at 1280×860 (minimum 420×560) and can be maximised. The PC
workspace switches on at 1000px wide: the wordmark appears in the week bar, the
spelled-out tally shows, and the days become a sticky week index beside one
focus day (spacing widens again from 1200px). Below 1000px the app falls back to
the phone-style accordion so a narrow window stays usable.

The default sync server comes from `.env.desktop`:

```
VITE_SYNC_SERVER=https://myweeklist.netlify.app
```

Point it at your own Netlify site if you host Weeklist yourself, or leave it out
to have the sync panel ask for the URL once.

The installer is not code-signed, so Windows SmartScreen shows a warning on
other machines. Signing requires a paid certificate; everything else about the
build is free.

## Releasing a new APK

The workflow in `.github/workflows/android.yml` builds the APK on every push and
publishes a signed APK to GitHub Releases when a `v*` tag is pushed.
`.github/workflows/desktop.yml` builds the Windows installer and portable EXE and
attaches them to the same release.

### 1. Create a signing key (once)

```bash
keytool -genkeypair -v \
  -keystore weeklist-release.keystore \
  -alias weeklist \
  -keyalg RSA -keysize 4096 -validity 10000
```

Back this file up somewhere safe. If you lose it, you cannot ship updates that
install over the existing app.

### 2. Add the key to GitHub Actions

Convert the keystore to base64:

```powershell
# Windows
[Convert]::ToBase64String([IO.File]::ReadAllBytes("weeklist-release.keystore"))
```

```bash
# macOS / Linux
base64 -i weeklist-release.keystore | pbcopy
```

In the repository, open **Settings → Secrets and variables → Actions** and add:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the base64 string |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
| `ANDROID_KEY_ALIAS` | `weeklist` |
| `ANDROID_KEY_PASSWORD` | the key password |

Without these, branch builds still produce an installable APK signed with a
throwaway debug key, but tag builds fail on purpose — debug-signed releases
cannot update each other.

To grab a test APK before setting up signing, open **Actions → Android APK →
Run workflow** and download the `weeklist-<sha>.apk` artifact from the run.
That build is signed with a temporary debug key, so use it for testing only.

### 3. Publish

Bump `versionCode` and `versionName` in `android/app/build.gradle`, then:

```bash
git tag v1.0.0
git push origin v1.0.0
```

The workflow builds `weeklist-1.0.0.apk`, creates the GitHub release, and
attaches it. Anyone can then download it from the Releases page.

## Data and privacy

Tasks and preferences are stored in `localStorage` on your device:

- `weeklist.tasks.v1` — tasks keyed by local date (`YYYY-MM-DD`). A task is
  `{ id, title, done, updatedAt, origin?, deleted? }`: `origin` is added when it
  is carried over, and `deleted` is a tombstone that lets deletions sync
- `weeklist.theme.v1` — `"light"` or `"dark"`
- `weeklist.sync.v1` — `{ server, code }`, only when sync is enabled
- `weeklist.reminders.v2` — `{ enabled, time }`; an empty `time` means the
  automatic midday check. The old `weeklist.reminders.v1` value is read once and
  migrated (its forced clock time is dropped)
- `weeklist.reminder.sent.v1` — the key of the last browser nudge (`dateTHH:MM`),
  used to avoid repeating one you already saw

On Android, the home-screen widget also keeps a plain-text snapshot of the task
list in the app's private `SharedPreferences` (`weeklist_widget`). It is written
on the device so the launcher can draw the widget, and is never uploaded
anywhere.

With sync off (the default) nothing leaves the device. With sync on, the app
uploads an encrypted copy of the task document to your own Netlify site. The
relay stores ciphertext under an opaque id and receives neither the code nor the
task text. There are no analytics, ads, or third-party trackers.

## Project structure

```
src/                      React app
  App.jsx                 week state, task actions, undo, shortcuts
  components/             TopBar, WeekWorkspace, DaySection, TaskRow, Toast, SyncPanel, RemindersPanel
  lib/dates.js            local-date helpers and sample week
  lib/tasks.js            task merge, tombstones, sync metadata
  lib/sync.js             code format, encryption, sync HTTP client
  lib/useSync.js          background sync loop
  lib/reminders.js        reminder schedule and notification payloads
  lib/useReminders.js     native schedule, browser timer, permissions
  lib/widget.js           sends the task snapshot to the Android widget
  lib/widget-data.js      flattening used by the widget snapshot
  styles.css              design tokens and layout
netlify/functions/        encrypted sync endpoint (Netlify Blobs)
electron/                 desktop app main process (Electron)
build/                    installer icon for electron-builder
android/                  Capacitor Android project
assets/                   source icon and splash artwork
docs/                     screenshots
tests/                    week, reminder, widget, sync, encryption, and function tests
.github/workflows/        APK and desktop build and release automation
```

## Customizing

- **App name / package** — `capacitor.config.json`, `android/app/build.gradle`,
  and `android/app/src/main/res/values/strings.xml`. Pick your own application
  ID before the first release; it cannot change afterwards.
- **Icons** — replace the files in `assets/`, then run
  `npx capacitor-assets generate --android`. The generated adaptive icon XML in
  `android/app/src/main/res/mipmap-anydpi-v26/` intentionally has no insets; if
  you regenerate, remove the `android:inset="16.7%"` attributes so the orange
  background fills the whole icon.
- **Colors** — the `:root` and `[data-theme="dark"]` blocks in `src/styles.css`.
- **Desktop icon** — `build/icon.ico` (installer and EXE) and
  `electron/icon.png` (window and taskbar). Both are generated from
  `public/icon-512.png`; replace them together with the rest of the artwork.

## License

[MIT](LICENSE). Do whatever you like with it.
