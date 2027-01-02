pub mod adb;
pub mod api;
pub mod config;
pub mod env_check;
pub mod paths;
pub mod scrcpy;
pub mod sdk;
pub mod win_env;

use config::{load_config, save_config, AppConfig};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex, RwLock,
};
use std::time::Duration;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent},
    DragDropEvent, Emitter, Manager, State, WindowEvent,
};

const TRAY_ID: &str = "pos-droid-tray";
use uuid::Uuid;

struct ManagedConfig(Arc<RwLock<AppConfig>>);
struct ManagedProgress(Arc<Mutex<Option<sdk::InstallProgress>>>);
struct ManagedTray(Mutex<Option<TrayIcon>>);
struct Quitting(Arc<AtomicBool>);

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn hide_main_window(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
}

fn teardown_tray(app: &tauri::AppHandle) {
    if let Some(tray) = app.remove_tray_by_id(TRAY_ID) {
        let _ = tray.set_visible(false);
        drop(tray);
    }
    if let Some(state) = app.try_state::<ManagedTray>() {
        if let Ok(mut guard) = state.0.lock() {
            if let Some(tray) = guard.take() {
                let _ = tray.set_visible(false);
                drop(tray);
            }
        }
    }
}

fn quit_gracefully(app: &tauri::AppHandle, request_exit: bool) {
    let first_call = match app.try_state::<Quitting>() {
        Some(q) => !q.0.swap(true, Ordering::SeqCst),
        None => true,
    };
    if !first_call {
        return;
    }

    teardown_tray(app);
    hide_main_window(app);

    if request_exit {
        // Выходим асинхронно вне синхронного обработчика окна/трея, чтобы избежать deadlock WebView2.
        let handle = app.clone();
        tauri::async_runtime::spawn(async move {
            handle.exit(0);
        });
    }

    // Страховка на случай зависания WebView2 или keep-alive сокета при закрытии на Windows.
    std::thread::spawn(|| {
        std::thread::sleep(Duration::from_millis(800));
        std::process::exit(0);
    });
}

fn read_cfg(state: &State<ManagedConfig>) -> AppConfig {
    state.0.read().map(|g| g.clone()).unwrap_or_default()
}

fn set_progress(progress_state: &Arc<Mutex<Option<sdk::InstallProgress>>>, value: Option<sdk::InstallProgress>) {
    if let Ok(mut guard) = progress_state.lock() {
        *guard = value;
    }
}

#[tauri::command]
fn get_config(state: State<ManagedConfig>) -> AppConfig {
    read_cfg(&state)
}

#[tauri::command]
fn update_config(state: State<ManagedConfig>, config: AppConfig) -> Result<AppConfig, String> {
    let prev = read_cfg(&state);
    save_config(&config)?;
    if let Ok(mut g) = state.0.write() {
        *g = config.clone();
    }
    if prev.sdk_root.trim().to_lowercase() != config.sdk_root.trim().to_lowercase()
        || prev.avd_home.trim().to_lowercase() != config.avd_home.trim().to_lowercase()
    {
        let _ = win_env::sync_user_android_env(&config, Some(&prev.sdk_root));
    }
    Ok(config)
}

#[tauri::command]
fn regenerate_api_token(state: State<ManagedConfig>) -> Result<AppConfig, String> {
    let mut cfg = read_cfg(&state);
    cfg.api_token = Uuid::new_v4().simple().to_string();
    save_config(&cfg)?;
    if let Ok(mut g) = state.0.write() {
        *g = cfg.clone();
    }
    Ok(cfg)
}

#[tauri::command]
fn check_environment(state: State<ManagedConfig>) -> env_check::EnvironmentReport {
    env_check::inspect_environment(&read_cfg(&state))
}

#[tauri::command]
fn list_devices(state: State<ManagedConfig>) -> Result<Vec<adb::DeviceInfo>, String> {
    adb::list_devices(&read_cfg(&state))
}

