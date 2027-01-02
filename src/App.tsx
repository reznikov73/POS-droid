import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cable,
  HardDriveDownload,
  Minimize2,
  Moon,
  Power,
  ScrollText,
  Smartphone,
  Sun,
  Terminal,
} from 'lucide-react';
import appIcon from './assets/icon.png';
import { ApiView } from './components/ApiView';
import { ControlView } from './components/ControlView';
import { DevicesView } from './components/DevicesView';
import { LogsView } from './components/LogsView';
import { SetupView } from './components/SetupView';
import { DEFAULT_CONFIG, PosDroidClient } from './lib/bridge';
import { humanizeError } from './lib/setupState';
import type {
  AppConfig,
  DeviceInfo,
  EnvironmentReport,
  HttpConnection,
  InstallProgress,
  LogEntry,
  NavSection,
  ScrcpyStatus,
} from './lib/types';

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof Smartphone }[] = [
  { id: 'devices', label: 'Устройства', icon: Smartphone },
  { id: 'control', label: 'Пульт и APK', icon: Terminal },
  { id: 'logs', label: 'Логи (logcat)', icon: ScrollText },
  { id: 'setup', label: 'Компоненты SDK', icon: HardDriveDownload },
  { id: 'api', label: 'API для POS agent', icon: Cable },
];

