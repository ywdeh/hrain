# Hrain

**[Download for Windows (portable)](https://github.com/ywdeh/hrain/raw/main/Hrain-portable-win64.zip)**

Unzip it anywhere and run `Hrain.exe`. Nothing is installed, and the app updates itself when a new version is published here. Needs Windows 10 or 11.

## About

Add film grain to photos and tune it live. Runs in the browser and as a desktop app (Tauri).

- Grain is computed on the GPU (WebGL 2) at the photo's full resolution, so the preview is exactly what gets exported.
- Adjustments: light (exposure, contrast, highlights, shadows, whites, blacks), colour (temperature, tint, vibrance, saturation), an 8-band colour mixer, detail (clarity, sharpen, vignette, fade), grain, and toning.
- Save your own presets (kept on this computer). Open several photos at once; each gets a tab with its own settings.
- The loupe shows the grain under the cursor at 100–400%.

## Run it

```sh
npm install
npm run dev
npm run tauri dev
```

`npm run dev` opens it in the browser at http://localhost:5173, `npm run tauri dev` opens the desktop window.

Desktop builds need Rust and the Tauri system prerequisites: https://v2.tauri.app/start/prerequisites/

## Shortcuts

| Key | Action |
| --- | --- |
| Hold `\` | Show the original |
| `0` / `1` / `2` | Fit / 100% / 200% |
| Double-click photo | Toggle fit and 100% |
| Scroll | Zoom around the cursor |
| Ctrl/⌘ O | Open a photo |
| Ctrl/⌘ E | Export |
| `D` | Show or hide the loupe |
| `H` | Hide or show the adjustments |
| Ctrl W / Ctrl Tab | Close / switch photo tabs |

## Layout

- `src/lib/grain/shaders.ts` grain and display shaders
- `src/lib/grain/renderer.ts` WebGL 2 pipeline (full-size processing, mipmapped display, read-back)
- `src/lib/grain/params.ts` parameters, defaults and presets
- `src/lib/io.ts` decoding, and saving in the browser or through Tauri
- `src-tauri/` desktop shell; `save_image` encodes JPEG/PNG natively

## Known limits

- Photos larger than the GPU's texture limit (usually 16384 px a side) are scaled down to fit.
- Export is 8-bit sRGB; EXIF and ICC profiles are not copied to the exported file.
- No RAW or HEIC support.

## Publishing a version

1. Bump `version` in `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. `HRAIN_KEY=/path/to/update.key scripts/release-windows.sh "What changed"`
3. Copy `Hrain.exe`, `latest.json` and the zip (as `Hrain-portable-win64.zip`) from `dist/v<version>/` to the repo root, commit and push.
