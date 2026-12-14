use std::fs::File;
use std::io::BufWriter;
use std::path::Path;

use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::PngEncoder;
use image::{ExtendedColorType, ImageEncoder};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{Emitter, Manager};

mod bridge;
mod mcp;
mod native;
mod updater;

pub fn data_dir() -> std::path::PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|e| e.parent().map(|p| p.join("data")))
        .unwrap_or_else(|| std::path::PathBuf::from("data"))
}

const WEBVIEW_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,msEdgeTranslate,msAutofillEdgeCoupons,msShoppingExp,msEdgeShoppingAssistant,AutofillServerCommunication,SpellCheck,OptimizationHints,MediaRouter,Translate --disable-component-update --disable-background-networking --disable-sync --disable-domain-reliability --no-pings --disable-breakpad --disable-crash-reporter --no-first-run";

fn trim_webview_data() {
    let root = data_dir().join("webview").join("EBWebView");
    let Ok(entries) = std::fs::read_dir(&root) else { return };
    for e in entries.flatten() {
        let p = e.path();
        if p.is_dir() && e.file_name() != "Default" {
            let _ = std::fs::remove_dir_all(&p);
        }
    }
    let profile = root.join("Default");
    let Ok(entries) = std::fs::read_dir(&profile) else { return };
    for e in entries.flatten() {
        let name = e.file_name();
        if name != "Local Storage" && name != "Preferences" {
            let p = e.path();
            if p.is_dir() {
                let _ = std::fs::remove_dir_all(&p);
            } else {
                let _ = std::fs::remove_file(&p);
            }
        }
    }
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Default)]
struct SavedWindow {
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    max: bool,
}

fn window_file() -> std::path::PathBuf {
    data_dir().join("window.json")
}

fn save_window(w: &tauri::WebviewWindow) {
    if w.is_minimized().unwrap_or(false) || w.is_fullscreen().unwrap_or(false) {
        return;
    }
    let mut saved: SavedWindow = std::fs::read_to_string(window_file())
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    if w.is_maximized().unwrap_or(false) {
        saved.max = true;
    } else if let (Ok(p), Ok(s)) = (w.outer_position(), w.inner_size()) {
        saved = SavedWindow { x: p.x, y: p.y, w: s.width, h: s.height, max: false };
    } else {
        return;
    }
    if let Ok(t) = serde_json::to_string(&saved) {
        let _ = std::fs::write(window_file(), t);
    }
}

fn restore_window(w: &tauri::WebviewWindow) {
    let Some(saved) = std::fs::read_to_string(window_file())
        .ok()
        .and_then(|t| serde_json::from_str::<SavedWindow>(&t).ok())
    else {
        return;
    };
    if saved.w > 0 && saved.h > 0 {
        let on_screen = w
            .available_monitors()
            .unwrap_or_default()
            .iter()
            .any(|m| {
                let p = m.position();
                let s = m.size();
                saved.x + 80 > p.x && saved.x < p.x + s.width as i32 - 80 && saved.y >= p.y - 10 && saved.y < p.y + s.height as i32 - 80
            });
        let _ = w.set_size(tauri::PhysicalSize::new(saved.w, saved.h));
        if on_screen {
            let _ = w.set_position(tauri::PhysicalPosition::new(saved.x, saved.y));
        }
    }
    if saved.max {
        let _ = w.maximize();
    }
}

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

