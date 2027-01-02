use crate::adb;
use crate::config::AppConfig;
use crate::env_check::inspect_environment;
use crate::scrcpy;
use axum::{
    extract::{Query, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::net::SocketAddr;
use std::sync::{Arc, RwLock};
use subtle::ConstantTimeEq;

#[derive(Clone)]
pub struct ApiState {
    pub config: Arc<RwLock<AppConfig>>,
}

fn check_auth(headers: &HeaderMap, expected: &str) -> Result<(), (StatusCode, Json<Value>)> {
    let header = headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let token = header.strip_prefix("Bearer ").unwrap_or("");
    let ok = token.len() == expected.len()
        && bool::from(token.as_bytes().ct_eq(expected.as_bytes()));
    if !ok {
        return Err((
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "Неверный или отсутствующий Bearer-токен POS Droid." })),
        ));
    }
    Ok(())
}

fn current_cfg(state: &ApiState) -> AppConfig {
    state.config.read().map(|g| g.clone()).unwrap_or_default()
}

fn ok_json<T: Serialize>(data: T) -> (StatusCode, Json<Value>) {
    (StatusCode::OK, Json(json!({ "ok": true, "data": data })))
}

fn err_json(msg: String) -> (StatusCode, Json<Value>) {
    (StatusCode::BAD_REQUEST, Json(json!({ "ok": false, "error": msg })))
}

async fn status(State(state): State<ApiState>, headers: HeaderMap) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    let env = inspect_environment(&cfg);
    let devices = adb::list_devices(&cfg).unwrap_or_default();
    let avds = adb::list_avds(&cfg).unwrap_or_default();
    ok_json(json!({
        "service": "pos-droid",
        "version": env!("CARGO_PKG_VERSION"),
        "environment": env,
        "devices": devices,
        "avds": avds,
    }))
}

