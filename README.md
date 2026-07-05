# Gallery

Photo viewer with Facebook/Messenger-style navigation (chevrons + filmstrip) and a built-in annotation editor. Tauri v2 + React, so the same codebase can target Android later.

## Features

- **Viewer** — open any image, browse every image in its folder with ← / → chevrons or the thumbnail filmstrip; wheel-zoom, drag-pan, double-click to zoom.
- **Editor** (`E`) — freehand pen, arrows, rectangles, ellipses, text, one-click timestamp (from the file's date), rotate, flip, crop; Save overwrites, Save As writes a copy.
- **Delete** (`Del`) — moves the file to the Recycle Bin.
- File associations for png / jpg / jpeg / jfif / gif / webp / bmp / avif / svg / ico, single-instance (double-clicking another image reuses the window).

## Shortcuts

| Key | Action |
| --- | --- |
| ← / → | Previous / next image |
| Home / End | First / last image |
| O | Open file |
| E | Edit |
| Del | Delete (Recycle Bin) |
| Esc | Reset zoom / leave editor |
| Ctrl+Z / Ctrl+S | Undo / save (in editor) |

## Develop

```sh
npm install
npm run tauri dev
```

## Build the installer

```sh
npm run tauri build
```

Outputs a branded NSIS installer and MSI under `src-tauri/target/release/bundle/`. The installer wizard images are generated from the app icon:

```sh
npx tauri icon src-tauri/app-icon.svg   # regenerate icons after changing the logo
node src-tauri/nsis/gen-images.mjs      # regenerate installer header/sidebar BMPs
```

## Replace the stock Windows viewer

After installing, go to **Settings → Apps → Default apps → Gallery** and set it as the default for the image types you want (or right-click an image → Open with → Choose another app → Gallery → Always).

## Android (later)

Tauri v2 supports Android: `npm run tauri android init` then `npm run tauri android dev`. The viewer/editor UI is touch-capable; expect to swap the folder-listing command for Android's media store APIs.
