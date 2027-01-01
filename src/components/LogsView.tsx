import { useMemo, useState } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import type { BackendMode, LogEntry } from '../lib/types';

interface LogsViewProps {
  mode: BackendMode;
  selectedSerial: string | null;
  logs: LogEntry[];
  busy: boolean;
  onLoadLogs: (pkgFilter: string) => void;
  onNotify: (msg: string) => void;
}

export function LogsView({ mode, selectedSerial, logs, busy, onLoadLogs, onNotify }: LogsViewProps) {
  const [pkgFilter, setPkgFilter] = useState('');
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState<'all' | 'warn' | 'error' | 'crash'>('all');

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (level === 'crash' && !entry.isCrash) return false;
      if (level === 'error' && entry.level !== 'E' && !entry.isCrash) return false;
      if (level === 'warn' && entry.level !== 'W' && entry.level !== 'E' && !entry.isCrash) return false;
      if (needle && !entry.raw.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [logs, level, search]);

  const crashCount = useMemo(() => logs.filter((l) => l.isCrash).length, [logs]);

  const copyForAgent = () => {
    const text = filtered.slice(-120).map((l) => l.raw).join('\n');
    if (!text) return;
    navigator.clipboard
      ?.writeText(text)
      .then(() => onNotify('Отфильтрованные логи скопированы для POS agent.'))
      .catch(() => onNotify('Не удалось скопировать логи в буфер обмена.'));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Логи (logcat)
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {selectedSerial ? `Устройство: ${selectedSerial}` : 'Выберите устройство для чтения logcat'}
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums">{logs.length} строк</span>
            {crashCount > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-[#dc2626] tabular-nums dark:text-[#f87171]">
                  {crashCount} краш-маркеров
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={copyForAgent}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <Copy className="h-4 w-4" />
            Копировать для агента
          </button>
          <button
            type="button"
            disabled={busy || mode === 'disconnected'}
            onClick={() => onLoadLogs(pkgFilter)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#22a06b] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1c8a5c] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
            Обновить логи
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          {(
            [
              { id: 'all', label: 'Все' },
              { id: 'warn', label: 'Warn+' },
              { id: 'error', label: 'Error' },
              { id: 'crash', label: 'Краши' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLevel(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                level === item.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={pkgFilter}
          onChange={(e) => setPkgFilter(e.target.value)}
          placeholder="Фильтр пакета (например, ru.example)"
          aria-label="Фильтр пакета"
          className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-[#151b24] dark:text-slate-100"
        />

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Поиск по тексту строки"
          aria-label="Поиск по логам"
          className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-[#151b24] dark:text-slate-100"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0b0e14]">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            {mode === 'disconnected'
              ? 'Подключите локальный POS Droid, чтобы читать реальный поток logcat.'
              : 'По текущему фильтру строк нет. Нажмите «Обновить логи» для нового снимка.'}
          </div>
        ) : (
          <div className="max-h-[540px] overflow-auto divide-y divide-slate-100 font-mono text-xs dark:divide-slate-800/60">
            {filtered.map((entry, idx) => (
              <div
                key={idx}
                className={`px-4 py-1.5 leading-relaxed whitespace-pre-wrap break-all ${
                  entry.isCrash
                    ? 'bg-red-50 text-[#b91c1c] dark:bg-red-950/40 dark:text-[#fca5a5]'
                    : entry.level === 'E'
                      ? 'text-[#dc2626] dark:text-[#f87171]'
                      : entry.level === 'W'
                        ? 'text-[#b45309] dark:text-[#fbbf24]'
                        : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {entry.raw}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
