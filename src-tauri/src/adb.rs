use crate::config::AppConfig;
use crate::paths::{adb_bin, emulator_bin, resolve_tool, scrcpy_bin, silent_command};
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
    pub abi: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiElement {
    pub index: usize,
    pub text: String,
    pub desc: String,
    pub resource_id: String,
    pub class_name: String,
    pub clickable: bool,
    pub scrollable: bool,
    pub editable: bool,
    pub enabled: bool,
    pub bounds: [i32; 4],
    pub center: [i32; 2],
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

/// Парсит вывод `adb devices` в пары (serial, state).
pub fn parse_adb_devices_list(output: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for line in output.lines().skip(1) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        if let Some(serial) = parts.next() {
            let state = parts.next().unwrap_or("unknown").to_string();
            out.push((serial.to_string(), state));
        }
    }
    out
}

/// Проверяет `serial` для одноустройственных команд adb.
/// Если `serial` не задан и подключено >1 устройства, возвращает понятную ошибку со списком serial.
fn resolve_device_serial(cfg: &AppConfig, serial: Option<&str>) -> Result<Option<String>, String> {
    if let Some(s) = serial.map(|v| v.trim()).filter(|v| !v.is_empty()) {
        return Ok(Some(s.to_string()));
    }
    let out = adb_cmd(cfg)
        .args(["devices"])
        .output()
        .map_err(|e| format!("Не удалось запустить adb: {e}"))?;
    if !out.status.success() {
        return Ok(None);
    }
    let list = parse_adb_devices_list(&String::from_utf8_lossy(&out.stdout));
    if list.len() > 1 {
        let formatted = list
            .iter()
            .map(|(s, st)| format!("{s} ({st})"))
            .collect::<Vec<_>>()
            .join(", ");
        let example = list
            .iter()
            .find(|(_, st)| st == "device")
            .map(|(s, _)| s.as_str())
            .unwrap_or(list[0].0.as_str());
        return Err(format!(
            "Подключено несколько устройств Android ({formatted}). Укажите serial явно (например, serial: \"{example}\")."
        ));
    }
    Ok(list.into_iter().next().map(|(s, _)| s))
}

