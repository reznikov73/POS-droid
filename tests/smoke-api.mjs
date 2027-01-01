import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

function findConfigPath() {
  if (process.env.APPDATA) {
    return path.join(process.env.APPDATA, 'POSDroid', 'config.json');
  }
  return path.join(os.homedir(), '.config', 'POSDroid', 'config.json');
}

async function main() {
  const cfgPath = findConfigPath();
  if (!fs.existsSync(cfgPath)) {
    console.log(`[SKIP] Файл настроек не найден (${cfgPath}). Сначала запустите POS Droid.`);
    return;
  }
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  const baseUrl = `http://127.0.0.1:${cfg.apiPort || 47210}`;
  const token = cfg.apiToken;

  // 1. Проверяем, запущен ли локальный API.
  let probe;
  try {
    probe = await fetch(`${baseUrl}/api/status`);
  } catch {
    console.log(`[SKIP] POS Droid не запущен на ${baseUrl}. Откройте приложение и повторите.`);
    return;
  }

  // 2. Без токена должно быть 401.
  assert.equal(probe.status, 401, `Ожидался 401 без токена, получено ${probe.status}`);
  console.log('[OK] Защита Bearer-токеном работает (401 без заголовка).');

  // 3. С верным токеном проверяем /api/status.
  const statusRes = await fetch(`${baseUrl}/api/status`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(statusRes.status, 200, `Ожидался 200 на /api/status, получено ${statusRes.status}`);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.ok, true, 'Поле ok должно быть true');
  console.log(
    `[OK] /api/status: сервис=${statusJson.data.service} v${statusJson.data.version}, ` +
      `устройств=${statusJson.data.devices.length}, AVD=${statusJson.data.avds.length}, ` +
      `WHPX=${statusJson.data.environment.virtualizationOk}`,
  );
  if (statusJson.data.environment.drives?.length) {
    console.log(
      '     Диски:',
      statusJson.data.environment.drives
        .map((d) => `${d.letter}:${d.label ? `(${d.label})` : ''} ${d.freeGb}ГБ${d.recommended ? '*' : ''}`)
        .join(', '),
    );
  }
}

main().catch((err) => {
  console.error('[FAIL]', err.message);
  process.exit(1);
});
