mod hid;
mod media;

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{
    AppHandle, Emitter, Manager, WindowEvent,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

/// Đóng cửa sổ = thu xuống khay (mặc định bật; frontend gửi cài đặt khi khởi động).
static CLOSE_TO_TRAY: AtomicBool = AtomicBool::new(true);
/// Người dùng chọn "Thoát" ở khay → cho phép đóng thật.
static QUITTING: AtomicBool = AtomicBool::new(false);

const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_NAME: &str = "ElevenTune";
const MINIMIZED_ARG: &str = "--minimized";

/// Lưu văn bản ra file qua hộp thoại "Save as" của Windows (xuất preset, HID log).
/// Trả đường dẫn đã lưu, hoặc None nếu người dùng huỷ.
#[tauri::command]
async fn save_text_file(default_name: String, contents: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)]
        {
            let Some(path) = rfd::FileDialog::new().set_file_name(&default_name).save_file() else {
                return Ok(None);
            };
            std::fs::write(&path, contents).map_err(|e| format!("Không ghi được file: {e}"))?;
            Ok(Some(path.to_string_lossy().to_string()))
        }
        #[cfg(not(windows))]
        {
            let _ = (default_name, contents);
            Err("Chỉ hỗ trợ Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Lỗi hộp thoại: {e}"))?
}

#[derive(serde::Serialize)]
struct Autostart {
    enabled: bool,
    /// Chạy ẩn ở khay (có `--minimized`) hay hiện cửa sổ.
    hidden: bool,
}

/// Khởi động cùng Windows: có mục trong HKCU\...\Run không, và có chạy ẩn không.
#[tauri::command]
fn autostart_get() -> Result<Autostart, String> {
    #[cfg(windows)]
    {
        use winreg::{RegKey, enums::HKEY_CURRENT_USER};
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let v = hkcu.open_subkey(RUN_KEY).ok().and_then(|k| k.get_value::<String, _>(RUN_NAME).ok());
        Ok(match v {
            Some(cmd) => Autostart { enabled: true, hidden: cmd.contains(MINIMIZED_ARG) },
            None => Autostart { enabled: false, hidden: true },
        })
    }
    #[cfg(not(windows))]
    Ok(Autostart { enabled: false, hidden: true })
}

/// Bật/tắt khởi động cùng Windows. `hidden` = chạy ẩn ở khay, ngược lại hiện cửa sổ.
#[tauri::command]
fn autostart_set(enabled: bool, hidden: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use winreg::{RegKey, enums::HKEY_CURRENT_USER};
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu.create_subkey(RUN_KEY).map_err(|e| format!("Không mở được khoá Run: {e}"))?;
        if enabled {
            let exe = std::env::current_exe().map_err(|e| format!("Không tìm thấy đường dẫn app: {e}"))?;
            let cmd = if hidden { format!("\"{}\" {}", exe.display(), MINIMIZED_ARG) } else { format!("\"{}\"", exe.display()) };
            key.set_value(RUN_NAME, &cmd).map_err(|e| format!("Không bật được khởi động cùng Windows: {e}"))?;
        } else {
            match key.delete_value(RUN_NAME) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(format!("Không tắt được khởi động cùng Windows: {e}")),
            }
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = (enabled, hidden);
        Err("Chỉ hỗ trợ Windows.".to_string())
    }
}

#[derive(serde::Deserialize)]
struct TrayPreset {
    id: String,
    name: String,
}

#[derive(serde::Deserialize)]
struct TrayLabels {
    open: String,
    quit: String,
    /** Dòng hiện khi chưa có preset / chưa kết nối. */
    empty: String,
}

