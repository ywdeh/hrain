#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

: "${HRAIN_KEY:?set HRAIN_KEY to the private signing key file}"
NOTES="${1:-}"
VERSION=$(node -p "require('./src-tauri/tauri.conf.json').version")
REPO="ywdeh/hrain"
OUT="dist/v$VERSION"
REL=src-tauri/target/x86_64-pc-windows-gnu/release

npx tauri build --target x86_64-pc-windows-gnu --no-bundle

rm -rf "$OUT" && mkdir -p "$OUT/Hrain"
cp "$REL/hrain.exe" "$OUT/Hrain.exe"
cp "$REL/hrain.exe" "$OUT/Hrain/Hrain.exe"
cp "$REL/WebView2Loader.dll" "$OUT/Hrain/"
printf "Hrain (portable)\r\n\r\nDouble-click Hrain.exe. Keep WebView2Loader.dll next to it.\r\nNothing is installed. To remove it, delete this folder.\r\nThe app updates itself when a new version is published.\r\n" > "$OUT/Hrain/README.txt"
(cd "$OUT" && zip -qr "Hrain-$VERSION-portable-win64.zip" Hrain && rm -rf Hrain)

TAURI_SIGNING_PRIVATE_KEY="$(cat "$HRAIN_KEY")" TAURI_SIGNING_PRIVATE_KEY_PASSWORD="" \
	npx tauri signer sign "$OUT/Hrain.exe" >/dev/null
SIG=$(cat "$OUT/Hrain.exe.sig")
rm "$OUT/Hrain.exe.sig"

node -e '
const [version, notes, sig, repo] = process.argv.slice(1);
console.log(JSON.stringify({
  version, notes, signature: sig,
  url: `https://raw.githubusercontent.com/${repo}/main/Hrain.exe`
}, null, 2));' "$VERSION" "$NOTES" "$SIG" "$REPO" > "$OUT/latest.json"

echo "Release files in $OUT:"
ls -1 "$OUT"