async fn devices(State(state): State<ApiState>, headers: HeaderMap) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::list_devices(&cfg) {
        Ok(list) => ok_json(list),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct StartBody {
    avd: String,
    ram_mb: Option<u32>,
    headless: Option<bool>,
    cold_boot: Option<bool>,
    wipe_data: Option<bool>,
}

async fn avd_start(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<StartBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::start_avd_with_options(
        &cfg,
        &body.avd,
        body.ram_mb,
        body.headless.unwrap_or(false),
        body.cold_boot.unwrap_or(false),
        body.wipe_data.unwrap_or(false),
    ) {
        Ok(msg) => ok_json(msg),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct ScrcpyBody {
    serial: Option<String>,
}

async fn scrcpy_launch(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<ScrcpyBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::launch_scrcpy(&cfg, body.serial.as_deref()) {
        Ok(msg) => ok_json(msg),
        Err(e) => err_json(e),
    }
}

async fn scrcpy_install(State(state): State<ApiState>, headers: HeaderMap) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match scrcpy::download_scrcpy(&cfg, |_| {}).await {
        Ok(msg) => ok_json(msg),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct StopBody {
    serial: String,
}

async fn avd_stop(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<StopBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::stop_device(&cfg, &body.serial) {
        Ok(msg) => ok_json(msg),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct InstallBody {
    serial: Option<String>,
    apk_path: String,
}

async fn install(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<InstallBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::install_apk(&cfg, body.serial.as_deref(), &body.apk_path) {
        Ok(msg) => ok_json(msg),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct PackageBody {
    serial: Option<String>,
    package: String,
}

async fn launch(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<PackageBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::launch_package(&cfg, body.serial.as_deref(), &body.package) {
        Ok(msg) => ok_json(msg),
        Err(e) => err_json(e),
    }
}

async fn clear(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<PackageBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::clear_package(&cfg, body.serial.as_deref(), &body.package) {
        Ok(msg) => ok_json(msg),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct LogsQuery {
    serial: Option<String>,
    lines: Option<usize>,
    package: Option<String>,
}

async fn logs(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Query(q): Query<LogsQuery>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::read_logcat(&cfg, q.serial.as_deref(), q.lines.unwrap_or(200), q.package.as_deref()) {
        Ok(entries) => ok_json(entries),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct SerialQuery {
    serial: Option<String>,
}

async fn screenshot(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Query(q): Query<SerialQuery>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::screenshot_base64(&cfg, q.serial.as_deref()) {
        Ok(png_b64) => ok_json(json!({ "mime": "image/png", "base64": png_b64 })),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct UiQuery {
    serial: Option<String>,
    compact: Option<String>,
}

#[derive(Deserialize)]
struct ClearLogsBody {
    serial: Option<String>,
}

#[derive(Deserialize)]
struct TapTextBody {
    serial: Option<String>,
    text: Option<String>,
    resource_id: Option<String>,
    index: Option<usize>,
}

#[derive(Deserialize)]
struct TapIndexBody {
    serial: Option<String>,
    index: usize,
}

async fn logs_clear(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<ClearLogsBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::clear_logcat(&cfg, body.serial.as_deref()) {
        Ok(msg) => ok_json(msg),
        Err(e) => err_json(e),
    }
}

async fn ui_dump(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Query(q): Query<UiQuery>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    let want_compact = matches!(
        q.compact.as_deref().map(|s| s.trim().to_ascii_lowercase()).as_deref(),
        Some("1" | "true" | "yes")
    );
    if want_compact {
        match adb::dump_ui_compact(&cfg, q.serial.as_deref()) {
            Ok(elements) => ok_json(json!({ "count": elements.len(), "elements": elements })),
            Err(e) => err_json(e),
        }
    } else {
        match adb::dump_ui_xml(&cfg, q.serial.as_deref()) {
            Ok(xml) => ok_json(json!({ "xml": xml })),
            Err(e) => err_json(e),
        }
    }
}

async fn tap_index(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<TapIndexBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::tap_by_index(&cfg, body.serial.as_deref(), body.index) {
        Ok(res) => ok_json(res),
        Err(e) => err_json(e),
    }
}

async fn tap_text(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<TapTextBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::tap_by_text(
        &cfg,
        body.serial.as_deref(),
        body.text.as_deref(),
        body.resource_id.as_deref(),
        body.index,
    ) {
        Ok(res) => ok_json(res),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct TapBody {
    serial: Option<String>,
    x: i32,
    y: i32,
}

async fn tap(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<TapBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::tap(&cfg, body.serial.as_deref(), body.x, body.y) {
        Ok(msg) => ok_json(msg),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct SwipeBody {
    serial: Option<String>,
    x1: i32,
    y1: i32,
    x2: i32,
    y2: i32,
    duration_ms: Option<u32>,
}

async fn swipe(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<SwipeBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::swipe(
        &cfg,
        body.serial.as_deref(),
        body.x1,
        body.y1,
        body.x2,
        body.y2,
        body.duration_ms.unwrap_or(300),
    ) {
        Ok(msg) => ok_json(msg),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct TextBody {
    serial: Option<String>,
    text: String,
}

async fn input_text(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<TextBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::input_text(&cfg, body.serial.as_deref(), &body.text) {
        Ok(msg) => ok_json(msg),
        Err(e) => err_json(e),
    }
}

#[derive(Deserialize)]
struct KeyBody {
    serial: Option<String>,
    key: String,
}

async fn key_event(
    State(state): State<ApiState>,
    headers: HeaderMap,
    Json(body): Json<KeyBody>,
) -> (StatusCode, Json<Value>) {
    let cfg = current_cfg(&state);
    if let Err(e) = check_auth(&headers, &cfg.api_token) {
        return e;
    }
    match adb::send_key(&cfg, body.serial.as_deref(), &body.key) {
        Ok(msg) => ok_json(msg),
        Err(e) => err_json(e),
    }
}

pub async fn start_local_api(config: Arc<RwLock<AppConfig>>) {
    let (enabled, port) = {
        let g = config.read().unwrap();
        (g.api_enabled, g.api_port)
    };
    if !enabled {
        return;
    }
    let state = ApiState { config };
    let app = Router::new()
        .route("/api/status", get(status))
        .route("/api/devices", get(devices))
        .route("/api/avd/start", post(avd_start))
        .route("/api/avd/stop", post(avd_stop))
        .route("/api/scrcpy", post(scrcpy_launch))
        .route("/api/scrcpy/install", post(scrcpy_install))
        .route("/api/install", post(install))
        .route("/api/launch", post(launch))
        .route("/api/clear", post(clear))
        .route("/api/logs", get(logs))
        .route("/api/logs/clear", post(logs_clear))
        .route("/api/screenshot", get(screenshot))
        .route("/api/ui", get(ui_dump))
        .route("/api/tap", post(tap))
        .route("/api/tap-text", post(tap_text))
        .route("/api/tap-index", post(tap_index))
        .route("/api/swipe", post(swipe))
        .route("/api/type", post(input_text))
        .route("/api/key", post(key_event))
        .with_state(state);

    // Строго 127.0.0.1: порт доступен только на локальном ПК (для POS agent).
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    if let Ok(listener) = tokio::net::TcpListener::bind(addr).await {
        let _ = axum::serve(listener, app).await;
    }
}
