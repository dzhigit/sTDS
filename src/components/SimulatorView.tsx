import { Play } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { SimulationResult, TdsSchema } from '../types/tds';
import { apiRequest } from '../lib/api';
import { REDIR_TYPE_LABELS } from '../lib/format';

const IP_PRESETS = [
  { label: 'RU (Москва)', ip: '95.165.12.44' },
  { label: 'DE (Франкфурт)', ip: '185.12.44.10' },
  { label: 'US (Нью-Йорк)', ip: '198.51.100.25' },
  { label: 'CN (Китай)', ip: '1.12.10.10' },
];

export function SimulatorView() {
  const [schemas, setSchemas] = useState<TdsSchema[]>([]);
  const [schemaId, setSchemaId] = useState<string>('1');
  const [ip, setIp] = useState('95.165.12.44');
  const [cfCountry, setCfCountry] = useState('');
  const [vercelCountry, setVercelCountry] = useState('');
  const [referer, setReferer] = useState('https://www.google.com/search?q=simple+tds+test');
  const [ua, setUa] = useState(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
  );
  const [queryString, setQueryString] = useState('tds-key=demo_offer&sub=campaign1');
  const [visitedRaw, setVisitedRaw] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    void apiRequest<{ schemas: TdsSchema[] }>('/api/schemas')
      .then((res) => {
        setSchemas(res.schemas);
        if (res.schemas[0]) setSchemaId(String(res.schemas[0].id));
      })
      .catch(() => {});
  }, []);

  async function handleRun(e: FormEvent) {
    e.preventDefault();
    setRunning(true);
    setError('');
    try {
      const visitedOutIds = visitedRaw
        .split(',')
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
      const res = await apiRequest<SimulationResult>('/api/simulate', {
        method: 'POST',
        body: JSON.stringify({
          schemaId: Number(schemaId),
          ip: ip.trim(),
          cfCountry: cfCountry.trim(),
          vercelCountry: vercelCountry.trim(),
          ua: ua.trim(),
          referer: referer.trim(),
          queryString: queryString.trim(),
          visitedOutIds,
        }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка симуляции');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
      <form
        onSubmit={handleRun}
        className="xl:col-span-2 bg-white border border-slate-200 rounded-lg p-5 space-y-4 h-fit"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Параметры тестового перехода</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Выполняется реальным движком распределения без записи в статистику.
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Схема</label>
          <select
            value={schemaId}
            onChange={(e) => setSchemaId(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
          >
            {schemas.map((s) => (
              <option key={s.id} value={s.id}>
                #{s.id} — {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">IP-адрес посетителя</label>
          <input
            type="text"
            value={ip}
            onChange={(e) => setIp(e.target.value)}
            className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md"
          />
          <div className="flex flex-wrap gap-1.5 mt-2">
            {IP_PRESETS.map((p) => (
              <button
                key={p.ip}
                type="button"
                onClick={() => setIp(p.ip)}
                className="px-2 py-1 text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">CF-IPCountry</label>
            <input
              type="text"
              maxLength={2}
              value={cfCountry}
              onChange={(e) => setCfCountry(e.target.value.toUpperCase())}
              placeholder="напр. RU"
              className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md uppercase"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">x-vercel-ip-country</label>
            <input
              type="text"
              maxLength={2}
              value={vercelCountry}
              onChange={(e) => setVercelCountry(e.target.value.toUpperCase())}
              placeholder="напр. DE"
              className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md uppercase"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">HTTP Referer</label>
          <input
            type="text"
            value={referer}
            onChange={(e) => setReferer(e.target.value)}
            placeholder="https://www.google.com/search?q=..."
            className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">User-Agent</label>
          <textarea
            rows={2}
            value={ua}
            onChange={(e) => setUa(e.target.value)}
            className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">GET-параметры</label>
          <input
            type="text"
            value={queryString}
            onChange={(e) => setQueryString(e.target.value)}
            placeholder="tds-key=test&sub=123"
            className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Уже посещённые ID аутов (cookie visited, через запятую)
          </label>
          <input
            type="text"
            value={visitedRaw}
            onChange={(e) => setVisitedRaw(e.target.value)}
            placeholder="Например: 1, 2"
            className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md"
          />
        </div>

        {error && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</p>
        )}

        <button
          type="submit"
          disabled={running}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
        >
          <Play className="w-4 h-4" />
          {running ? 'Расчёт...' : 'Проверить маршрут'}
        </button>
      </form>

      <div className="xl:col-span-3 space-y-6">
        {!result ? (
          <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
            <p className="text-sm font-medium text-slate-900">Трассировка маршрутизации появится здесь</p>
            <p className="text-xs text-slate-500 mt-1">
              Выберите параметры слева и нажмите «Проверить маршрут», чтобы увидеть, как отработают GeoIP,
              фильтры, веса и макросы.
            </p>
          </div>
        ) : (
          <>
            {/* Summary result */}
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Итоговое решение</h3>
                <span className="text-xs font-medium text-slate-600">
                  {result.usedFallback === 'none'
                    ? 'Основной аут'
                    : result.usedFallback === 'exitout'
                      ? 'Exit-аут (повтор)'
                      : result.usedFallback === 'reserved_out'
                        ? 'Резервный аут схемы'
                        : 'Глобальный резервный URL'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-2 border-t border-slate-100">
                <div>
                  <div className="text-slate-500">
                    Страна{' '}
                    {result.countrySource
                      ? `(${
                          result.countrySource === 'cloudflare'
                            ? 'CF'
                            : result.countrySource === 'vercel'
                              ? 'Vercel'
                              : result.countrySource === 'worldip'
                                ? 'worldip'
                                : result.countrySource === 'local'
                                  ? 'local'
                                  : 'нет'
                        })`
                      : ''}
                  </div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {result.country} · {result.countryName}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Выбран аут</div>
                  <div className="font-mono font-semibold text-blue-700 mt-0.5">
                    {result.selectedOutId ? `#${result.selectedOutId}` : 'fallback'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Метод редиректа</div>
                  <div className="font-medium text-slate-900 mt-0.5">
                    {REDIR_TYPE_LABELS[result.redirType]}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">ПС / Бот</div>
                  <div className="font-medium text-slate-900 mt-0.5">
                    {result.isBot ? 'Бот' : result.detectedSe || 'Прямой'}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <div className="text-xs text-slate-500 mb-1">Итоговый URL</div>
                <div className="font-mono text-xs bg-slate-50 border border-slate-200 rounded-md px-3 py-2 break-all text-slate-900">
                  {result.finalUrl}
                </div>
              </div>
              {result.detectedKeyword && (
                <div className="text-xs text-slate-600">
                  Определённый ключ: <span className="font-mono text-slate-900">{result.detectedKeyword}</span>
                </div>
              )}
              {result.botReason && (
                <div className="text-xs text-amber-700 font-medium">{result.botReason}</div>
              )}
            </div>

            {/* Per-OUT trace */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  Разбор аутов схемы #{result.schemaId}
                </h3>
              </div>
              <div className="divide-y divide-slate-100">
                {result.traces.map((tr) => (
                  <div
                    key={`${tr.outId}-${tr.isExitOut ? 'ex' : tr.isReserved ? 'res' : 'reg'}`}
                    className={`px-5 py-3.5 text-xs ${tr.selected ? 'bg-blue-50/40' : ''}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-mono font-medium text-slate-900">
                        #{tr.outId}{' '}
                        <span className="text-slate-500 font-normal">({tr.geo})</span>
                        {tr.selected && (
                          <span className="ml-2 font-sans font-semibold text-blue-700">ВЫБРАН</span>
                        )}
                        {tr.visitedSkipped && (
                          <span className="ml-2 font-sans text-amber-700">пропущен (visited)</span>
                        )}
                      </div>
                      <div className="tabular-nums text-slate-600">
                        вес: {tr.weight}
                        {tr.probabilityPct > 0 ? ` · шанс: ${tr.probabilityPct}%` : ''}
                      </div>
                    </div>
                    <div className="font-mono text-slate-600 mt-1 truncate">{tr.url}</div>
                    <div className="mt-2 space-y-1">
                      <div className={tr.geoPassed ? 'text-emerald-700' : 'text-red-700'}>
                        GEO: {tr.geoPassed ? 'пройден' : 'отклонён'} — {tr.geoReason}
                      </div>
                      {tr.filters.map((f) => (
                        <div key={f.filterId} className={f.passed ? 'text-emerald-700' : 'text-red-700'}>
                          Фильтр #{f.filterId} ({f.name}): {f.passed ? 'пройден' : 'отклонён'} — {f.reason}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {result.traces.length === 0 && (
                  <div className="px-5 py-8 text-center text-xs text-slate-500">
                    В схеме нет активных аутов
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
