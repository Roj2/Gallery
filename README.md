# Gallery

![A photo open in Gallery on Windows, with the filmstrip under it](docs/preview.png)

A fast, local **photo viewer with a built-in annotation editor**, for Windows and
Android. Open any image and browse its whole folder as a grid or with a
Messenger-style filmstrip, then draw arrows, shapes and text straight onto the photo,
stamp its date, and save at full resolution.

**[Download the latest release](https://github.com/Roj2/gallery/releases/latest)**: the
`.exe` for Windows, the `.apk` for Android. Windows may say "Unknown publisher", because
the installer has no code-signing certificate: choose **More info → Run anyway**.

Built with **Tauri v2 + React + TypeScript**, with [Konva](https://konvajs.org/)
powering the canvas editor. There is no library, no database, and no import step —
Gallery reads your folders directly, and only changes a photo when you save, rename or
delete it. Nothing is uploaded; the only thing it goes online for is to check for updates.

## Personal project & disclaimer

This is a **personal tool**, built intentionally around my own day-to-day needs and
preferences. It is not a product, has no support guarantees, and may change or break
in ways that suit me rather than you. You're welcome to use it, fork it, or borrow
from it — but do so at your own risk.

> Provided **as-is, without warranty of any kind** (see [LICENSE](./LICENSE)).
> Editing overwrites files when you choose **Save** — keep backups of images you
> care about. This is an independent project, **not affiliated with or endorsed
> by** Meta (Facebook / Messenger) — those names refer only to the familiar
> viewer UX this app takes inspiration from.

## Home

- 📁 **Folders** — every folder you have opened, with its photo count and size. On Android, Gallery finds the folders with photos by itself.
- 🖼️ **Photos** — the photos from all those folders in one grid.
- ⭐ **Favourites** — photos you marked with the heart, or `F`.
- 🗑️ **Trash** — restore deleted photos, delete them for good, or empty it.

## Viewer

![A folder open as a grid on Windows](docs/preview-grid.png)

- 🖼️ **Folder browsing** — open one image, get the whole folder: `←`/`→` chevrons, `Home`/`End`, and a **thumbnail filmstrip** that follows along. Or browse the folder as a **grid**, smooth even with thousands of photos. The grid is the default on Android and the filmstrip on Windows (`G` switches).
- 🔍 **Zoom & pan** — mouse-wheel zoom, drag to pan, double-click to toggle zoom.
- 🔄 **Live folder watch** — new screenshots or images appearing in the folder show up in the strip automatically (2s poll).
- 🗂️ **Wide format support** — png/apng, jpg/jpeg/jfif, gif, webp, svg, bmp, avif, ico, tif/tiff.
- 🖱️ **Right-click menu** — edit, **copy image to clipboard** (`Ctrl+C`), copy file path (`Ctrl+Shift+C`) or folder path (`Ctrl+Alt+C`), show in Explorer (`Ctrl+Shift+E`), open with… (`Ctrl+Shift+O`), rename (`F2`), delete (`Del`). Every shortcut is listed in the menu.
- 🗑️ **Safe delete** — `Del` moves the photo to Gallery's own Trash, with **Undo** for a few seconds. Only Trash deletes for good, and it asks first. Trash is kept with the app's data, so restore what you want before removing that or uninstalling on Android.
- 🧠 **Remembers your setup** — folders, favourites, grid or filmstrip, sort order, theme, editor settings, and the window's size and position.

## Editor (`E`)

![The annotation editor with an arrow, a circle, a box and the timestamp stamp](docs/preview-editor.png)

- ✏️ **Annotate** — freehand pen, arrows, rectangles, ellipses, and text, with live color (swatches + full picker) and thickness controls.
- 🕑 **Timestamp stamp** — one click adds the photo's file date/time as a styled, editable text overlay.
- 🔤 **Real fonts** — picks up fonts installed on your machine (Bahnschrift, Georgia, Segoe Script, …) with per-text font, size, and color.
- 🎯 **Select & refine** — move, resize, restyle, or double-click any text (including the timestamp) to rewrite it.
- ↩️ **Full undo/redo** — `Ctrl+Z` / `Ctrl+Y` across draws, moves, restyles, and deletes (100 steps).
- 📐 **Transforms** — rotate, flip, and crop, baked at full resolution.
- 💾 **Save / Save As** — overwrites jpg/png at original resolution; other formats save as a copy so the source is never corrupted.

## On Android

![The grid, the viewer and the editor on a phone](docs/preview-android.png)

Swipe between photos, pinch to zoom, and use the back gesture to go up one
level. Actions sit in a bar at the bottom, and the editor groups its tools into a bottom tab
bar.

When a newer version is out, the About icon on Home gets a red dot, and the update is in
**About**. **Check for updates** there looks right away. Your browser downloads the APK: tap
**Open**, then **Install**. The first time, Android asks you to allow your browser to install
apps, and Google Play Protect may offer to scan the new version. Nothing in Gallery is lost.

## Theming

Light / dark / **system** (default), toggled from the top bar. The look is clean and
refined, guided by Human Interface Guidelines principles, without the glass: solid
surfaces, hairline separators and the system font, with no translucency or blur. Dark
mode uses Windows 11's greys on both platforms. The accent is a slow-cycling, muted **oklch rainbow gradient**
shared by buttons, the active tool and the selected thumbnail. On Android the
controls grow to 44px touch targets, dialogs slide up as sheets, and the editor puts its
tools in a bottom tab bar.

| Token      | Dark      | Light     |
| ---------- | --------- | --------- |
| Background | `#202020` | `#f2f2f5` |
| Surface    | `#202020` | `#ffffff` |
| Menus and dialogs | `#2c2c2c` | `#ffffff` |
| Separator  | `#383838` | `#e3e3e8` |
| Text       | `#f4f4f6` | `#111114` |
| Accent     | oklch hue sweep, L 0.62 · C 0.08 | same |

The tokens live at the top of `src/index.css`. The app respects the system's
reduce-motion setting.

## Prerequisites

- [Node.js](https://nodejs.org/) 24+ and npm.
- [Rust](https://www.rust-lang.org/tools/install) (stable) — required by Tauri.
- Platform build tools: on Windows, the
  [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
  and [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)
  (preinstalled on Windows 11).
- For the Android build only: a JDK 17, the Android SDK with **NDK** and
  **build-tools**, and the Rust target `aarch64-linux-android`
  (`rustup target add aarch64-linux-android`). Point `ANDROID_HOME` at the SDK —
  the build script rejects a command-line-tools install that has no populated
  `ndk/` and `build-tools/`.

## Run

```bash
npm install
npm run tauri dev      # opens the desktop app window
```

For UI work you can also open the frontend in a normal browser: `npm run dev`, then
http://localhost:1420. A dev-only preview mode stands in for the Rust side and reads your
folders and recents, but it is read-only: trash, rename and save are switched off. Add
`?android` for the touch layout, `?demo=<folder>` to show only that folder instead of
your recents, and `?open=<file>` to start in the viewer. The README screenshots were
taken this way, from a folder of generated sample landscapes.

## Test

```bash
npm test               # sorting, updates, version bump, release notes, Tauri versions
npm run test:rust      # file moves, restore names, image types
```

GitHub runs both, plus the build, on every push to `master` and on pull requests.

## Build a Windows installer

```bash
npm run installer      # produces .msi / .exe under src-tauri/target/release/bundle
```

The `.exe` is a branded NSIS installer (custom icon, header/sidebar art generated
from the app icon). To rebrand after changing the logo:

```bash
npx tauri icon src-tauri/app-icon.svg   # regenerate all platform icons
node src-tauri/nsis/gen-images.mjs      # regenerate installer wizard BMPs
```

### Updates on Windows

Installed copies update themselves from this repository's latest GitHub release, through
[Tauri's updater](https://v2.tauri.app/plugin/updater/). Every installer is signed with
Gallery's update key, and the app refuses one whose signature does not match the public
key in `tauri.conf.json`.

The private key is `~/.tauri/gallery-updater.key`, outside the repository. **Keep a copy
somewhere safe**: without it, installed copies can never be updated again. For the release
workflow, add its contents as the repository secret `TAURI_SIGNING_PRIVATE_KEY`. It has no
password, so that is the only one. Without the key, `npm run installer` and the workflow
stop before building.

This is not a Windows code-signing certificate, so SmartScreen can still warn the first
time you run an installer you downloaded.

**Building your own fork?** Make a key with `npx tauri signer generate`, and put its public
half and your own repository's address under `plugins.updater` in `tauri.conf.json`.

## Build an Android APK

```bash
npm run apk            # produces apk/Gallery-arm64.apk (release, arm64-v8a)
```

Run it from Git Bash. The script generates `src-tauri/gen/android` on first use,
re-applies the launcher icons, storage permissions and `MainActivity` that
`tauri android init` would otherwise overwrite, builds, then signs with Gallery's
permanent key. `apk/` and `src-tauri/gen/android` are build output and are not
committed.

### The signing key

Android only installs an update signed with the same key as the app already on the
phone. Gallery has one permanent key, used by both local builds and the release
workflow, so every APK installs over any earlier one.

The key is two files, `apk/signing.jks` and `apk/signing.password`. Git ignores them,
so they exist only on your PC. **Keep a copy of both somewhere safe**: without them
an installed Gallery can never be updated again. Anyone with both can make an APK
your phone accepts as an update, so keep them private. `scripts/sign-apk.sh` checks
every APK against the certificate fingerprint in `scripts/signing-cert.sha256` and
refuses to sign with any other key, and `npm run apk` stops if the key is missing
rather than making a new one.

For the release workflow, add the key once under **Settings → Secrets and variables →
Actions → New repository secret**:

| Name | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | the output of `base64 -w0 apk/signing.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | the contents of `apk/signing.password` |

If either is missing the Android job stops before building. It never signs with a
temporary key.

**Building your own fork?** Delete `scripts/signing-cert.sha256`, make a key of your
own in `apk/` with `keytool` (alias `gallery`), and write its SHA-256 fingerprint
into that file.

Gallery addresses photos by absolute path — listing, renaming, trashing and
writing an annotated copy back over the original — so on Android it asks for
**All files access** on first launch. Until that is granted the app shows a
permission screen instead of the gallery; it re-checks automatically when you
return from Settings. This is why the APK is sideload-only and not a Play Store
build.

## Cutting a release

The version lives in `package.json` only — `tauri.conf.json` reads it from there, and
`npm run bump` keeps the Rust manifests and the lockfiles in step:

```bash
npm run bump 1.1.0     # updates the version everywhere and opens a CHANGELOG section
```

Write the changes under `## [Unreleased]` in `CHANGELOG.md` first; `npm run bump`
moves them into the new version's section. Then:

1. Build both platforms (`npm run installer` and `npm run apk`) and test them.
2. Commit, then `git tag -a v1.1.0 -m "Gallery v1.1.0"` (the notes live in the changelog).
3. `git push origin master`, then `git push origin v1.1.0`, as two separate pushes.

The Release workflow first checks that the tag matches the version and that the tests pass.
Then `windows` builds both installers and creates the
GitHub Release using that changelog section as its notes, and `android` builds the
arm64 APK, signs it with the permanent key and uploads it to the same release.
Install the new APK over the old app; there is no need to uninstall.

## Replace the stock Windows viewer

The installer registers Gallery for all supported image types. Set it as the
default in **Settings → Apps → Default apps → Gallery**, or right-click an image →
**Open with → Choose another app → Gallery → Always**. Double-clicking images then
opens (or focuses) the single Gallery window.

## Roadmap

- 🖼️ HEIC photos.
- 📂 Notify-based file watching to replace the folder poll.
- 🗓️ Month headings in the grid.
- 📚 Albums (the point at which SQLite earns its place).

## Docs

- [Architecture](docs/architecture.md): how the code fits together and where data is stored
- [Changelog](CHANGELOG.md)
- [Contributing](CONTRIBUTING.md)
- [Security](docs/security.md), and [how to report a problem](SECURITY.md)

## Acknowledgements

Built on the work of others — credit and thanks to:

- [Tauri](https://tauri.app/), [React](https://react.dev/), and [TypeScript](https://www.typescriptlang.org/) — the app shell.
- [Konva](https://konvajs.org/) / [react-konva](https://github.com/konvajs/react-konva) — the annotation canvas.
- [Tailwind CSS](https://tailwindcss.com/) — styling.
- [Phosphor Icons](https://phosphoricons.com/) — icons.

UX inspiration (patterns only, no code or assets): the Facebook / Messenger photo
viewer and the Windows Photos app.

## License

MIT — see [LICENSE](./LICENSE). Third-party components keep their own licenses,
listed in the app under **About → Open-source licenses**. After changing a Rust dependency,
run `npm run licenses` to update that list; GitHub stops if it is out of date.
