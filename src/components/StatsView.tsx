import { Download, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { TdsSchema, TdsStatEntry } from '../types/tds';
import { apiRequest, downloadAuthenticatedCsv } from '../lib/api';
import { formatDateTime, formatNumber, REDIR_TYPE_LABELS, truncateMiddle } from '../lib/format';
import { Modal } from './Modal';

export function StatsView() {
  const [schemas, setSchemas] = useState<TdsSchema[]>([]);
  const [items, setItems] = useState<TdsStatEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [sid, setSid] = useState('0');
  const [country, setCountry] = useState('');
  const [bots, setBots] = useState<'all' | 'human' | 'bot'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [clearModalOpen, setClearModalOpen] = useState(false);

  const limit = 40;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        bots,
      });
      if (Number(sid) > 0) qs.set('sid', sid);
      if (country.trim()) qs.set('country', country.trim().toUpperCase());
      if (search.trim()) qs.set('search', search.trim());

      const resp = await apiRequest<{ total: number; items: TdsStatEntry[] }>(`/api/stats?${qs.toString()}`);
      setItems(resp.items);
      setTotal(resp.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки статистики');
    } finally {
      setLoading(false);
    }
  }, [page, sid, country, bots, search]);

  useEffect(() => {
    void apiRequest<{ schemas: TdsSchema[] }>('/api/schemas')
      .then((res) => setSchemas(res.schemas))
      .catch(() => {});
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleExportCsv() {
    try {
      await downloadAuthenticatedCsv('/api/stats/export', 'simpletds-stats.csv');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка экспорта');
    }
  }

  async function handleClearStats() {
    try {
      await apiRequest('/api/stats', { method: 'DELETE' });
      setClearModalOpen(false);
      setPage(1);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка очистки');
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-5">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-md">{error}</div>
      )}

      {/* Filter toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Поиск по IP, ключу, URL, UA..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <select
            value={sid}
            onChange={(e) => {
              setPage(1);
              setSid(e.target.value);
            }}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="0">Все схемы</option>
            {schemas.map((s) => (
              <option key={s.id} value={s.id}>
                #{s.id} {s.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={country}
            maxLength={5}
            onChange={(e) => {
              setPage(1);
              setCountry(e.target.value);
            }}
            placeholder="GEO (RU)"
            className="w-24 px-2.5 py-1.5 font-mono text-xs border border-slate-300 rounded-md uppercase"
          />

          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md">
            {(
              [
                ['all', 'Все'],
                ['human', 'Люди'],
                ['bot', 'Боты'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setPage(1);
                  setBots(k);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  bots === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => setClearModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Очистить
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 font-medium text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left px-4 py-2.5">Время</th>
                <th className="text-left px-3 py-2.5">Маршрут</th>
                <th className="text-left px-3 py-2.5">GEO / IP</th>
                <th className="text-left px-3 py-2.5">Тип</th>
                <th className="text-left px-3 py-2.5">ПС / Ключ</th>
                <th className="text-left px-3 py-2.5">Реферер</th>
                <th className="text-left px-4 py-2.5">Куда ушёл</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading &&
                items.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDateTime(r.dt)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-800 whitespace-nowrap">
                      S{r.sid} → O{r.oid}
                      <span className="ml-1.5 font-sans text-slate-400">{REDIR_TYPE_LABELS[r.redirType]}</span>
                    </td>
                    <td className="px-3 py-2.5 font-mono whitespace-nowrap">
                      <span className="font-semibold text-slate-900 mr-1.5">{r.country}</span>
                      <span className="text-slate-600">{r.ip}</span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {r.isBot ? (
                        <span className="text-amber-700 font-medium">Бот</span>
                      ) : r.isUnic ? (
                        <span className="text-emerald-700 font-medium">Уник</span>
                      ) : (
                        <span className="text-slate-500">Хит</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 max-w-[180px] truncate text-slate-700" title={r.keyword}>
                      {r.se ? `${r.se} · ` : ''}
                      {r.keyword || '—'}
                    </td>
                    <td className="px-3 py-2.5 max-w-[180px] truncate font-mono text-slate-500" title={r.ref}>
                      {r.ref ? truncateMiddle(r.ref, 30) : '—'}
                    </td>
                    <td className="px-4 py-2.5 max-w-[220px] truncate font-mono text-slate-700" title={r.outUrl}>
                      {truncateMiddle(r.outUrl, 36)}
                    </td>
                  </tr>
                ))}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Записей по выбранным фильтрам нет
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">Всего записей: {formatNumber(total)}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
            >
              Назад
            </button>
            <span className="tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
            >
              Далее
            </button>
          </div>
        </div>
      </div>

      <Modal
        open={clearModalOpen}
        title="Очистить всю статистику"
        onClose={() => setClearModalOpen(false)}
        maxWidth="max-w-sm"
      >
        <p className="text-sm text-slate-600 mb-5">
          Будет очищен весь журнал переходов и обнулены счётчики хитов и уников на аутах. Схемы и фильтры сохранятся.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setClearModalOpen(false)}
            className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={() => void handleClearStats()}
            className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
          >
            Очистить
          </button>
        </div>
      </Modal>
    </div>
  );
}
