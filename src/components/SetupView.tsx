import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { SDK_PRESETS, validateAndroidPathLocal } from '../lib/bridge';
import { computeSetupStatus } from '../lib/setupState';
import type { AppConfig, BackendMode, EnvironmentReport, InstallProgress, ScrcpyStatus } from '../lib/types';

interface SetupViewProps {
  mode: BackendMode;
  config: AppConfig;
  environment: EnvironmentReport | null;
  avdsCount: number;
  progress: InstallProgress | null;
  busy: boolean;
  scrcpyStatus: ScrcpyStatus | null;
  onSavePaths: (sdkRoot: string, avdHome: string) => void;
  onDownloadTools: () => void;
  onInstallPreset: (packages: string[]) => void;
  onInstallScrcpy: () => void;
  onClearCache: () => void;
  onSyncEnv: () => void;
  onOpenDevices: () => void;
}

export function SetupView({
  mode,
  config,
  environment,
  avdsCount,
  progress,
  busy,
  scrcpyStatus,
  onSavePaths,
  onDownloadTools,
  onInstallPreset,
  onInstallScrcpy,
  onClearCache,
  onSyncEnv,
  onOpenDevices,
}: SetupViewProps) {
  const [sdkRoot, setSdkRoot] = useState(config.sdkRoot);
  const [avdHome, setAvdHome] = useState(config.avdHome);
  const [presetId, setPresetId] = useState<'phone' | 'emulator' | 'full'>('emulator');

  useEffect(() => {
    setSdkRoot(config.sdkRoot);
    setAvdHome(config.avdHome);
  }, [config.sdkRoot, config.avdHome]);

  const sdkCheck = useMemo(() => validateAndroidPathLocal(sdkRoot), [sdkRoot]);
  const avdCheck = useMemo(() => validateAndroidPathLocal(avdHome), [avdHome]);
  const setup = useMemo(
    () => computeSetupStatus(environment, avdsCount > 0 ? ['_'] : [], []),
    [environment, avdsCount],
  );
  const selectedPreset = SDK_PRESETS.find((p) => p.id === presetId) ?? SDK_PRESETS[1];
  const selectedLetter = sdkRoot.trim().charAt(0).toUpperCase();
  const isSystemDriveSelected =
    /^[A-Z]:/.test(sdkRoot.trim().toUpperCase()) && selectedLetter === 'C';

  const applyDrive = (letter: string) => {
    setSdkRoot(`${letter}:\Android\Sdk`);
    setAvdHome(`${letter}:\Android\avd`);
  };

  const step2Locked = mode === 'tauri' && !setup.hasCmdline;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/90 pb-2 dark:border-[#1f2733]">
        <div className="min-w-0">
          <h1 className="text-[14px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Компоненты SDK
            <span className="ml-2 text-[11.5px] font-normal text-slate-500 dark:text-slate-400">
              образы и кэш на не-системном диске
            </span>
          </h1>
        </div>
        <button
          type="button"
          disabled={busy || mode !== 'tauri'}
          onClick={onClearCache}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:bg-[#131922] dark:text-slate-200 dark:hover:bg-[#1a222f]"
        >
          <Trash2 className="h-3 w-3" />
          Очистить кэш
        </button>
      </div>

      <section className="rounded-lg border border-slate-200/90 bg-white p-3 dark:border-[#1f2733] dark:bg-[#131922]">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-900 dark:text-slate-100">
          <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
          Диск и пути SDK / AVD
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {environment?.drives?.length
            ? environment.drives.map((drive) => {
                const active = selectedLetter === drive.letter;
                return (
                  <button
                    key={drive.letter}
                    type="button"
                    onClick={() => applyDrive(drive.letter)}
                    className={`rounded-md border px-2.5 py-1 text-left transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-[#22a06b] bg-[#22a06b]/12 text-slate-900 dark:text-slate-100'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#242f3d] dark:bg-[#0d1117] dark:text-slate-200 dark:hover:bg-[#1a222f]'
                    }`}
                  >
                    <span className="font-mono text-[11px] font-semibold tabular-nums">
                      {drive.letter}:{drive.label ? ` ${drive.label}` : ''}
                    </span>
                    <span className="ml-1.5 font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
                      {drive.freeGb} ГБ
                      {drive.recommended ? ' · реком.' : drive.isSystem ? ' · сист.' : ''}
                    </span>
                  </button>
                );
              })
            : ['D', 'E', 'F', 'C'].map((letter) => {
                const active = selectedLetter === letter;
                return (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => applyDrive(letter)}
                    className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-[#22a06b] bg-[#22a06b]/12 text-slate-900 dark:text-slate-100'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#242f3d] dark:bg-[#0d1117] dark:text-slate-300 dark:hover:bg-[#1a222f]'
                    }`}
                  >
                    {letter}:\Android{letter === 'C' ? ' (сист.)' : ''}
                  </button>
                );
              })}
        </div>

        {isSystemDriveSelected && (
          <p className="mt-1.5 text-[11px] text-[#d97706] dark:text-[#fbbf24]">
            Выбран системный диск C:. Образы и кэш занимают 5–12 ГБ — лучше выбрать D: или E:.
          </p>
        )}

        <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Папка Android SDK
            </label>
            <input
              type="text"
              value={sdkRoot}
              onChange={(e) => setSdkRoot(e.target.value)}
              className="h-7 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 font-mono text-[11.5px] text-slate-900 dark:border-[#242f3d] dark:bg-[#0d1117] dark:text-slate-100"
            />
            {sdkCheck.warnings.map((w, i) => (
              <p key={i} className="text-[11px] text-[#d97706] dark:text-[#fbbf24]">
                {w}
              </p>
            ))}
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Папка профилей AVD
            </label>
            <input
              type="text"
              value={avdHome}
              onChange={(e) => setAvdHome(e.target.value)}
              className="h-7 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 font-mono text-[11.5px] text-slate-900 dark:border-[#242f3d] dark:bg-[#0d1117] dark:text-slate-100"
            />
            {avdCheck.warnings.map((w, i) => (
              <p key={i} className="text-[11px] text-[#d97706] dark:text-[#fbbf24]">
                {w}
              </p>
            ))}
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] dark:border-[#1a222d]">
          <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <HardDrive className="h-3 w-3" />
              {selectedLetter || 'D'}:{' '}
              <span className="font-mono text-slate-800 tabular-nums dark:text-slate-200">
                {(() => {
                  const found = environment?.drives?.find(
                    (d) => d.letter === selectedLetter,
                  )?.freeGb;
                  const gb = found ?? environment?.diskFreeGb;
                  return gb != null ? `${gb} ГБ свободно` : 'проверяется на Windows';
                })()}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              WHPX:{' '}
              <span className="text-slate-800 dark:text-slate-200">
                {environment?.virtualizationOk === true
                  ? 'активна'
                  : environment?.virtualizationOk === false
                    ? 'выключена'
                    : 'проверяется'}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy || mode !== 'tauri' || !sdkCheck.valid}
              onClick={onSyncEnv}
              title="Записать ANDROID_HOME, ANDROID_SDK_ROOT, ANDROID_AVD_HOME и обновить пользовательский PATH (без прав администратора)"
              className="h-7 rounded-md border border-slate-200 px-2.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:text-slate-200 dark:hover:bg-[#1a222f]"
            >
              Обновить PATH
            </button>
            <button
              type="button"
              disabled={busy || mode !== 'tauri' || !sdkCheck.valid || !avdCheck.valid}
              onClick={() => onSavePaths(sdkRoot.trim(), avdHome.trim())}
              className="h-7 rounded-md border border-slate-200 px-2.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:text-slate-200 dark:hover:bg-[#1a222f]"
            >
              Сохранить пути
            </button>
          </div>
        </div>
      </section>

      <section className="space-y-2">
        <div className="grid gap-2 sm:grid-cols-3">
          {SDK_PRESETS.map((preset) => {
            const active = preset.id === presetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setPresetId(preset.id)}
                className={`rounded-lg border p-2.5 text-left transition-colors ${
                  active
                    ? 'border-[#22a06b] bg-[#22a06b]/10 dark:bg-[#22a06b]/12'
                    : 'border-slate-200/90 bg-white hover:bg-slate-50 dark:border-[#1f2733] dark:bg-[#131922] dark:hover:bg-[#18202c]'
                }`}
              >
                <div className="text-[12px] font-semibold text-slate-900 dark:text-slate-100">
                  {preset.title}
                </div>
                <div className="mt-0.5 font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
                  {preset.sizeLabel} · {preset.ramLabel}
                </div>
                <p className="mt-1.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                  {preset.summary}
                </p>
              </button>
            );
          })}
        </div>

        <div className="rounded-lg border border-slate-200/90 bg-white p-3 dark:border-[#1f2733] dark:bg-[#131922]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-slate-900 dark:text-slate-100">
                Набор: {selectedPreset.title}
              </div>
              <div className="mt-0.5 truncate font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                {selectedPreset.packages.join(' · ')}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={busy || mode !== 'tauri'}
                onClick={onDownloadTools}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11.5px] font-medium transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 ${
                  !setup.hasCmdline
                    ? 'bg-[#22a06b] text-white hover:bg-[#1c8a5c]'
                    : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-[#242f3d] dark:text-slate-200 dark:hover:bg-[#1a222f]'
                }`}
              >
                {setup.hasCmdline ? (
                  <Check className="h-3 w-3 text-[#22a06b]" />
                ) : busy && !setup.hasCmdline ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Download className="h-3 w-3" />
                )}
                {setup.hasCmdline ? '1. tools готовы' : '1. cmdline-tools'}
              </button>
              <button
                type="button"
                disabled={busy || mode !== 'tauri' || step2Locked}
                title={
                  step2Locked
                    ? 'Сначала выполните шаг 1 — скачайте cmdline-tools.'
                    : undefined
                }
                onClick={() => onInstallPreset(selectedPreset.packages)}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 ${
                  setup.hasCmdline && !setup.hasEmulatorAndImage
                    ? 'bg-[#22a06b] text-white hover:bg-[#1c8a5c]'
                    : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-[#242f3d] dark:text-slate-200 dark:hover:bg-[#1a222f]'
                }`}
              >
                {setup.hasEmulatorAndImage ? (
                  <Check className="h-3 w-3 text-[#22a06b]" />
                ) : (
                  <Download className="h-3 w-3" />
                )}
                {setup.hasEmulatorAndImage ? '2. Пакеты готовы' : '2. Установить пакеты'}
              </button>
            </div>
          </div>

          {step2Locked && (
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Шаг 2 разблокируется сразу после установки cmdline-tools.
            </p>
          )}

          {setup.hasCmdline && setup.hasEmulatorAndImage && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-[#1a222d]">
              <p className="text-[11.5px] text-slate-700 dark:text-slate-300">
                Компоненты готовы — можно создать и запустить виртуальный телефон.
              </p>
              <button
                type="button"
                onClick={onOpenDevices}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-[#22a06b] px-2.5 text-[11.5px] font-medium text-white transition-colors hover:bg-[#1c8a5c] whitespace-nowrap shrink-0"
              >
                К «Устройства»
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}

          {progress && (
            <div className="mt-2.5 space-y-1 border-t border-slate-100 pt-2 dark:border-[#1a222d]">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate text-slate-700 dark:text-slate-300">
                  {progress.message}
                </span>
                <span className="font-mono text-slate-500 tabular-nums shrink-0 dark:text-slate-400">
                  {progress.percent}%
                </span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1a222f]">
                <div
                  className="h-full bg-[#22a06b] transition-[width] duration-200"
                  style={{ width: `${Math.max(2, Math.min(100, progress.percent))}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-lg border border-slate-200/90 bg-white p-3 dark:border-[#1f2733] dark:bg-[#131922]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-900 dark:text-slate-100">
              <Smartphone className="h-3.5 w-3.5 text-slate-400" />
              scrcpy — зеркалирование телефона
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              Показывает экран реального телефона по USB/Wi-Fi. Скачивается с GitHub (~30 МБ)
              прямо в папку SDK — без ручной установки.
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px]">
              <span
                className={
                  scrcpyStatus?.installed
                    ? 'font-medium text-[#16a34a] dark:text-[#4ade80]'
                    : 'font-medium text-slate-500 dark:text-slate-400'
                }
              >
                {scrcpyStatus?.installed
                  ? `Установлен${scrcpyStatus.version ? ` · ${scrcpyStatus.version}` : ''}`
                  : mode === 'tauri'
                    ? 'Не найден'
                    : 'Windows'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[10.5px] break-all text-slate-500 dark:text-slate-400">
                {scrcpyStatus?.path || `${sdkRoot}\\scrcpy\\scrcpy.exe`}
              </span>
            </div>
          </div>
          <button
            type="button"
            disabled={busy || mode !== 'tauri'}
            onClick={onInstallScrcpy}
            title={
              mode !== 'tauri'
                ? 'Установка scrcpy доступна в настольной версии POS Droid (Windows).'
                : undefined
            }
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11.5px] font-medium transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 ${
              !scrcpyStatus?.installed
                ? 'bg-[#22a06b] text-white hover:bg-[#1c8a5c]'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-[#242f3d] dark:text-slate-200 dark:hover:bg-[#1a222f]'
            }`}
          >
            {scrcpyStatus?.installed ? (
              <Check className="h-3 w-3 text-[#22a06b]" />
            ) : busy ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Download className="h-3 w-3" />
            )}
            {scrcpyStatus?.installed ? 'Переустановить scrcpy' : 'Установить scrcpy'}
          </button>
        </div>
      </section>

      <section className="overflow-x-auto rounded-lg border border-slate-200/90 bg-white dark:border-[#1f2733] dark:bg-[#131922]">
        <table className="w-full text-left text-[11.5px]">
          <thead className="border-b border-slate-200/90 text-[11px] font-medium text-slate-500 dark:border-[#1f2733] dark:text-slate-400">
            <tr>
              <th className="px-3 py-1.5">Инструмент</th>
              <th className="px-3 py-1.5">Статус</th>
              <th className="px-3 py-1.5">Путь / образы</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1a222d]">
            {(
              environment?.tools ?? [
                {
                  name: 'adb (platform-tools)',
                  installed: false,
                  path: `${sdkRoot}\\platform-tools\\adb.exe`,
                  version: null,
                },
                {
                  name: 'emulator',
                  installed: false,
                  path: `${sdkRoot}\\emulator\\emulator.exe`,
                  version: null,
                },
                {
                  name: 'sdkmanager (cmdline-tools)',
                  installed: false,
                  path: `${sdkRoot}\\cmdline-tools\\latest\\bin\\sdkmanager.bat`,
                  version: null,
                },
                {
                  name: 'avdmanager (cmdline-tools)',
                  installed: false,
                  path: `${sdkRoot}\\cmdline-tools\\latest\\bin\\avdmanager.bat`,
                  version: null,
                },
                {
                  name: 'scrcpy (телефон по USB/Wi-Fi)',
                  installed: false,
                  path: `${sdkRoot}\\scrcpy\\scrcpy.exe`,
                  version: null,
                },
              ]
            ).map((tool) => (
              <tr key={tool.name}>
                <td className="px-3 py-1.5 font-medium text-slate-900 whitespace-nowrap dark:text-slate-100">
                  {tool.name}
                </td>
                <td className="px-3 py-1.5 whitespace-nowrap">
                  <span
                    className={
                      tool.installed
                        ? 'text-[#16a34a] dark:text-[#4ade80]'
                        : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {tool.installed ? 'Установлен' : mode === 'tauri' ? 'Не найден' : 'Windows'}
                  </span>
                </td>
                <td className="px-3 py-1.5 font-mono text-[10.5px] break-all text-slate-500 dark:text-slate-400">
                  {tool.path}
                </td>
              </tr>
            ))}
            <tr>
              <td className="px-3 py-1.5 font-medium text-slate-900 whitespace-nowrap dark:text-slate-100">
                Образ Android (system-images)
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap">
                <span
                  className={
                    setup.hasImages
                      ? 'text-[#16a34a] dark:text-[#4ade80]'
                      : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {setup.hasImages
                    ? `API ${setup.installedApiLevels.join(', ')}`
                    : mode === 'tauri'
                      ? 'Не скачан'
                      : 'Windows'}
                </span>
              </td>
              <td className="px-3 py-1.5 font-mono text-[10.5px] break-all text-slate-500 dark:text-slate-400">
                {setup.hasImages
                  ? environment?.installedImages.join(', ')
                  : `${sdkRoot}\\system-images\\android-34\\google_apis\\x86_64`}
              </td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}
