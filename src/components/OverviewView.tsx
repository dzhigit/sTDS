import { Check, Copy, Database, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { OverviewResponse } from '../types/tds';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatNumber, formatShortDate, truncateMiddle } from '../lib/format';
import type { NavTab } from './Sidebar';

interface OverviewViewProps {
  onNavigate: (tab: NavTab) => void;
}

export function OverviewView({ onNavigate }: OverviewViewProps) {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const resp = await apiRequest<OverviewResponse>('/api/overview');
      setData(resp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить обзор');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSeedDemo() {
    setSeeding(true);
    try {
      await apiRequest('/api/demo/seed', { method: 'POST' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка генерации');
    } finally {
      setSeeding(false);
    }
  }

  function handleCopy(text: string, key: string) {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1500);
    });
  }

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white border border-red-200 rounded-lg p-6 text-sm text-red-700">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const hasTraffic = data.daily.some((d) => d.hits > 0 || d.bots > 0);
  const origin = window.location.origin;

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Всего хитов</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {formatNumber(data.kpis.hits)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Сегодня: {formatNumber(data.kpis.hitsToday)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Уникальных переходов</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {formatNumber(data.kpis.unics)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Сегодня: {formatNumber(data.kpis.unicsToday)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Активные ауты</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {data.kpis.activeOuts} / {data.kpis.totalOuts}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Схем: {data.kpis.schemas} · Фильтров: {data.kpis.activeFilters}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Боты в журнале</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {formatNumber(data.kpis.bots)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Откл. UpTime-ботом: {data.kpis.upbotDisabled}
          </div>
        </div>
      </div>

      {/* Legacy assets bar */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
          <Database className="w-4 h-4 text-blue-700 shrink-0" />
          <span className="font-medium text-slate-900">Файлы из вашего архива PHP 5.6:</span>
          <span>
            GeoIP PHP/worldip/worldip.en.txt —{' '}
            <strong className="font-semibold text-slate-900 tabular-nums">
              {data.legacyAssets.worldIpLoaded
                ? `${formatNumber(data.legacyAssets.worldIpRanges)} диапазонов`
                : 'не найден'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            PHP/ppc_keys.txt —{' '}
            <strong className="font-semibold text-slate-900 tabular-nums">
              {data.legacyAssets.ppcKeysFileCount} ключей
            </strong>
          </span>
        </div>
        <div className="flex items-center gap-2">
          {!hasTraffic && (
            <button
              type="button"
              onClick={handleSeedDemo}
              disabled={seeding}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {seeding ? 'Генерация...' : 'Заполнить тестовым трафиком'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Обновить
          </button>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">Динамика трафика за 14 дней</h2>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="text-blue-700 font-medium">Хиты</span>
              <span className="text-slate-700 font-medium">Уники</span>
            </div>
          </div>
          {hasTraffic ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.daily} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={formatShortDate}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    labelFormatter={(label) => `Дата: ${formatShortDate(String(label))}`}
                    contentStyle={{
                      fontSize: '12px',
                      borderColor: '#e2e8f0',
                      borderRadius: '6px',
                      boxShadow: '0 2px 8px rgba(15,23,42,0.06)',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="hits"
                    name="Хиты"
                    stroke="#1d4ed8"
                    fill="#dbeafe"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="unics"
                    name="Уники"
                    stroke="#334155"
                    fill="#f1f5f9"
                    strokeWidth={1.75}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex flex-col items-center justify-center text-center px-6">
              <p className="text-sm font-medium text-slate-900">Пока нет записанных переходов</p>
              <p className="mt-1 text-xs text-slate-500 max-w-md">
                Отправьте тестовый запрос на рабочую ссылку схемы, проверьте логику в симуляторе или
                нажмите «Заполнить тестовым трафиком» выше, чтобы увидеть графики.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('simulator')}
                className="mt-4 px-3.5 py-2 text-xs font-semibold text-blue-700 border border-blue-200 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
              >
                Открыть симулятор
              </button>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Топ стран</h2>
          {data.topCountries.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.topCountries}
                  layout="vertical"
                  margin={{ top: 0, right: 16, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="country"
                    width={36}
                    tick={{ fontSize: 11, fill: '#0f172a', fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{ fontSize: '12px', borderColor: '#e2e8f0', borderRadius: '6px' }}
                  />
                  <Bar dataKey="hits" name="Хиты" fill="#1d4ed8" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              Данных по странам пока нет
            </div>
          )}
        </div>
      </div>

      {/* Schemas links + quick table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-slate-900">Рабочие ссылки схем</h2>
          <button
            type="button"
            onClick={() => onNavigate('schemas')}
            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Управлять схемами
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs font-medium text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left px-5 py-2.5">Схема</th>
                <th className="text-left px-5 py-2.5">Короткая ссылка</th>
                <th className="text-right px-5 py-2.5">Аутов</th>
                <th className="text-right px-5 py-2.5">Хиты</th>
                <th className="text-right px-5 py-2.5">Уники</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.topSchemas.map((s) => {
                const shortUrl = `${origin}/to/${s.id}`;
                const key = `s-${s.id}`;
                return (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5 font-medium text-slate-900">
                      <span className="font-mono text-xs text-slate-500 mr-2">#{s.id}</span>
                      {s.name}
                    </td>
                    <td className="px-5 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleCopy(shortUrl, key)}
                        className="inline-flex items-center gap-1.5 font-mono text-xs text-blue-700 hover:underline cursor-pointer"
                      >
                        <span>{shortUrl}</span>
                        {copiedId === key ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </button>
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-slate-700">{s.outsCount}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-slate-900 font-medium">
                      {formatNumber(s.hits)}
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-slate-700">
                      {formatNumber(s.unics)}
                    </td>
                  </tr>
                );
              })}
              {data.topSchemas.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-xs text-slate-500">
                    Схемы не созданы
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent hits */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-slate-900">Последние переходы</h2>
          <button
            type="button"
            onClick={() => onNavigate('stats')}
            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Вся статистика
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 font-medium text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left px-5 py-2.5">Время</th>
                <th className="text-left px-4 py-2.5">Схема / Аут</th>
                <th className="text-left px-4 py-2.5">GEO / IP</th>
                <th className="text-left px-4 py-2.5">Ключ / ПС</th>
                <th className="text-left px-5 py-2.5">Куда ушёл</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.recentStats.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-2.5 whitespace-nowrap font-mono text-slate-600 tabular-nums">
                    {formatDateTime(r.dt)}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap font-mono text-slate-800">
                    S{r.sid} → O{r.oid}
                    {r.isBot && <span className="ml-2 text-amber-700 font-sans font-medium">бот</span>}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap font-mono text-slate-700">
                    <span className="font-semibold text-slate-900 mr-1.5">{r.country}</span>
                    {r.ip}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700 max-w-xs truncate">
                    {r.se ? `${r.se} · ` : ''}
                    {r.keyword || '—'}
                  </td>
                  <td className="px-5 py-2.5 font-mono text-slate-600 max-w-xs truncate">
                    {truncateMiddle(r.outUrl, 48)}
                  </td>
                </tr>
              ))}
              {data.recentStats.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                    Переходов пока не зафиксировано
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
