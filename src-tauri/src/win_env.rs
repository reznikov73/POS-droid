use crate::config::AppConfig;
#[cfg(windows)]
use crate::paths::silent_command;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvSyncReport {
    pub updated: bool,
    pub sdk_root: String,
    pub avd_home: String,
    pub removed_entries: Vec<String>,
    pub added_entries: Vec<String>,
    pub message: String,
}

/// Нормализует путь Windows для безопасного сравнения (без учёта регистра и хвостового `\`).
pub fn normalize_win_path(raw: &str) -> String {
    raw.trim()
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase()
}

/// Проверяет, указывает ли элемент PATH на подпапку типового Android SDK.
pub fn is_android_sdk_bin_entry(entry: &str) -> bool {
    let norm = normalize_win_path(entry);
    const SUFFIXES: &[&str] = &[
        "\\android\\sdk\\platform-tools",
        "\\android\\sdk\\emulator",
        "\\android\\sdk\\cmdline-tools\\latest\\bin",
        "\\android\\sdk\\cmdline-tools\\bin",
        "\\android\\sdk\\tools\\bin",
        "\\android\\sdk\\scrcpy",
    ];
    SUFFIXES.iter().any(|s| norm.ends_with(s))
}

/// Подпапки SDK, которые должны присутствовать в пользовательском PATH.
pub fn sdk_bin_subdirs(sdk_root: &str) -> Vec<String> {
    let base = sdk_root.trim().replace('/', "\\");
    let base = base.trim_end_matches('\\');
    vec![
        format!(r"{base}\platform-tools"),
        format!(r"{base}\emulator"),
        format!(r"{base}\cmdline-tools\latest\bin"),
        format!(r"{base}\scrcpy"),
    ]
}

/// Пересобирает пользовательский PATH без дублей и без потери чужих записей (`%USERPROFILE%\...` и т.п.):
/// - удаляет старые пути от `old_sdk_root`, если передан;
/// - удаляет «висячие» пути вида `...\Android\Sdk\platform-tools`, если `should_drop_stale(entry)` вернул true;
/// - добавляет `platform-tools`, `emulator`, `cmdline-tools\latest\bin` от `new_sdk_root`.
pub fn merge_android_path<F>(
    current_path: &str,
    old_sdk_root: Option<&str>,
    new_sdk_root: &str,
    mut should_drop_stale: F,
) -> (String, Vec<String>, Vec<String>)
where
    F: FnMut(&str) -> bool,
{
    let new_dirs = sdk_bin_subdirs(new_sdk_root);
    let new_norm: Vec<String> = new_dirs.iter().map(|d| normalize_win_path(d)).collect();
    let old_norm: Vec<String> = old_sdk_root
        .filter(|s| !s.trim().is_empty())
        .map(sdk_bin_subdirs)
        .unwrap_or_default()
        .iter()
        .map(|d| normalize_win_path(d))
        .collect();

    let mut kept: Vec<String> = Vec::new();
    let mut kept_norm: Vec<String> = Vec::new();
    let mut removed: Vec<String> = Vec::new();

    for raw in current_path.split(';') {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let norm = normalize_win_path(trimmed);

        // Дубликаты нового SDK вычистим сейчас и положим аккуратно в конец/в нужном порядке.
        if new_norm.contains(&norm) {
            continue;
        }

        let is_old = old_norm.contains(&norm);
        let is_stale_sdk = is_android_sdk_bin_entry(trimmed) && should_drop_stale(trimmed);
        if is_old || is_stale_sdk {
            removed.push(trimmed.to_string());
            continue;
        }

        if !kept_norm.contains(&norm) {
            kept_norm.push(norm);
            kept.push(trimmed.to_string());
        }
    }

    let prev_norm: Vec<String> = current_path
        .split(';')
        .map(normalize_win_path)
        .filter(|s| !s.is_empty())
        .collect();

    let mut added: Vec<String> = Vec::new();
    for dir in &new_dirs {
        let norm = normalize_win_path(dir);
        if !prev_norm.contains(&norm) {
            added.push(dir.clone());
        }
        kept.push(dir.clone());
    }

    (kept.join(";"), removed, added)
}

