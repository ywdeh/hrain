use tauri::{Runtime, WebviewWindow};

#[cfg(windows)]
pub fn is_win11() -> bool {
    use windows_sys::Wdk::System::SystemServices::RtlGetVersion;
    use windows_sys::Win32::System::SystemInformation::OSVERSIONINFOW;
    let mut info: OSVERSIONINFOW = unsafe { std::mem::zeroed() };
    info.dwOSVersionInfoSize = std::mem::size_of::<OSVERSIONINFOW>() as u32;
    unsafe { RtlGetVersion(&mut info) };
    info.dwMajorVersion >= 10 && info.dwBuildNumber >= 22000
}

#[cfg(not(windows))]
pub fn is_win11() -> bool {
    false
}

#[cfg(windows)]
pub fn tune_webview<R: Runtime>(w: &WebviewWindow<R>) {
    let _ = w.with_webview(|wv| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2Settings3, ICoreWebView2Settings4, ICoreWebView2Settings5, ICoreWebView2Settings6,
        };
        use windows::core::Interface;
        let Ok(core) = wv.controller().CoreWebView2() else { return };
        let Ok(settings) = core.Settings() else { return };
        let _ = settings.SetIsStatusBarEnabled(false);
        let _ = settings.SetAreDefaultContextMenusEnabled(true);
        if let Ok(s3) = settings.cast::<ICoreWebView2Settings3>() {
            let _ = s3.SetAreBrowserAcceleratorKeysEnabled(false);
        }
        if let Ok(s4) = settings.cast::<ICoreWebView2Settings4>() {
            let _ = s4.SetIsPasswordAutosaveEnabled(false);
            let _ = s4.SetIsGeneralAutofillEnabled(false);
        }
        if let Ok(s5) = settings.cast::<ICoreWebView2Settings5>() {
            let _ = s5.SetIsPinchZoomEnabled(false);
        }
        if let Ok(s6) = settings.cast::<ICoreWebView2Settings6>() {
            let _ = s6.SetIsSwipeNavigationEnabled(false);
        }
    });
}

#[cfg(not(windows))]
pub fn tune_webview<R: Runtime>(_w: &WebviewWindow<R>) {}

#[cfg(windows)]
fn raw(w: &WebviewWindow<impl Runtime>) -> Option<windows_sys::Win32::Foundation::HWND> {
    w.hwnd().ok().map(|h| h.0 as _)
}

#[tauri::command]
pub fn native_backdrop() -> bool {
    is_win11()
}

#[tauri::command]
pub fn system_menu<R: Runtime>(window: WebviewWindow<R>, x: f64, y: f64) {
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::WindowsAndMessaging::*;
        let Some(hwnd) = raw(&window) else { return };
        let scale = window.scale_factor().unwrap_or(1.0);
        let origin = window.inner_position().map(|p| (p.x, p.y)).unwrap_or((0, 0));
        let px = origin.0 + (x * scale) as i32;
        let py = origin.1 + (y * scale) as i32;
        unsafe {
            let menu = GetSystemMenu(hwnd, 0);
            if menu.is_null() {
                return;
            }
            let maximized = IsZoomed(hwnd) != 0;
            let on = MF_BYCOMMAND | MF_ENABLED;
            let off = MF_BYCOMMAND | MF_GRAYED;
            EnableMenuItem(menu, SC_RESTORE, if maximized { on } else { off });
            EnableMenuItem(menu, SC_MOVE, if maximized { off } else { on });
            EnableMenuItem(menu, SC_SIZE, if maximized { off } else { on });
            EnableMenuItem(menu, SC_MINIMIZE, on);
            EnableMenuItem(menu, SC_MAXIMIZE, if maximized { off } else { on });
            EnableMenuItem(menu, SC_CLOSE, on);
            SetMenuDefaultItem(menu, SC_CLOSE, 0);
            let cmd = TrackPopupMenu(menu, TPM_RETURNCMD | TPM_RIGHTBUTTON, px, py, 0, hwnd, std::ptr::null());
            if cmd != 0 {
                PostMessageW(hwnd, WM_SYSCOMMAND, cmd as usize, 0);
            }
        }
    }
    #[cfg(not(windows))]
    {
        let _ = (window, x, y);
    }
}

#[tauri::command]
pub fn snap_flyout<R: Runtime>(window: WebviewWindow<R>) {
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::*;
        if !is_win11() || !window.is_focused().unwrap_or(false) {
            return;
        }
        let key = |vk: u16, up: bool| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: 0,
                    dwFlags: if up { KEYEVENTF_KEYUP } else { 0 },
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        let seq = [key(VK_LWIN, false), key(b'Z' as u16, false), key(b'Z' as u16, true), key(VK_LWIN, true)];
        unsafe { SendInput(seq.len() as u32, seq.as_ptr(), std::mem::size_of::<INPUT>() as i32) };
    }
    #[cfg(not(windows))]
    {
        let _ = window;
    }
}
