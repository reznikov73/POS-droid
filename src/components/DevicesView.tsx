import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Lock, MonitorSmartphone, Play, Plus, RefreshCw, Smartphone, Square } from 'lucide-react';
import { SDK_PRESETS } from '../lib/bridge';
import { computeSetupStatus } from '../lib/setupState';
import type {
  AppConfig,
  BackendMode,
  DeviceInfo,
  EnvironmentReport,
  HttpConnection,
  InstallProgress,
} from '../lib/types';

interface DevicesViewProps {
  mode: BackendMode;
  devices: DeviceInfo[];
  avds: string[];
  environment: EnvironmentReport | null;
  selectedSerial: string | null;
  config: AppConfig;
  progress: InstallProgress | null;
  sdkBusy: boolean;
  busy: boolean;
  onSelectSerial: (serial: string) => void;
  onRefresh: () => void;
  onStartAvd: (name: string, ramMb: number, headless: boolean) => void;
  onStopDevice: (serial: string) => void;
  onCreateAvd: (name: string, apiLevel: number) => Promise<boolean>;
  onDownloadTools: () => void;
  onInstallPreset: (packages: string[]) => void;
  onConnectHttp: (conn: HttpConnection) => void;
  onDisconnectHttp: () => void;
  onOpenSetup: () => void;
  httpUrl: string;
}

const DEFAULT_EMULATOR_PACKAGES =
  SDK_PRESETS.find((p) => p.id === 'emulator')?.packages ?? [
    'platform-tools',
    'emulator',
    'system-images;android-34;google_apis;x86_64',
  ];

