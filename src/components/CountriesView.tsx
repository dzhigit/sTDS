import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { TdsSchema } from '../types/tds';
import { apiRequest } from '../lib/api';
import { formatNumber } from '../lib/format';

interface CountryRow {
  country: string;
  countryName: string;
  hits: number;
  unics: number;
  bots: number;
}

export function CountriesView() {
  const [schemas, setSchemas] = useState<TdsSchema[]>([]);
  const [sid, setSid] = useState('0');
  const [items, setItems] = useState<CountryRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void apiRequest<{ schemas: TdsSchema[] }>('/api/schemas')
      .then((res) => setSchemas(res.schemas))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const qs = Number(sid) > 0 ? `?sid=${sid}` : '';
    void apiRequest<{ items: CountryRow[] }>(`/api/countries${qs}`)
      .then((res) => setItems(res.items))
      .finally(() => setLoading(false));
  }, [sid]);

  const totalHits = items.reduce((a, r) => a + r.hits, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Географическое распределение переходов по базе <span className="font-mono">PHP/worldip/worldip.en.txt</span>.
        </p>
        <select
          value={sid}
          onChange={(e) => setSid(e.target.value)}
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="0">Все схемы</option>
          {schemas.map((s) => (
            <option key={s.id} value={s.id}>
              #{s.id} {s.name}
            </option>
          ))}
        </select>
      </div>

      {items.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Топ-12 стран по хитам</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={items.slice(0, 12)} margin={{ top: 4, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="country"
                  tick={{ fontSize: 11, fill: '#0f172a', fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ fontSize: '12px', borderColor: '#e2e8f0', borderRadius: '6px' }} />
                <Bar dataKey="hits" name="Хиты" fill="#1d4ed8" radius={[3, 3, 0, 0]} />
                <Bar dataKey="unics" name="Уники" fill="#94a3b8" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 font-medium text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left px-5 py-2.5">Код</th>
                <th className="text-left px-4 py-2.5">Страна</th>
                <th className="text-right px-4 py-2.5">Хиты</th>
                <th className="text-right px-4 py-2.5">Уники</th>
                <th className="text-right px-4 py-2.5">Боты</th>
                <th className="text-right px-5 py-2.5">Доля</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading &&
                items.map((r) => {
                  const pct = totalHits > 0 ? Math.round((r.hits / totalHits) * 1000) / 10 : 0;
                  return (
                    <tr key={r.country} className="hover:bg-slate-50/70">
                      <td className="px-5 py-2.5 font-mono font-semibold text-slate-900">{r.country}</td>
                      <td className="px-4 py-2.5 text-slate-700">{r.countryName}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-medium text-slate-900">
                        {formatNumber(r.hits)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
                        {formatNumber(r.unics)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-500">
                        {formatNumber(r.bots)}
                      </td>
                      <td className="px-5 py-2.5 text-right tabular-nums text-slate-600">{pct}%</td>
                    </tr>
                  );
                })}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                    Статистики по странам пока нет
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
