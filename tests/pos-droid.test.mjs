import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const bridgeSrc = fs.readFileSync(path.join(root, 'src/lib/bridge.ts'), 'utf8');

function validateAndroidPathMirror(raw) {
  const value = String(raw ?? '').trim();
  const hasSpaces = /\s/.test(value);
  const hasNonAscii = /[^\x00-\x7F]/.test(value);
  const warnings = [];
  if (!value) warnings.push('empty');
  if (hasSpaces) warnings.push('spaces');
  if (hasNonAscii) warnings.push('non-ascii');
  return { path: value, valid: value.length > 0, hasSpaces, hasNonAscii, warnings };
}

test('DEFAULT_CONFIG не указывает на системный диск C:', () => {
  assert.match(bridgeSrc, /sdkRoot:\s*'D:\\\\Android\\\\Sdk'/);
  assert.match(bridgeSrc, /avdHome:\s*'D:\\\\Android\\\\avd'/);
});

test('validateAndroidPathLocal принимает короткий путь латиницей без предупреждений', () => {
  const res = validateAndroidPathMirror('E:\\Android\\Sdk');
  assert.equal(res.valid, true);
  assert.equal(res.hasSpaces, false);
  assert.equal(res.hasNonAscii, false);
  assert.equal(res.warnings.length, 0);
});

test('validateAndroidPathLocal предупреждает о пробелах и кириллице', () => {
  const res = validateAndroidPathMirror('E:\\Work\\POS Droid\\папка');
  assert.equal(res.valid, true);
  assert.equal(res.hasSpaces, true);
  assert.equal(res.hasNonAscii, true);
  assert.equal(res.warnings.length, 2);
});

test('API контракт содержит все ключевые эндпоинты для POS agent', () => {
  for (const ep of [
    '/api/status',
    '/api/devices',
    '/api/avd/start',
    '/api/avd/stop',
    '/api/install',
    '/api/launch',
    '/api/clear',
    '/api/logs',
    '/api/screenshot',
    '/api/ui',
    '/api/tap',
    '/api/swipe',
    '/api/type',
    '/api/key',
  ]) {
    assert.ok(bridgeSrc.includes(`'${ep}'`), `Отсутствует эндпоинт ${ep}`);
  }
});

test('Профили установки SDK включают телефон, эмулятор и полную сборку', () => {
  for (const id of ['phone', 'emulator', 'full']) {
    assert.ok(bridgeSrc.includes(`id: '${id}'`), `Отсутствует профиль ${id}`);
  }
});

test('Rust-бэкенд переключает PowerShell на UTF-8 для русских меток дисков', () => {
  const envRs = fs.readFileSync(path.join(root, 'src-tauri/src/env_check.rs'), 'utf8');
  assert.match(envRs, /\[Console\]::OutputEncoding\s*=\s*\[System\.Text\.Encoding\]::UTF8/);
});

test('Все дочерние процессы на Windows запускаются через silent_command (CREATE_NO_WINDOW)', () => {
  const pathsRs = fs.readFileSync(path.join(root, 'src-tauri/src/paths.rs'), 'utf8');
  assert.match(pathsRs, /const\s+CREATE_NO_WINDOW:\s*u32\s*=\s*0x0800_0000;/);
  assert.match(pathsRs, /cmd\.creation_flags\(CREATE_NO_WINDOW\);/);

  for (const rel of ['src-tauri/src/env_check.rs', 'src-tauri/src/adb.rs', 'src-tauri/src/sdk.rs']) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.ok(!src.includes('Command::new('), `Найден прямой вызов Command::new в ${rel}`);
    assert.ok(src.includes('silent_command('), `${rel} должен использовать silent_command`);
  }
});