fn adb_target_checked(cfg: &AppConfig, serial: Option<&str>) -> Result<Command, String> {
    let resolved = resolve_device_serial(cfg, serial)?;
    Ok(adb_target(cfg, resolved.as_deref()))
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
        let abi = if state == "device" {
            adb_target(cfg, Some(&serial))
                .args(["shell", "getprop", "ro.product.cpu.abi"])
                .output()
                .ok()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
                .filter(|s| !s.is_empty())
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
            abi,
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

pub fn start_avd_with_options(
    cfg: &AppConfig,
    name: &str,
    ram_mb: Option<u32>,
    headless: bool,
    cold_boot: bool,
    wipe_data: bool,
) -> Result<String, String> {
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
    if cold_boot || wipe_data {
        cmd.arg("-no-snapshot-load");
    }
    if wipe_data {
        cmd.arg("-wipe-data");
    }
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Не удалось запустить эмулятор '{avd}': {e}"))?;
    let mut mode = Vec::new();
    if wipe_data {
        mode.push("сброс данных");
    } else if cold_boot {
        mode.push("cold boot");
    }
    if headless {
        mode.push("без окна");
    }
    let suffix = if mode.is_empty() {
        String::new()
    } else {
        format!(", {}", mode.join(", "))
    };
    Ok(format!("Запущен эмулятор '{avd}' ({ram} МБ ОЗУ{suffix})"))
}

pub fn start_avd(cfg: &AppConfig, name: &str, ram_mb: Option<u32>, headless: bool) -> Result<String, String> {
    start_avd_with_options(cfg, name, ram_mb, headless, false, false)
}

/// Открывает окно `scrcpy` для зеркалирования и управления реальным телефоном.
pub fn launch_scrcpy(cfg: &AppConfig, serial: Option<&str>) -> Result<String, String> {
    let sdk_bin = scrcpy_bin(&cfg.sdk_root);
    if !sdk_bin.exists() && crate::scrcpy::find_scrcpy_in_path().is_none() {
        return Err(
            "scrcpy не установлен. Откройте раздел «Компоненты SDK» и нажмите «Установить scrcpy» — файлы скачаются с GitHub автоматически.".into(),
        );
    }
    let bin = resolve_tool(sdk_bin, "scrcpy");
    let mut cmd = silent_command(bin);
    cmd.env("ANDROID_SDK_ROOT", &cfg.sdk_root);
    let label = if let Some(s) = serial.filter(|s| !s.trim().is_empty()) {
        cmd.args(["-s", s, "--window-title", &format!("POS Droid — {s}")]);
        s.to_string()
    } else {
        cmd.args(["--window-title", "POS Droid — Android"]);
        "устройство".to_string()
    };
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| {
            format!("Не удалось запустить scrcpy ({e}). Убедитесь, что scrcpy установлен в SDK или доступен в PATH, либо установите его: «Компоненты SDK» → «Установить scrcpy».")
        })?;
    Ok(format!("Запущено зеркалирование scrcpy для {label}."))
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

fn validate_apk_file(apk_path: &str) -> Result<(), String> {
    use std::io::Read;
    let path = std::path::Path::new(apk_path);
    if !path.is_file() {
        return Err(format!("APK-файл не найден: {apk_path}"));
    }
    let is_apk_ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("apk"))
        .unwrap_or(false);
    let mut header = [0u8; 2];
    if let Ok(mut f) = std::fs::File::open(path) {
        if f.read_exact(&mut header).is_ok() && &header == b"MZ" {
            return Err(format!(
                "Файл '{apk_path}' — это Windows-программа (PE/MZ), а не Android APK. На Android можно ставить только собранный .apk."
            ));
        }
    }
    if !is_apk_ext {
        return Err(format!(
            "Ожидался файл с расширением .apk, получено: {apk_path}"
        ));
    }
    if &header != b"PK" {
        return Err(format!(
            "Файл '{apk_path}' не похож на валидный APK (ожидалась ZIP-сигнатура PK)."
        ));
    }
    Ok(())
}

pub fn install_apk(cfg: &AppConfig, serial: Option<&str>, apk_path: &str) -> Result<String, String> {
    let p = apk_path.trim();
    if p.is_empty() {
        return Err("Не указан путь к APK.".into());
    }
    validate_apk_file(p)?;
    let out = adb_target_checked(cfg, serial)?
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
    let out = adb_target_checked(cfg, serial)?
        .args(["shell", "monkey", "-p", pkg, "-c", "android.intent.category.LAUNCHER", "1"])
        .output()
        .map_err(|e| format!("Не удалось запустить '{pkg}': {e}"))?;
    if !out.status.success() {
        let msg = format!(
            "{}\n{}",
            String::from_utf8_lossy(&out.stdout).trim(),
            String::from_utf8_lossy(&out.stderr).trim()
        )
        .trim()
        .to_string();
        return Err(if msg.is_empty() {
            format!("Не удалось запустить '{pkg}' (код {:?}).", out.status.code())
        } else {
            msg
        });
    }
    Ok(format!("Запущено приложение {pkg}"))
}

pub fn clear_package(cfg: &AppConfig, serial: Option<&str>, package: &str) -> Result<String, String> {
    let pkg = package.trim();
    let out = adb_target_checked(cfg, serial)?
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
    let out = adb_target_checked(cfg, serial)?
        .args(["shell", "input", "keyevent", code])
        .output()
        .map_err(|e| format!("Ошибка отправки клавиши: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(format!("Отправлена клавиша {key}"))
}

pub fn tap(cfg: &AppConfig, serial: Option<&str>, x: i32, y: i32) -> Result<String, String> {
    let out = adb_target_checked(cfg, serial)?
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
    let out = adb_target_checked(cfg, serial)?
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

fn escape_adb_ascii(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 8);
    for ch in text.chars() {
        match ch {
            ' ' => out.push_str("%s"),
            '\\' | '"' | '\'' | '&' | '|' | ';' | '(' | ')' | '<' | '>' | '$' | '`' | '*' | '?' => {
                out.push('\\');
                out.push(ch);
            }
            _ => out.push(ch),
        }
    }
    out
}

pub fn input_text(cfg: &AppConfig, serial: Option<&str>, text: &str) -> Result<String, String> {
    if text.is_empty() {
        return Ok("Пустая строка — нечего отправлять.".into());
    }
    let resolved = resolve_device_serial(cfg, serial)?;
    let target = resolved.as_deref();
    if text.is_ascii() {
        let encoded = escape_adb_ascii(text);
        let out = adb_target(cfg, target)
            .args(["shell", "input", "text", &encoded])
            .output()
            .map_err(|e| format!("Ошибка ввода текста: {e}"))?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
        return Ok("Текст отправлен".into());
    }

    // Кириллица / Unicode: стандартный `adb shell input text` её теряет.
    // 1) Пробуем ADBKeyboard (если включена в системе) — самый надёжный способ.
    let ime_out = adb_target(cfg, target)
        .args(["shell", "ime", "list", "-s"])
        .output()
        .ok();
    let has_adb_kb = ime_out
        .as_ref()
        .map(|o| String::from_utf8_lossy(&o.stdout).contains("com.android.adbkeyboard"))
        .unwrap_or(false);
    if has_adb_kb {
        let b64 = BASE64.encode(text.as_bytes());
        let out = adb_target(cfg, target)
            .args(["shell", "am", "broadcast", "-a", "ADB_INPUT_B64", "--es", "msg", &b64])
            .output()
            .map_err(|e| format!("Ошибка отправки Unicode через ADBKeyboard: {e}"))?;
        if out.status.success() {
            return Ok("Текст (Unicode) отправлен через ADBKeyboard.".into());
        }
    }

    // 2) Фолбэк: попытка через буфер обмена Android + KEYCODE_PASTE (279).
    let clip = adb_target(cfg, target)
        .args(["shell", "cmd", "clipboard", "set-text", text])
        .output();
    if let Ok(c) = clip {
        let combined = format!(
            "{}{}",
            String::from_utf8_lossy(&c.stdout),
            String::from_utf8_lossy(&c.stderr)
        );
        if c.status.success() && !combined.to_lowercase().contains("exception") && !combined.to_lowercase().contains("error") {
            let paste = adb_target(cfg, target)
                .args(["shell", "input", "keyevent", "279"])
                .output();
            if let Ok(p) = paste {
                if p.status.success() {
                    return Ok("Текст (Unicode) вставлен через буфер обмена.".into());
                }
            }
        }
    }

    Err(
        "Ввод кириллицы/Unicode на этом устройстве требует установленной клавиатуры ADBKeyboard (com.android.adbkeyboard), так как Android ограничивает запись в буфер обмена из adb shell."
            .into(),
    )
}

pub fn screenshot_base64(cfg: &AppConfig, serial: Option<&str>) -> Result<String, String> {
    let out = adb_target_checked(cfg, serial)?
        .args(["exec-out", "screencap", "-p"])
        .output()
        .map_err(|e| format!("Не удалось снять скриншот: {e}"))?;
    if !out.status.success() || out.stdout.is_empty() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(BASE64.encode(&out.stdout))
}

pub fn dump_ui_xml(cfg: &AppConfig, serial: Option<&str>) -> Result<String, String> {
    let resolved = resolve_device_serial(cfg, serial)?;
    let target = resolved.as_deref();
    let _ = adb_target(cfg, target)
        .args(["shell", "uiautomator", "dump", "/sdcard/pos_droid_ui.xml"])
        .output()
        .map_err(|e| format!("Не удалось выполнить uiautomator dump: {e}"))?;
    let out = adb_target(cfg, target)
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
    let out = adb_target_checked(cfg, serial)?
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


fn decode_xml_entities(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'&' {
            if let Some(semi) = input[i..].find(';') {
                let entity = &input[i + 1..i + semi];
                let decoded = match entity {
                    "amp" => Some('&'),
                    "lt" => Some('<'),
                    "gt" => Some('>'),
                    "quot" => Some('"'),
                    "apos" => Some('\''),
                    _ if entity.starts_with("#x") || entity.starts_with("#X") => {
                        u32::from_str_radix(&entity[2..], 16).ok().and_then(char::from_u32)
                    }
                    _ if entity.starts_with('#') => {
                        entity[1..].parse::<u32>().ok().and_then(char::from_u32)
                    }
                    _ => None,
                };
                if let Some(ch) = decoded {
                    out.push(ch);
                    i += semi + 1;
                    continue;
                }
            }
        }
        let ch = input[i..].chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }
    out
}

fn xml_attr(tag: &str, name: &str) -> String {
    let needle = format!(r#"{name}=""#);
    if let Some(pos) = tag.find(&needle) {
        let rest = &tag[pos + needle.len()..];
        if let Some(end) = rest.find('"') {
            return decode_xml_entities(&rest[..end]);
        }
    }
    String::new()
}

fn parse_bounds(raw: &str) -> Option<[i32; 4]> {
    let trimmed = raw.trim();
    let rest = trimmed.strip_prefix('[')?;
    let (first, second_part) = rest.split_once("][")?;
    let second = second_part.strip_suffix(']')?;
    let (x1s, y1s) = first.split_once(',')?;
    let (x2s, y2s) = second.split_once(',')?;
    Some([
        x1s.parse::<i32>().ok()?,
        y1s.parse::<i32>().ok()?,
        x2s.parse::<i32>().ok()?,
        y2s.parse::<i32>().ok()?,
    ])
}

/// Разбирает XML из `uiautomator dump` в компактный список видимых/интерактивных элементов.
pub fn parse_ui_xml_compact(xml: &str) -> Vec<UiElement> {
    let mut elements = Vec::new();
    let mut pos = 0;
    while let Some(start) = xml[pos..].find("<node ") {
        let abs_start = pos + start;
        let Some(rel_end) = xml[abs_start..].find('>') else {
            break;
        };
        let tag = &xml[abs_start..abs_start + rel_end + 1];
        pos = abs_start + rel_end + 1;

        let bounds = match parse_bounds(&xml_attr(tag, "bounds")) {
            Some(b) if b[2] > b[0] && b[3] > b[1] => b,
            _ => continue,
        };
        let text = xml_attr(tag, "text").trim().to_string();
        let desc = xml_attr(tag, "content-desc").trim().to_string();
        let resource_id = xml_attr(tag, "resource-id").trim().to_string();
        let full_class = xml_attr(tag, "class");
        let class_name = full_class
            .rsplit('.')
            .next()
            .unwrap_or(&full_class)
            .to_string();
        let clickable = xml_attr(tag, "clickable") == "true";
        let scrollable = xml_attr(tag, "scrollable") == "true";
        let editable = class_name.contains("EditText")
            || (xml_attr(tag, "focusable") == "true" && class_name.contains("TextField"));
        let enabled = xml_attr(tag, "enabled") != "false";

        if text.is_empty()
            && desc.is_empty()
            && resource_id.is_empty()
            && !clickable
            && !scrollable
            && !editable
        {
            continue;
        }

        let center = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
        let index = elements.len();
        elements.push(UiElement {
            index,
            text,
            desc,
            resource_id,
            class_name,
            clickable,
            scrollable,
            editable,
            enabled,
            bounds,
            center,
        });
    }
    elements
}

pub fn dump_ui_compact(cfg: &AppConfig, serial: Option<&str>) -> Result<Vec<UiElement>, String> {
    let xml = dump_ui_xml(cfg, serial)?;
    Ok(parse_ui_xml_compact(&xml))
}

pub fn clear_logcat(cfg: &AppConfig, serial: Option<&str>) -> Result<String, String> {
    let out = adb_target_checked(cfg, serial)?
        .args(["logcat", "-c"])
        .output()
        .map_err(|e| format!("Не удалось очистить logcat: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok("Буфер logcat очищен.".into())
}

pub fn tap_by_text(
    cfg: &AppConfig,
    serial: Option<&str>,
    text: Option<&str>,
    resource_id: Option<&str>,
    match_index: Option<usize>,
) -> Result<serde_json::Value, String> {
    let needle_text = text.map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty());
    let needle_id = resource_id
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());
    if needle_text.is_none() && needle_id.is_none() {
        return Err("Укажите text или resource_id для поиска элемента.".into());
    }

    let resolved = resolve_device_serial(cfg, serial)?;
    let target = resolved.as_deref();
    let elements = dump_ui_compact(cfg, target)?;
    let matches: Vec<&UiElement> = elements
        .iter()
        .filter(|el| {
            let text_ok = match &needle_text {
                Some(q) => el.text.to_lowercase().contains(q) || el.desc.to_lowercase().contains(q),
                None => true,
            };
            let id_ok = match &needle_id {
                Some(q) => el.resource_id.to_lowercase().contains(q),
                None => true,
            };
            text_ok && id_ok
        })
        .collect();

    if matches.is_empty() {
        return Err(format!(
            "Элемент не найден (text={:?}, resource_id={:?}). Всего видимых элементов: {}.",
            text.unwrap_or(""),
            resource_id.unwrap_or(""),
            elements.len()
        ));
    }

    let idx = match_index.unwrap_or(0).min(matches.len() - 1);
    let el = matches[idx];
    let msg = tap(cfg, target, el.center[0], el.center[1])?;
    Ok(serde_json::json!({
        "message": msg,
        "element": el,
        "matches": matches.len(),
    }))
}

pub fn tap_by_index(
    cfg: &AppConfig,
    serial: Option<&str>,
    index: usize,
) -> Result<serde_json::Value, String> {
    let resolved = resolve_device_serial(cfg, serial)?;
    let target = resolved.as_deref();
    let elements = dump_ui_compact(cfg, target)?;
    let Some(el) = elements.get(index) else {
        return Err(format!(
            "Элемент с индексом [{index}] не найден. Всего видимых элементов: {}.",
            elements.len()
        ));
    };
    let msg = tap(cfg, target, el.center[0], el.center[1])?;
    Ok(serde_json::json!({
        "message": msg,
        "element": el,
        "total": elements.len(),
    }))
}

#[cfg(test)]
mod tests {
    use super::{parse_adb_devices_list, parse_ui_xml_compact};

    #[test]
    fn compact_ui_skips_empty_layouts_and_decodes_entities() {
        let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<hierarchy rotation="0">
  <node text="" resource-id="" class="android.widget.FrameLayout" content-desc="" clickable="false" enabled="true" focusable="false" scrollable="false" bounds="[0,0][1080,2400]">
    <node text="Войти &amp; Продолжить" resource-id="ru.app:id/btn_login" class="android.widget.Button" content-desc="Кнопка входа" clickable="true" enabled="true" focusable="true" scrollable="false" bounds="[100,200][500,320]"/>
    <node text="" resource-id="" class="android.widget.EditText" content-desc="Поле имени" clickable="true" enabled="true" focusable="true" scrollable="false" bounds="[100,400][900,500]"/>
  </node>
</hierarchy>"#;
        let els = parse_ui_xml_compact(xml);
        assert_eq!(els.len(), 2);
        assert_eq!(els[0].text, "Войти & Продолжить");
        assert_eq!(els[0].class_name, "Button");
        assert_eq!(els[0].center, [300, 260]);
        assert!(els[0].clickable);
        assert!(els[1].editable);
        assert_eq!(els[1].desc, "Поле имени");
    }

    #[test]
    fn parses_multiple_adb_devices() {
        let out = "List of devices attached\nemulator-5554\tdevice\nRF8M123\tunauthorized\n\n";
        let list = parse_adb_devices_list(out);
        assert_eq!(list.len(), 2);
        assert_eq!(list[0], ("emulator-5554".into(), "device".into()));
        assert_eq!(list[1], ("RF8M123".into(), "unauthorized".into()));
    }
}
