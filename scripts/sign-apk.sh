#!/usr/bin/env bash
# Signs an APK with Gallery's permanent key and checks the result. Android only installs an update
# that has the same signature as the app on the phone, so this must never use any other key.
#   scripts/sign-apk.sh <unsigned.apk> <signed.apk>
# Needs ANDROID_HOME and JAVA_HOME (build-apk.sh sets both; CI has them already).
set -euo pipefail
UNSIGNED="$(realpath "${1:?usage: sign-apk.sh <unsigned.apk> <signed.apk>}")"
SIGNED="$(realpath -m "${2:?usage: sign-apk.sh <unsigned.apk> <signed.apk>}")"
cd "$(dirname "$0")/.."

KEY=apk/signing.jks
PASSWORD=apk/signing.password
CERT=scripts/signing-cert.sha256

tool() {
  local dir
  dir="$ANDROID_HOME/build-tools/$(ls "$ANDROID_HOME/build-tools" | sort -V | tail -1)"
  for name in "$1" "$1.exe" "$1.bat"; do
    [ -f "$dir/$name" ] && { echo "$dir/$name"; return; }
  done
  echo "error: $1 is missing from $dir" >&2
  exit 1
}

if [ ! -s "$KEY" ] || [ ! -s "$PASSWORD" ]; then
  echo "No signing key. Restore $KEY and $PASSWORD from your backup." >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
"$(tool zipalign)" -f 4 "$UNSIGNED" "$TMP/aligned.apk"
"$(tool apksigner)" sign --ks "$KEY" --ks-pass "file:$PASSWORD" --ks-key-alias gallery \
  --out "$TMP/signed.apk" "$TMP/aligned.apk"

FOUND="$("$(tool apksigner)" verify --print-certs "$TMP/signed.apk" | tr -d '\r' | sed -n 's/.*certificate SHA-256 digest: //p' | head -1)"
if [ "$FOUND" != "$(tr -d '\r\n' < "$CERT")" ]; then
  echo "error: this is not the permanent key ($CERT). The APK would not install as an update." >&2
  exit 1
fi
mkdir -p "$(dirname "$SIGNED")"
cp "$TMP/signed.apk" "$SIGNED"
echo "Signed with the permanent key: $SIGNED"
