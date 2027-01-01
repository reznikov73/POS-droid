use crate::config::AppConfig;
use crate::paths::{adb_bin, avdmanager_bin, emulator_bin, scrcpy_bin, sdkmanager_bin, silent_command, validate_android_path, PathValidation};
use serde::Serialize;
use serde_json::Value;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolStatus {
    pub name: String,
    pub installed: bool,
    pub path: String,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
    pub letter: String,
    pub root: String,
    pub label: String,
    pub free_gb: f64,
    pub total_gb: Option<f64>,
    pub is_system: bool,
    pub recommended: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvironmentReport {
    pub platform: String,
    pub sdk_path_check: PathValidation,
    pub avd_path_check: PathValidation,
    pub virtualization_ok: Option<bool>,
    pub virtualization_note: String,
    pub disk_free_gb: Option<f64>,
    pub drives: Vec<DriveInfo>,
    pub recommended_root: String,
    pub tools: Vec<ToolStatus>,
    pub installed_images: Vec<String>,
    // Поля совместимости и готовности к сборке для POS agent.
    pub sdk_root: String,
    pub avd_home: String,
    pub whpx_enabled: bool,
    pub has_adb: bool,
    pub has_emulator: bool,
    pub platforms: Vec<String>,
    pub build_tools: Vec<String>,
    pub gradle_path: Option<String>,
    pub blockers: Vec<String>,
}

const MIN_NON_SYSTEM_FREE_GB: f64 = 5.0;

fn round1(gb: f64) -> f64 {
    (gb * 10.0).round() / 10.0
}

/// Разбирает JSON из PowerShell и помечает рекомендуемый диск:
/// не-системный (не C:) с наибольшим свободным местом (>= 5 ГБ).
pub fn parse_and_select_drives(raw: &str, sys_drive: &str) -> Vec<DriveInfo> {
    let trimmed = raw.trim().trim_start_matches('\u{feff}');
    if trimmed.is_empty() {
        return Vec::new();
    }
    let parsed: Value = match serde_json::from_str(trimmed) {
        Ok(v) => v,
        Err(_) => return Vec::new(),
    };
    let items: Vec<Value> = match parsed {
        Value::Array(arr) => arr,
        obj @ Value::Object(_) => vec![obj],
        _ => Vec::new(),
    };

    let sys_norm = sys_drive.trim_end_matches('\\').to_uppercase();

    let mut drives: Vec<DriveInfo> = items
        .into_iter()
        .filter_map(|item| {
            let dev = item.get("DeviceID")?.as_str()?.trim().to_uppercase();
            if dev.len() != 2 || !dev.ends_with(':') {
                return None;
            }
            let free_bytes = item.get("FreeSpace").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let total_bytes = item.get("Size").and_then(|v| v.as_f64());
            let label = item
                .get("VolumeName")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let is_system = dev == sys_norm;
            Some(DriveInfo {
                root: format!("{dev}\\"),
                letter: dev.chars().next()?.to_string(),
                label,
                free_gb: round1(free_bytes / 1_073_741_824.0),
                total_gb: total_bytes.map(|b| round1(b / 1_073_741_824.0)),
                is_system,
                recommended: false,
            })
        })
        .collect();

    let best_non_system_idx = drives
        .iter()
        .enumerate()
        .filter(|(_, d)| !d.is_system && d.free_gb >= MIN_NON_SYSTEM_FREE_GB)
        .max_by(|(_, a), (_, b)| a.free_gb.total_cmp(&b.free_gb))
        .map(|(idx, _)| idx);

    let fallback_idx = drives
        .iter()
        .enumerate()
        .max_by(|(_, a), (_, b)| a.free_gb.total_cmp(&b.free_gb))
        .map(|(idx, _)| idx);

    if let Some(idx) = best_non_system_idx.or(fallback_idx) {
        drives[idx].recommended = true;
    }

    drives.sort_by(|a, b| {
        b.recommended
            .cmp(&a.recommended)
            .then_with(|| a.is_system.cmp(&b.is_system))
            .then_with(|| b.free_gb.total_cmp(&a.free_gb))
    });
    drives
}

/// Возвращает список локальных дисков Windows с объёмом свободного места.
/// По умолчанию рекомендуется не-системный диск (не C:) с наибольшим свободным местом.
pub fn list_windows_drives() -> Vec<DriveInfo> {
    if !cfg!(windows) {
        return Vec::new();
    }
    // Явно переключаем вывод PowerShell на UTF-8, иначе русские метки томов
    // в CP866/CP1251 превращаются в знаки вопроса ().
    let ps = silent_command("powershell")
        .args([
            "-NoProfile",
            "-Command",
            "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Select-Object DeviceID,VolumeName,FreeSpace,Size | ConvertTo-Json -Compress",
        ])
        .output();

    let Ok(out) = ps else {
        return Vec::new();
    };
    let raw = String::from_utf8_lossy(&out.stdout);
    let sys_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
    parse_and_select_drives(&raw, &sys_drive)
}

/// Подбирает папку по умолчанию (`D:\Android`, `E:\Android` и т.д.) на самом
/// свободном не-системном диске Windows, чтобы не переполнять диск C:.
pub fn recommended_android_base() -> String {
    let drives = list_windows_drives();
    if let Some(best) = drives.iter().find(|d| d.recommended).or_else(|| drives.first()) {
        return format!("{}:\\Android", best.letter);
    }
    "D:\\Android".to_string()
}

fn check_version(bin: &Path, args: &[&str]) -> Option<String> {
    if !bin.exists() {
        return None;
    }
    let out = silent_command(bin).args(args).output().ok()?;
    let txt = String::from_utf8_lossy(&out.stdout).trim().to_string();
    txt.lines().next().map(|l| l.trim().to_string())
}

fn detect_windows_virtualization() -> (Option<bool>, String) {
    if !cfg!(windows) {
        return (None, "Проверка WHPX/Hyper-V выполняется только на Windows.".into());
    }
    let ps = silent_command("powershell")
        .args([
            "-NoProfile",
            "-Command",
            "(Get-CimInstance -ClassName Win32_ComputerSystem).HypervisorPresent",
        ])
        .output();
    if let Ok(out) = ps {
        let s = String::from_utf8_lossy(&out.stdout).trim().to_lowercase();
        if s == "true" {
            return (Some(true), "Аппаратная виртуализация (Hyper-V / WHPX) активна.".into());
        }
        if s == "false" {
            return (
                Some(false),
                "WHPX / Hyper-V выключен. Включите «Платформа низкоуровневой оболочки Windows» в компонентах Windows и VT-x/AMD-V в BIOS.".into(),
            );
        }
    }
    (None, "Не удалось автоматически проверить WHPX. Убедитесь, что виртуализация включена в BIOS.".into())
}

fn list_installed_system_images(sdk_root: &str) -> Vec<String> {
    let base = Path::new(sdk_root).join("system-images");
    let mut found = Vec::new();
    if let Ok(apis) = std::fs::read_dir(&base) {
        for api in apis.flatten() {
            if !api.path().is_dir() {
                continue;
            }
            if let Ok(tags) = std::fs::read_dir(api.path()) {
                for tag in tags.flatten() {
                    if !tag.path().is_dir() {
                        continue;
                    }
                    if let Ok(abis) = std::fs::read_dir(tag.path()) {
                        for abi in abis.flatten() {
                            if abi.path().is_dir() {
                                found.push(format!(
                                    "system-images;{};{};{}",
                                    api.file_name().to_string_lossy(),
                                    tag.file_name().to_string_lossy(),
                                    abi.file_name().to_string_lossy()
                                ));
                            }
                        }
                    }
                }
            }
        }
    }
    found.sort();
    found
}


fn list_dir_names_sorted(dir: &Path, prefix: Option<&str>) -> Vec<String> {
    let mut found = Vec::new();
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            if !entry.path().is_dir() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if let Some(p) = prefix {
                if !name.starts_with(p) {
                    continue;
                }
            }
            found.push(name);
        }
    }
    found.sort();
    found
}

