import type {
  AppConfig,
  BackendMode,
  DeviceInfo,
  EnvironmentReport,
  HttpConnection,
  LogEntry,
  PathValidation,
  ScrcpyStatus,
  SdkPreset,
} from './types';

interface TauriInternals {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__?.invoke === 'function';
}

export function validateAndroidPathLocal(raw: string): PathValidation {
  const path = raw.trim();
  const hasSpaces = /\s/.test(path);
  const hasNonAscii = /[^\x00-\x7F]/.test(path);
  const warnings: string[] = [];

  if (!path) {
    warnings.push('Укажите путь к папке для SDK и образов Android.');
  }
  if (hasSpaces) {
    warnings.push('В пути есть пробелы — утилиты Android SDK могут работать со сбоями.');
  }
  if (hasNonAscii) {
    warnings.push('В пути есть кириллица — рекомендуется латиница (например, D:\\Android\\Sdk).');
  }

  return {
    path,
    valid: path.length > 0,
    hasSpaces,
    hasNonAscii,
    warnings,
  };
}

export const SDK_PRESETS: SdkPreset[] = [
  {
    id: 'phone',
    title: 'Реальный телефон (USB / Wi-Fi)',
    sizeLabel: '~80 МБ на диске',
    ramLabel: '~150 МБ ОЗУ',
    summary: 'Только adb и просмотр экрана scrcpy. Без образов Android и виртуализации.',
    packages: ['platform-tools'],
  },
  {
    id: 'emulator',
    title: 'Локальный эмулятор',
    sizeLabel: '~5–9 ГБ на диске',
    ramLabel: '~3.5–5.5 ГБ ОЗУ',
    summary: 'Официальный Google Emulator, adb и один образ Android API 34 (google_apis, x86_64).',
    packages: ['platform-tools', 'emulator', 'system-images;android-34;google_apis;x86_64'],
  },
  {
    id: 'full',
    title: 'Эмулятор + сборка APK',
    sizeLabel: '~7–12 ГБ на диске',
    ramLabel: '~5–8 ГБ ОЗУ при сборке',
    summary: 'Добавляет платформы Android и build-tools для локальной сборки Gradle.',
    packages: [
      'platform-tools',
      'emulator',
      'platforms;android-34',
      'build-tools;34.0.0',
      'system-images;android-34;google_apis;x86_64',
    ],
  },
];

export const DEFAULT_CONFIG: AppConfig = {
  sdkRoot: 'D:\\Android\\Sdk',
  avdHome: 'D:\\Android\\avd',
  apiPort: 47210,
  apiToken: 'задаётся-при-первом-запуске',
  apiEnabled: true,
  defaultRamMb: 3072,
  defaultApiLevel: 34,
};

export interface ApiEndpointSpec {
  method: 'GET' | 'POST';
  path: string;
  summary: string;
  query?: string;
  body?: Record<string, unknown>;
}

