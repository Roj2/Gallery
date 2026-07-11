# Gallery — Feature Requests & Status

Tracking the issues raised during testing. Status as of v0.2.0 testing.

| # | Request | Status |
|---|---------|--------|
| 1 | Home button to return to a home screen | Implemented — needs re-verify after home redesign |
| 2 | Remember opened directories on home as folder groups with thumbnails | Implemented — redesigning layout (see below) |
| 3 | Filmstrip skeleton shimmer while thumbnails load | Shimmer existed but never shown — strip froze then popped in. Fixing with off-screen render skipping |
| 4 | Nav arrows only visible on hover | Implemented — needs re-verify |
| 5 | Correct first/last ordering + sort control | Implemented (natural sort + sort dropdown) — needs re-verify |
| 6 | Bring existing window to foreground when opening another image | ✅ Working |
| 7 | Right-click "Open with Gallery" showing app icon | Not working — see notes |
| 8 | Support jpg, avif and other formats out of the box | ✅ Working |

## Home redesign (new)

The current home is not liked. Target: mobile-first layout mirroring the Google/MIUI
Gallery app so a future Android port adapts automatically. Reference screenshot from user.

Requirements:
- Centered app title/logo header.
- "Recent" section label with a sort toggle.
- Large rounded folder thumbnail cards, 2 columns on phone, more columns as width grows.
- Folder name (bold) + item count below each card, outside the image.
- Layout must be responsive/fluid — no fixed desktop-only widths — so the same
  component reflows on a phone screen.

## Filmstrip freeze (#3)

Symptom: opening a directory with many files freezes the UI, then thumbnails appear all
at once. No shimmer visible.

Cause: every thumbnail (`<img>`) mounts and lays out at once, blocking the main thread,
so the skeleton never paints.

Fix: `content-visibility: auto` + `contain-intrinsic-size` on each thumbnail so the engine
skips rendering/decoding off-screen items. Chromium-based WebView2 (Windows) and Android
WebView both support it. If folders get huge enough that even the DOM node count janks,
upgrade to windowed virtualization (render only the visible slice).

## Home v2 (Google Gallery-style) — implemented

- Removed the centered "Gallery" title (redundant with the OS window title bar).
- Folder cards now show `N items · <size>` (backend returns per-file byte size; card sums it).
- Custom reusable `Dropdown` component (`src/Dropdown.tsx`) replaces the native `<select>`;
  use it for any future dropdowns.
- Favourites + Trash pills. Favourites is a localStorage set of image paths (heart toggle
  in the viewer, `F` key, or context menu); Trash opens the Windows Recycle Bin.
- Bottom nav tabs: **Photos** (flat grid of all images across remembered folders, newest-first
  capable via the sort dropdown) and **Folders** (default). ponytail: Photos aggregates the
  remembered folders rather than indexing the whole disk — add a real library index only if
  a disk-wide photo view is actually needed.

## Persistence — recents & favourites

Moved off webview `localStorage` (which lives in the WebView2 cache folder and is wiped on
uninstall) into `<appDataDir>/prefs.json`, managed by Rust `load_prefs`/`save_prefs`. This
survives reinstalls far better and the same code path works on Android via `app_data_dir()`.
The 24-item cap on recents was removed. On first run it migrates any old `localStorage`
`recentDirs`/`favorites` so existing users don't lose data. Theme and sort stay in
`localStorage` (cosmetic, and kept synchronous to avoid a theme flash on launch).

Note: full survival across a Windows uninstall→reinstall depends on the NSIS uninstaller not
deleting `%APPDATA%\com.roji.gallery`. If a clean reinstall still clears it, configure NSIS to
preserve app data.

## Trash — app-managed, cross-platform

Chosen over the OS Recycle Bin so the same code works on Windows now and Android later.
The OS route would need the Windows Recycle Bin API to enumerate/restore items (the `trash`
crate's restore is Windows/Linux-only, not Android), giving two divergent implementations.

Design:
- Delete **moves** the file into `<appDataDir>/trash/<id>.<ext>` and appends a record to
  `<appDataDir>/trash/index.json` (`{id, original_path, name, deleted_ms, size, trashed_path}`).
- Trash view lists the manifest; **Restore** moves the file back to its original path
  (collision-safe via `name (n).ext`); **Delete permanently** / **Empty trash** remove the
  trashed file(s). `list_trash` reconciles the manifest against missing files on read.
- `move_file` falls back to copy+delete for cross-volume moves (Windows drives).
- The `trash` crate dependency was removed; deletes no longer touch the OS Recycle Bin.
- ponytail: trash lives on the app-data volume — a cross-volume delete copies the bytes.
  Add a per-volume trash dir only if large-file delete latency becomes a problem.

## Open with Gallery icon (#7) — investigation notes

The file-association ProgID + icon is registered by the NSIS/MSI installer, not at runtime.
"Open with Gallery" not showing the icon after install suggests the ProgID's `DefaultIcon`
or the `Applications\gallery.exe` registration isn't landing. Next steps to try:
- Confirm a clean install (uninstall prior build first) and check
  `HKCR\com.roji.gallery.*` / `HKCR\Applications\gallery.exe` in the registry.
- If Tauri's default association registration is insufficient, add explicit NSIS registry
  writes for `DefaultIcon` pointing at `$INSTDIR\gallery.exe,0`.
