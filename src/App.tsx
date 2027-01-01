import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cable,
  HardDriveDownload,
  Moon,
  ScrollText,
  Smartphone,
  Sun,
  Terminal,
} from 'lucide-react';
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
  const [busy, setBusy] = useState(false);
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

  const refreshAll = useCallback(async () => {
    if (client.mode === 'disconnected') return;
    setBusy(true);
    try {
      const data = await client.getStatus();
      setConfig(data.config);
      setEnvironment(data.environment);
      setDevices(data.devices);
      setAvds(data.avds);
      setSelectedSerial((prev) => {
        if (prev && data.devices.some((d) => d.serial === prev)) return prev;
        return data.devices[0]?.serial ?? null;
      });
    } catch (e) {
      showNotice(humanizeError(e), 'error');
    } finally {
      setBusy(false);
    }
  }, [client, showNotice]);

  useEffect(() => {
    if (client.mode !== 'disconnected') {
      void refreshAll();
    }
  }, [client.mode, refreshAll]);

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

  const runAction = async (fn: () => Promise<string | void>, successMsg?: string): Promise<boolean> => {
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

  const activeNav = NAV_ITEMS.find((i) => i.id === section) ?? NAV_ITEMS[0];

  const modeLabel =
    client.mode === 'tauri'
      ? 'Локальный движок Tauri'
      : client.mode === 'http'
        ? 'Подключено по HTTP API'
        : 'Предпросмотр интерфейса';

  return (
    <div className="flex min-h-screen bg-[#f6f7f9] text-slate-900 dark:bg-[#0f131a] dark:text-[#e6edf5]">
      <aside className="hidden w-[252px] shrink-0 flex-col border-r border-slate-200 bg-white md:flex dark:border-slate-800 dark:bg-[#121720]">
        <div className="flex h-14 items-center border-b border-slate-200 px-5 dark:border-slate-800">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white">
            POS Droid
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Разделы POS Droid">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#22a06b]/12 text-[#167a50] dark:bg-[#22a06b]/15 dark:text-[#5ad49a]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 px-5 py-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div>{modeLabel}</div>
          <div className="mt-1 font-mono tabular-nums">
            127.0.0.1:{config.apiPort}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 dark:border-slate-800 dark:bg-[#121720]">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="font-semibold text-slate-500 whitespace-nowrap shrink-0 md:hidden dark:text-slate-400">
              POS Droid /
            </span>
            <span className="truncate text-slate-500 dark:text-slate-400">
              POS Droid
            </span>
            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
              /
            </span>
            <span className="truncate font-medium text-slate-900 dark:text-slate-100">
              {activeNav.label}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label="Переключить тему"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <nav className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 md:hidden dark:border-slate-800 dark:bg-[#121720]">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                section === item.id
                  ? 'bg-[#22a06b]/15 text-[#167a50] dark:text-[#5ad49a]'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <main className="mx-auto w-full max-w-[1200px] flex-1 p-6 md:p-8">
          {notice && (
            <div
              role="status"
              className={`mb-6 flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-sm ${
                notice.kind === 'error'
                  ? 'border-red-200 bg-red-50 text-[#b91c1c] dark:border-red-900/60 dark:bg-red-950/40 dark:text-[#fca5a5]'
                  : 'border-emerald-200 bg-emerald-50 text-[#166534] dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-[#86efac]'
              }`}
            >
              <span>{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-xs font-medium opacity-80 hover:opacity-100 whitespace-nowrap shrink-0"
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
              onStartAvd={(name, ramMb, headless) =>
                void runAction(async () => {
                  const msg = await client.startAvd(name, ramMb, headless);
                  window.setTimeout(() => void refreshAll(), 2000);
                  return msg;
                })
              }
              onStopDevice={(serial) =>
                void runAction(async () => {
                  const msg = await client.stopDevice(serial);
                  window.setTimeout(() => void refreshAll(), 1500);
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
              selectedSerial={selectedSerial}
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
              onInstallApk={(apkPath) => void runAction(() => client.installApk(selectedSerial, apkPath))}
              onLaunchPackage={(pkg) => void runAction(() => client.launchPackage(selectedSerial, pkg))}
              onClearPackage={(pkg) => void runAction(() => client.clearPackage(selectedSerial, pkg))}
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
              selectedSerial={selectedSerial}
              logs={logs}
              busy={busy}
              onNotify={(msg) => showNotice(msg, 'ok')}
              onLoadLogs={(pkgFilter) =>
                void runAction(async () => {
                  const entries = await client.getLogs(selectedSerial, 250, pkgFilter);
                  setLogs(entries);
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
              onClearCache={() => void runAction(() => client.clearCache())}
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
        </main>
      </div>
    </div>
  );
}

export default App;