export const API_ENDPOINTS: ApiEndpointSpec[] = [
  { method: 'GET', path: '/api/status', summary: 'Статус сервиса, WHPX, SDK, устройства и AVD' },
  { method: 'GET', path: '/api/devices', summary: 'Список подключённых устройств (adb devices -l)' },
  {
    method: 'POST',
    path: '/api/avd/start',
    summary: 'Запуск виртуального устройства',
    body: { avd: 'Pixel_34', ram_mb: 3072, headless: false, cold_boot: false, wipe_data: false },
  },
  {
    method: 'POST',
    path: '/api/avd/stop',
    summary: 'Остановка эмулятора',
    body: { serial: 'emulator-5554' },
  },
  {
    method: 'POST',
    path: '/api/scrcpy',
    summary: 'Зеркалирование экрана реального телефона (scrcpy)',
    body: { serial: '1587e983' },
  },
  {
    method: 'POST',
    path: '/api/scrcpy/install',
    summary: 'Скачать и установить последний scrcpy с GitHub в папку SDK',
  },
  {
    method: 'POST',
    path: '/api/install',
    summary: 'Установка или обновление APK',
    body: { serial: 'emulator-5554', apk_path: 'C:\\Projects\\app\\debug.apk' },
  },
  {
    method: 'POST',
    path: '/api/launch',
    summary: 'Запуск стартовой Activity по имени пакета',
    body: { serial: 'emulator-5554', package: 'ru.example.app' },
  },
  {
    method: 'POST',
    path: '/api/clear',
    summary: 'Сброс данных приложения (pm clear)',
    body: { serial: 'emulator-5554', package: 'ru.example.app' },
  },
  {
    method: 'GET',
    path: '/api/logs',
    summary: 'Свежие строки logcat с флагом isCrash',
    query: '?serial=emulator-5554&lines=200&package=ru.example.app',
  },
  {
    method: 'GET',
    path: '/api/screenshot',
    summary: 'PNG-скриншот экрана в base64',
    query: '?serial=emulator-5554',
  },
  {
    method: 'POST',
    path: '/api/logs/clear',
    summary: 'Очистка буфера logcat -c перед новым запуском',
    body: { serial: 'emulator-5554' },
  },
  {
    method: 'GET',
    path: '/api/ui',
    summary: 'UI-дерево экрана (XML или сжатый JSON с compact=1)',
    query: '?serial=emulator-5554&compact=1',
  },
  {
    method: 'POST',
    path: '/api/tap-text',
    summary: 'Поиск элемента по тексту/id и клик по его центру',
    body: { serial: 'emulator-5554', text: 'Войти' },
  },
  {
    method: 'POST',
    path: '/api/tap',
    summary: 'Нажатие по координатам экрана',
    body: { serial: 'emulator-5554', x: 540, y: 1200 },
  },
  {
    method: 'POST',
    path: '/api/swipe',
    summary: 'Жест свайпа',
    body: { serial: 'emulator-5554', x1: 540, y1: 1600, x2: 540, y2: 500, duration_ms: 300 },
  },
  {
    method: 'POST',
    path: '/api/type',
    summary: 'Ввод текста в активное поле',
    body: { serial: 'emulator-5554', text: 'test query' },
  },
  {
    method: 'POST',
    path: '/api/key',
    summary: 'Системная клавиша (back, home, recents, enter, power)',
    body: { serial: 'emulator-5554', key: 'back' },
  },
];

async function httpRequest<T>(conn: HttpConnection, path: string, init?: RequestInit): Promise<T> {
  const url = conn.baseUrl.replace(/\/+$/, '') + path;
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${conn.token}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const payload = (await res.json().catch(() => null)) as { ok?: boolean; data?: T; error?: string } | null;
  if (!res.ok || !payload?.ok) {
    throw new Error(payload?.error || `HTTP ${res.status}`);
  }
  return payload.data as T;
}

export class PosDroidClient {
  mode: BackendMode = 'disconnected';
  http: HttpConnection | null = null;

  constructor(http?: HttpConnection | null) {
    if (isTauriRuntime()) {
      this.mode = 'tauri';
    } else if (http && http.baseUrl && http.token) {
      this.mode = 'http';
      this.http = http;
    }
  }