export function DevicesView({
  mode,
  devices,
  avds,
  environment,
  selectedSerial,
  config,
  progress,
  sdkBusy,
  busy,
  onSelectSerial,
  onRefresh,
  onStartAvd,
  onStopDevice,
  onCreateAvd,
  onDownloadTools,
  onInstallPreset,
  onConnectHttp,
  onDisconnectHttp,
  onOpenSetup,
  httpUrl,
}: DevicesViewProps) {
  const [ramMb, setRamMb] = useState<number>(config.defaultRamMb || 3072);
  const [headless, setHeadless] = useState(false);
  const [newAvdName, setNewAvdName] = useState('Pixel_API34');
  const [newAvdApi, setNewAvdApi] = useState(34);
  const [showCreate, setShowCreate] = useState(false);
  const [urlInput, setUrlInput] = useState(httpUrl || 'http://127.0.0.1:47210');
  const [tokenInput, setTokenInput] = useState('');

  const ramChoices = [2048, 3072, 4096];
  const setup = useMemo(
    () => computeSetupStatus(environment, avds, devices),
    [environment, avds, devices],
  );
  const isTauri = mode === 'tauri';
  const defaultApiLevel = setup.installedApiLevels.includes(34)
    ? 34
    : (setup.installedApiLevels[0] ?? 34);

  useEffect(() => {
    if (setup.installedApiLevels.length > 0 && !setup.installedApiLevels.includes(newAvdApi)) {
      setNewAvdApi(defaultApiLevel);
    }
  }, [setup.installedApiLevels, newAvdApi, defaultApiLevel]);

  const progressPct = Math.round((setup.completedCount / 4) * 100);
  const createBlocked = isTauri && !setup.canCreateAvd;

  const wizardSteps = [
    {
      id: 1 as const,
      title: 'Скачать инструменты Google (cmdline-tools)',
      detail: `Нужны один раз для загрузки Android и создания телефона. Папка: ${config.sdkRoot}`,
      done: setup.hasCmdline,
      active: setup.currentStep === 1,
      lockedHint: null,
      primaryLabel: 'Скачать cmdline-tools',
      primaryDisabled: busy || !isTauri,
      onPrimary: onDownloadTools,
      secondaryLabel: `Выбрать диск (${config.sdkRoot.slice(0, 2) || 'D:'})`,
      onSecondary: onOpenSetup,
      showProgress: sdkBusy && setup.currentStep === 1,
    },
    {
      id: 2 as const,
      title: 'Установить эмулятор и образ Android 14',
      detail: 'Автоматически скачаются adb, эмулятор и образ Android API 34 (~5–9 ГБ, один раз).',
      done: setup.hasEmulatorAndImage,
      active: setup.currentStep === 2,
      lockedHint: 'Откроется после шага 1',
      primaryLabel: 'Установить эмулятор и Android 14',
      primaryDisabled: busy || !isTauri,
      onPrimary: () => onInstallPreset(DEFAULT_EMULATOR_PACKAGES),
      secondaryLabel: 'Другие наборы',
      onSecondary: onOpenSetup,
      showProgress: sdkBusy && setup.currentStep === 2,
    },
    {
      id: 3 as const,
      title: 'Создать виртуальный телефон',
      detail: `Создастся профиль Pixel_API${defaultApiLevel} на диске ${config.avdHome}.`,
      done: setup.hasAvd,
      active: setup.currentStep === 3,
      lockedHint: !setup.hasCmdline ? 'Откроется после шагов 1 и 2' : 'Откроется после шага 2',
      primaryLabel: `Создать Pixel_API${defaultApiLevel}`,
      primaryDisabled: busy || !isTauri,
      onPrimary: () => void onCreateAvd(`Pixel_API${defaultApiLevel}`, defaultApiLevel),
      secondaryLabel: 'Настроить имя / API',
      onSecondary: () => setShowCreate(true),
      showProgress: false,
    },
    {
      id: 4 as const,
      title: 'Запустить телефон',
      detail: 'Откроется окно Android-смартфона (или подключите реальный телефон по USB).',
      done: setup.hasDevice,
      active: setup.currentStep === 4,
      lockedHint: 'Откроется после шага 3',
      primaryLabel: avds[0] ? `Запустить ${avds[0]}` : 'Запустить',
      primaryDisabled: busy || !avds[0],
      onPrimary: () => {
        if (avds[0]) onStartAvd(avds[0], ramMb, headless);
      },
      secondaryLabel: null,
      onSecondary: null,
      showProgress: false,
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Устройства
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Запущенные эмуляторы, реальные телефоны по USB/Wi-Fi и сохранённые профили AVD.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={createBlocked}
            title={
              createBlocked
                ? 'Сначала выполните шаги 1 и 2 (скачайте cmdline-tools и образ Android).'
                : undefined
            }
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Новый AVD
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-[#22a06b] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1c8a5c] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
            Обновить
          </button>
        </div>
      </div>

      {setup.needsSetup && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#151b24]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Пошаговая настройка
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {setup.currentStep === 1 && 'Сейчас всё с нуля — начните с шага 1, остальные откроются сами.'}
                {setup.currentStep === 2 && 'Отлично! Теперь скачайте эмулятор и систему Android.'}
                {setup.currentStep === 3 && 'Почти готово! Создайте свой первый виртуальный телефон.'}
                {setup.currentStep === 4 && 'Всё установлено — осталось запустить телефон.'}
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {setup.completedCount} из 4 готово
            </span>
          </div>

          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full bg-[#22a06b] transition-[width] duration-300"
              style={{ width: `${Math.max(progressPct, 4)}%` }}
            />
          </div>

          <ol className="mt-5 space-y-3">
            {wizardSteps.map((step) => {
              const isLocked = !step.done && !step.active;
              return (
                <li
                  key={step.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    step.active
                      ? 'border-[#22a06b]/60 bg-[#22a06b]/5 dark:border-[#22a06b]/50 dark:bg-[#22a06b]/8'
                      : step.done
                        ? 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-[#11161e]'
                        : 'border-slate-200/80 bg-white opacity-70 dark:border-slate-800/80 dark:bg-[#131821]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3.5">
                      <span
                        className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-semibold tabular-nums ${
                          step.done
                            ? 'bg-[#22a06b] text-white'
                            : step.active
                              ? 'bg-[#22a06b]/15 text-[#167a50] ring-1 ring-[#22a06b]/40 dark:text-[#5ad49a]'
                              : 'border border-slate-300 text-slate-400 dark:border-slate-700 dark:text-slate-500'
                        }`}
                      >
                        {step.done ? (
                          <Check className="h-4 w-4" />
                        ) : isLocked ? (
                          <Lock className="h-3.5 w-3.5" />
                        ) : (
                          step.id
                        )}
                      </span>
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold ${
                            step.done
                              ? 'text-slate-500 line-through dark:text-slate-400'
                              : isLocked
                                ? 'text-slate-600 dark:text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {step.title}
                        </div>
                        <div className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                          {isLocked ? step.lockedHint : step.detail}
                        </div>
                      </div>
                    </div>

                    {step.active && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {step.secondaryLabel && step.onSecondary && (
                          <button
                            type="button"
                            onClick={step.onSecondary}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-[#0f131a] dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            {step.secondaryLabel}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={step.primaryDisabled}
                          onClick={step.onPrimary}
                          className="inline-flex items-center gap-2 rounded-lg bg-[#22a06b] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1c8a5c] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {step.showProgress && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          {step.primaryLabel}
                        </button>
                      </div>
                    )}
                  </div>

                  {step.showProgress && progress && (
                    <div className="mt-3 space-y-1.5 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-700 dark:text-slate-300">{progress.message}</span>
                        <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                          {progress.percent}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full bg-[#22a06b] transition-[width] duration-200"
                          style={{ width: `${Math.max(3, Math.min(100, progress.percent))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          {!isTauri && mode === 'disconnected' && (
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
              Кнопки загрузки активны в настольной версии POS Droid на Windows.
            </p>
          )}
        </section>
      )}

      {mode === 'disconnected' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#151b24]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Подключение к локальному POS Droid
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Сейчас интерфейс открыт в браузере без локального Windows-движка Tauri. Запустите POS Droid
            на компьютере и подключитесь к его локальному API — или просмотрите все разделы и
            скопируйте контракт для POS agent.
          </p>
          <form
            className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              if (!urlInput.trim() || !tokenInput.trim()) return;
              onConnectHttp({ baseUrl: urlInput.trim(), token: tokenInput.trim() });
            }}
          >
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="http://127.0.0.1:47210"
              aria-label="Адрес локального API"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-[#0f131a] dark:text-slate-100"
            />
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Bearer-токен из config.json"
              aria-label="Bearer-токен"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-[#0f131a] dark:text-slate-100"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              Подключиться
            </button>
          </form>
        </section>
      )}

      {mode === 'http' && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <span>
            Подключено по HTTP API: <span className="font-mono text-slate-900 dark:text-slate-200">{httpUrl}</span>
          </span>
          <button
            type="button"
            onClick={onDisconnectHttp}
            className="text-sm font-medium text-slate-700 underline-offset-4 hover:underline whitespace-nowrap shrink-0 dark:text-slate-300"
          >
            Отключиться
          </button>
        </div>
      )}

      {showCreate && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#151b24]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Создание виртуального устройства (AVD)
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Используется установленный образ <span className="font-mono">google_apis;x86_64</span> и профиль Pixel 6.
          </p>
          <form
            className="mt-4 grid gap-4 sm:grid-cols-[1fr_180px_auto]"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newAvdName.trim()) return;
              const ok = await onCreateAvd(newAvdName.trim(), newAvdApi);
              if (ok) setShowCreate(false);
            }}
          >
            <label className="block space-y-1.5 text-sm">
              <span className="text-slate-700 dark:text-slate-300">Имя устройства</span>
              <input
                type="text"
                value={newAvdName}
                onChange={(e) => setNewAvdName(e.target.value)}
                pattern="[A-Za-z0-9._-]+"
                placeholder="Pixel_API34"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0f131a] dark:text-slate-100"
              />
            </label>
            <label className="block space-y-1.5 text-sm">
              <span className="text-slate-700 dark:text-slate-300">Версия Android API</span>
              <select
                value={newAvdApi}
                onChange={(e) => setNewAvdApi(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-[#0f131a] dark:text-slate-100"
              >
                {[33, 34, 35].map((api) => {
                  const installed =
                    !isTauri || setup.installedApiLevels.length === 0 || setup.installedApiLevels.includes(api);
                  return (
                    <option key={api} value={api} disabled={!installed}>
                      API {api}{!installed ? ' (не скачан)' : ''}
                    </option>
                  );
                })}
              </select>
            </label>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                disabled={busy || createBlocked}
                className="rounded-lg bg-[#22a06b] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1c8a5c] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Создать
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Отмена
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Подключённые сейчас
          </h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {devices.length} активных
          </span>
        </div>

        {devices.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-9 text-center dark:border-slate-800 dark:bg-[#151b24]">
            <MonitorSmartphone className="mx-auto h-7 w-7 text-slate-400 dark:text-slate-500" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
              Активных устройств пока нет
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {setup.hasAvd
                ? 'Запустите виртуальный профиль ниже или подключите телефон с отладкой по USB.'
                : 'Подключите реальный телефон по USB или завершите шаги настройки выше.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151b24]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Устройство</th>
                  <th className="px-4 py-3">Тип</th>
                  <th className="px-4 py-3">Android</th>
                  <th className="px-4 py-3">Состояние</th>
                  <th className="px-4 py-3 text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {devices.map((d) => {
                  const isActive = selectedSerial === d.serial;
                  return (
                    <tr
                      key={d.serial}
                      onClick={() => onSelectSerial(d.serial)}
                      className={`cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#22a06b]/10 dark:bg-[#22a06b]/15'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <Smartphone className="h-4 w-4 shrink-0 text-slate-400" />
                          <div>
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {d.model || d.serial}
                            </div>
                            <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                              {d.serial}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {d.kind === 'emulator' ? 'Эмулятор' : 'Телефон'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 tabular-nums dark:text-slate-300">
                        {d.androidVersion || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            d.state === 'device'
                              ? 'text-[#16a34a] dark:text-[#4ade80]'
                              : 'text-[#d97706] dark:text-[#fbbf24]'
                          }
                        >
                          {d.state === 'device' ? 'Готов' : d.state}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {d.kind === 'emulator' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onStopDevice(d.serial);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Square className="h-3 w-3" />
                            Остановить
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {(avds.length > 0 || !setup.needsSetup) && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Виртуальные профили (AVD)
            </h2>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
                {ramChoices.map((mb) => (
                  <button
                    key={mb}
                    type="button"
                    onClick={() => setRamMb(mb)}
                    className={`rounded-md px-2.5 py-1 font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                      ramMb === mb
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {mb / 1024} ГБ
                  </button>
                ))}
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={headless}
                  onChange={(e) => setHeadless(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#22a06b]"
                />
                Без окна (для агента)
              </label>
            </div>
          </div>

          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#151b24]">
            {avds.map((name) => (
              <div key={name} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div>
                  <div className="font-mono text-sm font-medium text-slate-900 dark:text-slate-100">
                    {name}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    Лимит при запуске: {ramMb / 1024} ГБ ОЗУ · GPU auto · {headless ? 'фоновый режим' : 'с окном'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onStartAvd(name, ramMb, headless)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#22a06b] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1c8a5c] disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <Play className="h-3.5 w-3.5" />
                  Запустить
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
