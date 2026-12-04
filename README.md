# Weeklist

A calm, weekly to-do list for Android and the web. The whole week lives on one
page: seven stacked days, one open at a time, with today marked by a small
orange dot. Everything is stored on your device — no account, no backend, no
tracking.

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

## Features

- **Weekly view** — Monday to Sunday, with previous/next week navigation and a
  "Today" jump.
- **One day at a time** — tap a day header to expand it; tap again to collapse.
- **Tasks** — add, complete, rename, delete, or clear the whole day. Every
  destructive action can be undone from the toast.
- **Automatic carry-over** — anything left unfinished moves to the next day
  until you complete it. Carried tasks keep a small `From Sat, Dec 5` label
  showing the day they started, so nothing silently disappears.
- **Live details** — today's time updates while the app is open; other days show
  "Tomorrow", "Yesterday", or how far away they are.
- **Progress** — per-day counts and a thin week-progress bar.
- **Light and dark** — follows the system on first run, then remembers your
  choice.
- **Offline first** — the Android app bundles the whole UI; the web version
  installs a service worker, so it keeps working with no connection after the
  first visit and can be added to your home screen as a PWA.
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
```

The production build includes a service worker (`dist/sw.js`). Open the preview
once, then stop the server or go offline and reload — the app still opens and
your tasks are still there. On Android Chrome you can also use **Install app**
to add the web version to your home screen.

## Build the Android app

The Android app is a [Capacitor](https://capacitorjs.com/) shell around the same
web build, so the interface and data stay in sync.

**Requirements:** Node 22+, JDK 21, and Android Studio (or the Android SDK).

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

## Releasing a new APK

The workflow in `.github/workflows/android.yml` builds the APK on every push and
publishes a signed APK to GitHub Releases when a `v*` tag is pushed.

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

- `weeklist.tasks.v1` — tasks keyed by local date (`YYYY-MM-DD`); a task is
  `{ id, title, done, origin? }`, where `origin` is added when it is carried
  over from an earlier day
- `weeklist.theme.v1` — `"light"` or `"dark"`

Nothing is uploaded anywhere. There are no analytics, ads, or network requests
after the app loads. Clearing the app's storage restores the sample week.

## Project structure

```
src/                      React app
  App.jsx                 week state, task actions, undo, shortcuts
  components/             TopBar, DaySection, TaskRow, Toast
  lib/dates.js            local-date helpers and sample week
  styles.css              design tokens and layout
android/                  Capacitor Android project
assets/                   source icon and splash artwork
docs/                     screenshots
.github/workflows/        APK build and release automation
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

## License

[MIT](LICENSE). Do whatever you like with it.
