# Architecture

Gallery is one React frontend and one Rust backend, packaged by Tauri for Windows and
Android. This page explains how the parts fit and why some of them are the way they are.

## Where things live

| Path | What it does |
| --- | --- |
| `src/App.tsx` | Home, the viewer, shortcuts and menus |
| `src/FolderGrid.tsx` | The folder grid. Only the rows on screen are mounted |
| `src/Thumb.tsx` | Thumbnails with their loading and damaged-photo states |
| `src/Editor.tsx`, `src/MobileEditor.tsx` | The annotation editor, and its phone layout |
| `src/Sheet.tsx`, `src/Dropdown.tsx`, `src/dialogs.tsx` | Shared menus, sheets, messages and confirmations |
| `src/sort.ts` | The sort orders |
| `src/Licenses.tsx` | The open-source licenses page. `scripts/licenses.ts` and `scripts/vite-licenses.ts` collect its list |
| `src/updater.ts` | In-app updates on Windows |
| `src/dev/browserPreview.ts` | Stands in for the Rust side when the frontend runs in a browser |
| `src-tauri/src/lib.rs` | File access, thumbnails, Trash and saved settings |
| `src-tauri/src/files.rs` | Moving files and naming restored ones, with their tests |
| `src-tauri/android/MainActivity.kt` | Back gesture, screen insets and system bar colours |
| `tests/` | Tests for the frontend logic and the release scripts |

## What is stored, and where

There is no database. Photos stay in their own folders, and Gallery keeps a few files of its
own in the app data folder (`%APPDATA%\com.roji.gallery` on Windows):

| What | Where |
| --- | --- |
| Folders on Home, favourites | `prefs.json` |
| Deleted photos and where they came from | `trash/` and `trash/index.json` |
| Thumbnails | `thumbs/` in the app's cache folder. Safe to delete |
| Theme, sort order, grid or filmstrip, editor settings | The webview's `localStorage` |

Folders and favourites are in a file because the webview's storage is a cache that can be
wiped. Cosmetic settings stay in `localStorage` because it can be read before the first
paint, so the theme does not flash.

## Trash

Deleting moves the photo into Gallery's own Trash, not the Windows Recycle Bin. Android has
no recycle bin to share, so this way both platforms run the same code.

- Restore puts the photo back where it was. If that name is taken, it becomes `name (1).jpg`.
- Trash is on the same drive as the app data, so deleting a photo from another drive copies
  it across first.
- Trash is part of the app data. **Removing the app data also removes the photos in Trash**,
  and uninstalling on Android always does that.

## Thumbnails

Rust makes a small copy of each photo and caches it on disk, so the webview never decodes
a full-size photo for a small tile. The cache key includes the file's size and modified
time, so an edited photo gets a new thumbnail. Only a few photos are decoded at once, to
keep memory down on phones.

## Dialogs

Use `askConfirm`, `showMessage` and `showError` from `src/dialogs.tsx`. Do not use
`window.confirm`: Tauri's dialog plugin makes it asynchronous, so it always counts as "yes".

## Keeping up with changes

While a folder is open, Gallery lists it again every two seconds and whenever the window
gets focus. A photo edited in another app reloads because its modified time changed.
