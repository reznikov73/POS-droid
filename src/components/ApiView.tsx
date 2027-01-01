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
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            API для POS agent
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Локальный HTTP-сервер слушает только <span className="font-mono">127.0.0.1</span> и требует Bearer-токен.
          </p>
        </div>
        <button
          type="button"
          disabled={mode !== 'tauri'}
          onClick={onRegenerateToken}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          <KeyRound className="h-4 w-4" />
          Обновить токен
        </button>
      </div>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#151b24]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Базовый адрес
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            <code className="truncate font-mono text-sm text-slate-900 tabular-nums dark:text-slate-100">
              {baseUrl}
            </code>
            <button
              type="button"
              onClick={() => copy(baseUrl, 'Адрес API')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#22a06b] hover:underline whitespace-nowrap shrink-0"
            >
              <Copy className="h-3.5 w-3.5" />
              Копировать
            </button>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#151b24]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Bearer-токен доступа
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            <code className="truncate font-mono text-sm text-slate-900 dark:text-slate-100">
              {config.apiToken}
            </code>
            <button
              type="button"
              onClick={() => copy(config.apiToken, 'Токен')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#22a06b] hover:underline whitespace-nowrap shrink-0"
            >
              <Copy className="h-3.5 w-3.5" />
              Копировать
            </button>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.15fr]">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#151b24]">
          <div className="border-b border-slate-200 px-4 py-3 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Доступные команды ({API_ENDPOINTS.length})
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {API_ENDPOINTS.map((ep) => {
              const active = ep.path === selected.path && ep.method === selected.method;
              return (
                <button
                  key={`${ep.method}-${ep.path}`}
                  type="button"
                  onClick={() => setSelected(ep)}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${
                    active
                      ? 'bg-[#22a06b]/10 dark:bg-[#22a06b]/15'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <span
                    className={`w-11 shrink-0 font-mono text-xs font-semibold ${
                      ep.method === 'POST'
                        ? 'text-[#d97706] dark:text-[#fbbf24]'
                        : 'text-[#22a06b] dark:text-[#4ade80]'
                    }`}
                  >
                    {ep.method}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                      {ep.path}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {ep.summary}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#151b24]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                {selected.method} {selected.path}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {selected.summary}
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
              {(
                [
                  { id: 'ts', label: 'TypeScript' },
                  { id: 'curl', label: 'curl' },
                  { id: 'powershell', label: 'PowerShell' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLang(item.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    lang === item.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0f131a] dark:text-slate-200">
            {snippet}
          </pre>

          <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span>Подробный контракт описан в docs/POS-DROID-AGENT-API.md</span>
            <button
              type="button"
              onClick={() => copy(snippet, 'Пример запроса')}
              className="inline-flex items-center gap-1.5 font-medium text-[#22a06b] hover:underline whitespace-nowrap shrink-0"
            >
              <Copy className="h-3.5 w-3.5" />
              Копировать пример
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
