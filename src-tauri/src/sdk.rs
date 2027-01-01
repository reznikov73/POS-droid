use crate::config::AppConfig;
use crate::paths::{avdmanager_bin, sdkmanager_bin, silent_command};
use futures_util::StreamExt;
use serde::Serialize;
use std::fs::{self, File};
use std::io::{Write};
use std::path::Path;
use std::process::Stdio;

/// Официальный архив Google Android Command-Line Tools для Windows.
pub const CMDLINE_TOOLS_WIN_URL: &str =
    "https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallProgress {
    pub step: String,
    pub percent: u8,
    pub message: String,
}

pub async fn download_cmdline_tools<F>(cfg: &AppConfig, mut on_progress: F) -> Result<(), String>
where
    F: FnMut(InstallProgress),
{
    let root = Path::new(&cfg.sdk_root);
    fs::create_dir_all(root).map_err(|e| format!("Не удалось создать папку SDK: {e}"))?;
    let zip_path = root.join("cmdline-tools-temp.zip");

    on_progress(InstallProgress {
        step: "download".into(),
        percent: 5,
        message: "Загрузка официальных command-line tools Google…".into(),
    });

    let resp = reqwest::get(CMDLINE_TOOLS_WIN_URL)
        .await
        .map_err(|e| format!("Ошибка загрузки: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Сервер Google вернул HTTP {}", resp.status()));
    }
    let total = resp.content_length().unwrap_or(0);
    let mut file = File::create(&zip_path).map_err(|e| format!("Ошибка создания архива: {e}"))?;
    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = 0;

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("Сбой загрузки потока: {e}"))?;
        file.write_all(&bytes).map_err(|e| format!("Ошибка записи: {e}"))?;
        downloaded += bytes.len() as u64;
        if total > 0 {
            let pct = ((downloaded as f64 / total as f64) * 70.0).round() as u8;
            on_progress(InstallProgress {
                step: "download".into(),
                percent: 5 + pct,
                message: format!("Скачано {} МБ из {} МБ", downloaded / 1_048_576, total / 1_048_576),
            });
        }
    }
    drop(file);

    on_progress(InstallProgress {
        step: "extract".into(),
        percent: 80,
        message: "Распаковка архива command-line tools…".into(),
    });

    let target_parent = root.join("cmdline-tools");
    fs::create_dir_all(&target_parent).map_err(|e| e.to_string())?;
    let zip_file = File::open(&zip_path).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(zip_file).map_err(|e| e.to_string())?;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        // Защита от path traversal внутри zip-архива.
        let safe_name = match entry.enclosed_name() {
            Some(p) => p.to_owned(),
            None => continue,
        };
        // Переименовываем корневую папку cmdline-tools -> latest
        let mut components = safe_name.components();
        let _first = components.next();
        let rest = components.as_path();
        if rest.as_os_str().is_empty() {
            continue;
        }
        let out_path = target_parent.join("latest").join(rest);
        if entry.is_dir() {
            fs::create_dir_all(&out_path).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut out = File::create(&out_path).map_err(|e| e.to_string())?;
            std::io::copy(&mut entry, &mut out).map_err(|e| e.to_string())?;
        }
    }
    let _ = fs::remove_file(&zip_path);

    let env_note = match crate::win_env::sync_user_android_env(cfg, None) {
        Ok(rep) if rep.updated => " Переменные ANDROID_HOME и PATH обновлены.".to_string(),
        Ok(_) => String::new(),
        Err(err) => format!(" (не удалось обновить PATH: {err})"),
    };
    on_progress(InstallProgress {
        step: "done".into(),
        percent: 100,
        message: format!("command-line tools готовы.{env_note}"),
    });
    Ok(())
}

pub fn install_sdk_packages(cfg: &AppConfig, packages: &[String]) -> Result<String, String> {
    let bin = sdkmanager_bin(&cfg.sdk_root);
    if !bin.exists() {
        return Err("sdkmanager не найден. Сначала скачайте command-line tools.".into());
    }
    let mut child = silent_command(&bin)
        .env("ANDROID_SDK_ROOT", &cfg.sdk_root)
        .arg(format!("--sdk_root={}", cfg.sdk_root))
        .args(packages)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Не удалось запустить sdkmanager: {e}"))?;

    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all("y\n".repeat(40).as_bytes());
    }
    let out = child
        .wait_with_output()
        .map_err(|e| format!("Ошибка выполнения sdkmanager: {e}"))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    match crate::win_env::sync_user_android_env(cfg, None) {
        Ok(rep) if rep.updated => Ok(format!("Выбранные пакеты SDK установлены. {}", rep.message)),
        Ok(_) => Ok("Выбранные пакеты SDK установлены.".into()),
        Err(err) => Ok(format!(
            "Выбранные пакеты SDK установлены, но PATH не обновлён: {err}"
        )),
    }
}

