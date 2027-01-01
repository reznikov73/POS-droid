@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === Сборка POS Droid (Tauri 2, Windows) ===

where node >nul 2>nul || (
  echo [ОШИБКА] Не найден Node.js. Установите Node.js 20+.
  exit /b 1
)
where cargo >nul 2>nul || (
  echo [ОШИБКА] Не найден Rust / Cargo. Установите https://rustup.rs/
  exit /b 1
)

if not exist node_modules (
  echo Установка npm-зависимостей...
  call npm install || exit /b 1
)

echo Сборка фронтенда и Windows-установщика (NSIS)...
call npx @tauri-apps/cli@2 build || exit /b 1

echo.
echo Готово! Исполняемый файл и установщик лежат в:
echo   src-tauri\target\release\bundle\nsis\
pause
