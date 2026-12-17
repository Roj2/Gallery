# Changelog

All notable changes to Gallery are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.14] - 2026-12-17

### Changed

- About shows the author, source code, license and a link to report a problem, on both platforms.

### Fixed

- On Windows, Gallery opens on the monitor it was last on. It could open on the other one after an
  update, or after a maximized window was moved between monitors.

## [1.0.13] - 2026-12-17

### Added

- Gallery on Android tells you when a newer version is out: the About icon gets a red dot, and the
  update is in **About**. Your browser downloads it, and it installs over the old
  version. This version still has to be downloaded by hand.
- About on Android is a full page with large rows, and its Source code row opens GitHub. The
  source link in About works on Windows too.

### Changed

- On Windows too, a new version shows as a red dot on the About icon instead of an Update button.
  The update is in **About**.
- About shows Gallery's own icon.

### Security

- Updated or removed four packages with known vulnerabilities.

## [1.0.12] - 2026-12-17

### Added

- Gallery on Windows updates itself. When a newer version is out, Home shows an Update button;
  it downloads the installer, checks that it really comes from Gallery, installs it and opens
  Gallery again. **About → Check for updates** looks right away. This version still has to be
  installed by hand; the ones after it do not.
- Windows lists Gallery with its publisher, copyright and home page.
- **About → Open-source licenses** lists the packages Gallery is built with and their licenses.

### Fixed

- Gallery could miss which system it runs on when it started very quickly.
- The buttons in About were hard to see in dark mode.

## [1.0.11] - 2026-12-17

### Added

- Folders on Android open as a grid, four photos across, like the phone's own gallery. Tap a
  photo to open it, swipe left and right, and Back returns to the same place in the grid.
- TIFF and APNG files can be opened.
- Deleting a photo now offers Undo for a few seconds.
- On Windows, right-clicking a photo in the grid opens its menu, and the keyboard shortcuts for
  editing, renaming, deleting, copying and favourites work on the selected photo there.
- On Android, holding a folder on Home lets you remove it from Home.

### Changed

- Grid and filmstrip are now two separate ways to browse, on both platforms. With the grid, a
  folder opens to all its photos and an open photo fills the screen without a filmstrip. With
  the filmstrip, a folder opens straight to a photo. Windows starts with the filmstrip and
  Android with the grid; switch with the toolbar button, or G on Windows. Gallery remembers it.
- With the filmstrip on Windows there is no Back button next to Home any more: both went to
  the same place. With the grid, Back goes up one level, from photo to grid to Home.
- The grid shows how many photos a folder has and their total size.

### Fixed

- Toolbar buttons on Android kept a grey box after being tapped.
- **Deleting for good, emptying Trash and closing the editor with unsaved changes did not ask
  first**, although they were meant to. They now do, with a dialog of Gallery's own.
- In Trash on Android, Restore and Delete permanently were invisible but still reacted to taps.
  Tapping a photo there now opens a menu with both.
- SVG icons were shown at their real size, a speck for most icons, and black ones disappeared
  on the dark background. They now fill the view on a checkered backdrop.
- Going back to Photos, Favourites, Home or the grid returns to where you had scrolled to.
- Home no longer lists folders with no photos in them, such as ones that were deleted.
- Renaming or editing a photo from the grid stays in the grid.
- The sort menu no longer runs off the screen on a phone held sideways, and its rows are big
  enough to tap.
- A damaged photo shows a clear message instead of a broken image icon.
- Screen readers can name every button.

## [1.0.10] - 2026-12-16

### Added

- On Windows, a folder can be browsed as a grid: press G or use the grid button in the
  toolbar. Arrow keys move around, Enter or a click opens a photo, and Back returns to the
  same place in the grid. Gallery remembers the choice for the next folder you open, and
  folders with thousands of photos scroll smoothly.

### Changed

- Dark mode on Android uses the same greys as on Windows instead of pure black.
- The photo editor on Android is simpler: five tools instead of eight, with arrow, box and
  oval together under Shapes and the date stamp under Text. The options and tools share one
  panel, undo and redo are grouped, and it opens ready to draw.
- The photo viewer on Android shows the full file name on top, with Favourite, Edit, Rename
  and Delete along the bottom. Holding a photo, or the new More button, opens a menu from the
  bottom of the screen.
- Renaming on Android is a small card in the middle of the screen, above the keyboard.
- Thumbnails for a folder you have not opened before appear several times faster, because
  Gallery now makes a few at once instead of one at a time.

### Fixed