fn is_image(path: &str) -> bool {
    Path::new(path)
        .extension()
        .map(|e| IMAGE_EXTENSIONS.contains(&e.to_string_lossy().to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn image_args(args: impl IntoIterator<Item = String>) -> Vec<String> {
    args.into_iter().skip(1).filter(|a| is_image(a) && Path::new(a).is_file()).collect()
}

#[tauri::command]
fn startup_paths() -> Vec<String> {
    image_args(std::env::args())
}

#[cfg(windows)]
fn wait_for_previous_exit() {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenMutexW, SYNCHRONIZATION_SYNCHRONIZE};
    let name: Vec<u16> = "app.hrain.editor-sim".encode_utf16().chain(Some(0)).collect();
    for _ in 0..8 {
        let h = unsafe { OpenMutexW(SYNCHRONIZATION_SYNCHRONIZE, 0, name.as_ptr()) };
        if h.is_null() {
            return;
        }
        unsafe { CloseHandle(h) };
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
}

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

const AUTHOR_URL: &str = "https://hedwy.art";

#[tauri::command]
fn open_author_site() -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", AUTHOR_URL])
            .creation_flags(0x0800_0000)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(not(windows))]
    {
        std::process::Command::new("xdg-open")
            .arg(AUTHOR_URL)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn window_ready(window: tauri::WebviewWindow) {
    if !window.is_visible().unwrap_or(true) {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg(windows)]
fn ensure_shortcut() {
    use std::os::windows::process::CommandExt;
    let Ok(exe) = std::env::current_exe() else { return };
    let Some(dir) = exe.parent() else { return };
    let q = |p: &std::path::Path| p.to_string_lossy().replace('\'', "''");
    let link = dir.join("Hrain.lnk");
    let script = format!(
        "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('{link}');if($s.TargetPath -ne '{exe}'){{$s.TargetPath='{exe}';$s.WorkingDirectory='{dir}';$s.IconLocation='{exe},0';$s.Save()}}",
        link = q(&link),
        exe = q(&exe),
        dir = q(dir)
    );
    let _ = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", &script])
        .creation_flags(0x0800_0000)
        .status();
    refresh_icon(&exe);
    refresh_icon(&link);
}

#[cfg(windows)]
fn refresh_icon(path: &Path) {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::UI::Shell::{SHCNE_UPDATEITEM, SHCNF_PATHW, SHChangeNotify};
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    unsafe { SHChangeNotify(SHCNE_UPDATEITEM as i32, SHCNF_PATHW, wide.as_ptr().cast(), std::ptr::null()) };
}

#[tauri::command]
fn bridge_reply(id: u64, result: Option<serde_json::Value>, error: Option<String>) {
    bridge::reply(id, result, error);
}

#[tauri::command]
fn bridge_config() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    serde_json::to_string_pretty(&serde_json::json!({
        "mcpServers": { "hrain": { "command": exe.to_string_lossy(), "args": ["--mcp"] } }
    }))
    .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if std::env::args().any(|a| a == "--mcp") {
        mcp::run();
        return;
    }
    #[cfg(windows)]
    wait_for_previous_exit();
    let _ = std::fs::create_dir_all(data_dir());
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
            let paths = image_args(args);
            if !paths.is_empty() {
                let _ = app.emit("open-paths", paths);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            trim_webview_data();
            let cfg = app.config().app.windows.first().cloned().ok_or("no window config")?;
            let main = tauri::WebviewWindowBuilder::from_config(app.handle(), &cfg)?
                .data_directory(data_dir().join("webview"))
                .additional_browser_args(WEBVIEW_ARGS)
                .build()?;
            restore_window(&main);
            let generation = std::sync::Arc::new(std::sync::atomic::AtomicU64::new(0));
            let watched = main.clone();
            main.on_window_event(move |event| {
                if matches!(event, tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) | tauri::WindowEvent::CloseRequested { .. }) {
                    let id = generation.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
                    let generation = generation.clone();
                    let watched = watched.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_millis(400));
                        if generation.load(std::sync::atomic::Ordering::SeqCst) == id {
                            save_window(&watched);
                        }
                    });
                }
            });
            let handle = app.handle().clone();
            let _ = bridge::start(move |v| {
                let _ = handle.emit("bridge-request", v);
            });
            #[cfg(windows)]
            std::thread::spawn(ensure_shortcut);
            if let Some(w) = app.get_webview_window("main") {
                native::tune_webview(&w);
                if native::is_win11() {
                    let _ = w.set_effects(
                        tauri::window::EffectsBuilder::new()
                            .effect(tauri::window::Effect::TabbedDark)
                            .build(),
                    );
                }
                let late = w.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(2500));
                    if !late.is_visible().unwrap_or(true) {
                        let _ = late.show();
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            native::native_backdrop,
            native::system_menu,
            native::snap_flyout,
            window_ready,
            save_image,
            read_image,
            open_author_site,
            bridge_reply,
            bridge_config,
            startup_paths,
            updater::check_update,
            updater::install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running the app");
}
