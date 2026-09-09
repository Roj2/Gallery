#!/usr/bin/env bash
# Build + sign a release arm64 APK into ./apk (gitignored), mirroring how the Windows
# bundle lands in src-tauri/target/release/bundle. Run from Git Bash: npm run apk
set -euo pipefail
cd "$(dirname "$0")/.."

export JAVA_HOME="${JAVA_HOME:-$HOME/scoop/apps/temurin17-jdk/current}"

# ANDROID_HOME is often left pointing at a command-line-tools shell that carries no NDK or
# build-tools, which fails much later with a confusing Gradle error. Take the first candidate
# that actually holds both rather than trusting the variable. The directories have to be
# tested for contents, not just existence: a scoop-style install leaves ndk/ and build-tools/
# behind as empty symlinked stubs that -d happily accepts.
has_contents() { [ -n "$1" ] && ls -A "$1" 2>/dev/null | grep -q .; }
pick_sdk() {
  for c in "${ANDROID_HOME:-}" "${ANDROID_SDK_ROOT:-}" "C:/Android/sdk" \
           "${LOCALAPPDATA:-}/Android/Sdk" "$HOME/Android/Sdk"; do
    [ -n "$c" ] || continue
    has_contents "$c/ndk" && has_contents "$c/build-tools" && { echo "$c"; return; }
  done
  echo "error: no Android SDK found with a populated ndk/ and build-tools/." >&2
  echo "       Set ANDROID_HOME to a full SDK install." >&2
  exit 1
}
ANDROID_HOME="$(pick_sdk)"
export ANDROID_HOME
export ANDROID_SDK_ROOT="$ANDROID_HOME"
NDK_HOME="${NDK_HOME:-$(ls -d "$ANDROID_HOME"/ndk/* | sort -V | tail -1)}"
export NDK_HOME
export ANDROID_NDK_ROOT="$NDK_HOME"
export PATH="$JAVA_HOME/bin:$PATH"

BT="$ANDROID_HOME/build-tools/$(ls "$ANDROID_HOME/build-tools" | sort -V | tail -1)"
OUT_DIR="apk"
KS="$OUT_DIR/signing.jks"
OUT="$OUT_DIR/Gallery-arm64.apk"
mkdir -p "$OUT_DIR"

# Stable local keystore, so rebuilds install over each other without uninstalling first.
if [ ! -f "$KS" ]; then
  echo "Generating local signing keystore ($KS)..."
  keytool -genkeypair -keystore "$KS" -alias gallery -keyalg RSA -keysize 2048 \
    -validity 10000 -storepass android -keypass android -dname "CN=Gallery" >/dev/null
fi

bash scripts/android-prepare.sh

echo "Building release arm64 APK..."
npx tauri android build --apk --target aarch64

UNSIGNED="$(find src-tauri/gen/android -path '*release*' -name '*.apk' ! -name '*-signed.apk' | head -1)"
[ -n "$UNSIGNED" ] || { echo "error: no release APK produced" >&2; exit 1; }
echo "Signing $UNSIGNED..."
"$BT/zipalign.exe" -f 4 "$UNSIGNED" "$OUT_DIR/.aligned.apk"
"$BT/apksigner.bat" sign --ks "$KS" --ks-pass pass:android --ks-key-alias gallery \
  --key-pass pass:android --out "$OUT" "$OUT_DIR/.aligned.apk"
rm -f "$OUT_DIR/.aligned.apk"

printf 'Done: %s (%.1f MB)\n' "$OUT" "$(du -m "$OUT" | cut -f1)"