- Tiles that were still loading had a thin broken outline around them.
- Going back to a grid or to Home flashed loading tiles for pictures already shown.
- The editor kept a 1px line and size 8 text on devices where an older version had saved
  them by mistake.
- The date stamp in the editor could not be undone.

## [1.0.9] - 2026-12-14

### Added

- Keyboard shortcuts for the viewer's right-click menu, shown next to each item:
  Ctrl+Shift+C copies the file path (as in Explorer), Ctrl+Alt+C the folder path,
  Ctrl+Shift+E shows the photo in Explorer and Ctrl+Shift+O opens "Open with". A short
  message confirms each copy, from the keyboard or the menu.
- Loading placeholders: the Photos and Trash tabs show a grid of shimmering tiles while they
  list, and the viewer shows one behind a photo that takes a moment to open.

### Changed

- The photo editor on Android has its own layout: Cancel, undo/redo and Save along the top,
  the tools as a tab bar at the bottom within reach of your thumb, and only the chosen
  tool's options (colours, width, font, crop) above it. A selected shape can now be deleted
  on the phone, and handles and sliders are bigger for fingers.
- On Windows, dark mode uses the same greys as Windows 11 instead of pure black. Android
  stays black.
- The viewer's sort control is now an icon, so the file name has room in narrow windows.

### Fixed

- A photo edited in another app while it was open in Gallery kept showing the old picture
  until Gallery was restarted. The viewer and thumbnails now update within two seconds, or
  as soon as you switch back to Gallery.
- On Android in light mode, the status bar's clock and icons were white on a white bar.
- The shimmer on thumbnails that are still loading never showed.
- The editor started with a 1px line and size 8 text the first time, instead of 4 and 28.
- Pressing Ctrl or Alt with E, O, H or F also triggered the plain shortcut, so Ctrl+E opened
  the editor.

## [1.0.8] - 2026-12-08

### Fixed

- On Android, Gallery could draw its toolbars under the status bar and its bottom bar under
  the gesture handle: "v1.0.7" over the clock on Home, the viewer's buttons among the status
  icons. The bar sizes were sent to the page before it had loaded and got lost. The page now
  also asks for them when it starts, so they are always there.
- On Android, the keyboard no longer covers what you are typing into, such as the rename
  field or text in the editor. The page now shrinks to the space above the keyboard.

### Changed

- The Favourites and Trash buttons and the bottom tabs on Android are back to the plain
  outlined icons of 1.0.6, matching the desktop, instead of rainbow-filled squares and pills.

## [1.0.7] - 2026-12-08

### Changed

- A cleaner look on both platforms, guided by Human Interface Guidelines principles and with
  no glass: toolbars, menus and dialogs are solid with hairline separators instead of
  frosted and see-through, text uses the system font, and dark mode is true black. The
  rainbow accent stays. On Android, Favourites and Trash become tiles, titles are large,
  dialogs slide up from the bottom and controls are easier to tap; the desktop layout
  keeps its full-width buttons and tabs.
- New icons throughout (Phosphor instead of Lucide).
- Animations now stop when the system's reduce-motion setting is on.
- Android updates install over the app you already have. Release APKs used to be signed
  with a new temporary key on every build, so each update needed an uninstall first, which
  also emptied Gallery's trash. Releases and local builds now share one permanent key.
  **One last uninstall is needed** if your phone has a Gallery APK downloaded from a GitHub
  release; a phone with a locally built one updates straight away.

### Fixed

- Opening a photo from File Explorer now brings Gallery up maximized again when that is how
  you left it. Windows hands the first "show this window" request of an app it launches to
  the launcher's own setting, which quietly cancelled the restored maximize and left the
  window at its small, unmaximized size. Gallery now gets that first request out of the way
  before restoring its saved size and position.

## [1.0.6] - 2026-10-04

### Added

- An info button on the Home screen opens an About panel naming Gallery, the version you are
  running, and that Roji made it, alongside what it is built with and where the source lives.

### Fixed

- Swiping between photos on Android no longer stutters. The photo was being moved by
  re-rendering the viewer on every touch event, which on a phone is far more work than fits in
  a frame, so it fell behind the finger exactly while the finger was moving fastest. The swipe
  now moves the photo directly and only tells the rest of the app once, when the gesture ends.
  Pinching to zoom took the same route and gets the same benefit.
- Swiping again before the previous photo had finished sliding into place no longer jumps
  backwards. The second swipe used to throw away the navigation the first one was still
  completing, leaving the photo parked off-centre; it now lands the first swipe and carries on,
  so flicking quickly through a folder stays continuous.
