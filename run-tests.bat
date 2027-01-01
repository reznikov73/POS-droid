@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo === 1/4. Проверка типов TypeScript ===
call npm run lint || exit /b 1

echo.
echo === 2/4. Юнит-тесты контракта и настроек (Node) ===
call node --test tests/pos-droid.test.mjs || exit /b 1

echo.
echo === 3/4. Юнит-тесты Rust (пути, диски, UTF-8) ===
cargo test --manifest-path src-tauri\Cargo.toml || exit /b 1

echo.
echo === 4/4. Живая проверка локального API (если POS Droid запущен) ===
node tests/smoke-api.mjs || exit /b 1

echo.
echo === Все проверки завершились успешно ===
pause