#[tauri::command]
fn list_avds(state: State<ManagedConfig>) -> Result<Vec<String>, String> {
    adb::list_avds(&read_cfg(&state))
}

#[tauri::command]
fn start_avd(
    state: State<ManagedConfig>,
    name: String,
    ram_mb: Option<u32>,
    headless: Option<bool>,
    cold_boot: Option<bool>,
    wipe_data: Option<bool>,
) -> Result<String, String> {
    adb::start_avd_with_options(
        &read_cfg(&state),
        &name,
        ram_mb,
        headless.unwrap_or(false),
        cold_boot.unwrap_or(false),
        wipe_data.unwrap_or(false),
    )
}

#[tauri::command]
fn launch_scrcpy(state: State<ManagedConfig>, serial: Option<String>) -> Result<String, String> {
    adb::launch_scrcpy(&read_cfg(&state), serial.as_deref())
}

#[tauri::command]
fn scrcpy_status(state: State<ManagedConfig>) -> scrcpy::ScrcpyStatus {
    scrcpy::scrcpy_status(&read_cfg(&state))
}

#[tauri::command]
async fn install_scrcpy(
    app: tauri::AppHandle,
    state: State<'_, ManagedConfig>,
    progress_state: State<'_, ManagedProgress>,
) -> Result<String, String> {
    let cfg = read_cfg(&state);
    let shared = progress_state.0.clone();
    set_progress(
        &shared,
        Some(sdk::InstallProgress {
            step: "download".into(),
            percent: 2,
            message: "Подготовка к установке scrcpy…".into(),
        }),
    );
    let res = scrcpy::download_scrcpy(&cfg, |progress| {
        set_progress(&shared, Some(progress.clone()));
        let _ = app.emit("sdk-progress", progress);
    })
    .await;
    if res.is_err() {
        set_progress(&shared, None);
    }
    res
}

#[tauri::command]
fn clear_logcat(state: State<ManagedConfig>, serial: Option<String>) -> Result<String, String> {
    adb::clear_logcat(&read_cfg(&state), serial.as_deref())
}

#[tauri::command]
fn stop_device(state: State<ManagedConfig>, serial: String) -> Result<String, String> {
    adb::stop_device(&read_cfg(&state), &serial)
}

#[tauri::command]
fn install_apk(state: State<ManagedConfig>, serial: Option<String>, apk_path: String) -> Result<String, String> {
    adb::install_apk(&read_cfg(&state), serial.as_deref(), &apk_path)
}

#[tauri::command]
fn launch_package(state: State<ManagedConfig>, serial: Option<String>, package: String) -> Result<String, String> {
    adb::launch_package(&read_cfg(&state), serial.as_deref(), &package)
}

#[tauri::command]
fn clear_package(state: State<ManagedConfig>, serial: Option<String>, package: String) -> Result<String, String> {
    adb::clear_package(&read_cfg(&state), serial.as_deref(), &package)
}

#[tauri::command]
fn send_key(state: State<ManagedConfig>, serial: Option<String>, key: String) -> Result<String, String> {
    adb::send_key(&read_cfg(&state), serial.as_deref(), &key)
}

#[tauri::command]
fn tap_screen(state: State<ManagedConfig>, serial: Option<String>, x: i32, y: i32) -> Result<String, String> {
    adb::tap(&read_cfg(&state), serial.as_deref(), x, y)
}

#[tauri::command]
fn input_text(state: State<ManagedConfig>, serial: Option<String>, text: String) -> Result<String, String> {
    adb::input_text(&read_cfg(&state), serial.as_deref(), &text)
}

#[tauri::command]
fn get_screenshot(state: State<ManagedConfig>, serial: Option<String>) -> Result<String, String> {
    adb::screenshot_base64(&read_cfg(&state), serial.as_deref())
}

