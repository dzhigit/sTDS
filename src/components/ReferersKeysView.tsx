import { Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { TdsKeywordEntry, TdsRefererEntry } from '../types/tds';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatNumber } from '../lib/format';

export function ReferersKeysView() {
  const [mode, setMode] = useState<'keywords' | 'referers'>('keywords');
  const [keywords, setKeywords] = useState<TdsKeywordEntry[]>([]);
  const [referers, setReferers] = useState<TdsRefererEntry[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [kwRes, refRes] = await Promise.all([
        apiRequest<{ items: TdsKeywordEntry[] }>('/api/keywords'),
        apiRequest<{ items: TdsRefererEntry[] }>('/api/referers'),
      ]);
      setKeywords(kwRes.items);
      setReferers(refRes.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleClear() {
    await apiRequest(mode === 'keywords' ? '/api/keywords' : '/api/referers', { method: 'DELETE' });
    await load();
  }

  const q = search.trim().toLowerCase();
  const filteredKeywords = q ? keywords.filter((k) => k.keyword.toLowerCase().includes(q)) : keywords;
  const filteredReferers = q ? referers.filter((r) => r.referer.toLowerCase().includes(q)) : referers;

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          <button
            type="button"
            onClick={() => setMode('keywords')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
              mode === 'keywords' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Ключевые слова ({keywords.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('referers')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
              mode === 'referers' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Рефереры ({referers.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Фильтр..."
            className="w-52 px-3 py-1.5 text-xs border border-slate-300 rounded-md"
          />
          <button
            type="button"
            onClick={() => void handleClear()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-md cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Очистить
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 font-medium text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left px-5 py-2.5">
                  {mode === 'keywords' ? 'Ключевой запрос' : 'HTTP Referer'}
                </th>
                <th className="text-right px-4 py-2.5">Переходов</th>
                <th className="text-right px-5 py-2.5">Последний</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading &&
                mode === 'keywords' &&
                filteredKeywords.map((k) => (
                  <tr key={k.keyword} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5 text-slate-900">{k.keyword}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium text-slate-900">
                      {formatNumber(k.count)}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(k.lastSeen)}
                    </td>
                  </tr>
                ))}

              {!loading &&
                mode === 'referers' &&
                filteredReferers.map((r) => (
                  <tr key={r.referer} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5 font-mono text-slate-800 max-w-xl truncate" title={r.referer}>
                      {r.referer}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium text-slate-900">
                      {formatNumber(r.count)}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(r.lastSeen)}
                    </td>
                  </tr>
                ))}

              {!loading &&
                ((mode === 'keywords' && filteredKeywords.length === 0) ||
                  (mode === 'referers' && filteredReferers.length === 0)) && (
                  <tr>
                    <td colSpan={3} className="px-5 py-10 text-center text-slate-500">
                      Записей пока нет
                    </td>
                  </tr>
                )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
