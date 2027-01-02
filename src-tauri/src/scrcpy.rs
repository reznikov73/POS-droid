use crate::config::AppConfig;
use crate::paths::{scrcpy_bin, silent_command};
use crate::sdk::InstallProgress;
use futures_util::StreamExt;
use serde::Serialize;
use serde_json::Value;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

/// GitHub API: последний релиз scrcpy (Genymobile).
pub const SCRCPY_LATEST_API: &str = "https://api.github.com/repos/Genymobile/scrcpy/releases/latest";

/// Резервная ссылка, если GitHub API недоступен (лимит запросов, нет ответа и т.п.).
pub const SCRCPY_FALLBACK_URL: &str =
    "https://github.com/Genymobile/scrcpy/releases/download/v3.1/scrcpy-win64-v3.1.zip";
const SCRCPY_FALLBACK_TAG: &str = "v3.1";

static SCRCPY_INSTALLING: AtomicBool = AtomicBool::new(false);

/// Гарантирует сброс флага установки scrcpy при любом выходе (включая ошибки).
struct InstallGuard;

impl Drop for InstallGuard {
    fn drop(&mut self) {
        SCRCPY_INSTALLING.store(false, Ordering::SeqCst);
    }
}

/// Удаляет временный zip-архив при любом выходе из функции (успех или ошибка).
struct TempFileGuard(PathBuf);

impl Drop for TempFileGuard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScrcpyStatus {
    pub installed: bool,
    pub path: String,
    pub version: Option<String>,
}