/// Записывает пользовательские переменные `ANDROID_HOME`, `ANDROID_SDK_ROOT`, `ANDROID_AVD_HOME`
/// и обновляет `HKCU\Environment\Path` без прав администратора и без обрезки на 1024 символа (`setx`).
/// Сохраняет тип `REG_EXPAND_SZ` и не разворачивает чужие `%ПЕРЕМЕННЫЕ%`.
/// После записи рассылает `WM_SETTINGCHANGE`, чтобы Проводник и новые терминалы подхватили изменения.
#[cfg(windows)]
pub fn sync_user_android_env(
    cfg: &AppConfig,
    old_sdk_root: Option<&str>,
) -> Result<EnvSyncReport, String> {
    let sdk_root = cfg.sdk_root.trim().replace('/', "\\");
    let sdk_root = sdk_root.trim_end_matches('\\').to_string();
    let avd_home = cfg.avd_home.trim().replace('/', "\\");
    let avd_home = avd_home.trim_end_matches('\\').to_string();

    if sdk_root.is_empty() {
        return Err("Путь к Android SDK пустой — переменные среды не изменены.".into());
    }

    // 1. Читаем сырой пользовательский Path из HKCU\Environment без разворачивания %USERPROFILE%.
    let read_script = r#"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $false)
if ($null -eq $key) { exit 0 }
$val = $key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
[Console]::Out.Write([string]$val)
"#;
    let read_out = silent_command("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", read_script])
        .output()
        .map_err(|e| format!("Не удалось прочитать HKCU\\Environment\\Path: {e}"))?;

    if !read_out.status.success() {
        let stderr = String::from_utf8_lossy(&read_out.stderr).trim().to_string();
        return Err(format!("Ошибка чтения HKCU\\Environment\\Path: {stderr}"));
    }
    let current_path = String::from_utf8_lossy(&read_out.stdout)
        .trim_start_matches('\u{feff}')
        .to_string();

    // 2. Пересобираем PATH чистой функцией Rust (без setx и без лимита 1024 символа).
    let (new_path, removed_entries, added_entries) =
        merge_android_path(&current_path, old_sdk_root, &sdk_root, |entry| {
            // Удаляем только явно несуществующие старые папки Android SDK.
            !std::path::Path::new(entry).exists()
        });

    if new_path.encode_utf16().count() > 32_000 {
        return Err("Итоговый пользовательский PATH превышает лимит Windows (32 000 символов).".into());
    }

    // 3. Пишем ANDROID_HOME, ANDROID_SDK_ROOT, ANDROID_AVD_HOME и Path через Registry API
    //    (значения передаём через env, без подстановки в строку скрипта — защита от спецсимволов).
    let write_script = r#"
$ErrorActionPreference = 'Stop'
$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
$key.SetValue('ANDROID_HOME', $env:PD_NEW_SDK, [Microsoft.Win32.RegistryValueKind]::String)
$key.SetValue('ANDROID_SDK_ROOT', $env:PD_NEW_SDK, [Microsoft.Win32.RegistryValueKind]::String)
if ($env:PD_NEW_AVD) {
    $key.SetValue('ANDROID_AVD_HOME', $env:PD_NEW_AVD, [Microsoft.Win32.RegistryValueKind]::String)
}
$key.SetValue('Path', $env:PD_NEW_PATH, [Microsoft.Win32.RegistryValueKind]::ExpandString)
$key.Close()

Add-Type -Namespace PosDroid -Name Native -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true, CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
public static extern System.IntPtr SendMessageTimeoutW(
    System.IntPtr hWnd, uint Msg, System.UIntPtr wParam, string lParam,
    uint fuFlags, uint uTimeout, out System.UIntPtr lpdwResult);
