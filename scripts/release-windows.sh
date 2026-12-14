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

rm -rf "$OUT" && mkdir -p "$OUT/hrain"
cp "$REL/hrain.exe" "$OUT/hrain.exe"
cp "$REL/hrain.exe" "$OUT/hrain/hrain-core.exe"
cp "$REL/WebView2Loader.dll" "$OUT/hrain/"
(cd "$OUT" && zip -qr "hrain-$VERSION-portable-win64.zip" hrain && rm -rf hrain)

TAURI_SIGNING_PRIVATE_KEY="$(cat "$HRAIN_KEY")" TAURI_SIGNING_PRIVATE_KEY_PASSWORD="" \
	npx tauri signer sign "$OUT/hrain.exe" >/dev/null
SIG=$(cat "$OUT/hrain.exe.sig")
rm "$OUT/hrain.exe.sig"

node -e '
const [version, notes, sig, repo] = process.argv.slice(1);
console.log(JSON.stringify({
  version, notes, signature: sig,
  url: `https://raw.githubusercontent.com/${repo}/main/hrain.exe`
}, null, 2));' "$VERSION" "$NOTES" "$SIG" "$REPO" > "$OUT/latest.json"

echo "Release files in $OUT:"
ls -1 "$OUT"