/// Проверяет, что имя AVD состоит только из символов, допустимых `avdmanager`.
pub fn validate_avd_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Укажите имя устройства (например: Pixel_API34).".into());
    }
    let valid = trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'));
    if !valid {
        return Err(
            "Имя устройства может содержать только латиницу, цифры, точку, _ и - (например: Pixel_API34)."
                .into(),
        );
    }
    Ok(trimmed.to_string())
}

pub fn create_avd(cfg: &AppConfig, name: &str, api_level: u32) -> Result<String, String> {
    let clean_name = validate_avd_name(name)?;
    let bin = avdmanager_bin(&cfg.sdk_root);
    if !bin.exists() {
        return Err("avdmanager не найден. Сначала выполните шаг 1 — скачайте cmdline-tools.".into());
    }
    let image_dir = Path::new(&cfg.sdk_root)
        .join("system-images")
        .join(format!("android-{api_level}"))
        .join("google_apis")
        .join("x86_64");
    if !image_dir.exists() {
        return Err(format!(
            "Образ Android API {api_level} ещё не скачан. Сначала выполните шаг 2 — «Установить эмулятор и Android {api_level}»."
        ));
    }
    let pkg = format!("system-images;android-{api_level};google_apis;x86_64");
    let mut child = silent_command(&bin)
        .env("ANDROID_SDK_ROOT", &cfg.sdk_root)
        .env("ANDROID_AVD_HOME", &cfg.avd_home)
        .args(["create", "avd", "-n", &clean_name, "-k", &pkg, "-d", "pixel_6", "--force"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Не удалось запустить avdmanager: {e}"))?;

    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(b"no\n");
    }
    let out = child
        .wait_with_output()
        .map_err(|e| format!("Ошибка создания AVD: {e}"))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        if stderr.to_lowercase().contains("package path is not valid") {
            return Err(format!(
                "Образ Android API {api_level} ещё не скачан. Сначала выполните шаг 2 — «Установить эмулятор и Android {api_level}»."
            ));
        }
        return Err(stderr);
    }
    Ok(format!("Создано виртуальное устройство '{clean_name}' (API {api_level})."))
}

pub fn clear_download_cache(cfg: &AppConfig) -> Result<String, String> {
    let root = Path::new(&cfg.sdk_root);
    let temp_zip = root.join("cmdline-tools-temp.zip");
    if temp_zip.exists() {
        let _ = fs::remove_file(temp_zip);
    }
    let temp_dir = root.join(".temp");
    if temp_dir.exists() {
        fs::remove_dir_all(&temp_dir).map_err(|e| format!("Не удалось очистить .temp: {e}"))?;
    }
    Ok("Временный кэш загрузок SDK очищен.".into())
}

pub fn delete_avd(cfg: &AppConfig, name: &str) -> Result<String, String> {
    let clean_name = validate_avd_name(name)?;
    if let Ok(devices) = crate::adb::list_devices(cfg) {
        if let Some(running) = devices.iter().find(|d| {
            d.avd_name
                .as_deref()
                .map(|a| a.eq_ignore_ascii_case(&clean_name))
                .unwrap_or(false)
        }) {
            return Err(format!(
                "Устройство '{clean_name}' сейчас запущено ({}). Сначала нажмите «Стоп», затем удалите.",
                running.serial
            ));
        }
    }

    let bin = avdmanager_bin(&cfg.sdk_root);
    if !bin.exists() {
        return Err("avdmanager не найден. Сначала выполните шаг 1 — скачайте cmdline-tools.".into());
    }

    // Сначала удаляем с ANDROID_AVD_HOME из настроек POS Droid.
    let run_delete = |use_cfg_home: bool| {
        let mut cmd = silent_command(&bin);
        cmd.env("ANDROID_SDK_ROOT", &cfg.sdk_root);
        if use_cfg_home {
            cmd.env("ANDROID_AVD_HOME", &cfg.avd_home);
        }
        cmd.args(["delete", "avd", "-n", &clean_name]).output()
    };

    let mut out = run_delete(true).map_err(|e| format!("Не удалось запустить avdmanager: {e}"))?;
    if !out.status.success() {
        // Фолбэк для старых AVD, созданных в %USERPROFILE%\.android\avd.
        if let Ok(retry) = run_delete(false) {
            if retry.status.success() {
                out = retry;
            }
        }
    }

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let details = if !stderr.is_empty() { stderr } else { stdout };
        return Err(format!("Не удалось удалить профиль '{clean_name}': {details}"));
    }

    Ok(format!("Виртуальное устройство '{clean_name}' удалено."))
}
