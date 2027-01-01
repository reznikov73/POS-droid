import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Loader2,
  Lock,
  MonitorSmartphone,
  Play,
  Plus,
  RefreshCw,
  Smartphone,
  Square,
  Monitor,
  RotateCcw,
  Trash2,
} from 'lucide-react';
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
  onStartAvd: (name: string, ramMb: number, headless: boolean, opts?: { coldBoot?: boolean; wipeData?: boolean }) => void;
  onLaunchScrcpy: (serial: string | null) => void;
  onStopDevice: (serial: string) => void;
  onCreateAvd: (name: string, apiLevel: number) => Promise<boolean>;
  onDeleteAvd: (name: string) => void;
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

const AVD_NAME_RE = /^[A-Za-z0-9._-]+$/;

function deviceStateLabel(state: string): string {
  if (state === 'device') return 'Запущен';
  if (state === 'offline') return 'Загружается…';
  if (state === 'unauthorized') return 'Нужен доступ USB';
  return state;
}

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
  onLaunchScrcpy,
  onStopDevice,
  onCreateAvd,
  onDeleteAvd,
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
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmWipe, setConfirmWipe] = useState<string | null>(null);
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

  const trimmedNewName = newAvdName.trim();
  const newNameError =
    trimmedNewName.length === 0
      ? 'Укажите имя устройства.'
      : !AVD_NAME_RE.test(trimmedNewName)
        ? 'Только латинские буквы, цифры, точка, _ и - (например: Pixel_API34).'
        : null;

  // Связываем сохранённые профили AVD с реально запущенными эмуляторами.
  const runningByAvd = useMemo(() => {
    const map = new Map<string, DeviceInfo>();
    for (const d of devices) {
      if (d.avdName) {
        map.set(d.avdName.toLowerCase(), d);
      }
    }
    return map;
  }, [devices]);

  const runningCount = devices.length;
  const stoppedAvdCount = avds.filter((name) => !runningByAvd.has(name.toLowerCase())).length;

  const wizardSteps = [
    {
      id: 1 as const,
      title: 'Скачать инструменты Google (cmdline-tools)',
      detail: `Папка: ${config.sdkRoot}`,
      done: setup.hasCmdline,
      active: setup.currentStep === 1,
      lockedHint: null,
      primaryLabel: 'Скачать cmdline-tools',
      primaryDisabled: busy || !isTauri,
      onPrimary: onDownloadTools,
      secondaryLabel: `Диск ${config.sdkRoot.slice(0, 2) || 'D:'}`,
      onSecondary: onOpenSetup,
      showProgress: sdkBusy && setup.currentStep === 1,
    },
    {
      id: 2 as const,
      title: 'Установить эмулятор и образ Android 14',
      detail: 'adb, emulator и API 34 (~5–9 ГБ, один раз).',
      done: setup.hasEmulatorAndImage,
      active: setup.currentStep === 2,
      lockedHint: 'После шага 1',
      primaryLabel: 'Установить',
      primaryDisabled: busy || !isTauri,
      onPrimary: () => onInstallPreset(DEFAULT_EMULATOR_PACKAGES),
      secondaryLabel: 'Наборы',
      onSecondary: onOpenSetup,
      showProgress: sdkBusy && setup.currentStep === 2,
    },
    {
      id: 3 as const,
      title: 'Создать виртуальный телефон',
      detail: `Профиль Pixel_API${defaultApiLevel} в ${config.avdHome}.`,
      done: setup.hasAvd,
      active: setup.currentStep === 3,
      lockedHint: !setup.hasCmdline ? 'После шагов 1–2' : 'После шага 2',
      primaryLabel: `Создать Pixel_API${defaultApiLevel}`,
      primaryDisabled: busy || !isTauri,
      onPrimary: () => void onCreateAvd(`Pixel_API${defaultApiLevel}`, defaultApiLevel),
      secondaryLabel: 'Настроить',
      onSecondary: () => setShowCreate(true),
      showProgress: false,
    },
    {
      id: 4 as const,
      title: 'Запустить телефон',
      detail: 'Откроется эмулятор (или подключите по USB).',
      done: setup.hasDevice,
      active: setup.currentStep === 4,
      lockedHint: 'После шага 3',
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
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/90 pb-2 dark:border-[#1f2733]">
        <div className="min-w-0">
          <h1 className="text-[14px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Устройства
            <span className="ml-2 text-[11.5px] font-normal text-slate-500 tabular-nums dark:text-slate-400">
              {runningCount} запущено · {stoppedAvdCount} остановлено
            </span>
          </h1>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={createBlocked}
            title={
              createBlocked
                ? 'Сначала выполните шаги 1 и 2 (скачайте cmdline-tools и образ Android).'
                : undefined
            }
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:bg-[#131922] dark:text-slate-200 dark:hover:bg-[#1a222f]"
          >
            <Plus className="h-3.5 w-3.5" />
            Новый AVD
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={busy}
            className="inline-flex h-7 items-center gap-1.5 rounded-md bg-[#22a06b] px-2.5 text-[11.5px] font-medium text-white transition-colors hover:bg-[#1c8a5c] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3 w-3 ${busy ? 'animate-spin' : ''}`} />
            Обновить
          </button>
        </div>
      </div>

      {setup.needsSetup && (
        <section className="overflow-hidden rounded-lg border border-slate-200/90 bg-white dark:border-[#1f2733] dark:bg-[#131922]">
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <div className="min-w-0">
              <span className="text-[12px] font-semibold text-slate-900 dark:text-slate-100">
                Пошаговая настройка
              </span>
              <span className="ml-2 text-[11.5px] text-slate-500 dark:text-slate-400">
                {setup.currentStep === 1 && 'начните с шага 1'}
                {setup.currentStep === 2 && 'скачайте эмулятор и Android'}
                {setup.currentStep === 3 && 'создайте виртуальный телефон'}
                {setup.currentStep === 4 && 'осталось запустить телефон'}
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0 dark:text-slate-400">
              {setup.completedCount}/4
            </span>
          </div>
          <div className="h-1 w-full bg-slate-100 dark:bg-[#1a222f]">
            <div
              className="h-full bg-[#22a06b] transition-[width] duration-300"
              style={{ width: `${Math.max(progressPct, 4)}%` }}
            />
          </div>
          <ol className="divide-y divide-slate-100 dark:divide-[#1a222d]">
            {wizardSteps.map((step) => {
              const isLocked = !step.done && !step.active;
              return (
                <li
                  key={step.id}
                  className={`px-3 py-2 transition-colors ${
                    step.active
                      ? 'bg-[#22a06b]/6 dark:bg-[#22a06b]/10'
                      : isLocked
                        ? 'opacity-60'
                        : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[10.5px] font-semibold tabular-nums ${
                          step.done
                            ? 'bg-[#22a06b] text-white'
                            : step.active
                              ? 'bg-[#22a06b]/15 text-[#167a50] ring-1 ring-[#22a06b]/40 dark:text-[#5ad49a]'
                              : 'border border-slate-300 text-slate-400 dark:border-slate-700 dark:text-slate-500'
                        }`}
                      >
                        {step.done ? (
                          <Check className="h-3 w-3" />
                        ) : isLocked ? (
                          <Lock className="h-2.5 w-2.5" />
                        ) : (
                          step.id
                        )}
                      </span>
                      <div className="min-w-0">
                        <div
                          className={`truncate text-[12px] font-medium ${
                            step.done
                              ? 'text-slate-500 line-through dark:text-slate-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {step.title}
                        </div>
                        <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {isLocked ? step.lockedHint : step.detail}
                        </div>
                      </div>
                    </div>
                    {step.active && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {step.secondaryLabel && step.onSecondary && (
                          <button
                            type="button"
                            onClick={step.onSecondary}
                            className="h-6 rounded border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:bg-[#0d1117] dark:text-slate-200 dark:hover:bg-[#1a222f]"
                          >
                            {step.secondaryLabel}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={step.primaryDisabled}
                          onClick={step.onPrimary}
                          className="inline-flex h-6 items-center gap-1 rounded bg-[#22a06b] px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#1c8a5c] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {step.showProgress && <Loader2 className="h-3 w-3 animate-spin" />}
                          {step.primaryLabel}
                        </button>
                      </div>
                    )}
                  </div>
                  {step.showProgress && progress && (
                    <div className="mt-2 space-y-1 pl-7">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate text-slate-600 dark:text-slate-300">
                          {progress.message}
                        </span>
                        <span className="font-mono text-slate-500 tabular-nums shrink-0 dark:text-slate-400">
                          {progress.percent}%
                        </span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1a222f]">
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
            <div className="border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-500 dark:border-[#1a222d] dark:text-slate-400">
              Кнопки загрузки активны в настольной версии POS Droid на Windows.
            </div>
          )}
        </section>
      )}

      {mode === 'disconnected' && (
        <section className="rounded-lg border border-slate-200/90 bg-white p-3 dark:border-[#1f2733] dark:bg-[#131922]">
          <div className="text-[12px] font-semibold text-slate-900 dark:text-slate-100">
            Подключение к локальному POS Droid
          </div>
          <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
            Интерфейс открыт без Tauri-движка. Укажите адрес и токен из config.json для живой работы.
          </p>
          <form
            className="mt-2.5 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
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
              className="h-7 rounded-md border border-slate-200 bg-slate-50 px-2.5 font-mono text-[11.5px] text-slate-900 placeholder:text-slate-400 dark:border-[#242f3d] dark:bg-[#0d1117] dark:text-slate-100"
            />
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Bearer-токен из config.json"
              aria-label="Bearer-токен"
              className="h-7 rounded-md border border-slate-200 bg-slate-50 px-2.5 font-mono text-[11.5px] text-slate-900 placeholder:text-slate-400 dark:border-[#242f3d] dark:bg-[#0d1117] dark:text-slate-100"
            />
            <button
              type="submit"
              className="h-7 rounded-md bg-slate-900 px-3 text-[11.5px] font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              Подключиться
            </button>
          </form>
        </section>
      )}

      {mode === 'http' && (
        <div className="flex items-center justify-between gap-2 border-b border-slate-200/90 pb-2 text-[11.5px] text-slate-500 dark:border-[#1f2733] dark:text-slate-400">
          <span>
            HTTP API: <span className="font-mono text-slate-900 dark:text-slate-200">{httpUrl}</span>
          </span>
          <button
            type="button"
            onClick={onDisconnectHttp}
            className="font-medium text-slate-700 hover:underline whitespace-nowrap shrink-0 dark:text-slate-300"
          >
            Отключиться
          </button>
        </div>
      )}

      {showCreate && (
        <section className="rounded-lg border border-slate-200/90 bg-white p-3 dark:border-[#1f2733] dark:bg-[#131922]">
          <div className="text-[12px] font-semibold text-slate-900 dark:text-slate-100">
            Новый виртуальный профиль (AVD)
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Образ <span className="font-mono">google_apis;x86_64</span> · профиль Pixel 6.
          </p>
          <form
            className="mt-2.5 grid gap-2 sm:grid-cols-[1fr_115px_auto]"
            onSubmit={async (e) => {
              e.preventDefault();
              if (newNameError) return;
              const ok = await onCreateAvd(trimmedNewName, newAvdApi);
              if (ok) setShowCreate(false);
            }}
          >
            <input
              type="text"
              value={newAvdName}
              onChange={(e) => setNewAvdName(e.target.value)}
              placeholder="Pixel_API34"
              aria-label="Имя устройства"
              className={`h-7 w-full rounded-md border bg-slate-50 px-2.5 font-mono text-[11.5px] text-slate-900 dark:bg-[#0d1117] dark:text-slate-100 ${
                newNameError
                  ? 'border-amber-400 dark:border-amber-500/70'
                  : 'border-slate-200 dark:border-[#242f3d]'
              }`}
            />
            <select
              value={newAvdApi}
              onChange={(e) => setNewAvdApi(Number(e.target.value))}
              aria-label="Версия Android API"
              className="h-7 w-full rounded-md border border-slate-200 bg-slate-50 px-2 font-mono text-[11.5px] text-slate-900 tabular-nums dark:border-[#242f3d] dark:bg-[#0d1117] dark:text-slate-100"
            >
              {[33, 34, 35].map((api) => {
                const installed =
                  !isTauri ||
                  setup.installedApiLevels.length === 0 ||
                  setup.installedApiLevels.includes(api);
                return (
                  <option key={api} value={api} disabled={!installed}>
                    API {api}
                    {!installed ? ' (нет)' : ''}
                  </option>
                );
              })}
            </select>
            <div className="flex items-center gap-1.5">
              <button
                type="submit"
                disabled={busy || createBlocked || Boolean(newNameError)}
                className="h-7 rounded-md bg-[#22a06b] px-3 text-[11.5px] font-medium text-white transition-colors hover:bg-[#1c8a5c] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Создать
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="h-7 rounded-md border border-slate-200 px-2.5 text-[11.5px] font-medium text-slate-600 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:text-slate-300 dark:hover:bg-[#1a222f]"
              >
                Отмена
              </button>
            </div>
          </form>
          {newNameError ? (
            <p className="mt-1.5 text-[11px] text-[#d97706] dark:text-[#fbbf24]">
              {newNameError}
            </p>
          ) : (
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Допустимы: латинские буквы, цифры, точка, _ и -.
            </p>
          )}
        </section>
      )}

      <section className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">
            Запущены сейчас
          </h2>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {runningCount}
          </span>
        </div>
        {devices.length === 0 ? (
          <div className="rounded-lg border border-slate-200/90 bg-white px-4 py-4 text-center dark:border-[#1f2733] dark:bg-[#131922]">
            <MonitorSmartphone className="mx-auto h-5 w-5 text-slate-400 dark:text-slate-500" />
            <p className="mt-1 text-[12px] font-medium text-slate-700 dark:text-slate-200">
              Сейчас ничего не запущено
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {setup.hasAvd
                ? 'Нажмите «Запустить» у нужного профиля ниже или подключите телефон по USB.'
                : 'Подключите телефон по USB или завершите настройку выше.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200/90 bg-white dark:border-[#1f2733] dark:bg-[#131922]">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-slate-200/90 text-[11px] font-medium text-slate-500 dark:border-[#1f2733] dark:text-slate-400">
                <tr>
                  <th className="px-3 py-1.5">Устройство</th>
                  <th className="px-3 py-1.5">Тип</th>
                  <th className="px-3 py-1.5">Android</th>
                  <th className="px-3 py-1.5">Статус</th>
                  <th className="px-3 py-1.5 text-right">Действие</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1a222d]">
                {devices.map((d) => {
                  const isActive = selectedSerial === d.serial;
                  const title = d.avdName || d.model || d.serial;
                  return (
                    <tr
                      key={d.serial}
                      onClick={() => onSelectSerial(d.serial)}
                      className={`cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#22a06b]/10 dark:bg-[#22a06b]/14'
                          : 'hover:bg-slate-50 dark:hover:bg-[#18202c]'
                      }`}
                    >
                      <td className="px-3 py-1.5">
                        <div className="flex items-center gap-2">
                          <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#22a06b]" />
                          <div className="min-w-0">
                            <span
                              title={title}
                              className="inline-block max-w-[200px] truncate align-bottom font-medium text-slate-900 dark:text-slate-100"
                            >
                              {title}
                            </span>
                            <span className="block font-mono text-[10.5px] text-slate-500 sm:ml-2 sm:inline sm:text-[11px] dark:text-slate-400">
                              {d.serial}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-1.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {d.kind === 'emulator' ? 'Эмулятор' : 'Телефон'}
                      </td>
                      <td className="px-3 py-1.5 whitespace-nowrap font-mono text-slate-600 tabular-nums dark:text-slate-300">
                        {d.androidVersion || '—'}
                      </td>
                      <td className="px-3 py-1.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 ${
                            d.state === 'device'
                              ? 'text-[#16a34a] dark:text-[#4ade80]'
                              : 'text-[#d97706] dark:text-[#fbbf24]'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              d.state === 'device'
                                ? 'bg-[#16a34a] dark:bg-[#4ade80]'
                                : 'bg-[#d97706] dark:bg-[#fbbf24] animate-pulse'
                            }`}
                          />
                          {deviceStateLabel(d.state)}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-right whitespace-nowrap">
                        {d.kind === 'physical' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onLaunchScrcpy(d.serial);
                            }}
                            title="Открыть живой экран телефона через scrcpy"
                            className="inline-flex h-6 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-[#22a06b] hover:text-[#16a34a] whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:bg-[#0d1117] dark:text-slate-200 dark:hover:border-[#22a06b] dark:hover:text-[#4ade80]"
                          >
                            <Monitor className="h-3 w-3" />
                            Экран
                          </button>
                        )}
                        {d.kind === 'emulator' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onStopDevice(d.serial);
                            }}
                            className="inline-flex h-6 items-center gap-1.5 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 text-[11px] font-medium text-rose-600 transition-colors hover:border-rose-600 hover:bg-rose-600 hover:text-white whitespace-nowrap shrink-0 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:border-rose-500 dark:hover:bg-rose-600 dark:hover:text-white"
                          >
                            <Square className="h-2.5 w-2.5 fill-current" />
                            Стоп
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
        <section className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">
              Сохранённые профили (AVD)
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-0.5 rounded-md bg-slate-200/70 p-0.5 dark:bg-[#131922]">
                {ramChoices.map((mb) => (
                  <button
                    key={mb}
                    type="button"
                    onClick={() => setRamMb(mb)}
                    className={`rounded px-2 py-0.5 font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                      ramMb === mb
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#222c3a] dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {mb / 1024} ГБ
                  </button>
                ))}
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={headless}
                  onChange={(e) => setHeadless(e.target.checked)}
                  className="h-3 w-3 accent-[#22a06b]"
                />
                Без окна
              </label>
            </div>
          </div>
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200/90 bg-white dark:divide-[#1a222d] dark:border-[#1f2733] dark:bg-[#131922]">
            {avds.map((name) => {
              const running = runningByAvd.get(name.toLowerCase()) ?? null;
              const isRunning = running !== null;
              const isBooting = running !== null && running.state !== 'device';
              const confirming = confirmDelete === name;
              return (
                <div
                  key={name}
                  className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 transition-colors ${
                    isRunning ? 'bg-[#22a06b]/6 dark:bg-[#22a06b]/8' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-[12px] font-medium text-slate-900 dark:text-slate-100">
                      {name}
                    </div>
                    <div className="text-[11px] tabular-nums">
                      {isRunning ? (
                        <span
                          className={`inline-flex items-center gap-1.5 ${
                            isBooting
                              ? 'text-[#d97706] dark:text-[#fbbf24]'
                              : 'text-[#16a34a] dark:text-[#4ade80]'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isBooting
                                ? 'bg-[#d97706] dark:bg-[#fbbf24] animate-pulse'
                                : 'bg-[#16a34a] dark:bg-[#4ade80]'
                            }`}
                          />
                          {deviceStateLabel(running.state)} · {running.serial}
                          {running.androidVersion ? ` · Android ${running.androidVersion}` : ''}
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          Остановлен · {ramMb / 1024} ГБ ОЗУ · {headless ? 'без окна' : 'с окном'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {confirming ? (
                      <>
                        <span className="text-[11px] text-slate-600 dark:text-slate-300">
                          Удалить?
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setConfirmDelete(null);
                            onDeleteAvd(name);
                          }}
                          className="h-7 rounded-md bg-[#dc2626] px-2.5 text-[11px] font-medium text-white transition-colors hover:bg-[#b91c1c] disabled:opacity-60 whitespace-nowrap"
                        >
                          Да
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(null)}
                          className="h-7 rounded-md border border-slate-200 px-2 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-[#242f3d] dark:text-slate-300 dark:hover:bg-[#1a222f]"
                        >
                          Нет
                        </button>
                      </>
                    ) : isRunning ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onStopDevice(running.serial)}
                          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 text-[11.5px] font-medium text-rose-600 transition-colors hover:border-rose-600 hover:bg-rose-600 hover:text-white disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:border-rose-500 dark:hover:bg-rose-600 dark:hover:text-white"
                        >
                          <Square className="h-2.5 w-2.5 fill-current" />
                          Стоп
                        </button>
                        <button
                          type="button"
                          disabled
                          title="Сначала остановите устройство, потом удаляйте"
                          aria-label={`Удалить ${name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-400 opacity-45 cursor-not-allowed dark:border-[#242f3d]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        {confirmWipe === name ? (
                          <>
                            <span className="text-[11px] text-amber-600 dark:text-amber-400">
                              Сбросить данные?
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setConfirmWipe(null);
                                onStartAvd(name, ramMb, headless, { wipeData: true });
                              }}
                              className="h-7 rounded-md bg-amber-600 px-2.5 text-[11px] font-medium text-white transition-colors hover:bg-amber-700 disabled:opacity-60 whitespace-nowrap"
                            >
                              Да
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmWipe(null)}
                              className="h-7 rounded-md border border-slate-200 px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap dark:border-[#242f3d] dark:text-slate-300 dark:hover:bg-[#1a222f]"
                            >
                              Нет
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onStartAvd(name, ramMb, headless)}
                              className="inline-flex h-7 items-center gap-1.5 rounded-md bg-[#22a06b] px-2.5 text-[11.5px] font-medium text-white transition-colors hover:bg-[#1c8a5c] disabled:opacity-60 whitespace-nowrap shrink-0"
                            >
                              <Play className="h-3 w-3" />
                              Запустить
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onStartAvd(name, ramMb, headless, { coldBoot: true })}
                              title="Cold Boot — холодный запуск без снимка состояния"
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:text-slate-300 dark:hover:bg-[#1a222f]"
                            >
                              Cold
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmWipe(name)}
                              title="Сброс данных эмулятора (Wipe Data) при запуске"
                              aria-label={`Сбросить ${name}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 transition-colors hover:border-amber-400 hover:bg-amber-50 hover:text-amber-600 disabled:opacity-50 dark:border-[#242f3d] dark:text-slate-400 dark:hover:border-amber-700 dark:hover:bg-amber-950/30 dark:hover:text-amber-400"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={busy || !isTauri}
                          onClick={() => setConfirmDelete(name)}
                          title={`Удалить профиль ${name}`}
                          aria-label={`Удалить ${name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-[#dc2626] disabled:opacity-50 dark:border-[#242f3d] dark:text-slate-400 dark:hover:border-red-900/60 dark:hover:bg-red-950/30 dark:hover:text-[#f87171]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
