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

export function LogsView({
  mode,
  selectedSerial,
  logs,
  busy,
  onLoadLogs,
  onNotify,
}: LogsViewProps) {
  const [pkgFilter, setPkgFilter] = useState('');
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState<'all' | 'warn' | 'error' | 'crash'>('all');

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (level === 'crash' && !entry.isCrash) return false;
      if (level === 'error' && entry.level !== 'E' && !entry.isCrash) return false;
      if (level === 'warn' && entry.level !== 'W' && entry.level !== 'E' && !entry.isCrash) {
        return false;
      }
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
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200/90 pb-2 dark:border-[#1f2733]">
        <div className="min-w-0">
          <h1 className="text-[14px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Логи (logcat)
            <span className="ml-2 font-mono text-[11px] font-normal text-slate-500 tabular-nums dark:text-slate-400">
              {selectedSerial ? selectedSerial : 'устройство не выбрано'} · {logs.length} строк
              {crashCount > 0 && (
                <span className="ml-1.5 text-[#dc2626] dark:text-[#f87171]">
                  · {crashCount} краш.
                </span>
              )}
            </span>
          </h1>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={copyForAgent}
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:bg-[#131922] dark:text-slate-200 dark:hover:bg-[#1a222f]"
          >
            <Copy className="h-3 w-3" />
            Копировать
          </button>
          <button
            type="button"
            disabled={busy || mode === 'disconnected'}
            onClick={() => onLoadLogs(pkgFilter)}
            className="inline-flex h-7 items-center gap-1.5 rounded-md bg-[#22a06b] px-2.5 text-[11.5px] font-medium text-white transition-colors hover:bg-[#1c8a5c] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3 w-3 ${busy ? 'animate-spin' : ''}`} />
            Обновить
          </button>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <div className="flex items-center gap-0.5 rounded-md bg-slate-200/70 p-0.5 dark:bg-[#131922]">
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
              className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                level === item.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#222c3a] dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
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
          placeholder="Пакет (ru.example)"
          aria-label="Фильтр пакета"
          className="h-7 min-w-[140px] flex-1 rounded-md border border-slate-200/90 bg-white px-2.5 font-mono text-[11.5px] text-slate-900 placeholder:text-slate-400 dark:border-[#1f2733] dark:bg-[#131922] dark:text-slate-100"
        />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Поиск по тексту"
          aria-label="Поиск по логам"
          className="h-7 min-w-[140px] flex-1 rounded-md border border-slate-200/90 bg-white px-2.5 font-mono text-[11.5px] text-slate-900 placeholder:text-slate-400 dark:border-[#1f2733] dark:bg-[#131922] dark:text-slate-100"
        />
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200/90 bg-white dark:border-[#1f2733] dark:bg-[#0b0f15]">
        {filtered.length === 0 ? (
          <div className="flex h-full min-h-[160px] items-center justify-center px-4 text-center text-[12px] text-slate-500 dark:text-slate-400">
            {mode === 'disconnected'
              ? 'Подключите локальный POS Droid, чтобы читать поток logcat.'
              : 'По фильтру строк нет. Нажмите «Обновить» для снимка.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 font-mono text-[11px] dark:divide-[#151c26]">
            {filtered.map((entry, idx) => (
              <div
                key={idx}
                className={`px-2.5 py-[3px] leading-[1.45] whitespace-pre-wrap break-all ${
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
