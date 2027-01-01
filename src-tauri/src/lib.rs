pub mod adb;
pub mod api;
pub mod config;
pub mod env_check;
pub mod paths;
pub mod sdk;

use config::{load_config, save_config, AppConfig};
use std::sync::{Arc, RwLock};
use tauri::{Emitter, State};
use uuid::Uuid;

struct ManagedConfig(Arc<RwLock<AppConfig>>);

fn read_cfg(state: &State<ManagedConfig>) -> AppConfig {
    state.0.read().map(|g| g.clone()).unwrap_or_default()
}

#[tauri::command]
fn get_config(state: State<ManagedConfig>) -> AppConfig {
    read_cfg(&state)
}

#[tauri::command]
fn update_config(state: State<ManagedConfig>, config: AppConfig) -> Result<AppConfig, String> {
    save_config(&config)?;
    if let Ok(mut g) = state.0.write() {
        *g = config.clone();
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
fn start_avd(state: State<ManagedConfig>, name: String, ram_mb: Option<u32>, headless: Option<bool>) -> Result<String, String> {
    adb::start_avd(&read_cfg(&state), &name, ram_mb, headless.unwrap_or(false))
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
async fn download_cmdline_tools(app: tauri::AppHandle, state: State<'_, ManagedConfig>) -> Result<(), String> {
    let cfg = read_cfg(&state);
    sdk::download_cmdline_tools(&cfg, |progress| {
        let _ = app.emit("sdk-progress", progress);
    })
    .await
}

#[tauri::command]
fn install_sdk_packages(state: State<ManagedConfig>, packages: Vec<String>) -> Result<String, String> {
    sdk::install_sdk_packages(&read_cfg(&state), &packages)
}

#[tauri::command]
fn create_avd(state: State<ManagedConfig>, name: String, api_level: u32) -> Result<String, String> {
    sdk::create_avd(&read_cfg(&state), &name, api_level)
}

#[tauri::command]
fn clear_download_cache(state: State<ManagedConfig>) -> Result<String, String> {
    sdk::clear_download_cache(&read_cfg(&state))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial = Arc::new(RwLock::new(load_config()));
    let api_cfg = initial.clone();

    tauri::Builder::default()
        .manage(ManagedConfig(initial))
        .setup(move |_app| {
            tauri::async_runtime::spawn(async move {
                api::start_local_api(api_cfg).await;
            });
            Ok(())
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
            install_apk,
            launch_package,
            clear_package,
            send_key,
            tap_screen,
            input_text,
            get_screenshot,
            get_ui_xml,
            get_logs,
            download_cmdline_tools,
            install_sdk_packages,
            create_avd,
            clear_download_cache,
        ])
        .run(tauri::generate_context!())
        .expect("Ошибка запуска POS Droid");
}
