import { useState, type MouseEvent } from 'react';
import {
  ArrowLeft,
  Camera,
  Code2,
  CornerDownLeft,
  Home,
  Layers,
  Monitor,
  Play,
  Power,
  Trash2,
  Upload,
  Volume1,
  Volume2,
} from 'lucide-react';
import type { BackendMode, DeviceInfo } from '../lib/types';

interface ControlViewProps {
  mode: BackendMode;
  devices: DeviceInfo[];
  selectedSerial: string | null;
  onSelectSerial: (serial: string) => void;
  onLaunchScrcpy: (serial: string | null) => void;
  screenshotB64: string | null;
  uiXml: string | null;
  busy: boolean;
  onScreenshot: () => void;
  onSendKey: (key: string) => void;
  onTap: (x: number, y: number) => void;
  onInputText: (text: string) => void;
  onInstallApk: (apkPath: string) => void;
  onLaunchPackage: (pkg: string) => void;
  onClearPackage: (pkg: string) => void;
  onDumpUi: () => void;
}

export function ControlView({
  mode,
  devices,
  selectedSerial,
  onSelectSerial,
  onLaunchScrcpy,
  screenshotB64,
  uiXml,
  busy,
  onScreenshot,
  onSendKey,
  onTap,
  onInputText,
  onInstallApk,
  onLaunchPackage,
  onClearPackage,
  onDumpUi,
}: ControlViewProps) {
  const [apkPath, setApkPath] = useState('');
  const [pkgName, setPkgName] = useState('');
  const [textInput, setTextInput] = useState('');
  const [lastCoords, setLastCoords] = useState<{ x: number; y: number } | null>(null);

  const handleScreenClick = (e: MouseEvent<HTMLImageElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const natW = e.currentTarget.naturalWidth || 1080;
    const natH = e.currentTarget.naturalHeight || 2400;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * natW);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * natH);
    setLastCoords({ x, y });
    onTap(x, y);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/90 pb-2 dark:border-[#1f2733]">
        <div className="min-w-0">
          <h1 className="text-[14px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Пульт и APK
            <span className="ml-2 font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
              {selectedSerial ? selectedSerial : 'устройство не выбрано'}
            </span>
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {devices.length > 0 && (
            <select
              value={selectedSerial ?? devices[0]?.serial ?? ''}
              onChange={(e) => onSelectSerial(e.target.value)}
              aria-label="Активное устройство"
              className="h-7 rounded-md border border-slate-200 bg-white px-2 font-mono text-[11px] text-slate-800 dark:border-[#242f3d] dark:bg-[#131922] dark:text-slate-100"
            >
              {devices.map((d) => (
                <option key={d.serial} value={d.serial}>
                  {d.avdName || d.model || d.serial} ({d.serial})
                </option>
              ))}
            </select>
          )}
          {devices.find((d) => d.serial === selectedSerial)?.kind === 'physical' && (
            <button
              type="button"
              disabled={busy || mode === 'disconnected' || !selectedSerial}
              onClick={() => onLaunchScrcpy(selectedSerial)}
              title="Открыть живой экран реального телефона через scrcpy"
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:bg-[#131922] dark:text-slate-200 dark:hover:bg-[#1a222f]"
            >
              <Monitor className="h-3 w-3" />
              scrcpy
            </button>
          )}
          <button
            type="button"
            disabled={busy || mode === 'disconnected'}
            onClick={onDumpUi}
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:bg-[#131922] dark:text-slate-200 dark:hover:bg-[#1a222f]"
          >
            <Code2 className="h-3 w-3" />
            UI XML
          </button>
          <button
            type="button"
            disabled={busy || mode === 'disconnected'}
            onClick={onScreenshot}
            className="inline-flex h-7 items-center gap-1.5 rounded-md bg-[#22a06b] px-2.5 text-[11.5px] font-medium text-white transition-colors hover:bg-[#1c8a5c] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Camera className="h-3 w-3" />
            Скриншот
          </button>
        </div>
      </div>

      <div className="grid items-start gap-3 sm:grid-cols-[210px_1fr] md:grid-cols-[224px_1fr]">
        <div className="min-w-0 space-y-2">
          <div className="flex aspect-[9/19] max-h-[350px] w-full flex-col items-center justify-center overflow-hidden rounded-lg border border-slate-200/90 bg-slate-100 dark:border-[#1f2733] dark:bg-[#0b0f15]">
            {screenshotB64 ? (
              <img
                src={`data:image/png;base64,${screenshotB64}`}
                alt="Экран Android-устройства"
                onClick={handleScreenClick}
                className="h-full w-full cursor-crosshair object-contain"
              />
            ) : (
              <div className="px-4 text-center">
                <p className="text-[12px] font-medium text-slate-700 dark:text-slate-300">
                  Нет снимка
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Нажмите «Скриншот». Клик по кадру отправит тап в Android.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1">
            {[
              { id: 'back', label: 'Назад', icon: ArrowLeft },
              { id: 'home', label: 'Домой', icon: Home },
              { id: 'recents', label: 'Окна', icon: Layers },
              { id: 'vol_down', label: 'Тише', icon: Volume1 },
              { id: 'vol_up', label: 'Громче', icon: Volume2 },
              { id: 'power', label: 'Питание', icon: Power },
            ].map((btn) => {
              const Icon = btn.icon;
              return (
                <button
                  key={btn.id}
                  type="button"
                  disabled={mode === 'disconnected'}
                  onClick={() => onSendKey(btn.id)}
                  className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-slate-200/90 bg-white px-1.5 text-[10.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap dark:border-[#1f2733] dark:bg-[#131922] dark:text-slate-200 dark:hover:bg-[#1a222f]"
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span className="truncate">{btn.label}</span>
                </button>
              );
            })}
          </div>

          {lastCoords && (
            <p className="text-center font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
              Клик: x={lastCoords.x}, y={lastCoords.y}
            </p>
          )}
        </div>

        <div className="min-w-0 space-y-2.5">
          <section className="rounded-lg border border-slate-200/90 bg-white p-3 dark:border-[#1f2733] dark:bg-[#131922]">
            <h2 className="text-[12px] font-semibold text-slate-900 dark:text-slate-100">
              Установка APK
              <span className="ml-2 font-mono text-[10.5px] font-normal text-slate-500 dark:text-slate-400">
                adb install -r -t
              </span>
            </h2>
            <form
              className="mt-2 flex flex-col gap-2 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (!apkPath.trim()) return;
                onInstallApk(apkPath.trim());
              }}
            >
              <input
                type="text"
                value={apkPath}
                onChange={(e) => setApkPath(e.target.value)}
                placeholder="E:\Projects\app\build\outputs\apk\debug\app-debug.apk"
                aria-label="Путь к APK-файлу"
                className="h-7 min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 font-mono text-[11.5px] text-slate-900 placeholder:text-slate-400 dark:border-[#242f3d] dark:bg-[#0d1117] dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={mode === 'disconnected' || !apkPath.trim()}
                className="inline-flex h-7 items-center justify-center gap-1.5 rounded-md bg-[#22a06b] px-3 text-[11.5px] font-medium text-white transition-colors hover:bg-[#1c8a5c] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3 w-3" />
                Установить
              </button>
            </form>
          </section>

          <section className="rounded-lg border border-slate-200/90 bg-white p-3 dark:border-[#1f2733] dark:bg-[#131922]">
            <h2 className="text-[12px] font-semibold text-slate-900 dark:text-slate-100">
              Управление пакетом
            </h2>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={pkgName}
                onChange={(e) => setPkgName(e.target.value)}
                placeholder="ru.example.app"
                aria-label="Имя пакета Android"
                className="h-7 min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 font-mono text-[11.5px] text-slate-900 placeholder:text-slate-400 dark:border-[#242f3d] dark:bg-[#0d1117] dark:text-slate-100"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={mode === 'disconnected' || !pkgName.trim()}
                  onClick={() => onLaunchPackage(pkgName.trim())}
                  className="inline-flex h-7 items-center justify-center gap-1 rounded-md bg-slate-900 px-2.5 text-[11.5px] font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                >
                  <Play className="h-3 w-3" />
                  Запуск
                </button>
                <button
                  type="button"
                  disabled={mode === 'disconnected' || !pkgName.trim()}
                  onClick={() => onClearPackage(pkgName.trim())}
                  className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-slate-200 px-2.5 text-[11.5px] font-medium text-[#dc2626] transition-colors hover:bg-red-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:text-[#f87171] dark:hover:bg-red-950/30"
                >
                  <Trash2 className="h-3 w-3" />
                  Сброс
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200/90 bg-white p-3 dark:border-[#1f2733] dark:bg-[#131922]">
            <h2 className="text-[12px] font-semibold text-slate-900 dark:text-slate-100">
              Ввод текста
            </h2>
            <form
              className="mt-2 flex flex-col gap-2 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (!textInput) return;
                onInputText(textInput);
                setTextInput('');
              }}
            >
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Латиница / цифры в активное поле"
                aria-label="Текст для ввода"
                className="h-7 min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-[11.5px] text-slate-900 placeholder:text-slate-400 dark:border-[#242f3d] dark:bg-[#0d1117] dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={mode === 'disconnected' || !textInput}
                className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-slate-200 px-2.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:text-slate-200 dark:hover:bg-[#1a222f]"
              >
                <CornerDownLeft className="h-3 w-3" />
                Отправить
              </button>
            </form>
          </section>

          {uiXml && (
            <section className="rounded-lg border border-slate-200/90 bg-white p-3 dark:border-[#1f2733] dark:bg-[#131922]">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <h2 className="text-[12px] font-semibold text-slate-900 dark:text-slate-100">
                  Дерево интерфейса (uiautomator)
                </h2>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(uiXml)}
                  className="text-[11px] font-medium text-[#22a06b] hover:underline whitespace-nowrap shrink-0"
                >
                  Копировать XML
                </button>
              </div>
              <pre className="max-h-52 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-[#1f2733] dark:bg-[#0b0f15] dark:text-slate-300">
                {uiXml}
              </pre>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