#[tauri::command]
fn get_ui_xml(state: State<ManagedConfig>, serial: Option<String>) -> Result<String, String> {
    adb::dump_ui_xml(&read_cfg(&state), serial.as_deref())
}

#[tauri::command]
fn get_logs(state: State<ManagedConfig>, serial: Option<String>, lines: Option<usize>, package: Option<String>) -> Result<Vec<adb::LogEntry>, String> {
    adb::read_logcat(&read_cfg(&state), serial.as_deref(), lines.unwrap_or(200), package.as_deref())
}

#[tauri::command]
fn get_sdk_progress(progress: State<ManagedProgress>) -> Option<sdk::InstallProgress> {
    progress.0.lock().ok().and_then(|g| g.clone())
}

#[tauri::command]
async fn download_cmdline_tools(
    app: tauri::AppHandle,
    state: State<'_, ManagedConfig>,
    progress_state: State<'_, ManagedProgress>,
) -> Result<(), String> {
    let cfg = read_cfg(&state);
    let shared = progress_state.0.clone();
    set_progress(
        &shared,
        Some(sdk::InstallProgress {
            step: "download".into(),
            percent: 2,
            message: "Подготовка загрузки command-line tools…".into(),
        }),
    );
    let res = sdk::download_cmdline_tools(&cfg, |progress| {
        set_progress(&shared, Some(progress.clone()));
        let _ = app.emit("sdk-progress", progress);
    })
    .await;
    if res.is_err() {
        set_progress(&shared, None);
    }
    res
}

#[tauri::command]
async fn install_sdk_packages(
    state: State<'_, ManagedConfig>,
    progress_state: State<'_, ManagedProgress>,
    packages: Vec<String>,
) -> Result<String, String> {
    let cfg = read_cfg(&state);
    let shared = progress_state.0.clone();
    set_progress(
        &shared,
        Some(sdk::InstallProgress {
            step: "packages".into(),
            percent: 35,
            message: "Установка выбранных пакетов SDK через sdkmanager (может занять несколько минут)…".into(),
        }),
    );
    // Выносим долгий процесс sdkmanager в отдельный поток, чтобы окно не зависало.
    let res = tokio::task::spawn_blocking(move || sdk::install_sdk_packages(&cfg, &packages))
        .await
        .map_err(|e| format!("Сбой фоновой задачи установки: {e}"))?;
    set_progress(
        &shared,
        if res.is_ok() {
            Some(sdk::InstallProgress {
                step: "done".into(),
                percent: 100,
                message: "Пакеты SDK установлены.".into(),
            })
        } else {
            None
        },
    );
    res
}

#[tauri::command]
async fn create_avd(state: State<'_, ManagedConfig>, name: String, api_level: u32) -> Result<String, String> {
    let cfg = read_cfg(&state);
    tokio::task::spawn_blocking(move || sdk::create_avd(&cfg, &name, api_level))
        .await
        .map_err(|e| format!("Сбой фоновой задачи создания AVD: {e}"))?
}

#[tauri::command]
async fn delete_avd(state: State<'_, ManagedConfig>, name: String) -> Result<String, String> {
    let cfg = read_cfg(&state);
    tokio::task::spawn_blocking(move || sdk::delete_avd(&cfg, &name))
        .await
        .map_err(|e| format!("Сбой фоновой задачи удаления AVD: {e}"))?
}

#[tauri::command]
fn clear_download_cache(state: State<ManagedConfig>) -> Result<String, String> {
    sdk::clear_download_cache(&read_cfg(&state))
}

#[tauri::command]
fn sync_windows_env(state: State<ManagedConfig>) -> Result<String, String> {
    let report = win_env::sync_user_android_env(&read_cfg(&state), None)?;
    Ok(report.message)
}

