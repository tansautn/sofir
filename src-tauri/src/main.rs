// Prevents console window on Windows for all builds, DO NOT REMOVE!!
#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

use std::fs;
use std::sync::Mutex;
use tauri::{
    AppHandle, Manager, State, Emitter,
    menu::{MenuBuilder, MenuItemBuilder},
    tray::{TrayIconBuilder, TrayIconEvent, MouseButton, MouseButtonState},
};

// App state to track transcription status
struct AppState {
    tray_state: Mutex<String>,
}

// Learn more about Tauri commands at https://tauri.app/v1/guides/features/command
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[tauri::command]
async fn save_transcript(
    app_handle: AppHandle,
    content: String,
    filename: Option<String>,
) -> Result<String, String> {
    use tauri_plugin_dialog::{DialogExt, FilePath};

    let default_filename = filename.unwrap_or_else(|| {
        let timestamp = chrono::Local::now().format("%Y%m%d_%H%M%S");
        format!("transcript_{}.txt", timestamp)
    });
    
    let path = app_handle.dialog()
        .file()
        .set_title("Save Transcript")
        .set_file_name(&default_filename)
        .add_filter("Text Files", &["txt"])
        .add_filter("All Files", &["*"])
        .blocking_save_file();

    if let Some(FilePath::Path(path)) = path {
        fs::write(&path, content).map_err(|e| format!("Failed to save file: {}", e))?;
        Ok(path.to_string_lossy().to_string())
    } else {
        Err("Save cancelled".to_string())
    }
}

#[tauri::command]
async fn load_transcript(app_handle: AppHandle) -> Result<(String, String), String> {
    use tauri_plugin_dialog::{DialogExt, FilePath};
    
    let path = app_handle.dialog()
        .file()
        .set_title("Load Transcript")
        .add_filter("Text Files", &["txt"])
        .add_filter("All Files", &["*"])
        .blocking_pick_file();

    if let Some(FilePath::Path(path)) = path {
        let content = fs::read_to_string(&path)
            .map_err(|e| format!("Failed to read file: {}", e))?;
        let filename = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("unknown")
            .to_string();
        Ok((content, filename))
    } else {
        Err("Load cancelled".to_string())
    }
}

#[tauri::command]
fn get_app_data_dir(app_handle: tauri::AppHandle) -> Result<String, String> {
    app_handle
        .path()
        .app_data_dir()
        .map(|p| p.to_string_lossy().to_string())
        .map_err(|e| format!("Failed to get app data directory: {}", e))
}

#[tauri::command]
async fn clean_app_data(app_handle: AppHandle) -> Result<(), String> {
    let app_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to get app data directory: {}", e))?;
    
    if app_dir.exists() {
        fs::remove_dir_all(&app_dir)
            .map_err(|e| format!("Failed to remove app data directory: {}", e))?;
    }
    
    Ok(())
}

#[tauri::command]
async fn restart_app(app_handle: AppHandle) -> Result<(), String> {
    app_handle.restart();
    #[allow(unreachable_code)]
    Ok(())
}

#[tauri::command]
fn open_external(app_handle: AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    
    app_handle.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("Failed to open URL: {}", e))
}

#[tauri::command]
fn show_notification(app_handle: AppHandle, title: String, body: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    
    app_handle
        .notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| format!("Failed to show notification: {}", e))
}

#[tauri::command]
fn save_settings(app_handle: tauri::AppHandle, settings: String) -> Result<String, String> {
    let app_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to get app data directory: {}", e))?;
    
    fs::create_dir_all(&app_dir).map_err(|e| format!("Failed to create directory: {}", e))?;
    let settings_path = app_dir.join("settings.json");
    fs::write(&settings_path, settings).map_err(|e| format!("Failed to save settings: {}", e))?;
    Ok(settings_path.to_string_lossy().to_string())
}

#[tauri::command]
fn load_settings(app_handle: tauri::AppHandle) -> Result<String, String> {
    let app_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to get app data directory: {}", e))?;
    
    let settings_path = app_dir.join("settings.json");
    if !settings_path.exists() {
        return Ok(String::from("{}"));
    }
    fs::read_to_string(&settings_path).map_err(|e| format!("Failed to load settings: {}", e))
}

