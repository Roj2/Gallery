# Changelog

All notable changes to Gallery are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