- The editor's toolbar on Android is usable again. It was a single desktop row of around
  twenty-five controls that folded onto four or five lines on a phone, growing and shrinking as
  tools came and went and squeezing the colours and the stroke slider into slivers; it is now
  one row of fixed height that you scroll sideways.
- The editor no longer opens underneath the status bar. It covers the whole screen rather than
  sitting inside the app's layout, so it was missing the allowance the rest of Gallery makes for
  Android's system bars and the top of its toolbar was being swallowed.

## [1.0.5] - 2026-09-13

### Added

- A back button sits next to Home in the viewer's toolbar on both Windows and Android, and
  Backspace does the same thing on a keyboard. It steps out of wherever you are one level at
  a time rather than jumping straight home: it closes the rename box, the right-click menu or
  the editor first, and only then leaves the photo.

### Fixed

- Android's back gesture works. Swiping back from a photo used to quit Gallery outright,
  because Tauri turns off the webview's own back handling and nothing had replaced it, so the
  gesture fell through to Android's default of closing the activity. Back now unwinds the same
  ladder the new toolbar button uses — out of the editor, out of the photo, back to the
  starting tab on Home — and only closes the app once there is genuinely nothing left to leave.
  Backing out of Home sends Gallery to the background rather than killing it, so returning to
  it is instant instead of a cold start.
- Swiping between photos on Android follows your finger. The photo used to stay put until you
  let go and then jump, with no sign that the swipe had registered; now the photos move with
  the swipe, settle onto the next one when you release, and spring back if you change your
  mind. A quick flick turns the page even if it was short, and at the first or last photo in a
  folder the drag goes stiff instead of pulling in a blank panel.
- Changing photo no longer shows an empty frame while the next one loads. Gallery only ever
  held the photo you were looking at, so every step to the next one was a read off disk with
  nothing on screen until it finished. The photos either side are now kept ready, which is
  what makes the swipe possible and also what makes the arrow keys and the chevrons on Windows
  respond immediately.
- Pinching to zoom on Android no longer feels like it is lagging behind your fingers. Every
  photo carried a short animation on its zoom, so each move of a pinch was starting a new
  animation towards a target the next move had already replaced. The animation now steps aside
  while you are touching the screen.
- The filmstrip no longer scrolls for several seconds after a jump to the far end of a large
  folder. It eased its way there at a fixed speed regardless of distance, arriving long after
  the photo had changed; long jumps are now immediate and only short hops are animated.

## [1.0.4] - 2026-09-12

### Fixed

- Thumbnails are no longer blurry on a phone. Gallery was making each one the size of its
  cell in layout pixels, but a phone screen packs about three screen pixels into every one
  of those, so every thumbnail was being stretched to roughly twice its real size before you
  saw it. They are now made for the actual pixel density of the display, and sized to fill
  their cell rather than to fit inside it — a 4:3 photo cropped into a square cell was only
  ever covering three quarters of it. They are also scaled with a sharper filter and given a
  light sharpening pass afterwards, so a thumbnail reads as crisply as the photo it stands
  for, and the grids now measure their own cells instead of assuming a size, which keeps
  them sharp in a maximised window on a wide monitor too. Existing thumbnails are remade
  once, in the background, as you come across them.
- The arrows either side of the photo no longer appear on Android. They sat exactly where a
  swipe starts, so a swipe that began a little too close to the edge landed on an arrow
  instead, and they covered part of the photo the whole time. Swiping and the filmstrip
  already do the job on a phone.
- Home no longer leaves a wider margin down the right-hand side than the left on Android.
  Styling the scrollbar switches Chromium from an overlay scrollbar to one that takes up
  room, so every scrolling area on the phone was quietly giving up ten pixels of its right
  edge — and the same again off the bottom of the filmstrip — to a scrollbar that is never
  drawn on a touchscreen. Touch now keeps Android's own scrollbars, which fade in over the
  content and take no space.
- The top bar is usable again on Android. Android 15 hands every app the whole screen,
  status bar and gesture handle included, so the buttons along the top were sitting
  underneath the status bar and taps meant for them were being swallowed. Gallery now reads
  how much of the screen the system bars cover and keeps its own interface clear of them.
- Tapping anything on Android responds immediately rather than after a short pause, which
  was Chromium holding every tap back in case a second one arrived as a zoom.

## [1.0.3] - 2026-09-09

### Added