/// Ищет scrcpy в PATH текущего процесса — на случай установки в систему
/// (winget/choco/вручную), когда папки `<sdk>\scrcpy` ещё нет.
pub fn find_scrcpy_in_path() -> Option<PathBuf> {
    let bin = if cfg!(windows) { "scrcpy.exe" } else { "scrcpy" };
    let path_var = std::env::var("PATH").ok()?;
    let sep = if cfg!(windows) { ';' } else { ':' };
    for dir in path_var.split(sep) {
        let dir = dir.trim();
        if dir.is_empty() {
            continue;
        }
        let candidate = Path::new(dir).join(bin);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn check_scrcpy_version(bin: &Path) -> Option<String> {
    let out = silent_command(bin).args(["--version"]).output().ok()?;
    parse_scrcpy_version(&String::from_utf8_lossy(&out.stdout))
}

/// Из вывода `scrcpy --version` вытаскивает чистый номер версии.
/// Реальная первая строка: `scrcpy 3.1 <https://github.com/Genymobile/scrcpy>` —
/// возвращаем первый токен, начинающийся с цифры (`3.1`); если цифрового токена
/// нет, фолбэк — обрезанная первая строка вывода.
pub fn parse_scrcpy_version(output: &str) -> Option<String> {
    let line = output.lines().next()?.trim();
    if line.is_empty() {
        return None;
    }
    let version_token = line
        .split_whitespace()
        .find(|t| t.chars().next().map_or(false, |c| c.is_ascii_digit()));
    Some(version_token.unwrap_or(line).to_string())
}

/// Статус scrcpy: можно ли запустить (в SDK или в PATH), путь активного бинаря
/// (или целевой путь в SDK, если не установлен) и версия.
pub fn scrcpy_status(cfg: &AppConfig) -> ScrcpyStatus {
    let sdk_bin = scrcpy_bin(&cfg.sdk_root);
    // Активный бинарь: сначала SDK, затем системный (PATH).
    let active = if sdk_bin.is_file() {
        Some(sdk_bin.clone())
    } else {
        find_scrcpy_in_path()
    };
    let version = active.as_deref().and_then(check_scrcpy_version);
    ScrcpyStatus {
        installed: active.is_some(),
        path: active.unwrap_or(sdk_bin).to_string_lossy().to_string(),
        version,
    }
}

/// Ищет в JSON релиза GitHub ассет `scrcpy-win64-*.zip` и возвращает `(url, тег версии)`.
pub fn find_win64_zip_url(release_json: &str) -> Option<(String, String)> {
    let parsed: Value = serde_json::from_str(release_json).ok()?;
    let tag = parsed.get("tag_name")?.as_str()?.trim().to_string();
    let assets = parsed.get("assets")?.as_array()?;
    for asset in assets {
        let name = asset.get("name")?.as_str().unwrap_or("");
        if name.starts_with("scrcpy-win64-") && name.ends_with(".zip") {
            let url = asset.get("browser_download_url")?.as_str()?.to_string();
            return Some((url, tag));
        }
    }
    None
}

/// Отрезает `n` первых компонент пути; `None`, если результат пуст.
fn strip_components(p: &Path, n: usize) -> Option<PathBuf> {
    let mut comps = p.components();
    for _ in 0..n {
        comps.next()?;
    }
    let rest = comps.as_path();
    if rest.as_os_str().is_empty() {
        None
    } else {
        Some(rest.to_path_buf())
    }
}

/// Отрезает первую папку внутри zip (`scrcpy-win64-v3.1/…`), чтобы файлы легли
/// прямо в `<sdk>\scrcpy`. Возвращает `None` для корневых записей без папки.
pub fn strip_zip_top_dir(safe_name: &Path) -> Option<PathBuf> {
    strip_components(safe_name, 1)
}

/// `true`, если все записи архива лежат в одной общей верхней папке (первая
/// компонента у всех одинаковая) и есть хотя бы одна вложенная запись. Только
/// тогда верхнюю папку можно срезать у всех записей разом; если zip пришёл
/// без верхней папки, срезать нельзя.
pub fn zip_has_common_top_dir(names: &[&Path]) -> bool {
    let Some(first) = names.iter().find_map(|p| p.components().next()) else {
        return false;
    };
    let first_os = first.as_os_str();
    let all_share = names.iter().all(|p| {
        p.components()
            .next()
            .map_or(false, |c| c.as_os_str() == first_os)
    });
    all_share && names.iter().any(|p| p.components().count() > 1)
}

/// Ошибка при записи файла распаковки: чаще всего exe занят запущенным scrcpy
/// (переустановка поверх работающих окон).
fn extract_write_error(e: std::io::Error) -> String {
    format!("{e}. Если scrcpy уже запущен — закройте его окна и повторите установку.")
}

fn extract_scrcpy_zip(zip_path: &Path, target: &Path) -> Result<(), String> {
    fs::create_dir_all(target).map_err(|e| e.to_string())?;
    let zip_file = File::open(zip_path).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(zip_file).map_err(|e| e.to_string())?;

    // Решаем по всем записям сразу: если все лежат в одной общей верхней папке
    // (типичный layout `scrcpy-win64-v3.1/…`), срезаем её; иначе распаковываем
    // как есть — будущий релиз без верхней папки не сломается.
    let mut safe_names: Vec<Option<PathBuf>> = Vec::with_capacity(archive.len());
    for i in 0..archive.len() {
        let entry = archive.by_index(i).map_err(|e| e.to_string())?;
        safe_names.push(entry.enclosed_name().map(|p| p.to_owned()));
    }
    let all_names: Vec<&Path> = safe_names.iter().flatten().map(|p| p.as_path()).collect();
    let strip_top = zip_has_common_top_dir(&all_names);

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        // Защита от path traversal внутри zip-архива.
        let Some(safe_name) = safe_names[i].as_deref() else {
            continue;
        };
        let rest = if strip_top {
            // Корневая запись (сама верхняя папка) распаковке не подлежит.
            match strip_zip_top_dir(safe_name) {
                Some(p) => p,
                None => continue,
            }
        } else {
            safe_name.to_path_buf()
        };
        let out_path = target.join(&rest);
        if entry.is_dir() {
            fs::create_dir_all(&out_path).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut out = File::create(&out_path).map_err(extract_write_error)?;
            std::io::copy(&mut entry, &mut out).map_err(extract_write_error)?;
        }
    }
    Ok(())
}

/// Скачивает последний релиз scrcpy с GitHub, распаковывает в `<sdk_root>\scrcpy`,
/// проверяет наличие `scrcpy.exe` и обновляет переменные среды (ANDROID_HOME, PATH).
pub async fn download_scrcpy<F>(cfg: &AppConfig, mut on_progress: F) -> Result<String, String>
where
    F: FnMut(InstallProgress),
{
    if SCRCPY_INSTALLING
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("Установка scrcpy уже выполняется. Дождитесь завершения текущей загрузки.".into());
    }
    let _install_guard = InstallGuard;

    let root = Path::new(&cfg.sdk_root);
    fs::create_dir_all(root).map_err(|e| format!("Не удалось создать папку SDK: {e}"))?;
    let zip_path = root.join("scrcpy-temp.zip");
    let _zip_guard = TempFileGuard(zip_path.clone());

    on_progress(InstallProgress {
        step: "download".into(),
        percent: 3,
        message: "Определяем последнюю версию scrcpy…".into(),
    });

    let http = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(180))
        .build()
        .map_err(|e| format!("Не удалось инициализировать HTTP-клиент: {e}"))?;
    let (url, tag) = match http
        .get(SCRCPY_LATEST_API)
        .header("User-Agent", "POS-Droid")
        .header("Accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(15))
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => match resp.text().await {
            Ok(body) => find_win64_zip_url(&body)
                .unwrap_or_else(|| (SCRCPY_FALLBACK_URL.to_string(), SCRCPY_FALLBACK_TAG.to_string())),
            Err(_) => (SCRCPY_FALLBACK_URL.to_string(), SCRCPY_FALLBACK_TAG.to_string()),
        },
        _ => (SCRCPY_FALLBACK_URL.to_string(), SCRCPY_FALLBACK_TAG.to_string()),
    };

    on_progress(InstallProgress {
        step: "download".into(),
        percent: 5,
        message: format!("Загрузка scrcpy {tag} с github.com…"),
    });

    let resp = http
        .get(&url)
        .header("User-Agent", "POS-Droid")
        .send()
        .await
        .map_err(|e| format!("Ошибка загрузки scrcpy: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("GitHub вернул HTTP {} при загрузке scrcpy.", resp.status()));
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
            let pct = ((downloaded as f64 / total as f64) * 60.0).round() as u8;
            on_progress(InstallProgress {
                step: "download".into(),
                percent: 5 + pct,
                message: format!(
                    "Скачано {} МБ из {} МБ",
                    downloaded / 1_048_576,
                    total / 1_048_576
                ),
            });
        }
    }
    drop(file);

    on_progress(InstallProgress {
        step: "extract".into(),
        percent: 70,
        message: "Распаковка scrcpy в папку SDK…".into(),
    });

    let target = root.join("scrcpy");
    let zip_for_extract = zip_path.clone();
    let target_for_extract = target.clone();
    tokio::task::spawn_blocking(move || extract_scrcpy_zip(&zip_for_extract, &target_for_extract))
        .await
        .map_err(|e| format!("Сбой фоновой распаковки scrcpy: {e}"))??;
    drop(_zip_guard);

    let bin = scrcpy_bin(&cfg.sdk_root);
    if !bin.exists() {
        return Err(
            "Архив скачан, но scrcpy.exe не появился после распаковки — проверьте свободное место и повторите попытку."
                .into(),
        );
    }

    on_progress(InstallProgress {
        step: "env".into(),
        percent: 92,
        message: "Обновление ANDROID_HOME и PATH (HKCU)…".into(),
    });
    let env_note = match crate::win_env::sync_user_android_env(cfg, None) {
        Ok(rep) if rep.updated => " ANDROID_HOME и PATH обновлены.".to_string(),
        Ok(_) => String::new(),
        Err(err) => format!(" (не удалось обновить PATH: {err})"),
    };

    let version_note = match check_scrcpy_version(&bin) {
        Some(v) => format!(" ({v})"),
        None => String::new(),
    };
    on_progress(InstallProgress {
        step: "done".into(),
        percent: 100,
        message: format!("scrcpy{version_note} готов к работе."),
    });

    Ok(format!(
        "scrcpy{version_note} установлен в {}. {env_note}",
        target.to_string_lossy()
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_win64_zip_asset_in_release_json() {
        let json = r#"{
            "tag_name": "v3.3.3",
            "assets": [
                {"name": "scrcpy-server-v3.3.3", "browser_download_url": "https://github.com/x/server"},
                {"name": "scrcpy-win64-v3.3.3.zip", "browser_download_url": "https://github.com/x/scrcpy-win64-v3.3.3.zip"}
            ]
        }"#;
        let (url, tag) = find_win64_zip_url(json).expect("ассет scrcpy-win64 должен быть найден");
        assert_eq!(tag, "v3.3.3");
        assert!(url.ends_with("scrcpy-win64-v3.3.3.zip"));
    }

    #[test]
    fn returns_none_for_broken_json_or_missing_asset() {
        assert!(find_win64_zip_url("not json at all").is_none());
        assert!(find_win64_zip_url(r#"{"tag_name":"v1"}"#).is_none());
        assert!(find_win64_zip_url(r#"{"tag_name":"v1","assets":[{"name":"other.zip"}]}"#).is_none());
    }

    #[test]
    fn strips_top_folder_of_zip_entries() {
        let nested = Path::new("scrcpy-win64-v3.1").join("scrcpy.exe");
        assert_eq!(strip_zip_top_dir(&nested), Some(PathBuf::from("scrcpy.exe")));
        let deeper = Path::new("scrcpy-win64-v3.1").join("bin").join("tool.exe");
        assert_eq!(
            strip_zip_top_dir(&deeper),
            Some(PathBuf::from("bin").join("tool.exe"))
        );
        assert_eq!(strip_zip_top_dir(Path::new("scrcpy-win64-v3.1")), None);
        assert_eq!(strip_zip_top_dir(Path::new("scrcpy.exe")), None);
    }

    #[test]
    fn parses_clean_version_from_scrcpy_output() {
        let real = "scrcpy 3.1 <https://github.com/Genymobile/scrcpy>\n\nDependencies: ffmpeg-6.1\n";
        assert_eq!(parse_scrcpy_version(real).as_deref(), Some("3.1"));
        assert_eq!(parse_scrcpy_version("scrcpy 3.3.3\n").as_deref(), Some("3.3.3"));
        // Фолбэк: цифрового токена нет — возвращаем обрезанную первую строку.
        assert_eq!(
            parse_scrcpy_version("scrcpy version unknown\n").as_deref(),
            Some("scrcpy version unknown")
        );
        // Пустой вывод — версии нет.
        assert_eq!(parse_scrcpy_version(""), None);
        assert_eq!(parse_scrcpy_version("\n  \n"), None);
    }

    #[test]
    fn detects_common_top_dir_in_zip_layout() {
        // Типичный релиз: всё в одной верхней папке — срезаем её.
        let with_dir = [
            Path::new("scrcpy-win64-v3.1"),
            Path::new("scrcpy-win64-v3.1/scrcpy.exe"),
            Path::new("scrcpy-win64-v3.1/bin/adb.exe"),
        ];
        assert!(zip_has_common_top_dir(&with_dir));
        // Разные верхние папки / корневые файлы — срезать нельзя.
        let mixed = [Path::new("scrcpy.exe"), Path::new("bin/adb.exe")];
        assert!(!zip_has_common_top_dir(&mixed));
        // Единственный корневой файл «папкой» не является.
        let single = [Path::new("scrcpy.exe")];
        assert!(!zip_has_common_top_dir(&single));
        // Только сама верхняя папка, без вложенных файлов.
        let only_dir = [Path::new("scrcpy-win64-v3.1")];
        assert!(!zip_has_common_top_dir(&only_dir));
        // Пустой набор записей.
        assert!(!zip_has_common_top_dir(&[]));
    }
}
