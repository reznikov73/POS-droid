use crate::config::AppConfig;
use crate::paths::{adb_bin, emulator_bin, resolve_tool, silent_command};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::{Deserialize, Serialize};
use std::process::{Command, Stdio};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub serial: String,
    pub state: String,
    pub kind: String, // "emulator" | "physical"
    pub model: Option<String>,
    pub android_version: Option<String>,
    pub avd_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub raw: String,
    pub level: String, // "E" | "W" | "I" | "D" | "V"
    pub is_crash: bool,
}

fn adb_cmd(cfg: &AppConfig) -> Command {
    let bin = resolve_tool(adb_bin(&cfg.sdk_root), "adb");
    let mut cmd = silent_command(bin);
    cmd.env("ANDROID_SDK_ROOT", &cfg.sdk_root)
        .env("ANDROID_AVD_HOME", &cfg.avd_home);
    cmd
}

fn adb_target(cfg: &AppConfig, serial: Option<&str>) -> Command {
    let mut cmd = adb_cmd(cfg);
    if let Some(s) = serial {
        if !s.trim().is_empty() {
            cmd.arg("-s").arg(s.trim());
        }
    }
    cmd
}

pub fn list_devices(cfg: &AppConfig) -> Result<Vec<DeviceInfo>, String> {
    let out = adb_cmd(cfg)
        .args(["devices", "-l"])
        .output()
        .map_err(|e| format!("Не удалось запустить adb: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let mut devices = Vec::new();
    for line in text.lines().skip(1) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let serial = match parts.next() {
            Some(s) => s.to_string(),
            None => continue,
        };
        let state = parts.next().unwrap_or("unknown").to_string();
        let model = trimmed
            .split_whitespace()
            .find_map(|p| p.strip_prefix("model:"))
            .map(|m| m.replace('_', " "));
        let kind = if serial.starts_with("emulator-") {
            "emulator".to_string()
        } else {
            "physical".to_string()
        };
        let android_version = if state == "device" {
            let v = adb_target(cfg, Some(&serial))
                .args(["shell", "getprop", "ro.build.version.release"])
                .output()
                .ok()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
                .filter(|s| !s.is_empty());
            v
        } else {
            None
        };
        let avd_name = if kind == "emulator" {
            adb_target(cfg, Some(&serial))
                .args(["emu", "avd", "name"])
                .output()
                .ok()
                .filter(|o| o.status.success())
                .and_then(|o| {
                    let s = String::from_utf8_lossy(&o.stdout);
                    s.lines()
                        .map(|l| l.trim())
                        .find(|l| !l.is_empty() && *l != "OK")
                        .map(|l| l.to_string())
                })
        } else {
            None
        };
        devices.push(DeviceInfo {
            serial,
            state,
            kind,
            model,
            android_version,
            avd_name,
        });
    }
    Ok(devices)
}

pub fn list_avds(cfg: &AppConfig) -> Result<Vec<String>, String> {
    let bin = resolve_tool(emulator_bin(&cfg.sdk_root), "emulator");
    let out = silent_command(bin)
        .env("ANDROID_SDK_ROOT", &cfg.sdk_root)
        .env("ANDROID_AVD_HOME", &cfg.avd_home)
        .arg("-list-avds")
        .output()
        .map_err(|e| format!("Не удалось запустить emulator -list-avds: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect())
}

pub fn start_avd(cfg: &AppConfig, name: &str, ram_mb: Option<u32>, headless: bool) -> Result<String, String> {
    let avd = name.trim();
    if avd.is_empty() {
        return Err("Не указано имя виртуального устройства (AVD).".into());
    }
    let bin = resolve_tool(emulator_bin(&cfg.sdk_root), "emulator");
    let ram = ram_mb.unwrap_or(cfg.default_ram_mb).clamp(1536, 8192);
    let mut cmd = silent_command(bin);
    cmd.env("ANDROID_SDK_ROOT", &cfg.sdk_root)
        .env("ANDROID_AVD_HOME", &cfg.avd_home)
        .arg("-avd")
        .arg(avd)
        .arg("-memory")
        .arg(ram.to_string())
        .arg("-no-boot-anim")
        .arg("-gpu")
        .arg("auto");
    if headless {
        cmd.arg("-no-window");
    }
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Не удалось запустить эмулятор '{avd}': {e}"))?;
    Ok(format!("Запущен эмулятор '{avd}' ({ram} МБ ОЗУ)"))
}

pub fn stop_device(cfg: &AppConfig, serial: &str) -> Result<String, String> {
    let out = adb_target(cfg, Some(serial))
        .args(["emu", "kill"])
        .output()
        .map_err(|e| format!("Не удалось остановить '{serial}': {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(format!("Команда остановки отправлена: {serial}"))
}

pub fn install_apk(cfg: &AppConfig, serial: Option<&str>, apk_path: &str) -> Result<String, String> {
    let p = apk_path.trim();
    if p.is_empty() {
        return Err("Не указан путь к APK.".into());
    }
    let out = adb_target(cfg, serial)
        .args(["install", "-r", "-t", p])
        .output()
        .map_err(|e| format!("Ошибка запуска adb install: {e}"))?;
    let msg = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out.stdout).trim(),
        String::from_utf8_lossy(&out.stderr).trim()
    )
    .trim()
    .to_string();
    if !out.status.success() || !msg.to_lowercase().contains("success") {
        return Err(if msg.is_empty() { "Установка APK завершилась с ошибкой.".into() } else { msg });
    }
    Ok(msg)
}

pub fn launch_package(cfg: &AppConfig, serial: Option<&str>, package: &str) -> Result<String, String> {
    let pkg = package.trim();
    if pkg.is_empty() {
        return Err("Не указано имя пакета (например, com.example.app).".into());
    }
    let out = adb_target(cfg, serial)
        .args(["shell", "monkey", "-p", pkg, "-c", "android.intent.category.LAUNCHER", "1"])
        .output()
        .map_err(|e| format!("Не удалось запустить '{pkg}': {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(format!("Запущено приложение {pkg}"))
}

pub fn clear_package(cfg: &AppConfig, serial: Option<&str>, package: &str) -> Result<String, String> {
    let pkg = package.trim();
    let out = adb_target(cfg, serial)
        .args(["shell", "pm", "clear", pkg])
        .output()
        .map_err(|e| format!("Не удалось очистить данные '{pkg}': {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

pub fn send_key(cfg: &AppConfig, serial: Option<&str>, key: &str) -> Result<String, String> {
    let binding = key.trim().to_lowercase();
    let code = match binding.as_str() {
        "back" => "4",
        "home" => "3",
        "recents" | "overview" => "187",
        "enter" => "66",
        "power" => "26",
        "menu" => "82",
        "vol_up" => "24",
        "vol_down" => "25",
        other => other,
    };
    let out = adb_target(cfg, serial)
        .args(["shell", "input", "keyevent", code])
        .output()
        .map_err(|e| format!("Ошибка отправки клавиши: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(format!("Отправлена клавиша {key}"))
}

pub fn tap(cfg: &AppConfig, serial: Option<&str>, x: i32, y: i32) -> Result<String, String> {
    let out = adb_target(cfg, serial)
        .args(["shell", "input", "tap", &x.to_string(), &y.to_string()])
        .output()
        .map_err(|e| format!("Ошибка tap: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(format!("Нажатие ({x}, {y})"))
}

pub fn swipe(
    cfg: &AppConfig,
    serial: Option<&str>,
    x1: i32,
    y1: i32,
    x2: i32,
    y2: i32,
    duration_ms: u32,
) -> Result<String, String> {
    let out = adb_target(cfg, serial)
        .args([
            "shell",
            "input",
            "swipe",
            &x1.to_string(),
            &y1.to_string(),
            &x2.to_string(),
            &y2.to_string(),
            &duration_ms.clamp(50, 5000).to_string(),
        ])
        .output()
        .map_err(|e| format!("Ошибка swipe: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok("Свайп выполнен".into())
}

pub fn input_text(cfg: &AppConfig, serial: Option<&str>, text: &str) -> Result<String, String> {
    // adb shell input text требует замены пробелов на %s.
    let encoded = text.replace(' ', "%s");
    let out = adb_target(cfg, serial)
        .args(["shell", "input", "text", &encoded])
        .output()
        .map_err(|e| format!("Ошибка ввода текста: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok("Текст отправлен".into())
}

pub fn screenshot_base64(cfg: &AppConfig, serial: Option<&str>) -> Result<String, String> {
    let out = adb_target(cfg, serial)
        .args(["exec-out", "screencap", "-p"])
        .output()
        .map_err(|e| format!("Не удалось снять скриншот: {e}"))?;
    if !out.status.success() || out.stdout.is_empty() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(BASE64.encode(&out.stdout))
}

pub fn dump_ui_xml(cfg: &AppConfig, serial: Option<&str>) -> Result<String, String> {
    let _ = adb_target(cfg, serial)
        .args(["shell", "uiautomator", "dump", "/sdcard/pos_droid_ui.xml"])
        .output()
        .map_err(|e| format!("Не удалось выполнить uiautomator dump: {e}"))?;
    let out = adb_target(cfg, serial)
        .args(["shell", "cat", "/sdcard/pos_droid_ui.xml"])
        .output()
        .map_err(|e| format!("Не удалось прочитать дамп интерфейса: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

pub fn read_logcat(
    cfg: &AppConfig,
    serial: Option<&str>,
    lines: usize,
    package_filter: Option<&str>,
) -> Result<Vec<LogEntry>, String> {
    let limit = lines.clamp(20, 2000);
    let out = adb_target(cfg, serial)
        .args(["logcat", "-d", "-v", "time", "-t", &limit.to_string()])
        .output()
        .map_err(|e| format!("Не удалось прочитать logcat: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    let filter = package_filter.map(|f| f.trim().to_lowercase()).filter(|f| !f.is_empty());
    let mut entries = Vec::new();
    for line in String::from_utf8_lossy(&out.stdout).lines() {
        if let Some(ref f) = filter {
            if !line.to_lowercase().contains(f) && !line.contains("FATAL EXCEPTION") {
                continue;
            }
        }
        let level = if line.contains(" E/") || line.contains(" F/") {
            "E"
        } else if line.contains(" W/") {
            "W"
        } else if line.contains(" I/") {
            "I"
        } else if line.contains(" D/") {
            "D"
        } else {
            "V"
        };
        let is_crash = line.contains("FATAL EXCEPTION")
            || line.contains("ANR in ")
            || line.contains("AndroidRuntime");
        entries.push(LogEntry {
            raw: line.to_string(),
            level: level.to_string(),
            is_crash,
        });
    }
    Ok(entries)
}