#[tauri::command]
async fn toggle_main_window(app_handle: AppHandle) -> Result<(), String> {
    let window = app_handle
        .get_webview_window("main")
        .ok_or("Main window not found")?;
    
    if window.is_visible().map_err(|e| e.to_string())? {
        window.hide().map_err(|e| e.to_string())?;
    } else {
        window.show().map_err(|e| e.to_string())?;
        window.set_focus().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn set_mini_mode(app_handle: AppHandle, enabled: bool) -> Result<(), String> {
    let window = app_handle
        .get_webview_window("main")
        .ok_or("Main window not found")?;
    
    if enabled {
        // Enter mini-mode: borderless, skip taskbar, always on top
        window.set_decorations(false).map_err(|e| e.to_string())?;
        window.set_skip_taskbar(true).map_err(|e| e.to_string())?;
        window.set_always_on_top(true).map_err(|e| e.to_string())?;
        
        // Resize to compact floating size (450x400 - increased height)
        window.set_size(tauri::Size::Physical(tauri::PhysicalSize {
            width: 450,
            height: 400,
        })).map_err(|e| e.to_string())?;
        
        // Position at bottom-left of screen
        // Get primary monitor to calculate position
        if let Some(monitor) = window.primary_monitor().map_err(|e| e.to_string())? {
            let monitor_size = monitor.size();
            let x = 16; // 16px from left
            let y = monitor_size.height as i32 - 400 - 16; // 16px from bottom (updated for new height)
            
            window.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
                x,
                y,
            })).map_err(|e| e.to_string())?;
        }
    } else {
        // Exit mini-mode: restore decorations, show in taskbar
        window.set_decorations(true).map_err(|e| e.to_string())?;
        window.set_skip_taskbar(false).map_err(|e| e.to_string())?;
        window.set_always_on_top(false).map_err(|e| e.to_string())?;
        
        // Restore to normal size
        window.set_size(tauri::Size::Physical(tauri::PhysicalSize {
            width: 1280,
            height: 800,
        })).map_err(|e| e.to_string())?;
        
        // Center window
        window.center().map_err(|e| e.to_string())?;
    }
    
    Ok(())
}

#[tauri::command]
async fn set_window_opacity(app_handle: AppHandle, opacity: f64) -> Result<(), String> {
    let window = app_handle
        .get_webview_window("main")
        .ok_or("Main window not found")?;
    
    // Clamp opacity between 0.0 and 1.0
    let clamped_opacity = opacity.max(0.0).min(1.0);
    
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{
            SetWindowLongPtrA, GetWindowLongPtrA, SetLayeredWindowAttributes,
            GWL_EXSTYLE, WS_EX_LAYERED, LWA_ALPHA,
        };
        
        let hwnd_value = window.hwnd().map_err(|e| e.to_string())?;
        let hwnd = HWND(hwnd_value.0 as *mut std::ffi::c_void);
        
        unsafe {
            // Get current extended window style
            let ex_style = GetWindowLongPtrA(hwnd, GWL_EXSTYLE);
            
            // Add WS_EX_LAYERED style if not present
            SetWindowLongPtrA(hwnd, GWL_EXSTYLE, ex_style | WS_EX_LAYERED.0 as isize);
            
            // Set the opacity (0-255)
            let alpha = (clamped_opacity * 255.0) as u8;
            SetLayeredWindowAttributes(hwnd, windows::Win32::Foundation::COLORREF(0), alpha, LWA_ALPHA)
                .map_err(|e| format!("Failed to set window opacity: {}", e))?;
        }
    }
    
    #[cfg(target_os = "macos")]
    {
        // macOS uses NSWindow alpha value
        // Note: This requires additional setup in Tauri
        // For now, we'll return an error or silently fail
        return Err("Window opacity not yet implemented for macOS".to_string());
    }
    
    #[cfg(target_os = "linux")]
    {
        // Linux window opacity is more complex and depends on the window manager
        return Err("Window opacity not yet implemented for Linux".to_string());
    }
    
    Ok(())
}

#[tauri::command]
async fn move_floating_window(app_handle: AppHandle, delta_x: i32, delta_y: i32) -> Result<(), String> {
    let window = app_handle
        .get_webview_window("main")
        .ok_or("Main window not found")?;
    
    let current_pos = window.outer_position().map_err(|e| e.to_string())?;
    let new_x = current_pos.x + delta_x;
    let new_y = current_pos.y + delta_y;
    
    window.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
        x: new_x,
        y: new_y,
    })).map_err(|e| e.to_string())?;
    
    Ok(())
}

#[tauri::command]
async fn update_tray_state(app_handle: AppHandle, state: String) -> Result<(), String> {
    let app_state: State<AppState> = app_handle.state();
    let mut tray_state = app_state.tray_state.lock().unwrap();
    *tray_state = state.clone();
    
    // Update tray tooltip
    if let Some(tray) = app_handle.tray_by_id("main-tray") {
        let tooltip = match state.as_str() {
            "transcripting" => "SOFIR - Recording...",
            "error" => "SOFIR - Error",
            _ => "SOFIR - Idle",
        };
        tray.set_tooltip(Some(tooltip)).map_err(|e| e.to_string())?;
    }
    
    Ok(())
}