/// Dựng lại menu khay: Mở · danh sách preset (dấu ✓ ở preset đang dùng) · Thoát.
/// Bấm preset → phát `eleventune://tray-preset` (id) cho frontend áp dụng, không mở cửa sổ.
#[tauri::command]
fn tray_set_menu(app: AppHandle, labels: TrayLabels, presets: Vec<TrayPreset>, active: Option<String>, enabled: bool) -> Result<(), String> {
    let e = |err: tauri::Error| err.to_string();
    let menu = Menu::new(&app).map_err(e)?;
    menu.append(&MenuItem::with_id(&app, "show", &labels.open, true, None::<&str>).map_err(e)?).map_err(e)?;
    menu.append(&PredefinedMenuItem::separator(&app).map_err(e)?).map_err(e)?;
    if presets.is_empty() || !enabled {
        menu.append(&MenuItem::with_id(&app, "empty", &labels.empty, false, None::<&str>).map_err(e)?).map_err(e)?;
    }
    for p in presets.iter().take(20) {
        let checked = active.as_deref() == Some(p.id.as_str());
        let item = CheckMenuItem::with_id(&app, format!("p:{}", p.id), &p.name, enabled, checked, None::<&str>).map_err(e)?;
        menu.append(&item).map_err(e)?;
    }
    menu.append(&PredefinedMenuItem::separator(&app).map_err(e)?).map_err(e)?;
    menu.append(&MenuItem::with_id(&app, "quit", &labels.quit, true, None::<&str>).map_err(e)?).map_err(e)?;
    if let Some(tray) = app.tray_by_id("main") {
        tray.set_menu(Some(menu)).map_err(e)?;
    }
    Ok(())
}

/// Mở trang của dự án trên GitHub bằng trình duyệt mặc định. Chỉ cho phép đúng repo của ElevenTune.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    const REPO: &str = "https://github.com/Shinchan0911/ElevenTune";
    if !(url == REPO || url.starts_with(&format!("{REPO}/"))) {
        return Err("Liên kết không được phép.".to_string());
    }
    #[cfg(windows)]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &url])
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Không mở được trình duyệt: {e}"))
    }
    #[cfg(not(windows))]
    {
        let _ = url;
        Err("Chỉ hỗ trợ Windows.".to_string())
    }
}

#[tauri::command]
fn set_close_to_tray(enabled: bool) {
    CLOSE_TO_TRAY.store(enabled, Ordering::Relaxed);
}

/// Thoát app: báo frontend trả EQ của DAC về như lúc mở app, frontend gọi `app_exit` khi xong.
/// Frontend không trả lời (treo, chưa tải) → vẫn thoát sau 4 giây.
fn request_quit(app: &AppHandle) {
    if QUITTING.swap(true, Ordering::Relaxed) {
        app.exit(0); // bấm Thoát lần 2 → thoát ngay
        return;
    }
    if app.emit("eleventune://quit", ()).is_err() {
        app.exit(0);
        return;
    }
    let h = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(4));
        h.exit(0);
    });
}

#[tauri::command]
fn app_exit(app: AppHandle) {
    QUITTING.store(true, Ordering::Relaxed);
    app.exit(0);
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Mở lần 2 (ví dụ bấm icon khi app đang ở khay) → hiện cửa sổ đang chạy, không mở thêm.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build())?;
            }
            let state = hid::HidState::new().map_err(|e| Box::<dyn std::error::Error>::from(e))?;
            app.manage(state);
            hid::spawn_hotplug(app.handle().clone());

            // Khay hệ thống.
            let show = MenuItem::with_id(app, "show", "Open ElevenTune", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("ElevenTune")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "show" => show_main(app),
                    "quit" => request_quit(app),
                    id if id.starts_with("p:") => {
                        let _ = app.emit("eleventune://tray-preset", &id[2..]);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            // Khởi động cùng Windows với --minimized → chỉ ở khay, không hiện cửa sổ.
            let minimized = std::env::args().any(|a| a == MINIMIZED_ARG);
            if !minimized {
                show_main(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if QUITTING.load(Ordering::Relaxed) {
                    return;
                }
                api.prevent_close();
                if CLOSE_TO_TRAY.load(Ordering::Relaxed) {
                    let _ = window.hide();
                } else {
                    let _ = window.hide();
                    request_quit(window.app_handle());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            hid::hid_list,
            hid::hid_open,
            hid::hid_write,
            hid::hid_close,
            save_text_file,
            autostart_get,
            autostart_set,
            set_close_to_tray,
            tray_set_menu,
            open_url,
            app_exit,
            media::media_get,
            media::media_control,
            media::media_level,
            media::media_pause_all,
            media::media_resume
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
