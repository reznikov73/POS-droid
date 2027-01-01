import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Download, FolderOpen, HardDrive, Loader2, Trash2 } from 'lucide-react';
import { SDK_PRESETS, validateAndroidPathLocal } from '../lib/bridge';
import { computeSetupStatus } from '../lib/setupState';
import type { AppConfig, BackendMode, EnvironmentReport, InstallProgress } from '../lib/types';

interface SetupViewProps {
  mode: BackendMode;
  config: AppConfig;
  environment: EnvironmentReport | null;
  avdsCount: number;
  progress: InstallProgress | null;
  busy: boolean;
  onSavePaths: (sdkRoot: string, avdHome: string) => void;
  onDownloadTools: () => void;
  onInstallPreset: (packages: string[]) => void;
  onClearCache: () => void;
  onOpenDevices: () => void;
}

export function SetupView({
  mode,
  config,
  environment,
  avdsCount,
  progress,
  busy,
  onSavePaths,
  onDownloadTools,
  onInstallPreset,
  onClearCache,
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
  const isSystemDriveSelected = /^[A-Z]:/.test(sdkRoot.trim().toUpperCase()) && selectedLetter === 'C';
  const applyDrive = (letter: string) => {
    setSdkRoot(`${letter}:\\Android\\Sdk`);
    setAvdHome(`${letter}:\\Android\\avd`);
  };
  const step2Locked = mode === 'tauri' && !setup.hasCmdline;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Компоненты SDK
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Сама оболочка занимает около 20 МБ на Windows. Образы и временные архивы автоматически
            размещаются на самом свободном не-системном диске (не C:).
          </p>
        </div>
        <button
          type="button"
          disabled={busy || mode !== 'tauri'}
          onClick={onClearCache}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <Trash2 className="h-4 w-4" />
          Очистить кэш загрузок
        </button>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#151b24]">
        <div className="flex items-center gap-2">
          <FolderOpen className="h-4 w-4 text-slate-400" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Выбор диска и пути для SDK / AVD
          </h2>
        </div>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          При первом запуске на Windows POS Droid сам выбирает локальный диск (D:, E:, …) с наибольшим
          свободным местом, чтобы не занимать системный диск C:.
        </p>

        <div className="mt-4 space-y-2">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {environment?.drives?.length
              ? 'Найденные локальные диски (выберите для подстановки путей):'
              : 'Быстрый выбор диска (на Windows список и свободные ГБ определяются автоматически):'}
          </div>
          <div className="flex flex-wrap gap-2">
            {environment?.drives?.length
              ? environment.drives.map((drive) => {
                  const active = selectedLetter === drive.letter;
                  return (
                    <button
                      key={drive.letter}
                      type="button"
                      onClick={() => applyDrive(drive.letter)}
                      className={`rounded-lg border px-3 py-2 text-left transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[#22a06b] bg-[#22a06b]/12 text-slate-900 dark:text-slate-100'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0f131a] dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="font-mono text-xs font-semibold tabular-nums">
                        {drive.letter}:
                        {drive.label ? ` ${drive.label}` : ''}
                        {drive.recommended ? ' · рекомендуется' : drive.isSystem ? ' · системный' : ''}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        свободно {drive.freeGb} ГБ{drive.totalGb != null ? ` из ${drive.totalGb} ГБ` : ''}
                      </div>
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
                      className={`rounded-lg border px-3 py-1.5 font-mono text-xs transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[#22a06b] bg-[#22a06b]/12 text-slate-900 dark:text-slate-100'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0f131a] dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {letter}:\Android{letter === 'D' ? ' (пример)' : letter === 'C' ? ' (системный)' : ''}
                    </button>
                  );
                })}
          </div>
          {isSystemDriveSelected && (
            <p className="text-xs text-[#d97706] dark:text-[#fbbf24]">
              Выбран системный диск C:. Эмулятор, образ Android и кэш занимают 5–12 ГБ — при наличии D: или E: лучше перенести их туда.
            </p>
          )}
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Папка Android SDK
            </label>
            <input
              type="text"
              value={sdkRoot}
              onChange={(e) => setSdkRoot(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0f131a] dark:text-slate-100"
            />
            {sdkCheck.warnings.map((w, i) => (
              <p key={i} className="text-xs text-[#d97706] dark:text-[#fbbf24]">
                {w}
              </p>
            ))}
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Папка профилей AVD
            </label>
            <input
              type="text"
              value={avdHome}
              onChange={(e) => setAvdHome(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0f131a] dark:text-slate-100"
            />
            {avdCheck.warnings.map((w, i) => (
              <p key={i} className="text-xs text-[#d97706] dark:text-[#fbbf24]">
                {w}
              </p>
            ))}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 text-sm dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="h-3.5 w-3.5" />
              Свободно на {selectedLetter || 'D'}:{' '}
              <span className="font-mono text-slate-800 tabular-nums dark:text-slate-200">
                {(() => {
                  const found = environment?.drives?.find((d) => d.letter === selectedLetter)?.freeGb;
                  const gb = found ?? environment?.diskFreeGb;
                  return gb != null ? `${gb} ГБ` : 'проверяется на Windows';
                })()}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              WHPX / Hyper-V:{' '}
              <span className="text-slate-800 dark:text-slate-200">
                {environment?.virtualizationOk === true
                  ? 'активна'
                  : environment?.virtualizationOk === false
                    ? 'выключена'
                    : 'проверяется на Windows'}
              </span>
            </span>
          </div>
          <button
            type="button"
            disabled={busy || mode !== 'tauri' || !sdkCheck.valid || !avdCheck.valid}
            onClick={() => onSavePaths(sdkRoot.trim(), avdHome.trim())}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            Сохранить пути
          </button>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Профиль установки
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {SDK_PRESETS.map((preset) => {
            const active = preset.id === presetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setPresetId(preset.id)}
                className={`rounded-xl border p-5 text-left transition-colors ${
                  active
                    ? 'border-[#22a06b] bg-[#22a06b]/10 dark:bg-[#22a06b]/12'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#151b24] dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {preset.title}
                </div>
                <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {preset.sizeLabel} · {preset.ramLabel}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {preset.summary}
                </p>
              </button>
            );
          })}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#151b24]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Выбраны пакеты: {selectedPreset.title}
              </div>
              <div className="mt-1 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                {selectedPreset.packages.join(' · ')}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || mode !== 'tauri'}
                onClick={onDownloadTools}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 ${
                  !setup.hasCmdline
                    ? 'bg-[#22a06b] text-white hover:bg-[#1c8a5c]'
                    : 'border border-slate-200 text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {setup.hasCmdline ? (
                  <Check className="h-4 w-4 text-[#22a06b]" />
                ) : busy && !setup.hasCmdline ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {setup.hasCmdline ? '1. cmdline-tools готовы' : '1. Скачать cmdline-tools'}
              </button>
              <button
                type="button"
                disabled={busy || mode !== 'tauri' || step2Locked}
                title={step2Locked ? 'Сначала выполните шаг 1 — скачайте cmdline-tools.' : undefined}
                onClick={() => onInstallPreset(selectedPreset.packages)}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 ${
                  setup.hasCmdline && !setup.hasEmulatorAndImage
                    ? 'bg-[#22a06b] text-white hover:bg-[#1c8a5c]'
                    : 'border border-slate-200 text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {setup.hasEmulatorAndImage ? (
                  <Check className="h-4 w-4 text-[#22a06b]" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {setup.hasEmulatorAndImage ? '2. Пакеты установлены' : '2. Установить пакеты'}
              </button>
            </div>
          </div>

          {step2Locked && (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Кнопка «2. Установить пакеты» разблокируется сразу после шага 1.
            </p>
          )}

          {setup.hasCmdline && setup.hasEmulatorAndImage && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <p className="text-sm text-slate-700 dark:text-slate-300">
                Шаг 3: все компоненты готовы — можно создать и запустить виртуальный телефон.
              </p>
              <button
                type="button"
                onClick={onOpenDevices}
                className="inline-flex items-center gap-2 rounded-lg bg-[#22a06b] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1c8a5c] whitespace-nowrap shrink-0"
              >
                Перейти к «Устройства»
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {progress && (
            <div className="mt-4 w-full space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-700 dark:text-slate-300">{progress.message}</span>
                <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
                  {progress.percent}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full bg-[#22a06b] transition-[width] duration-200"
                  style={{ width: `${Math.max(2, Math.min(100, progress.percent))}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Установленные инструменты
        </h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151b24]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Компонент</th>
                <th className="px-4 py-3">Статус</th>
                <th className="px-4 py-3">Путь / образы</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {(environment?.tools ?? [
                { name: 'adb (platform-tools)', installed: false, path: `${sdkRoot}\\platform-tools\\adb.exe`, version: null },
                { name: 'emulator', installed: false, path: `${sdkRoot}\\emulator\\emulator.exe`, version: null },
                { name: 'sdkmanager (cmdline-tools)', installed: false, path: `${sdkRoot}\\cmdline-tools\\latest\\bin\\sdkmanager.bat`, version: null },
                { name: 'avdmanager (cmdline-tools)', installed: false, path: `${sdkRoot}\\cmdline-tools\\latest\\bin\\avdmanager.bat`, version: null },
                { name: 'scrcpy (телефон по USB/Wi-Fi)', installed: false, path: `${sdkRoot}\\scrcpy\\scrcpy.exe`, version: null },
              ]).map((tool) => (
                <tr key={tool.name}>
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                    {tool.name}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        tool.installed
                          ? 'text-[#16a34a] dark:text-[#4ade80]'
                          : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      {tool.installed ? 'Установлен' : mode === 'tauri' ? 'Не найден' : 'Ожидает Windows'}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {tool.path}
                  </td>
                </tr>
              ))}
              <tr>
                <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                  Образ Android (system-images)
                </td>
                <td className="px-4 py-3">
                  <span
                    className={
                      setup.hasImages
                        ? 'text-[#16a34a] dark:text-[#4ade80]'
                        : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {setup.hasImages
                      ? `Установлен (API ${setup.installedApiLevels.join(', ')})`
                      : mode === 'tauri'
                        ? 'Не скачан'
                        : 'Ожидает Windows'}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                  {setup.hasImages
                    ? environment?.installedImages.join(', ')
                    : `${sdkRoot}\\system-images\\android-34\\google_apis\\x86_64`}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
