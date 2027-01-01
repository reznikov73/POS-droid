use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PathValidation {
    pub path: String,
    pub valid: bool,
    pub has_spaces: bool,
    pub has_non_ascii: bool,
    pub warnings: Vec<String>,
}

/// Проверяет путь SDK/AVD: инструменты Android на Windows часто ломаются
/// на пробелах и кириллице в пути (например, `C:\Users\Иван\...`).
pub fn validate_android_path(raw: &str) -> PathValidation {
    let trimmed = raw.trim().to_string();
    let has_spaces = trimmed.chars().any(|c| c.is_whitespace());
    let has_non_ascii = !trimmed.is_ascii();
    let mut warnings: Vec<String> = Vec::new();

    if trimmed.is_empty() {
        warnings.push("Укажите путь к папке для SDK и образов Android.".into());
    }
    if has_spaces {
        warnings.push("В пути есть пробелы — утилиты Android SDK могут работать со сбоями.".into());
    }
    if has_non_ascii {
        warnings.push("В пути есть кириллица или не-ASCII символы — рекомендуется латиница (например, D:\\Android\\Sdk).".into());
    }

    PathValidation {
        path: trimmed,
        valid: !warnings.iter().any(|w| w.contains("Укажите")),
        has_spaces,
        has_non_ascii,
        warnings,
    }
}

pub fn exe(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    }
}

pub fn bat(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.bat")
    } else {
        name.to_string()
    }
}

pub fn adb_bin(sdk_root: &str) -> PathBuf {
    Path::new(sdk_root).join("platform-tools").join(exe("adb"))
}

pub fn emulator_bin(sdk_root: &str) -> PathBuf {
    Path::new(sdk_root).join("emulator").join(exe("emulator"))
}

pub fn sdkmanager_bin(sdk_root: &str) -> PathBuf {
    Path::new(sdk_root)
        .join("cmdline-tools")
        .join("latest")
        .join("bin")
        .join(bat("sdkmanager"))
}

pub fn avdmanager_bin(sdk_root: &str) -> PathBuf {
    Path::new(sdk_root)
        .join("cmdline-tools")
        .join("latest")
        .join("bin")
        .join(bat("avdmanager"))
}

pub fn scrcpy_bin(sdk_root: &str) -> PathBuf {
    Path::new(sdk_root).join("scrcpy").join(exe("scrcpy"))
}

pub fn resolve_tool(candidate: PathBuf, fallback_name: &str) -> String {
    if candidate.exists() {
        candidate.to_string_lossy().to_string()
    } else {
        fallback_name.to_string()
    }
}

/// Создаёт дочерний процесс без всплывающего чёрного окна консоли на Windows.
pub fn silent_command<S: AsRef<std::ffi::OsStr>>(program: S) -> std::process::Command {
    let mut cmd = std::process::Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clean_path_has_no_warnings() {
        let res = validate_android_path("E:\\Android\\Sdk");
        assert!(res.valid);
        assert!(!res.has_spaces);
        assert!(!res.has_non_ascii);
        assert!(res.warnings.is_empty());
    }

    #[test]
    fn detects_spaces_and_cyrillic() {
        let res = validate_android_path("C:\\Users\\Иван Иванов\\Android");
        assert!(res.valid);
        assert!(res.has_spaces);
        assert!(res.has_non_ascii);
        assert_eq!(res.warnings.len(), 2);
    }

    #[test]
    fn rejects_empty_path() {
        let res = validate_android_path("   ");
        assert!(!res.valid);
    }
}