#[tauri::command]
fn hide_to_tray(app: tauri::AppHandle) {
    hide_main_window(&app);
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    quit_gracefully(&app, true);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial = Arc::new(RwLock::new(load_config()));
    let api_cfg = initial.clone();

    tauri::Builder::default()
        .manage(ManagedConfig(initial))
        .manage(ManagedProgress(Arc::new(Mutex::new(None))))
        .manage(Quitting(Arc::new(AtomicBool::new(false))))
        .setup(move |app| {
            // Иконка и контекстное меню в трее Windows.
            // Сохраняем TrayIcon в state, чтобы handle и меню не дропались после setup().
            let show_item = MenuItem::with_id(app, "show", "Показать POS Droid", true, None::<&str>)?;
            let hide_item = MenuItem::with_id(app, "hide", "Свернуть в трей", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&show_item, &hide_item, &quit_item])?;
            let mut tray_builder = TrayIconBuilder::with_id(TRAY_ID)
                .menu(&tray_menu)
                .tooltip("POS Droid — Android Emulator & API")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main_window(app),
                    "hide" => hide_main_window(app),
                    "quit" => quit_gracefully(app, true),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| match event {
                    TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    }
                    | TrayIconEvent::DoubleClick {
                        button: MouseButton::Left,
                        ..
                    } => {
                        show_main_window(tray.app_handle());
                    }
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let tray = tray_builder.build(app)?;
            app.manage(ManagedTray(Mutex::new(Some(tray))));

            tauri::async_runtime::spawn(async move {
                api::start_local_api(api_cfg).await;
            });
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::CloseRequested { .. } => {
                // Закрытие окна завершает программу штатно без prevent_close(),
                // чтобы WebView2 не зависал; для фонового режима есть «Свернуть в трей».
                quit_gracefully(window.app_handle(), false);
            }
            WindowEvent::DragDrop(drop_event) => {
                let Some(wv) = window.app_handle().get_webview_window(window.label()) else {
                    return;
                };
                match drop_event {
                    DragDropEvent::Enter { paths, .. } => {
                        let has_apk = paths.iter().any(|p| {
                            p.extension()
                                .and_then(|e| e.to_str())
                                .map(|e| e.eq_ignore_ascii_case("apk"))
                                .unwrap_or(false)
                        });
                        if has_apk {
                            let _ = wv.eval("window.__posDroidDrop && window.__posDroidDrop({ type: 'enter' });");
                        }
                    }
                    DragDropEvent::Leave => {
                        let _ = wv.eval("window.__posDroidDrop && window.__posDroidDrop({ type: 'leave' });");
                    }
                    DragDropEvent::Drop { paths, .. } => {
                        let apk = paths.iter().find(|p| {
                            p.extension()
                                .and_then(|e| e.to_str())
                                .map(|e| e.eq_ignore_ascii_case("apk"))
                                .unwrap_or(false)
                        });
                        if let Some(p) = apk {
                            if let Ok(path_json) = serde_json::to_string(&p.to_string_lossy().to_string()) {
                                let _ = wv.eval(&format!(
                                    "window.__posDroidDrop && window.__posDroidDrop({{ type: 'drop', path: {path_json} }});"
                                ));
                                return;
                            }
                        }
                        let _ = wv.eval("window.__posDroidDrop && window.__posDroidDrop({ type: 'leave' });");
                    }
                    _ => {}
                }
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            get_config,
            update_config,
            regenerate_api_token,
            check_environment,
            list_devices,
            list_avds,
            start_avd,
            stop_device,
            launch_scrcpy,
            scrcpy_status,
            install_scrcpy,
            clear_logcat,
            install_apk,
            launch_package,
            clear_package,
            send_key,
            tap_screen,
            input_text,
            get_screenshot,
            get_ui_xml,
            get_logs,
            get_sdk_progress,
            download_cmdline_tools,
            install_sdk_packages,
            create_avd,
            delete_avd,
            clear_download_cache,
            sync_windows_env,
            hide_to_tray,
            quit_app,
        ])
        .run(tauri::generate_context!())
        .expect("Ошибка запуска POS Droid");
}