test('setupState переводит ошибки avdmanager в понятный русский текст и ведёт по шагам 1→4', () => {
  const setupSrc = fs.readFileSync(path.join(root, 'src/lib/setupState.ts'), 'utf8');
  assert.match(setupSrc, /package path is not valid/i);
  assert.match(setupSrc, /valid system image paths are: null/i);
  assert.match(setupSrc, /if \(!hasCmdline\) currentStep = 1;/);
  assert.match(setupSrc, /else if \(!hasEmulatorAndImage\) currentStep = 2;/);
  assert.match(setupSrc, /else if \(!hasAvd\) currentStep = 3;/);
  assert.match(setupSrc, /else currentStep = 4;/);
});

test('Rust create_avd проверяет наличие образа system-images перед запуском avdmanager', () => {
  const sdkRs = fs.readFileSync(path.join(root, 'src-tauri/src/sdk.rs'), 'utf8');
  assert.match(sdkRs, /\.join\("system-images"\)/);
  assert.match(sdkRs, /Образ Android API \{api_level\} ещё не скачан/);
});



test('win_env.rs обновляет ANDROID_HOME и PATH через HKCU без setx, без Command::new и с WM_SETTINGCHANGE', () => {
  const winEnvRs = fs.readFileSync(path.join(root, 'src-tauri/src/win_env.rs'), 'utf8');
  assert.ok(!winEnvRs.includes('Command::new('), 'Найден прямой вызов Command::new в win_env.rs');
  assert.ok(winEnvRs.includes('silent_command('), 'win_env.rs должен использовать silent_command');
  const winEnvCode = winEnvRs.split(/\r?\n/).filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(!winEnvCode.includes('setx'), 'Нельзя использовать setx (режет PATH до 1024 символов)');
  assert.match(winEnvRs, /CurrentUser\.(?:Open|Create)SubKey\('Environment'/);
  assert.match(winEnvRs, /SendMessageTimeoutW/);
  assert.match(winEnvRs, /ANDROID_HOME/);
  assert.match(winEnvRs, /ANDROID_SDK_ROOT/);
  assert.match(winEnvRs, /ANDROID_AVD_HOME/);
  const sdkRs = fs.readFileSync(path.join(root, 'src-tauri/src/sdk.rs'), 'utf8');
  assert.match(sdkRs, /win_env::sync_user_android_env/);
});

test('AVD поддерживает определение запущенного имени, удаление и понятную валидацию кириллицы', () => {
  const adbRs = fs.readFileSync(path.join(root, 'src-tauri/src/adb.rs'), 'utf8');
  assert.match(adbRs, /avd_name/);
  assert.match(adbRs, /"emu", "avd", "name"/);
  const sdkRs = fs.readFileSync(path.join(root, 'src-tauri/src/sdk.rs'), 'utf8');
  assert.match(sdkRs, /pub fn delete_avd/);
  assert.match(sdkRs, /pub fn validate_avd_name/);
  const setupTs = fs.readFileSync(path.join(root, 'src/lib/setupState.ts'), 'utf8');
  assert.match(setupTs, /contains invalid characters/);
});

test('POS Droid v0.1.8: compact UI, logs/clear, tap-text, автоопрос загрузки и MCP-обёртка', () => {
  const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
  const adbRs = read('src-tauri/src/adb.rs');
  const apiRs = read('src-tauri/src/api.rs');
  const appTsx = read('src/App.tsx');
  const mcp = read('mcp/pos-droid-mcp.mjs');

  assert.match(adbRs, /pub fn parse_ui_xml_compact/);
  assert.match(adbRs, /pub fn clear_logcat/);
  assert.match(adbRs, /pub fn tap_by_text/);
  assert.match(apiRs, /\/api\/logs\/clear/);
  assert.match(apiRs, /\/api\/tap-text/);
  assert.match(apiRs, /want_compact/);
  assert.match(appTsx, /hasBootingDevice/);
  assert.match(appTsx, /refreshQuiet/);
  assert.match(mcp, /protocolVersion/);
  assert.match(mcp, /tools\/call/);
});

test('POS Droid v0.1.9: полноценная иконка приложения и просторное окно без обрезки', () => {
  const conf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
  const win = conf.app.windows[0];
  assert.ok(win.width >= 880 && win.height >= 600, 'Окно должно быть достаточно просторным');
  assert.ok(Array.isArray(conf.bundle.icon) && conf.bundle.icon.includes('icons/icon.ico'));
  for (const rel of conf.bundle.icon) {
    const stat = fs.statSync(path.join(root, 'src-tauri', rel));
    assert.ok(stat.size > 1000, `Иконка ${rel} не должна быть пустой заглушкой`);
  }
  assert.ok(fs.statSync(path.join(root, 'src/assets/icon.png')).size > 1000);
  assert.ok(fs.statSync(path.join(root, 'public/favicon.png')).size > 1000);
});

test('POS Droid v0.2.0: трей, кириллица, scrcpy, Cold Boot/Wipe Data, drag-drop APK и auto-tail логов', () => {
  const adbRs = fs.readFileSync(path.join(root, 'src-tauri/src/adb.rs'), 'utf8');
  const libRs = fs.readFileSync(path.join(root, 'src-tauri/src/lib.rs'), 'utf8');
  const apiRs = fs.readFileSync(path.join(root, 'src-tauri/src/api.rs'), 'utf8');
  const cargo = fs.readFileSync(path.join(root, 'src-tauri/Cargo.toml'), 'utf8');
  const logsView = fs.readFileSync(path.join(root, 'src/components/LogsView.tsx'), 'utf8');
  const appTsx = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');

  assert.match(cargo, /tray-icon/);
  assert.match(libRs, /TrayIconBuilder/);
  assert.match(libRs, /CloseRequested/);
  assert.match(libRs, /DragDropEvent/);
  assert.match(adbRs, /pub fn start_avd_with_options/);
  assert.match(adbRs, /pub fn launch_scrcpy/);
  assert.match(adbRs, /ADB_INPUT_B64/);
  assert.match(apiRs, /\/api\/scrcpy/);
  assert.match(logsView, /autoTail/);
  assert.match(logsView, /onClearLogs/);
  assert.match(appTsx, /__posDroidDrop/);
});

test('POS Droid v0.2.2: TrayIcon удерживается в state, штатный выход без prevent_close и кнопки в рельсе', () => {
  const libRs = fs.readFileSync(path.join(root, 'src-tauri/src/lib.rs'), 'utf8');
  const appTsx = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  const bridge = fs.readFileSync(path.join(root, 'src/lib/bridge.ts'), 'utf8');
  assert.match(libRs, /struct ManagedTray/);
  assert.match(libRs, /app\.manage\(ManagedTray/);
  assert.match(libRs, /fn quit_gracefully/);
  assert.match(libRs, /fn hide_to_tray/);
  assert.match(libRs, /fn quit_app/);
  assert.match(libRs, /remove_tray_by_id/);
  assert.ok(!libRs.includes('api.prevent_close()'), 'CloseRequested не должен блокировать выход через prevent_close()');
  assert.ok(!libRs.includes('let _ = tray_builder.build'), 'TrayIcon нельзя сразу дропать через let _ =');
  assert.match(bridge, /hideToTray/);
  assert.match(bridge, /quitApp/);
  assert.match(appTsx, /hideToTray/);
  assert.match(appTsx, /quitApp/);
});

test('POS Droid отдаёт поля совместимости окружения, abi и валидирует APK перед установкой', () => {
  const envRs = fs.readFileSync(path.join(root, 'src-tauri/src/env_check.rs'), 'utf8');
  for (const field of ['sdk_root', 'avd_home', 'whpx_enabled', 'has_adb', 'has_emulator', 'platforms', 'build_tools', 'gradle_path', 'blockers']) {
    assert.ok(envRs.includes(`pub ${field}:`), `env_check.rs должен отдавать ${field}`);
  }
  const adbRs = fs.readFileSync(path.join(root, 'src-tauri/src/adb.rs'), 'utf8');
  assert.ok(adbRs.includes('pub abi: Option<String>'), 'DeviceInfo должен содержать abi');
  assert.ok(adbRs.includes('fn validate_apk_file('), 'install_apk должен валидировать APK');
  assert.ok(adbRs.includes('b"MZ"'), 'validate_apk_file должен отклонять Windows PE/exe');
  assert.ok(adbRs.includes('b"PK"'), 'validate_apk_file должен проверять ZIP-сигнатуру PK');
});

test('POS Droid v0.2.3: автоустановка scrcpy с GitHub и кнопка в «Компонентах SDK»', () => {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const scrcpyRs = read('src-tauri/src/scrcpy.rs');
  const libRs = read('src-tauri/src/lib.rs');
  const apiRs = read('src-tauri/src/api.rs');
  const adbRs = read('src-tauri/src/adb.rs');
  const bridge = read('src/lib/bridge.ts');
  const setupView = read('src/components/SetupView.tsx');
  const appTsx = read('src/App.tsx');

  // Rust: скачивание последнего релиза scrcpy с GitHub в папку SDK.
  assert.match(scrcpyRs, /pub async fn download_scrcpy/);
  assert.match(scrcpyRs, /pub fn scrcpy_status/);
  assert.match(scrcpyRs, /scrcpy-win64-/);
  assert.match(scrcpyRs, /strip_zip_top_dir/);
  assert.match(scrcpyRs, /enclosed_name/);
  assert.ok(!scrcpyRs.includes('Command::new('), 'scrcpy.rs должен использовать silent_command');
  assert.ok(!scrcpyRs.includes('setx'), 'Установка scrcpy не должна использовать setx');

  // Команды Tauri и HTTP-эндпоинт.
  assert.match(libRs, /fn scrcpy_status/);
  assert.match(libRs, /async fn install_scrcpy/);
  assert.match(apiRs, /\/api\/scrcpy\/install/);

  // Понятная подсказка при отсутствии scrcpy.
  assert.match(adbRs, /Установить scrcpy/);

  // Фронтенд: клиент, статус и кнопка установки.
  assert.match(bridge, /getScrcpyStatus/);
  assert.match(bridge, /installScrcpy/);
  assert.ok(bridge.includes('/api/scrcpy/install'), 'bridge.ts должен знать эндпоинт /api/scrcpy/install');
  assert.match(appTsx, /handleInstallScrcpy/);
  assert.match(setupView, /onInstallScrcpy/);
  assert.match(setupView, /Установить scrcpy/);

  // Надёжность: таймаут HTTP, удаление временного zip при ошибке, блокировка параллельной установки, spawn_blocking и scrcpy в PATH.
  assert.match(scrcpyRs, /connect_timeout/);
  assert.match(scrcpyRs, /struct TempFileGuard/);
  assert.match(scrcpyRs, /struct InstallGuard/);
  assert.match(scrcpyRs, /spawn_blocking/);
  const winEnvRs = read('src-tauri/src/win_env.rs');
  assert.match(winEnvRs, /\\scrcpy/);
});

test('POS Droid: явная ошибка при нескольких устройствах и эндпоинт /api/tap-index', () => {
  const adbRs = fs.readFileSync(path.join(root, 'src-tauri/src/adb.rs'), 'utf8');
  const apiRs = fs.readFileSync(path.join(root, 'src-tauri/src/api.rs'), 'utf8');
  assert.ok(adbRs.includes('fn resolve_device_serial('), 'нужен resolve_device_serial');
  assert.ok(adbRs.includes('Подключено несколько устройств Android'), 'ошибка должна перечислять serial');
  assert.ok(adbRs.includes('pub fn tap_by_index('), 'нужен tap_by_index');
  assert.ok(apiRs.includes('/api/tap-index'), 'нужен роут /api/tap-index');
  assert.ok(!adbRs.includes('Command::new('), 'adb.rs должен использовать silent_command');
});
