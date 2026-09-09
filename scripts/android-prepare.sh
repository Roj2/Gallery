#!/usr/bin/env bash
# Generate src-tauri/gen/android and re-apply everything `tauri android init` overwrites:
# launcher icons, the storage permissions, and our MainActivity. gen/ is a build artifact
# (gitignored, regenerated on a fresh clone and in CI), so these edits cannot live there --
# shared by scripts/build-apk.sh and the release workflow so the two cannot drift.
set -euo pipefail
cd "$(dirname "$0")/.."

GEN=src-tauri/gen/android
[ -d "$GEN" ] || npx tauri android init --ci

SRC=src-tauri/icons/android
RES="$GEN/app/src/main/res"
for d in mipmap-mdpi mipmap-hdpi mipmap-xhdpi mipmap-xxhdpi mipmap-xxxhdpi; do
  cp -f "$SRC/$d/"*.png "$RES/$d/" 2>/dev/null || true
done
mkdir -p "$RES/mipmap-anydpi-v26"
cp -f "$SRC/mipmap-anydpi-v26/"*.xml "$RES/mipmap-anydpi-v26/" 2>/dev/null || true
cp -f "$SRC/values/ic_launcher_background.xml" "$RES/values/" 2>/dev/null || true

ACTIVITY="$GEN/app/src/main/java/com/roji/gallery/MainActivity.kt"
if [ ! -f "$ACTIVITY" ]; then
  echo "error: $ACTIVITY not found -- did the bundle identifier change?" >&2
  exit 1
fi
cp -f src-tauri/android/MainActivity.kt "$ACTIVITY"

# Both edits are guarded so a re-run over an already-prepared tree is a no-op.
MANIFEST="$GEN/app/src/main/AndroidManifest.xml"
if ! grep -q MANAGE_EXTERNAL_STORAGE "$MANIFEST"; then
  sed -i 's|<uses-permission android:name="android.permission.INTERNET" />|&\
    <uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE" />\
    <uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />\
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />\
    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />|' "$MANIFEST"
fi
# Android 10 predates the all-files grant and needs the legacy opt-out to see real paths.
if ! grep -q requestLegacyExternalStorage "$MANIFEST"; then
  sed -i 's|android:usesCleartextTraffic=|android:requestLegacyExternalStorage="true"\
        android:usesCleartextTraffic=|' "$MANIFEST"
fi

for required in MANAGE_EXTERNAL_STORAGE requestLegacyExternalStorage; do
  grep -q "$required" "$MANIFEST" || {
    echo "error: $required missing from $MANIFEST -- the template anchors moved." >&2
    exit 1
  }
done
grep -q requestAllFilesAccess "$ACTIVITY" || {
  echo "error: MainActivity overlay did not apply to $ACTIVITY." >&2
  exit 1
}

echo "Android project prepared at $GEN"
