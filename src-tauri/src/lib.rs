use std::fs::File;
use std::io::BufWriter;
use std::path::Path;

use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::PngEncoder;
use image::{ExtendedColorType, ImageEncoder};
use tauri::ipc::{InvokeBody, Request, Response};

mod updater;

fn header<'a>(req: &'a Request<'_>, name: &str) -> Result<&'a str, String> {
    req.headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| format!("missing {name}"))
}

#[tauri::command]
async fn save_image(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(pixels) = request.body() else {
        return Err("expected raw pixel data".into());
    };
    let path = percent_encoding::percent_decode_str(header(&request, "x-path")?)
        .decode_utf8()
        .map_err(|e| e.to_string())?
        .into_owned();
    let width: u32 = header(&request, "x-width")?.parse().map_err(|_| "bad width")?;
    let height: u32 = header(&request, "x-height")?.parse().map_err(|_| "bad height")?;
    let format = header(&request, "x-format")?.to_owned();
    let quality: u8 = header(&request, "x-quality")?.parse().unwrap_or(95).clamp(1, 100);

    if pixels.len() != (width as usize) * (height as usize) * 4 {
        return Err("pixel data does not match the image size".into());
    }
    let pixels = pixels.clone();

    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let file = File::create(&path).map_err(|e| format!("Could not write {path}: {e}"))?;
        let out = BufWriter::new(file);
        match format.as_str() {
            "png" => PngEncoder::new(out)
                .write_image(&pixels, width, height, ExtendedColorType::Rgba8)
                .map_err(|e| e.to_string()),
            _ => {
                let rgb: Vec<u8> = pixels
                    .chunks_exact(4)
                    .flat_map(|p| [p[0], p[1], p[2]])
                    .collect();
                JpegEncoder::new_with_quality(out, quality)
                    .write_image(&rgb, width, height, ExtendedColorType::Rgb8)
                    .map_err(|e| e.to_string())
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

const IMAGE_EXTENSIONS: [&str; 7] = ["jpg", "jpeg", "png", "webp", "avif", "gif", "bmp"];

#[tauri::command]
async fn read_image(path: String) -> Result<Response, String> {
    let p = Path::new(&path);
    let name = p
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.clone());
    let ext = p
        .extension()
        .map(|e| e.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    if !IMAGE_EXTENSIONS.contains(&ext.as_str()) {
        return Err(format!("{name} is not an image this app can open."));
    }
    if !p.is_file() {
        return Err(format!("{name} is no longer there. It may have been moved or deleted."));
    }
    let bytes = tauri::async_runtime::spawn_blocking(move || std::fs::read(&path))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("Could not read {name}: {e}"))?;
    Ok(Response::new(bytes))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            save_image,
            read_image,
            updater::check_update,
            updater::install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running the app");
}