fn find_gradle_binary() -> Option<String> {
    let bin_name = if cfg!(windows) { "gradle.bat" } else { "gradle" };
    // 1. PATH
    if let Ok(path_var) = std::env::var("PATH") {
        let sep = if cfg!(windows) { ';' } else { ':' };
        for dir in path_var.split(sep) {
            if dir.trim().is_empty() {
                continue;
            }
            let candidate = Path::new(dir.trim()).join(bin_name);
            if candidate.is_file() {
                return Some(candidate.to_string_lossy().to_string());
            }
        }
    }
    // 2. Кэш Gradle wrapper (~/.gradle/wrapper/dists/gradle-*/<hash>/gradle-*/bin/gradle.bat)
    if let Some(home) = dirs::home_dir() {
        let dists = home.join(".gradle").join("wrapper").join("dists");
        if let Ok(vers) = std::fs::read_dir(&dists) {
            let mut candidates: Vec<std::path::PathBuf> = Vec::new();
            for ver in vers.flatten() {
                let ver_path = ver.path();
                if !ver_path.is_dir() {
                    continue;
                }
                if let Ok(hashes) = std::fs::read_dir(&ver_path) {
                    for hash in hashes.flatten() {
                        let hash_path = hash.path();
                        if !hash_path.is_dir() {
                            continue;
                        }
                        if let Ok(inner) = std::fs::read_dir(&hash_path) {
                            for sub in inner.flatten() {
                                let bin = sub.path().join("bin").join(bin_name);
                                if bin.is_file() {
                                    candidates.push(bin);
                                }
                            }
                        }
                    }
                }
            }
            candidates.sort();
            if let Some(best) = candidates.pop() {
                return Some(best.to_string_lossy().to_string());
            }
        }
    }
    None
}

