#!/usr/bin/env bash
# Build the Windows installers with their update signatures. Run from Git Bash: npm run installer
# Plain `npm run tauri build` also writes both installers, but fails at the end: Tauri signs
# them for the in-app updater and has no key to do it with.
set -euo pipefail
cd "$(dirname "$0")/.."

KEY="${GALLERY_UPDATER_KEY:-$HOME/.tauri/gallery-updater.key}"
if [ ! -s "$KEY" ]; then
  echo "No update key at $KEY. Restore it from your backup." >&2
  echo "Never make a new one: installed copies of Gallery would refuse every update." >&2
  exit 1
fi

TAURI_SIGNING_PRIVATE_KEY="$(cat "$KEY")" TAURI_SIGNING_PRIVATE_KEY_PASSWORD="" npm run tauri build
