use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use uuid::Uuid;

pub const DEFAULT_API_PORT: u16 = 47210;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub sdk_root: String,
    pub avd_home: String,
    pub api_port: u16,
    pub api_token: String,
    pub api_enabled: bool,
    pub default_ram_mb: u32,
    pub default_api_level: u32,
}

impl Default for AppConfig {
    fn default() -> Self {
        let base = if cfg!(windows) {
            crate::env_check::recommended_android_base()
        } else {
            "/tmp/pos-droid-android".to_string()
        };
        let sep = if cfg!(windows) { "\\" } else { "/" };
        Self {
            sdk_root: format!("{base}{sep}Sdk"),
            avd_home: format!("{base}{sep}avd"),
            api_port: DEFAULT_API_PORT,
            api_token: Uuid::new_v4().simple().to_string(),
            api_enabled: true,
            default_ram_mb: 3072,
            default_api_level: 34,
        }
    }
}

pub fn config_path() -> PathBuf {
    let dir = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("POSDroid");
    let _ = fs::create_dir_all(&dir);
    dir.join("config.json")
}

pub fn load_config() -> AppConfig {
    let path = config_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<AppConfig>(&raw) {
            return cfg;
        }
    }
    let cfg = AppConfig::default();
    let _ = save_config(&cfg);
    cfg
}

pub fn save_config(cfg: &AppConfig) -> Result<(), String> {
    let path = config_path();
    let json = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(&path, json).map_err(|e| format!("Не удалось сохранить настройки: {e}"))
}