  private async invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
    if (!window.__TAURI_INTERNALS__) {
      throw new Error('Локальный бэкенд Tauri не подключён.');
    }
    return window.__TAURI_INTERNALS__.invoke<T>(cmd, args);
  }

  async getStatus(): Promise<{
    environment: EnvironmentReport | null;
    devices: DeviceInfo[];
    avds: string[];
    config: AppConfig;
  }> {
    if (this.mode === 'tauri') {
      const [config, environment, devices, avds] = await Promise.all([
        this.invoke<AppConfig>('get_config'),
        this.invoke<EnvironmentReport>('check_environment'),
        this.invoke<DeviceInfo[]>('list_devices').catch(() => []),
        this.invoke<string[]>('list_avds').catch(() => []),
      ]);
      return { config, environment, devices, avds };
    }
    if (this.mode === 'http' && this.http) {
      const data = await httpRequest<{
        environment: EnvironmentReport;
        devices: DeviceInfo[];
        avds: string[];
      }>(this.http, '/api/status');
      return {
        environment: data.environment,
        devices: data.devices,
        avds: data.avds,
        config: DEFAULT_CONFIG,
      };
    }
    throw new Error('Не подключено к локальному сервису POS Droid.');
  }

  async updateConfig(config: AppConfig): Promise<AppConfig> {
    if (this.mode === 'tauri') {
      return this.invoke<AppConfig>('update_config', { config });
    }
    throw new Error('Изменение настроек доступно в настольной версии POS Droid (Windows).');
  }

  async regenerateToken(): Promise<AppConfig> {
    if (this.mode === 'tauri') {
      return this.invoke<AppConfig>('regenerate_api_token');
    }
    throw new Error('Смена токена доступна в настольной версии POS Droid (Windows).');
  }

  async startAvd(
    name: string,
    ramMb: number,
    headless = false,
    opts?: { coldBoot?: boolean; wipeData?: boolean },
  ): Promise<string> {
    const coldBoot = Boolean(opts?.coldBoot);
    const wipeData = Boolean(opts?.wipeData);
    if (this.mode === 'tauri') {
      return this.invoke<string>('start_avd', { name, ramMb, headless, coldBoot, wipeData });
    }
    if (this.mode === 'http' && this.http) {
      return httpRequest<string>(this.http, '/api/avd/start', {
        method: 'POST',
        body: JSON.stringify({
          avd: name,
          ram_mb: ramMb,
          headless,
          cold_boot: coldBoot,
          wipe_data: wipeData,
        }),
      });
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async launchScrcpy(serial: string | null): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('launch_scrcpy', { serial });
    }
    if (this.mode === 'http' && this.http) {
      return httpRequest<string>(this.http, '/api/scrcpy', {
        method: 'POST',
        body: JSON.stringify({ serial }),
      });
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async getScrcpyStatus(): Promise<ScrcpyStatus> {
    if (this.mode === 'tauri') {
      return this.invoke<ScrcpyStatus>('scrcpy_status');
    }
    throw new Error('Статус scrcpy доступен в настольной версии POS Droid (Windows).');
  }

  async installScrcpy(): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('install_scrcpy');
    }
    if (this.mode === 'http' && this.http) {
      return httpRequest<string>(this.http, '/api/scrcpy/install', { method: 'POST' });
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async clearLogs(serial: string | null): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('clear_logcat', { serial });
    }
    if (this.mode === 'http' && this.http) {
      return httpRequest<string>(this.http, '/api/logs/clear', {
        method: 'POST',
        body: JSON.stringify({ serial }),
      });
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async stopDevice(serial: string): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('stop_device', { serial });
    }
    if (this.mode === 'http' && this.http) {
      return httpRequest<string>(this.http, '/api/avd/stop', {
        method: 'POST',
        body: JSON.stringify({ serial }),
      });
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async installApk(serial: string | null, apkPath: string): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('install_apk', { serial, apkPath });
    }
    if (this.mode === 'http' && this.http) {
      return httpRequest<string>(this.http, '/api/install', {
        method: 'POST',
        body: JSON.stringify({ serial, apk_path: apkPath }),
      });
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async launchPackage(serial: string | null, pkg: string): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('launch_package', { serial, package: pkg });
    }
    if (this.mode === 'http' && this.http) {
      return httpRequest<string>(this.http, '/api/launch', {
        method: 'POST',
        body: JSON.stringify({ serial, package: pkg }),
      });
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async clearPackage(serial: string | null, pkg: string): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('clear_package', { serial, package: pkg });
    }
    if (this.mode === 'http' && this.http) {
      return httpRequest<string>(this.http, '/api/clear', {
        method: 'POST',
        body: JSON.stringify({ serial, package: pkg }),
      });
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async sendKey(serial: string | null, key: string): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('send_key', { serial, key });
    }
    if (this.mode === 'http' && this.http) {
      return httpRequest<string>(this.http, '/api/key', {
        method: 'POST',
        body: JSON.stringify({ serial, key }),
      });
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async tap(serial: string | null, x: number, y: number): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('tap_screen', { serial, x, y });
    }
    if (this.mode === 'http' && this.http) {
      return httpRequest<string>(this.http, '/api/tap', {
        method: 'POST',
        body: JSON.stringify({ serial, x, y }),
      });
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async inputText(serial: string | null, text: string): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('input_text', { serial, text });
    }
    if (this.mode === 'http' && this.http) {
      return httpRequest<string>(this.http, '/api/type', {
        method: 'POST',
        body: JSON.stringify({ serial, text }),
      });
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async getScreenshot(serial: string | null): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('get_screenshot', { serial });
    }
    if (this.mode === 'http' && this.http) {
      const q = serial ? `?serial=${encodeURIComponent(serial)}` : '';
      const data = await httpRequest<{ base64: string }>(this.http, `/api/screenshot${q}`);
      return data.base64;
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async getUiXml(serial: string | null): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('get_ui_xml', { serial });
    }
    if (this.mode === 'http' && this.http) {
      const q = serial ? `?serial=${encodeURIComponent(serial)}` : '';
      const data = await httpRequest<{ xml: string }>(this.http, `/api/ui${q}`);
      return data.xml;
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async getLogs(serial: string | null, lines = 200, pkg = ''): Promise<LogEntry[]> {
    if (this.mode === 'tauri') {
      return this.invoke<LogEntry[]>('get_logs', { serial, lines, package: pkg });
    }
    if (this.mode === 'http' && this.http) {
      const params = new URLSearchParams();
      if (serial) params.set('serial', serial);
      params.set('lines', String(lines));
      if (pkg.trim()) params.set('package', pkg.trim());
      return httpRequest<LogEntry[]>(this.http, `/api/logs?${params.toString()}`);
    }
    throw new Error('Сначала подключитесь к POS Droid.');
  }

  async downloadCmdlineTools(): Promise<void> {
    if (this.mode === 'tauri') {
      return this.invoke<void>('download_cmdline_tools');
    }
    throw new Error('Скачивание SDK выполняется в настольной версии POS Droid (Windows).');
  }

  async getInstallProgress(): Promise<import('./types').InstallProgress | null> {
    if (this.mode === 'tauri') {
      return this.invoke<import('./types').InstallProgress | null>('get_sdk_progress').catch(() => null);
    }
    return null;
  }

  async installPackages(packages: string[]): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('install_sdk_packages', { packages });
    }
    throw new Error('Установка пакетов SDK выполняется в настольной версии POS Droid (Windows).');
  }

  async deleteAvd(name: string): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('delete_avd', { name });
    }
    throw new Error('Удаление AVD выполняется в настольной версии POS Droid (Windows).');
  }

  async createAvd(name: string, apiLevel: number): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('create_avd', { name, apiLevel });
    }
    throw new Error('Создание AVD выполняется в настольной версии POS Droid (Windows).');
  }

  async syncWindowsEnv(): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('sync_windows_env');
    }
    throw new Error('Автообновление ANDROID_HOME и PATH доступно только в настольной версии POS Droid на Windows.');
  }

  async clearCache(): Promise<string> {
    if (this.mode === 'tauri') {
      return this.invoke<string>('clear_download_cache');
    }
    throw new Error('Очистка кэша выполняется в настольной версии POS Droid (Windows).');
  }

  async hideToTray(): Promise<void> {
    if (this.mode === 'tauri') {
      await this.invoke<void>('hide_to_tray');
    }
  }

  async quitApp(): Promise<void> {
    if (this.mode === 'tauri') {
      await this.invoke<void>('quit_app');
    }
  }
}
