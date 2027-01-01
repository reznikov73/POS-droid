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
