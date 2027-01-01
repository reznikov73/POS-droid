import { useState } from 'react';
import { Copy, KeyRound } from 'lucide-react';
import { API_ENDPOINTS, type ApiEndpointSpec } from '../lib/bridge';
import type { AppConfig, BackendMode } from '../lib/types';

interface ApiViewProps {
  mode: BackendMode;
  config: AppConfig;
  onRegenerateToken: () => void;
  onNotify: (msg: string) => void;
}

export function ApiView({ mode, config, onRegenerateToken, onNotify }: ApiViewProps) {
  const [selected, setSelected] = useState<ApiEndpointSpec>(API_ENDPOINTS[0]);
  const [lang, setLang] = useState<'curl' | 'powershell' | 'ts'>('ts');

  const baseUrl = `http://127.0.0.1:${config.apiPort}`;
  const fullUrl = `${baseUrl}${selected.path}${selected.query ?? ''}`;

  const snippet = (() => {
    if (lang === 'curl') {
      const bodyPart = selected.body
        ? ` \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(selected.body)}'`
        : '';
      return `curl -X ${selected.method} "${fullUrl}" \\\n  -H "Authorization: Bearer ${config.apiToken}"${bodyPart}`;
    }
    if (lang === 'powershell') {
      const bodyPart = selected.body
        ? ` -ContentType "application/json" -Body '${JSON.stringify(selected.body)}'`
        : '';
      return `Invoke-RestMethod -Method ${selected.method} -Uri "${fullUrl}" -Headers @{ Authorization = "Bearer ${config.apiToken}" }${bodyPart}`;
    }
    const fetchOpts = selected.body
      ? `,\n  body: JSON.stringify(${JSON.stringify(selected.body, null, 2)}),`
      : '';
    return `const res = await fetch("${fullUrl}", {\n  method: "${selected.method}",\n  headers: {\n    Authorization: "Bearer ${config.apiToken}",\n    "Content-Type": "application/json",\n  }${fetchOpts}\n});\nconst json = await res.json();`;
  })();

  const copy = (text: string, label: string) => {
    navigator.clipboard
      ?.writeText(text)
      .then(() => onNotify(`${label} скопирован.`))
      .catch(() => onNotify('Не удалось скопировать в буфер обмена.'));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200/90 pb-2 dark:border-[#1f2733]">
        <div className="min-w-0">
          <h1 className="text-[14px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            API
            <span className="mx-1.5 font-normal text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono text-[12px] font-normal text-slate-500 tabular-nums dark:text-slate-400">
              127.0.0.1:{config.apiPort}
            </span>
          </h1>
        </div>
        <button
          type="button"
          disabled={mode !== 'tauri'}
          onClick={onRegenerateToken}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-[#242f3d] dark:bg-[#131922] dark:text-slate-200 dark:hover:bg-[#1a222f]"
        >
          <KeyRound className="h-3 w-3" />
          Обновить токен
        </button>
      </div>

      <section className="grid shrink-0 divide-y divide-slate-200/90 overflow-hidden rounded-lg border border-slate-200/90 bg-white sm:grid-cols-[auto_1fr] sm:divide-x sm:divide-y-0 dark:divide-[#1f2733] dark:border-[#1f2733] dark:bg-[#131922]">
        <div className="flex items-center justify-between gap-2.5 px-3 py-1.5">
          <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0 dark:text-slate-400">
            Адрес
          </span>
          <code className="font-mono text-[11.5px] text-slate-900 tabular-nums whitespace-nowrap dark:text-slate-100">
            {baseUrl}
          </code>
          <button
            type="button"
            onClick={() => copy(baseUrl, 'Адрес API')}
            title="Копировать адрес"
            aria-label="Копировать адрес API"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#22a06b] transition-colors hover:bg-[#22a06b]/12"
          >
            <Copy className="h-3 w-3" />
          </button>
        </div>
        <div className="flex min-w-0 items-center justify-between gap-2.5 px-3 py-1.5">
          <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0 dark:text-slate-400">
            Токен
          </span>
          <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-slate-900 dark:text-slate-100">
            {config.apiToken}
          </code>
          <button
            type="button"
            onClick={() => copy(config.apiToken, 'Токен')}
            title="Копировать токен"
            aria-label="Копировать Bearer-токен"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[#22a06b] transition-colors hover:bg-[#22a06b]/12 whitespace-nowrap shrink-0"
          >
            <Copy className="h-3 w-3" />
            Копировать
          </button>
        </div>
      </section>

      <div className="grid min-h-0 flex-1 gap-2.5 sm:grid-cols-[216px_minmax(0,1fr)]">
        <section className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200/90 bg-white dark:border-[#1f2733] dark:bg-[#131922]">
          <div className="shrink-0 border-b border-slate-200/90 px-2.5 py-1.5 text-[11px] font-medium text-slate-500 dark:border-[#1f2733] dark:text-slate-400">
            Команды ({API_ENDPOINTS.length})
          </div>
          <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-[#1a222d]">
            {API_ENDPOINTS.map((ep) => {
              const active = ep.path === selected.path && ep.method === selected.method;
              return (
                <button
                  key={`${ep.method}-${ep.path}`}
                  type="button"
                  onClick={() => setSelected(ep)}
                  className={`flex w-full items-start gap-2 px-2.5 py-1.5 text-left transition-colors ${
                    active
                      ? 'bg-[#22a06b]/10 dark:bg-[#22a06b]/14'
                      : 'hover:bg-slate-50 dark:hover:bg-[#18202c]'
                  }`}
                >
                  <span
                    className={`mt-[1px] w-8 shrink-0 font-mono text-[10px] font-semibold ${
                      ep.method === 'POST'
                        ? 'text-[#d97706] dark:text-[#fbbf24]'
                        : 'text-[#22a06b] dark:text-[#4ade80]'
                    }`}
                  >
                    {ep.method}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-[11.5px] font-medium text-slate-900 dark:text-slate-100">
                      {ep.path}
                    </div>
                    <div className="truncate text-[10.5px] text-slate-500 dark:text-slate-400">
                      {ep.summary}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200/90 bg-white dark:border-[#1f2733] dark:bg-[#131922]">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200/90 px-3 py-2 dark:border-[#1f2733]">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`font-mono text-[10.5px] font-semibold ${
                    selected.method === 'POST'
                      ? 'text-[#d97706] dark:text-[#fbbf24]'
                      : 'text-[#22a06b] dark:text-[#4ade80]'
                  }`}
                >
                  {selected.method}
                </span>
                <h2 className="truncate font-mono text-[12.5px] font-semibold text-slate-900 dark:text-slate-100">
                  {selected.path}
                </h2>
              </div>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {selected.summary}
              </p>
            </div>
            <div className="flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5 dark:bg-[#0d1117]">
              {(
                [
                  { id: 'ts', label: 'TypeScript' },
                  { id: 'curl', label: 'curl' },
                  { id: 'powershell', label: 'PS' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLang(item.id)}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    lang === item.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1c2532] dark:text-slate-100'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto bg-slate-50/70 p-3 dark:bg-[#0b0f15]">
            <pre className="font-mono text-[11px] leading-[1.55] text-slate-800 whitespace-pre-wrap break-all dark:text-slate-200">
              {snippet}
            </pre>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200/90 px-3 py-1.5 text-[11px] text-slate-500 dark:border-[#1f2733] dark:text-slate-400">
            <span className="truncate">Контракт: docs/POS-DROID-AGENT-API.md</span>
            <button
              type="button"
              onClick={() => copy(snippet, 'Пример запроса')}
              className="inline-flex items-center gap-1 font-medium text-[#22a06b] hover:underline whitespace-nowrap shrink-0"
            >
              <Copy className="h-3 w-3" />
              Копировать пример
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