#[tauri::command]
async fn register_hotkey(
    app_handle: AppHandle,
    hotkey_id: String,
    hotkey: String,
) -> Result<(), String> {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};
    
    let shortcut: Shortcut = hotkey.parse().map_err(|e| format!("Invalid hotkey: {:?}", e))?;
    
    // Unregister if already exists
    if app_handle.global_shortcut().is_registered(shortcut.clone()) {
        let _ = app_handle.global_shortcut().unregister(shortcut.clone());
    }
    
    // Register new hotkey
    let app_handle_clone = app_handle.clone();
    let hotkey_id_clone = hotkey_id.clone();
    app_handle.global_shortcut()
        .on_shortcut(shortcut, move |_app, _shortcut, _event| {
            let _ = app_handle_clone.emit("hotkey-pressed", hotkey_id_clone.clone());
        })
        .map_err(|e| format!("Failed to register hotkey: {}", e))?;
    
    Ok(())
}

#[tauri::command]
async fn unregister_hotkey(app_handle: AppHandle, hotkey: String) -> Result<(), String> {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};
    
    let shortcut: Shortcut = hotkey.parse().map_err(|e| format!("Invalid hotkey: {:?}", e))?;
    
    if app_handle.global_shortcut().is_registered(shortcut.clone()) {
        app_handle.global_shortcut()
            .unregister(shortcut)
            .map_err(|e| format!("Failed to unregister hotkey: {}", e))?;
    }
    
    Ok(())
}

fn main() {
    run();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(AppState {
            tray_state: Mutex::new(String::from("idle")),
        })
        .setup(|app| {
            // Create app data directory if it doesn't exist
            if let Ok(app_dir) = app.path().app_data_dir() {
                let _ = fs::create_dir_all(&app_dir);
            }

            // Check settings for start minimized and mini-mode
            let should_start_minimized = if let Ok(app_dir) = app.path().app_data_dir() {
                let settings_path = app_dir.join("settings.json");
                if settings_path.exists() {
                    if let Ok(settings_str) = fs::read_to_string(&settings_path) {
                        if let Ok(settings) = serde_json::from_str::<serde_json::Value>(&settings_str) {
                            let start_minimized = settings.get("startMinimized")
                                .and_then(|v| v.as_bool())
                                .unwrap_or(false);
                            let mini_mode = settings.get("miniMode")
                                .and_then(|v| v.as_bool())
                                .unwrap_or(false);
                            (start_minimized, mini_mode)
                        } else {
                            (false, false)
                        }
                    } else {
                        (false, false)
                    }
                } else {
                    (false, false)
                }
            } else {
                (false, false)
            };

            // Apply initial window state based on settings
            if let Some(window) = app.get_webview_window("main") {
                let (start_minimized, mini_mode) = should_start_minimized;
                
                if mini_mode {
                    // Configure for mini-mode
                    let _ = window.set_decorations(false);
                    let _ = window.set_skip_taskbar(true);
                    let _ = window.set_always_on_top(true);
                    let _ = window.set_size(tauri::Size::Physical(tauri::PhysicalSize {
                        width: 450,
                        height: 400,
                    }));
                    
                    // Position at bottom-left of screen
                    if let Ok(Some(monitor)) = window.primary_monitor() {
                        let monitor_size = monitor.size();
                        let x = 16;
                        let y = monitor_size.height as i32 - 400 - 16;
                        let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition { x, y }));
                    }
                }
                
                if start_minimized {
                    let _ = window.hide();
                }
            }

            // Create tray menu
            let show_main = MenuItemBuilder::with_id("show_main", "Show Main Window").build(app)?;
            let settings = MenuItemBuilder::with_id("settings", "Settings").build(app)?;
            let quit = MenuItemBuilder::with_id("quit", "Quit").build(app)?;
            
            let menu = MenuBuilder::new(app)
                .item(&show_main)
                .separator()
                .item(&settings)
                .separator()
                .item(&quit)
                .build()?;

            // Create tray icon
            let _tray = TrayIconBuilder::with_id("main-tray")
                .menu(&menu)
                .tooltip("SOFIR - Idle")
                .icon(app.default_window_icon().unwrap().clone())
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show_main" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    "settings" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                        let _ = app.emit("show-settings", ());
                    }
                    "quit" => {
                        std::process::exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            if window.is_visible().unwrap_or(false) {
                                let _ = window.hide();
                            } else {
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            greet,
            save_transcript,
            load_transcript,
            get_app_data_dir,
            open_external,
            show_notification,
            save_settings,
            load_settings,
            toggle_main_window,
            set_mini_mode,
            set_window_opacity,
            move_floating_window,
            update_tray_state,
            register_hotkey,
            unregister_hotkey,
            clean_app_data,
            restart_app,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
