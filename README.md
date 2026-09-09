# Gallery

![Gallery — photo viewer with filmstrip navigation and an annotation editor](docs/preview.png)

A fast, local **photo viewer with a Messenger-style filmstrip and a built-in
annotation editor** — on Windows and Android. Open any image and browse its
whole folder with chevrons, arrow keys, or the thumbnail strip; press `E` to draw
arrows, shapes, and text straight onto the photo, stamp the file's timestamp, then
save at full resolution.

Built with **Tauri v2 + React + TypeScript**, with [Konva](https://konvajs.org/)
powering the canvas editor. There is no library, no database, and no import step —
Gallery reads your folders directly and only ever writes an image when you hit Save.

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

## Viewer

- 🖼️ **Folder browsing** — open one image, get the whole folder: `←`/`→` chevrons, `Home`/`End`, and a **thumbnail filmstrip** that follows along.
- 🔍 **Zoom & pan** — mouse-wheel zoom, drag to pan, double-click to toggle zoom.
- 🔄 **Live folder watch** — new screenshots or images appearing in the folder show up in the strip automatically (2s poll).
- 🗂️ **Wide format support** — png, jpg/jpeg/jfif, gif, webp, svg, bmp, avif, ico.
- 🖱️ **Right-click menu** — edit, **copy image to clipboard** (`Ctrl+C`), copy file/folder path, show in Explorer, open with…, rename (`F2`), delete.
- 🗑️ **Safe delete** — `Del` moves to the Recycle Bin, never permanent.
- 🧠 **Remembers everything** — last folder, window size/position/maximized, theme, and your editor settings.

## Editor (`E`)

- ✏️ **Annotate** — freehand pen, arrows, rectangles, ellipses, and text, with live color (swatches + full picker) and thickness controls.
- 🕑 **Timestamp stamp** — one click adds the photo's file date/time as a styled, editable text overlay.
- 🔤 **Real fonts** — picks up fonts installed on your machine (Bahnschrift, Georgia, Segoe Script, …) with per-text font, size, and color.
- 🎯 **Select & refine** — move, resize, restyle, or double-click any text (including the timestamp) to rewrite it.
- ↩️ **Full undo/redo** — `Ctrl+Z` / `Ctrl+Y` across draws, moves, restyles, and deletes (100 steps).
- 📐 **Transforms** — rotate, flip, and crop, baked at full resolution.
- 💾 **Save / Save As** — overwrites jpg/png at original resolution; other formats save as a copy so the source is never corrupted.

## Theming

Light / dark / **system** (default), toggled from the top bar. The accent is a
slow-cycling, muted **oklch rainbow gradient** shared by buttons, the active tool,
and the selected thumbnail.

| Token      | Dark      | Light     |
| ---------- | --------- | --------- |
| Background | `#0d0d0d` | `#f5f5f5` |
| Foreground | `#e5e5e5` | `#262626` |
| Accent     | oklch hue sweep, L 0.62 · C 0.08 | same |

## Prerequisites

- [Node.js](https://nodejs.org/) 22+ and npm.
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

## Build a Windows installer

```bash
npm run tauri build    # produces .msi / .exe under src-tauri/target/release/bundle
```

The `.exe` is a branded NSIS installer (custom icon, header/sidebar art generated
from the app icon). To rebrand after changing the logo:

```bash
npx tauri icon src-tauri/app-icon.svg   # regenerate all platform icons
node src-tauri/nsis/gen-images.mjs      # regenerate installer wizard BMPs
```

## Build an Android APK

```bash
npm run apk            # produces apk/Gallery-arm64.apk (release, arm64-v8a)
```

Run it from Git Bash. The script generates `src-tauri/gen/android` on first use,
re-applies the launcher icons, storage permissions and `MainActivity` that
`tauri android init` would otherwise overwrite, builds, then zipaligns and signs
with a keystore it keeps at `apk/signing.jks`. That keystore is stable and
gitignored, so rebuilds install straight over the previous one without an
uninstall. `apk/` and `src-tauri/gen/android` are both build output and are not
committed.

Gallery addresses photos by absolute path — listing, renaming, trashing and
writing an annotated copy back over the original — so on Android it asks for
**All files access** on first launch. Until that is granted the app shows a
permission screen instead of the gallery; it re-checks automatically when you
return from Settings. This is why the APK is sideload-only and not a Play Store
build.

## Cutting a release

The version lives in `package.json` only — `tauri.conf.json` reads it from there, and
`npm run bump` keeps the Rust manifests in step:

```bash
npm run bump 1.1.0     # updates package.json, Cargo.toml, Cargo.lock, opens a CHANGELOG section
```

Fill in the new `CHANGELOG.md` section, build and test the installer, then commit and
push an annotated `v1.1.0` tag. The Release workflow runs two jobs: `windows` builds
both installers and creates the GitHub Release using that changelog section as its
notes, then `android` builds the arm64 APK and uploads it to the same release. The
CI APK is signed with a throwaway keystore, so moving between released APKs needs an
uninstall first — the locally built one does not.

## Replace the stock Windows viewer

The installer registers Gallery for all supported image types. Set it as the
default in **Settings → Apps → Default apps → Gallery**, or right-click an image →
**Open with → Choose another app → Gallery → Always**. Double-clicking images then
opens (or focuses) the single Gallery window.

## Roadmap

- 🖼️ HEIC / TIFF via a Rust-side decode (`image` crate).
- 📂 Notify-based file watching to replace the folder poll.
- ⭐ Favorites / albums (the point at which SQLite earns its place).

## Acknowledgements

Built on the work of others — credit and thanks to:

- [Tauri](https://tauri.app/), [React](https://react.dev/), and [TypeScript](https://www.typescriptlang.org/) — the app shell.
- [Konva](https://konvajs.org/) / [react-konva](https://github.com/konvajs/react-konva) — the annotation canvas.
- [Tailwind CSS](https://tailwindcss.com/) — styling.
- [Lucide](https://lucide.dev/) — icons.

UX inspiration (patterns only, no code or assets): the Facebook / Messenger photo
viewer and the Windows Photos app.

## License

MIT — see [LICENSE](./LICENSE). Bundled third-party components remain under their
own licenses; their notices are retained in the distributed app.