- Gallery now builds and runs on Android, as a sideloadable arm64 APK alongside the
  Windows installers. `npm run apk` produces one locally in `apk/`, and cutting a release
  now attaches an APK to the GitHub Release next to the `.msi` and `.exe`.
- On a phone the viewer is driven by touch: swipe left or right to move through a folder,
  pinch to zoom, and drag to move around a zoomed photo. The arrows either side of the
  image stay visible instead of waiting for a mouse to hover, and buttons are sized for a
  fingertip rather than a cursor.
- Android has no folder picker that gives back a real file path, so instead of asking you
  to pick one Gallery scans the device for folders that actually contain photos and lists
  them on Home. A rescan button re-runs it after you have taken new pictures.
- Android asks for "All files access" on first launch. Gallery reads and writes your photos
  by their real location on disk — that is what lets it rename, edit and delete them in
  place — and that permission is the only way Android allows it. Until it is granted the
  app shows a short screen explaining what to turn on, and picks up the change by itself
  when you come back from Settings.

## [1.0.2] - 2026-09-02

### Fixed

- Clicking the arrows to move through a folder no longer stutters. Two separate things
  were causing it. The filmstrip along the bottom was loading every thumbnail at its
  original size — a folder of 4K screenshots was decoding roughly 700 MB of image data to
  fill a row of 60-pixel squares, which froze the window for up to four-tenths of a second
  at a time. Thumbnails are now made once at the size they are shown at and kept on disk,
  so opening the same folder again is instant.
- The app no longer drops mouse clicks and key presses every couple of seconds in large
  folders. While the viewer is open it re-reads the folder every two seconds to notice new
  files, and that read was running on the same thread that receives input — on a folder of
  about four thousand images it took roughly 70 milliseconds each time, and anything
  clicked during it was swallowed. The read now happens off to the side, and it also stops
  asking Windows for details it had already been given.

## [1.0.1] - 2026-09-02

### Fixed

- The window no longer dies with "This page is having a problem — Out of Memory" when it
  is left open on a folder. While the viewer is showing a folder it re-reads that folder
  every two seconds to notice new files, and every one of those checks was pinning a full
  copy of the file list in memory — roughly half a megabyte per check on a folder of a few
  thousand images. Left alone, the window ran out of memory after about five hours.

### Changed

- Scrollbars are slim throughout the app now, and stay invisible until the pointer moves
  into the narrow strip they occupy — reading a folder is no longer done alongside a bar
  parked on the edge of the screen. Only the filmstrip used to be styled, so the Home
  screen still showed the wide Windows scrollbar with arrow buttons on it.

## [1.0.0] - 2026-08-30

First release on the tidied-up versioning scheme. Feature-wise this is 0.3.3 plus the
items below; the version number was reset to 1.0.0 and the earlier 0.x releases were
withdrawn from GitHub.

### Added

- The app now shows its own version on the Home screen, so an installed build can be
  identified without checking the installer it came from.
- This changelog. Release notes on GitHub are now generated from the matching section
  instead of a fixed blurb.

### Changed

- The version is now stored only in `package.json`. `tauri.conf.json` reads it from
  there, and `npm run bump <version>` updates the Rust manifests and opens a changelog
  section in one step.

## [0.3.3] - 2026-08-30

### Added

- The zoom readout can be clicked and typed into to jump to an exact percentage.

## [0.3.2] - 2026-08-25

### Fixed

- Clicking the next/previous chevrons quickly no longer carried the zoom over onto the
  image that was being opened.

## [0.3.1] - 2026-08-15

### Fixed

- A window closed while maximized now reopens maximized, tracked through explicit state
  flags rather than inferred from the window size.

## [0.3.0] - 2026-07-12

### Added

- Home v2: tabbed layout, favourites, an app-managed trash with restore, a dropdown that
  renders in a portal so it escapes clipping, a virtualized filmstrip, and sorting by size.

### Changed

- Recent folders and favourites are stored in app-data JSON, so they survive a reinstall
  and are no longer capped.

## [0.2.0] - 2026-07-12

### Added

- Home view listing remembered folders, natural (human) filename sorting, navigation
  arrows on hover, and skeleton shimmer while thumbnails load.

### Fixed

- The window is now brought to the foreground when opening an image from Explorer.

## [0.1.0] - 2026-07-05

### Added

- First release: photo viewer with filmstrip navigation, an annotation editor (arrows,
  shapes, text, timestamps), Windows file associations, and a branded installer.
- Window size, position, and maximized state persist between runs.