export function App() {
  const [section, setSection] = useState<NavSection>('devices');
  const [dark, setDark] = useState<boolean>(true);
  const [httpConn, setHttpConn] = useState<HttpConnection | null>(null);
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [environment, setEnvironment] = useState<EnvironmentReport | null>(null);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [avds, setAvds] = useState<string[]>([]);
  const [selectedSerial, setSelectedSerial] = useState<string | null>(null);
  const [screenshotB64, setScreenshotB64] = useState<string | null>(null);
  const [uiXml, setUiXml] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [installProgress, setInstallProgress] = useState<InstallProgress | null>(null);
  const [sdkBusy, setSdkBusy] = useState(false);
  const [scrcpyStatus, setScrcpyStatus] = useState<ScrcpyStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [dropHover, setDropHover] = useState(false);
  const [notice, setNotice] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null);

  const client = useMemo(() => new PosDroidClient(httpConn), [httpConn]);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [dark]);

  const showNotice = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    setNotice({ text, kind });
  }, []);

  useEffect(() => {
    if (!notice || notice.kind === 'error') return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Перетаскивание .apk прямо на окно POS Droid (Tauri).
  useEffect(() => {
    const win = window as unknown as {
      __posDroidDrop?: (evt: { type: 'enter' | 'leave' | 'drop'; path?: string }) => void;
    };
    win.__posDroidDrop = (evt) => {
      if (evt.type === 'enter') {
        setDropHover(true);
      } else if (evt.type === 'leave') {
        setDropHover(false);
      } else if (evt.type === 'drop' && evt.path) {
        setDropHover(false);
        const apkPath = evt.path;
        if (!selectedSerial && devices.length === 0) {
          showNotice('Нет запущенного устройства — сначала запустите эмулятор или подключите телефон.', 'error');
          return;
        }
        const target = selectedSerial ?? devices[0]?.serial ?? null;
        void runAction(async () => {
          const msg = await client.installApk(target, apkPath);
          return msg;
        });
      }
    };
    return () => {
      delete win.__posDroidDrop;
    };
  });

  const quietPollRef = useRef(false);

  const applyStatus = useCallback(
    (data: {
      config: AppConfig;
      environment: EnvironmentReport | null;
      devices: DeviceInfo[];
      avds: string[];
    }) => {
      setConfig(data.config);
      setEnvironment(data.environment);
      setDevices(data.devices);
      setAvds(data.avds);
      setSelectedSerial((prev) => {
        if (prev && data.devices.some((d) => d.serial === prev)) return prev;
        return data.devices[0]?.serial ?? null;
      });
    },
    [],
  );

  const refreshAll = useCallback(async () => {
    if (client.mode === 'disconnected') return;
    setBusy(true);
    try {
      const data = await client.getStatus();
      applyStatus(data);
      if (client.mode === 'tauri') {
        client.getScrcpyStatus().then(setScrcpyStatus).catch(() => setScrcpyStatus(null));
      }
    } catch (e) {
      showNotice(humanizeError(e), 'error');
    } finally {
      setBusy(false);
    }
  }, [client, applyStatus, showNotice]);

  // Тихий фоновый опрос без мигания busy: нужен, чтобы статус «Загружается…»
  // сам переключился на «Запущен», даже если холодный старт занимает 20–60 секунд.
  const refreshQuiet = useCallback(async () => {
    if (client.mode === 'disconnected' || quietPollRef.current) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    quietPollRef.current = true;
    try {
      const data = await client.getStatus();
      applyStatus(data);
      if (client.mode === 'tauri') {
        client.getScrcpyStatus().then(setScrcpyStatus).catch(() => setScrcpyStatus(null));
      }
    } catch {
      // Фоновый опрос не показывает баннер ошибки.
    } finally {
      quietPollRef.current = false;
    }
  }, [client, applyStatus]);

  useEffect(() => {
    if (client.mode !== 'disconnected') {
      void refreshAll();
    }
  }, [client.mode, refreshAll]);

  const hasBootingDevice = devices.some((d) => d.state !== 'device');
  useEffect(() => {
    if (client.mode === 'disconnected') return;
    if (!hasBootingDevice && section !== 'devices') return;
    const intervalMs = hasBootingDevice ? 2500 : 6000;
    const timer = window.setInterval(() => {
      if (!busy && !sdkBusy) void refreshQuiet();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [client.mode, hasBootingDevice, section, busy, sdkBusy, refreshQuiet]);

  useEffect(() => {
    if (!sdkBusy || client.mode !== 'tauri') return;
    let active = true;
    const poll = async () => {
      const p = await client.getInstallProgress();
      if (active && p) setInstallProgress(p);
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 400);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [sdkBusy, client]);

  const runAction = async (
    fn: () => Promise<string | void>,
    successMsg?: string,
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const result = await fn();
      if (typeof result === 'string' && result) showNotice(result, 'ok');
      else if (successMsg) showNotice(successMsg, 'ok');
      return true;
    } catch (e) {
      showNotice(humanizeError(e), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadTools = () => {
    void runAction(async () => {
      setSdkBusy(true);
      try {
        await client.downloadCmdlineTools();
        const p = await client.getInstallProgress();
        if (p) setInstallProgress(p);
        await refreshAll();
      } finally {
        setSdkBusy(false);
      }
    }, 'Официальные command-line tools установлены. Теперь выполните шаг 2.');
  };

  const handleInstallPreset = (packages: string[]) => {
    void runAction(async () => {
      setSdkBusy(true);
      try {
        const msg = await client.installPackages(packages);
        const p = await client.getInstallProgress();
        if (p) setInstallProgress(p);
        await refreshAll();
        return msg;
      } finally {
        setSdkBusy(false);
      }
    });
  };

  const handleInstallScrcpy = () => {
    void runAction(async () => {
      setSdkBusy(true);
      try {
        const msg = await client.installScrcpy();
        const p = await client.getInstallProgress();
        if (p) setInstallProgress(p);
        await refreshAll();
        return msg;
      } finally {
        setSdkBusy(false);
      }
    });
  };

  const isViewportLocked = section === 'api' || section === 'logs';

  return (
    <div className="relative flex h-screen overflow-hidden bg-[#f4f6f8] text-slate-900 dark:bg-[#0d1117] dark:text-[#e6edf5]">
      {dropHover && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-[#0d1117]/75 backdrop-blur-[2px]">
          <div className="rounded-xl border-2 border-dashed border-[#22c55e] bg-[#131922] px-8 py-6 text-center shadow-2xl">
            <p className="text-[15px] font-semibold text-white">Отпустите APK для установки</p>
            <p className="mt-1 font-mono text-[12px] text-[#4ade80]">
              {selectedSerial ?? devices[0]?.serial ?? 'устройство не выбрано'}
            </p>
          </div>
        </div>
      )}
      <aside className="flex w-[46px] shrink-0 flex-col items-center justify-between border-r border-slate-200/90 bg-white py-2.5 dark:border-[#1f2733] dark:bg-[#11161f]">
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSection('devices')}
            title="POS Droid — Устройства"
            aria-label="POS Droid"
            className="mb-1.5 flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg transition-transform hover:scale-105"
          >
            <img src={appIcon} alt="POS Droid" className="h-8 w-8 object-contain" />
          </button>

          <nav aria-label="Разделы POS Droid" className="flex flex-col items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={active ? 'page' : undefined}
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                    active
                      ? 'bg-[#22a06b]/15 text-[#167a50] dark:bg-[#22a06b]/20 dark:text-[#5ad49a]'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#1a222f] dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-[16px] w-[16px]" />
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            aria-label="Переключить тему"
            title={dark ? 'Светлая тема' : 'Тёмная тема'}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#1a222f] dark:hover:text-slate-100"
          >
            {dark ? <Sun className="h-[15px] w-[15px]" /> : <Moon className="h-[15px] w-[15px]" />}
          </button>
          {client.mode === 'tauri' && (
            <>
              <button
                type="button"
                onClick={() => void client.hideToTray()}
                aria-label="Свернуть в трей"
                title="Свернуть в трей (API продолжит работать)"
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#1a222f] dark:hover:text-slate-100"
              >
                <Minimize2 className="h-[15px] w-[15px]" />
              </button>
              <button
                type="button"
                onClick={() => void client.quitApp()}
                aria-label="Выход из POS Droid"
                title="Выход из POS Droid"
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-rose-500/15 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/20 dark:hover:text-rose-400"
              >
                <Power className="h-[15px] w-[15px]" />
              </button>
            </>
          )}
        </div>
      </aside>

      <main
        className={`flex min-w-0 flex-1 flex-col px-3.5 py-2.5 ${
          isViewportLocked ? 'overflow-hidden' : 'overflow-y-auto'
        }`}
      >
        <div
          className={`flex w-full flex-col ${
            isViewportLocked ? 'min-h-0 flex-1' : ''
          }`}
        >
          {notice && (
            <div
              role="status"
              className={`mb-2 flex shrink-0 items-center justify-between gap-3 rounded-md border px-2.5 py-1.5 text-[11.5px] ${
                notice.kind === 'error'
                  ? 'border-red-200 bg-red-50 text-[#b91c1c] dark:border-red-900/60 dark:bg-red-950/40 dark:text-[#fca5a5]'
                  : 'border-emerald-200 bg-emerald-50 text-[#166534] dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-[#86efac]'
              }`}
            >
              <span className="min-w-0 break-words leading-snug">{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-[11px] font-medium opacity-80 hover:opacity-100 whitespace-nowrap shrink-0"
              >
                Закрыть
              </button>
            </div>
          )}

          {section === 'devices' && (
            <DevicesView
              mode={client.mode}
              devices={devices}
              avds={avds}
              environment={environment}
              selectedSerial={selectedSerial}
              config={config}
              progress={installProgress}
              sdkBusy={sdkBusy}
              busy={busy}
              httpUrl={httpConn?.baseUrl ?? ''}
              onSelectSerial={setSelectedSerial}
              onRefresh={() => void refreshAll()}
              onOpenSetup={() => setSection('setup')}
              onDownloadTools={handleDownloadTools}
              onInstallPreset={handleInstallPreset}
              onLaunchScrcpy={(serial) =>
                void runAction(() => client.launchScrcpy(serial))
              }
              onStartAvd={(name, ramMb, headless, opts) =>
                void runAction(async () => {
                  const msg = await client.startAvd(name, ramMb, headless, opts);
                  for (const delay of [1500, 3500]) {
                    window.setTimeout(() => void refreshQuiet(), delay);
                  }
                  return msg;
                })
              }
              onStopDevice={(serial) =>
                void runAction(async () => {
                  const msg = await client.stopDevice(serial);
                  for (const delay of [1200, 3000]) {
                    window.setTimeout(() => void refreshQuiet(), delay);
                  }
                  return msg;
                })
              }
              onCreateAvd={(name, apiLevel) =>
                runAction(async () => {
                  const msg = await client.createAvd(name, apiLevel);
                  await refreshAll();
                  return msg;
                })
              }
              onDeleteAvd={(name) =>
                void runAction(async () => {
                  const msg = await client.deleteAvd(name);
                  await refreshAll();
                  return msg;
                })
              }
              onConnectHttp={(conn) => {
                setHttpConn(conn);
                showNotice('Подключаемся к локальному POS Droid…', 'ok');
              }}
              onDisconnectHttp={() => {
                setHttpConn(null);
                setDevices([]);
                setAvds([]);
                setEnvironment(null);
                setSelectedSerial(null);
                showNotice('Отключено от локального API.', 'ok');
              }}
            />
          )}

          {section === 'control' && (
            <ControlView
              mode={client.mode}
              devices={devices}
              selectedSerial={selectedSerial}
              onSelectSerial={setSelectedSerial}
              onLaunchScrcpy={(serial) => void runAction(() => client.launchScrcpy(serial))}
              screenshotB64={screenshotB64}
              uiXml={uiXml}
              busy={busy}
              onScreenshot={() =>
                void runAction(async () => {
                  const b64 = await client.getScreenshot(selectedSerial);
                  setScreenshotB64(b64);
                }, 'Скриншот обновлён.')
              }
              onSendKey={(key) => void runAction(() => client.sendKey(selectedSerial, key))}
              onTap={(x, y) => void runAction(() => client.tap(selectedSerial, x, y))}
              onInputText={(text) => void runAction(() => client.inputText(selectedSerial, text))}
              onInstallApk={(apkPath) =>
                void runAction(() => client.installApk(selectedSerial, apkPath))
              }
              onLaunchPackage={(pkg) =>
                void runAction(() => client.launchPackage(selectedSerial, pkg))
              }
              onClearPackage={(pkg) =>
                void runAction(() => client.clearPackage(selectedSerial, pkg))
              }
              onDumpUi={() =>
                void runAction(async () => {
                  const xml = await client.getUiXml(selectedSerial);
                  setUiXml(xml);
                }, 'XML-дерево интерфейса получено.')
              }
            />
          )}

          {section === 'logs' && (
            <LogsView
              mode={client.mode}
              devices={devices}
              selectedSerial={selectedSerial}
              onSelectSerial={setSelectedSerial}
              logs={logs}
              busy={busy}
              onNotify={(msg) => showNotice(msg, 'ok')}
              onLoadLogs={(pkgFilter) =>
                void runAction(async () => {
                  const entries = await client.getLogs(selectedSerial, 250, pkgFilter);
                  setLogs(entries);
                })
              }
              onLoadLogsQuiet={async (pkgFilter) => {
                if (client.mode === 'disconnected' || !selectedSerial) return;
                try {
                  const entries = await client.getLogs(selectedSerial, 250, pkgFilter);
                  setLogs(entries);
                } catch {
                  // Автообновление логов не мешает баннерами ошибок.
                }
              }}
              onClearLogs={() =>
                void runAction(async () => {
                  const msg = await client.clearLogs(selectedSerial);
                  setLogs([]);
                  return msg;
                })
              }
            />
          )}

          {section === 'setup' && (
            <SetupView
              mode={client.mode}
              config={config}
              environment={environment}
              avdsCount={avds.length}
              progress={installProgress}
              busy={busy}
              onSavePaths={(sdkRoot, avdHome) =>
                void runAction(async () => {
                  const updated = await client.updateConfig({ ...config, sdkRoot, avdHome });
                  setConfig(updated);
                  await refreshAll();
                }, 'Пути сохранены.')
              }
              onDownloadTools={handleDownloadTools}
              onInstallPreset={handleInstallPreset}
              scrcpyStatus={scrcpyStatus}
              onInstallScrcpy={handleInstallScrcpy}
              onClearCache={() => void runAction(() => client.clearCache())}
              onSyncEnv={() => void runAction(() => client.syncWindowsEnv())}
              onOpenDevices={() => setSection('devices')}
            />
          )}

          {section === 'api' && (
            <ApiView
              mode={client.mode}
              config={config}
              onNotify={(msg) => showNotice(msg, 'ok')}
              onRegenerateToken={() =>
                void runAction(async () => {
                  const updated = await client.regenerateToken();
                  setConfig(updated);
                }, 'Новый Bearer-токен создан.')
              }
            />
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
