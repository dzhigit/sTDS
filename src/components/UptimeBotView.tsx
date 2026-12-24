import { Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { UptimeRunSummary } from '../types/tds';
import { apiRequest } from '../lib/api';
import { formatDateTime, truncateMiddle } from '../lib/format';

export function UptimeBotView() {
  const [summary, setSummary] = useState<UptimeRunSummary | null>(null);
  const [autoToggle, setAutoToggle] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void apiRequest<{ lastRun: UptimeRunSummary | null }>('/api/uptime')
      .then((res) => setSummary(res.lastRun))
      .catch(() => {});
  }, []);

  async function handleRun() {
    setRunning(true);
    setError('');
    try {
      const res = await apiRequest<UptimeRunSummary>('/api/uptime/run', {
        method: 'POST',
        body: JSON.stringify({ autoToggle }),
      });
      setSummary(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка проверки');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-sm font-semibold text-slate-900">Проверка доступности аутов (uptimebot.php)</h2>
          <p className="text-xs text-slate-500">
            Выполняет безопасный HEAD-запрос к активным и ранее отключённым аутам (макро-URL с{' '}
            <span className="font-mono">{'{{...}}'}</span> и локальные адреса пропускаются).
          </p>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={autoToggle}
              onChange={(e) => setAutoToggle(e.target.checked)}
            />
            Автоматически отключать недоступные ауты и включать восстановленные
          </label>
        </div>

        <button
          type="button"
          onClick={() => void handleRun()}
          disabled={running}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? 'Проверка...' : 'Запустить проверку'}
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-md">{error}</div>
      )}

      {summary && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
              <div className="text-xs text-slate-500">Доступны</div>
              <div className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">{summary.ok}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
              <div className="text-xs text-slate-500">Недоступны</div>
              <div className="text-xl font-bold text-red-700 tabular-nums mt-0.5">{summary.down}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
              <div className="text-xs text-slate-500">Восстановлены</div>
              <div className="text-xl font-bold text-blue-700 tabular-nums mt-0.5">{summary.recovered}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
              <div className="text-xs text-slate-500">Пропущены</div>
              <div className="text-xl font-bold text-slate-700 tabular-nums mt-0.5">{summary.skipped}</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900">Результаты последнего запуска</span>
              <span className="font-mono text-slate-500">{formatDateTime(summary.ranAt)}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 font-medium text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-5 py-2.5">Схема / Аут</th>
                    <th className="text-left px-4 py-2.5">URL</th>
                    <th className="text-left px-4 py-2.5">Статус</th>
                    <th className="text-right px-5 py-2.5">Задержка</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.results.map((r) => {
                    const cls =
                      r.outcome === 'ok'
                        ? 'text-emerald-700'
                        : r.outcome === 'recovered'
                          ? 'text-blue-700'
                          : r.outcome === 'down'
                            ? 'text-red-700'
                            : 'text-slate-500';
                    return (
                      <tr key={r.outId} className="hover:bg-slate-50/70">
                        <td className="px-5 py-2.5 font-mono text-slate-800 whitespace-nowrap">
                          S{r.schemaId} → O{r.outId}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-700 max-w-md truncate" title={r.url}>
                          {truncateMiddle(r.url, 56)}
                        </td>
                        <td className={`px-4 py-2.5 font-medium whitespace-nowrap ${cls}`}>{r.message}</td>
                        <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-600">
                          {r.latencyMs !== null ? `${r.latencyMs} мс` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
