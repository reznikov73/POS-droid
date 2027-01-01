import { useState, type MouseEvent } from 'react';
import {
  ArrowLeft,
  Camera,
  Code2,
  CornerDownLeft,
  Home,
  Layers,
  Play,
  Power,
  Trash2,
  Upload,
  Volume1,
  Volume2,
} from 'lucide-react';
import type { BackendMode } from '../lib/types';

interface ControlViewProps {
  mode: BackendMode;
  selectedSerial: string | null;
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
  selectedSerial,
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
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Пульт и APK
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {selectedSerial ? (
              <>
                Активное устройство: <span className="font-mono text-slate-900 dark:text-slate-200">{selectedSerial}</span>
              </>
            ) : (
              'Выберите запущенное устройство на вкладке «Устройства».'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy || mode === 'disconnected'}
            onClick={onDumpUi}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <Code2 className="h-4 w-4" />
            Снимок UI (XML)
          </button>
          <button
            type="button"
            disabled={busy || mode === 'disconnected'}
            onClick={onScreenshot}
            className="inline-flex items-center gap-2 rounded-lg bg-[#22a06b] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1c8a5c] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Camera className="h-4 w-4" />
            Скриншот экрана
          </button>
        </div>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[340px_1fr]">
        <div className="space-y-4">
          <div className="flex aspect-[9/19] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-[#0b0e14]">
            {screenshotB64 ? (
              <img
                src={`data:image/png;base64,${screenshotB64}`}
                alt="Экран Android-устройства"
                onClick={handleScreenClick}
                className="h-full w-full cursor-crosshair object-contain"
              />
            ) : (
              <div className="px-8 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Снимок экрана не загружен
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  После подключения устройства нажмите «Скриншот экрана». Клик по картинке отправит
                  нажатие по точным координатам Android.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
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
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap dark:border-slate-800 dark:bg-[#151b24] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Icon className="h-3.5 w-3.5" />
                  {btn.label}
                </button>
              );
            })}
          </div>

          {lastCoords && (
            <p className="text-center font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              Последний клик: x={lastCoords.x}, y={lastCoords.y}
            </p>
          )}
        </div>

        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#151b24]">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Установка APK
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Выполняет <span className="font-mono">adb install -r -t</span> с заменой существующей сборки.
            </p>
            <form
              className="mt-4 flex flex-col gap-3 sm:flex-row"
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
                placeholder="E:\Projects\my-app\app\build\outputs\apk\debug\app-debug.apk"
                aria-label="Путь к APK-файлу"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-[#0f131a] dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={mode === 'disconnected' || !apkPath.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#22a06b] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1c8a5c] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Upload className="h-4 w-4" />
                Установить
              </button>
            </form>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#151b24]">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Управление приложением
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Укажите имя пакета Android для запуска или полного сброса кэша и данных.
            </p>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={pkgName}
                onChange={(e) => setPkgName(e.target.value)}
                placeholder="ru.example.app"
                aria-label="Имя пакета Android"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-[#0f131a] dark:text-slate-100"
              />
              <button
                type="button"
                disabled={mode === 'disconnected' || !pkgName.trim()}
                onClick={() => onLaunchPackage(pkgName.trim())}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                <Play className="h-3.5 w-3.5" />
                Запустить
              </button>
              <button
                type="button"
                disabled={mode === 'disconnected' || !pkgName.trim()}
                onClick={() => onClearPackage(pkgName.trim())}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-[#dc2626] transition-colors hover:bg-red-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-[#f87171] dark:hover:bg-red-950/30"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Сбросить данные
              </button>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#151b24]">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Ввод текста
            </h2>
            <form
              className="mt-4 flex flex-col gap-3 sm:flex-row"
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
                placeholder="Строка для активного поля ввода (латиница / цифры)"
                aria-label="Текст для ввода"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-[#0f131a] dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={mode === 'disconnected' || !textInput}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <CornerDownLeft className="h-4 w-4" />
                Отправить
              </button>
            </form>
          </section>

          {uiXml && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#151b24]">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Дерево интерфейса (uiautomator)
                </h2>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(uiXml)}
                  className="text-xs font-medium text-[#22a06b] hover:underline whitespace-nowrap shrink-0"
                >
                  Копировать XML
                </button>
              </div>
              <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0f131a] dark:text-slate-300">
                {uiXml}
              </pre>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