pub fn inspect_environment(cfg: &AppConfig) -> EnvironmentReport {
    let sdk_path_check = validate_android_path(&cfg.sdk_root);
    let avd_path_check = validate_android_path(&cfg.avd_home);
    let (virtualization_ok, virtualization_note) = detect_windows_virtualization();
    let drives = list_windows_drives();
    let recommended_root = if cfg!(windows) {
        recommended_android_base()
    } else {
        "/tmp/pos-droid-android".to_string()
    };

    let target_letter = cfg
        .sdk_root
        .chars()
        .next()
        .map(|c| c.to_ascii_uppercase().to_string())
        .unwrap_or_default();
    let disk_free_gb = drives
        .iter()
        .find(|d| d.letter.eq_ignore_ascii_case(&target_letter))
        .map(|d| d.free_gb);

    let adb = adb_bin(&cfg.sdk_root);
    let emu = emulator_bin(&cfg.sdk_root);
    let sdkm = sdkmanager_bin(&cfg.sdk_root);
    let avdm = avdmanager_bin(&cfg.sdk_root);
    let scrcpy = scrcpy_bin(&cfg.sdk_root);

    let tools = vec![
        ToolStatus {
            name: "adb (platform-tools)".into(),
            installed: adb.exists(),
            path: adb.to_string_lossy().to_string(),
            version: check_version(&adb, &["version"]),
        },
        ToolStatus {
            name: "emulator".into(),
            installed: emu.exists(),
            path: emu.to_string_lossy().to_string(),
            version: check_version(&emu, &["-version"]),
        },
        ToolStatus {
            name: "sdkmanager (cmdline-tools)".into(),
            installed: sdkm.exists(),
            path: sdkm.to_string_lossy().to_string(),
            version: None,
        },
        ToolStatus {
            name: "avdmanager (cmdline-tools)".into(),
            installed: avdm.exists(),
            path: avdm.to_string_lossy().to_string(),
            version: None,
        },
        ToolStatus {
            name: "scrcpy (телефон по USB/Wi-Fi)".into(),
            installed: scrcpy.exists(),
            path: scrcpy.to_string_lossy().to_string(),
            version: check_version(&scrcpy, &["--version"]),
        },
    ];

    let platforms = list_dir_names_sorted(&Path::new(&cfg.sdk_root).join("platforms"), Some("android-"));
    let build_tools = list_dir_names_sorted(&Path::new(&cfg.sdk_root).join("build-tools"), None);
    let has_adb = adb.exists();
    let has_emulator = emu.exists();
    let whpx_enabled = virtualization_ok.unwrap_or(false);
    let gradle_path = find_gradle_binary();
    let mut blockers: Vec<String> = Vec::new();
    if !has_adb {
        blockers.push("adb не найден в sdkRoot/platform-tools".into());
    }
    if platforms.is_empty() {
        blockers.push("не установлена ни одна Android-платформа (platforms/android-*)".into());
    }
    if build_tools.is_empty() {
        blockers.push("не установлены build-tools".into());
    }
    if virtualization_ok == Some(false) {
        blockers.push("WHPX/Hyper-V выключен (эмулятор может не запуститься или тормозить)".into());
    }

    EnvironmentReport {
        platform: std::env::consts::OS.to_string(),
        sdk_path_check,
        avd_path_check,
        virtualization_ok,
        virtualization_note,
        disk_free_gb,
        drives,
        recommended_root,
        tools,
        installed_images: list_installed_system_images(&cfg.sdk_root),
        sdk_root: cfg.sdk_root.clone(),
        avd_home: cfg.avd_home.clone(),
        whpx_enabled,
        has_adb,
        has_emulator,
        platforms,
        build_tools,
        gradle_path,
        blockers,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prefers_largest_non_system_drive_and_keeps_utf8_label() {
        let json = r#"[
            {"DeviceID":"C:","VolumeName":"Система","FreeSpace":23085449216,"Size":255872794624},
            {"DeviceID":"D:","VolumeName":"Игры","FreeSpace":107374182400,"Size":536870912000},
            {"DeviceID":"E:","VolumeName":"Данные","FreeSpace":1248009887744,"Size":4000768327680}
        ]"#;
        let drives = parse_and_select_drives(json, "C:");
        assert_eq!(drives.len(), 3);
        assert_eq!(drives[0].letter, "E");
        assert!(drives[0].recommended);
        assert_eq!(drives[0].label, "Данные");
        assert!(drives.iter().find(|d| d.letter == "C").unwrap().is_system);
    }

    #[test]
    fn handles_single_drive_object_with_bom() {
        let json = "\u{feff}{\"DeviceID\":\"C:\",\"VolumeName\":\"Windows\",\"FreeSpace\":53687091200,\"Size\":256000000000}";
        let drives = parse_and_select_drives(json, "C:");
        assert_eq!(drives.len(), 1);
        assert_eq!(drives[0].letter, "C");
        assert!(drives[0].recommended);
    }

    #[test]
    fn falls_back_to_system_when_non_system_is_too_small() {
        let json = r#"[
            {"DeviceID":"C:","VolumeName":"OS","FreeSpace":85899345920,"Size":256000000000},
            {"DeviceID":"D:","VolumeName":"Tiny","FreeSpace":1073741824,"Size":2147483648}
        ]"#;
        let drives = parse_and_select_drives(json, "C:");
        let rec = drives.iter().find(|d| d.recommended).unwrap();
        assert_eq!(rec.letter, "C");
    }
}