'@
$res = [System.UIntPtr]::Zero
[void][PosDroid.Native]::SendMessageTimeoutW([IntPtr]0xffff, 0x001A, [UIntPtr]::Zero, 'Environment', 2, 5000, [ref]$res)
"#;

    let write_out = silent_command("powershell")
        .env("PD_NEW_SDK", &sdk_root)
        .env("PD_NEW_AVD", &avd_home)
        .env("PD_NEW_PATH", &new_path)
        .args(["-NoProfile", "-NonInteractive", "-Command", write_script])
        .output()
        .map_err(|e| format!("Не удалось записать переменные среды HKCU\\Environment: {e}"))?;

    if !write_out.status.success() {
        let stderr = String::from_utf8_lossy(&write_out.stderr).trim().to_string();
        return Err(format!("Ошибка записи переменных среды: {stderr}"));
    }

    let mut details = vec![format!("ANDROID_HOME={sdk_root}")];
    if !removed_entries.is_empty() {
        details.push(format!("убрано старых путей: {}", removed_entries.len()));
    }
    if !added_entries.is_empty() {
        details.push(format!("добавлено в PATH: {}", added_entries.len()));
    }
    let message = format!(
        "Переменные среды обновлены ({}). Перезапустите открытые терминалы, чтобы они подхватили новый PATH.",
        details.join(", ")
    );

    Ok(EnvSyncReport {
        updated: true,
        sdk_root,
        avd_home,
        removed_entries,
        added_entries,
        message,
    })
}

#[cfg(not(windows))]
pub fn sync_user_android_env(
    cfg: &AppConfig,
    _old_sdk_root: Option<&str>,
) -> Result<EnvSyncReport, String> {
    Ok(EnvSyncReport {
        updated: false,
        sdk_root: cfg.sdk_root.clone(),
        avd_home: cfg.avd_home.clone(),
        removed_entries: Vec::new(),
        added_entries: Vec::new(),
        message: "Автоматическая правка HKCU\\Environment выполняется только на Windows.".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn replaces_old_and_stale_sdk_paths_without_duplicates_or_losing_vars() {
        let current = r"%USERPROFILE%\.cargo\bin;C:\Users\rez\AppData\Local\Android\Sdk\platform-tools\;D:\Git\cmd;E:\Android\Sdk\emulator";
        let (merged, removed, added) = merge_android_path(
            current,
            Some(r"C:\Users\rez\AppData\Local\Android\Sdk"),
            r"E:\Android\Sdk",
            |_| false,
        );

        assert_eq!(removed, vec![r"C:\Users\rez\AppData\Local\Android\Sdk\platform-tools\"]);
        assert_eq!(
            added,
            vec![
                r"E:\Android\Sdk\platform-tools",
                r"E:\Android\Sdk\cmdline-tools\latest\bin",
                r"E:\Android\Sdk\scrcpy",
            ]
        );
        assert_eq!(
            merged,
            r"%USERPROFILE%\.cargo\bin;D:\Git\cmd;E:\Android\Sdk\platform-tools;E:\Android\Sdk\emulator;E:\Android\Sdk\cmdline-tools\latest\bin;E:\Android\Sdk\scrcpy"
        );
    }

    #[test]
    fn drops_missing_legacy_android_sdk_entries_even_without_old_sdk_arg() {
        let current = r"C:\Windows\System32;C:\Users\rez\AppData\Local\Android\Sdk\platform-tools;C:\Tools\Custom\platform-tools";
        let (merged, removed, _added) =
            merge_android_path(current, None, r"E:\Android\Sdk", |entry| {
                entry.starts_with(r"C:\Users\rez\AppData\Local\Android\Sdk")
            });

        assert_eq!(removed, vec![r"C:\Users\rez\AppData\Local\Android\Sdk\platform-tools"]);
        // Чужой путь (не ...\Android\Sdk\...) не трогаем.
        assert!(merged.contains(r"C:\Tools\Custom\platform-tools"));
        assert!(merged.contains(r"E:\Android\Sdk\platform-tools"));
    }

    #[test]
    fn detects_android_sdk_bin_suffixes_case_insensitively() {
        assert!(is_android_sdk_bin_entry(r"c:\users\rez\appdata\local\android\sdk\platform-tools\"));
        assert!(is_android_sdk_bin_entry(r"E:/Android/Sdk/cmdline-tools/latest/bin"));
        assert!(is_android_sdk_bin_entry(r"E:/Android/Sdk/scrcpy"));
        assert!(!is_android_sdk_bin_entry(r"C:\Tools\adb"));
    }
}
