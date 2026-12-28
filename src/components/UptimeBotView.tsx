import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Play,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  OutApiSyncConfigPublic,
  OutApiSyncFetchResult,
  OutApiSyncItem,
  OutApiSyncMode,
  TdsOut,
  TdsSchema,
  UptimeRunSummary,
} from '../types/tds';
import { apiRequest } from '../lib/api';
import { formatDateTime, truncateMiddle } from '../lib/format';

interface ApiSyncGetResponse {
  config: OutApiSyncConfigPublic;
  outs: TdsOut[];
  schemas: TdsSchema[];
}

export function UptimeBotView() {
  const [summary, setSummary] = useState<UptimeRunSummary | null>(null);
  const [autoToggle, setAutoToggle] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  // External API sync state
  const [syncConfig, setSyncConfig] = useState<OutApiSyncConfigPublic | null>(null);
  const [outs, setOuts] = useState<TdsOut[]>([]);
  const [schemas, setSchemas] = useState<TdsSchema[]>([]);
  const [apiUrlInput, setApiUrlInput] = useState('');
  const [showApiUrl, setShowApiUrl] = useState(false);
  const [targetOutId, setTargetOutId] = useState<number>(3);
  const [targetSchemaId, setTargetSchemaId] = useState<number>(1);
  const [mode, setMode] = useState<OutApiSyncMode>('replace');
  const [defaultGeo, setDefaultGeo] = useState('ALL');
  const [defaultWeight, setDefaultWeight] = useState(100);
  const [vcheckEnabled, setVcheckEnabled] = useState(false);
  const [vcheckKid, setVcheckKid] = useState('');
  const [vcheckDelayMs, setVcheckDelayMs] = useState(10000);
  const [vcheckIncludeJsToken, setVcheckIncludeJsToken] = useState(false);
  const [vcheckDynamicRedirect, setVcheckDynamicRedirect] = useState(false);
  const [syncSaving, setSyncSaving] = useState(false);
  const [syncFetching, setSyncFetching] = useState(false);
  const [applyingUrl, setApplyingUrl] = useState<string | null>(null);
  const [syncError, setSyncError] = useState('');
  const [syncNotice, setSyncNotice] = useState('');
  const [extractedItems, setExtractedItems] = useState<OutApiSyncItem[]>([]);
  const [rawPreview, setRawPreview] = useState('');
  const [showRawPreview, setShowRawPreview] = useState(false);

  useEffect(() => {
    void apiRequest<{ lastRun: UptimeRunSummary | null }>('/api/uptime')
      .then((res) => setSummary(res.lastRun))
      .catch(() => {});

    void apiRequest<ApiSyncGetResponse>('/api/uptime/api-sync')
      .then((res) => {
        setSyncConfig(res.config);
        setOuts(res.outs);
        setSchemas(res.schemas);
        setTargetOutId(res.config.targetOutId || (res.outs.some((o) => o.id === 3) ? 3 : res.outs[0]?.id ?? 0));
        setTargetSchemaId(res.config.targetSchemaId || res.schemas[0]?.id || 1);
        setMode(res.config.mode || 'replace');
        setDefaultGeo(res.config.defaultGeo || 'ALL');
        setDefaultWeight(res.config.defaultWeight || 100);
        setVcheckEnabled(Boolean(res.config.vcheckEnabled));
        setVcheckKid(res.config.vcheckKid || '');
        setVcheckDelayMs(res.config.vcheckDelayMs || 10000);
        setVcheckIncludeJsToken(Boolean(res.config.vcheckIncludeJsToken));
        setVcheckDynamicRedirect(Boolean(res.config.vcheckDynamicRedirect));
        if (res.config.lastPreview) {
          setRawPreview(res.config.lastPreview);
        }
      })
      .catch(() => {});
  }, []);

  const selectedOut = useMemo(() => outs.find((o) => o.id === targetOutId) || null, [outs, targetOutId]);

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

  function buildSyncPayload(extra?: Record<string, unknown>) {
    return {
      ...(apiUrlInput.trim() ? { apiUrl: apiUrlInput.trim() } : {}),
      targetOutId,
      targetSchemaId,
      mode,
      defaultGeo: defaultGeo.trim() || 'ALL',
      defaultWeight: Number(defaultWeight) || 100,
      vcheckEnabled,
      vcheckKid: vcheckKid.trim(),
      vcheckDelayMs: Number(vcheckDelayMs) || 10000,
      vcheckIncludeJsToken,
      vcheckDynamicRedirect,
      ...extra,
    };
  }

  async function handleSaveSync(clearApiUrl = false) {
    setSyncSaving(true);
    setSyncError('');
    setSyncNotice('');
    try {
      const res = await apiRequest<ApiSyncGetResponse>('/api/uptime/api-sync', {
        method: 'PUT',
        body: JSON.stringify(buildSyncPayload(clearApiUrl ? { clearApiUrl: true } : undefined)),
      });
      setSyncConfig(res.config);
      setOuts(res.outs);
      setSchemas(res.schemas);
      if (apiUrlInput.trim() || clearApiUrl) {
        setApiUrlInput('');
      }
      setSyncNotice(clearApiUrl ? 'Сохранённая ссылка API удалена' : 'Настройки импорта сохранены');
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Не удалось сохранить настройки');
    } finally {
      setSyncSaving(false);
    }
  }

  async function handleFetchSync(apply: boolean) {
    setSyncFetching(true);
    setSyncError('');
    setSyncNotice('');
    try {
      const res = await apiRequest<OutApiSyncFetchResult & { outs?: TdsOut[] }>('/api/uptime/api-sync/fetch', {
        method: 'POST',
        body: JSON.stringify(buildSyncPayload({ apply })),
      });
      setSyncConfig(res.config);
      setVcheckKid(res.config.vcheckKid || '');
      setVcheckEnabled(Boolean(res.config.vcheckEnabled));
      setVcheckDelayMs(res.config.vcheckDelayMs || 10000);
      setVcheckIncludeJsToken(Boolean(res.config.vcheckIncludeJsToken));
      setVcheckDynamicRedirect(Boolean(res.config.vcheckDynamicRedirect));
      if (res.outs) setOuts(res.outs);
      setExtractedItems(res.items);
      setRawPreview(res.preview || '');
      if (res.items.length === 0 && res.preview) {
        setShowRawPreview(true);
      }
      if (apiUrlInput.trim()) {
        setApiUrlInput('');
      }
      setSyncNotice(res.message);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Ошибка получения данных из API');
    } finally {
      setSyncFetching(false);
    }
  }

  async function handleApplySelectedUrl(item: OutApiSyncItem) {
    setApplyingUrl(item.url);
    setSyncError('');
    setSyncNotice('');
    try {
      const res = await apiRequest<OutApiSyncFetchResult & { outs?: TdsOut[] }>('/api/uptime/api-sync/fetch', {
        method: 'POST',
        body: JSON.stringify(
          buildSyncPayload({
            selectedUrl: item.url,
            ...(item.kid ? { selectedKid: item.kid } : {}),
          }),
        ),
      });
      setSyncConfig(res.config);
      if (res.config.vcheckKid) setVcheckKid(res.config.vcheckKid);
      if (res.outs) setOuts(res.outs);
      setSyncNotice(res.message);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Не удалось подставить URL');
    } finally {
      setApplyingUrl(null);
    }
  }

  const canFetch = Boolean(apiUrlInput.trim() || syncConfig?.hasApiUrl);

  return (
    <div className="space-y-6">
      {/* Existing uptimebot.php check card */}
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

      {/* External API URL import card */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-slate-900">Импорт URL из внешнего API</h2>
            <p className="text-xs text-slate-500">
              Запрашивает JSON, текст или HTML-ссылки по указанному URL API и подставляет найденную ссылку в выбранный аут.
            </p>
          </div>
          {syncConfig?.lastSyncedAt && (
            <span
              className={`text-xs font-mono ${
                syncConfig.lastStatus === 'error'
                  ? 'text-red-700'
                  : syncConfig.lastStatus === 'empty'
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {formatDateTime(syncConfig.lastSyncedAt)}
            </span>
          )}
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700" htmlFor="api-sync-url">
              URL API (хранится только на сервере)
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  id="api-sync-url"
                  type={showApiUrl ? 'text' : 'password'}
                  value={apiUrlInput}
                  onChange={(e) => setApiUrlInput(e.target.value)}
                  placeholder={
                    syncConfig?.hasApiUrl
                      ? 'Оставьте пустым, чтобы использовать сохранённую ссылку, или вставьте новую'
                      : 'https://example.com/api/campaign?token=...'
                  }
                  autoComplete="off"
                  className="w-full pr-9 pl-3 py-2 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowApiUrl((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={showApiUrl ? 'Скрыть URL' : 'Показать URL'}
                >
                  {showApiUrl ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {syncConfig?.hasApiUrl && (
                <button
                  type="button"
                  onClick={() => void handleSaveSync(true)}
                  disabled={syncSaving}
                  title="Удалить сохранённую ссылку API"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-slate-600 hover:text-red-700 border border-slate-300 hover:border-red-300 rounded-md transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {syncConfig?.hasApiUrl && (
              <div className="text-[11px] text-slate-500 font-mono truncate" title={syncConfig.apiUrlPreview}>
                Сохранено: {truncateMiddle(syncConfig.apiUrlPreview, 88)}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700" htmlFor="api-sync-mode">
                Режим обновления
              </label>
              <select
                id="api-sync-mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as OutApiSyncMode)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="vcheck_url">Сформировать vcheck-ссылку партнёрки в аут</option>
                <option value="replace">Заменить URL выбранного аута</option>
                <option value="upsert">Добавить новые ауты в схему</option>
              </select>
            </div>

            {mode !== 'upsert' ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700" htmlFor="api-sync-out">
                  Целевой аут
                </label>
                <select
                  id="api-sync-out"
                  value={targetOutId}
                  onChange={(e) => setTargetOutId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  {outs.map((o) => (
                    <option key={o.id} value={o.id}>
                      #{o.id} (S{o.schemaId}) — {truncateMiddle(o.url, 48)}
                    </option>
                  ))}
                </select>
                {selectedOut && (
                  <div className="text-[11px] text-slate-500 font-mono truncate" title={selectedOut.url}>
                    Текущий URL: {truncateMiddle(selectedOut.url, 72)}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-3 sm:col-span-1 space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="api-sync-schema">
                    Схема
                  </label>
                  <select
                    id="api-sync-schema"
                    value={targetSchemaId}
                    onChange={(e) => setTargetSchemaId(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {schemas.map((s) => (
                      <option key={s.id} value={s.id}>
                        S{s.id}: {truncateMiddle(s.name, 20)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-1 space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="api-sync-geo">
                    GEO
                  </label>
                  <input
                    id="api-sync-geo"
                    type="text"
                    value={defaultGeo}
                    onChange={(e) => setDefaultGeo(e.target.value)}
                    placeholder="ALL"
                    className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div className="col-span-1 space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700" htmlFor="api-sync-weight">
                    Вес
                  </label>
                  <input
                    id="api-sync-weight"
                    type="number"
                    min={1}
                    max={10000}
                    value={defaultWeight}
                    onChange={(e) => setDefaultWeight(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Partner vcheck URL & dynamic token configuration */}
          <div className="border border-slate-200 bg-slate-50/70 rounded-md p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-700" htmlFor="api-sync-kid">
                  ID кампании (kid)
                </label>
                <input
                  id="api-sync-kid"
                  type="text"
                  value={vcheckKid}
                  onChange={(e) => setVcheckKid(e.target.value)}
                  placeholder="например, 355"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-700" htmlFor="api-sync-delay">
                  Задержка IFRAME (мс)
                </label>
                <input
                  id="api-sync-delay"
                  type="number"
                  min={1000}
                  max={120000}
                  step={500}
                  value={vcheckDelayMs}
                  onChange={(e) => setVcheckDelayMs(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={vcheckIncludeJsToken}
                  onChange={(e) => setVcheckIncludeJsToken(e.target.checked)}
                  className="mt-0.5"
                />
                <div className="text-[11px] text-slate-700">
                  Запрашивать свежий <span className="font-mono font-semibold">jstoken</span> через{' '}
                  <span className="font-mono">/api/token</span> и добавлять в ссылку партнёрки
                </div>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={vcheckDynamicRedirect}
                  onChange={(e) => setVcheckDynamicRedirect(e.target.checked)}
                  className="mt-0.5"
                />
                <div className="text-[11px] text-slate-700">
                  Подставлять актуальный <span className="font-mono font-semibold">token</span> (и{' '}
                  <span className="font-mono">jstoken</span>, если включён выше) динамически при каждом переходе на аут{' '}
                  <span className="font-mono">#{targetOutId}</span>
                </div>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={vcheckEnabled}
                  onChange={(e) => setVcheckEnabled(e.target.checked)}
                  className="mt-0.5"
                />
                <div className="text-[11px] text-slate-700">
                  Отправлять фоновое подтверждение просмотра через <span className="font-mono">/api/vcheck</span> после задержки (только для редиректа{' '}
                  <span className="font-mono font-semibold">IFRAME</span>)
                </div>
              </label>
            </div>

            {vcheckEnabled && selectedOut && selectedOut.redirType !== 'IFRAME' && (
              <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                У аута #{selectedOut.id} сейчас тип редиректа{' '}
                <span className="font-mono font-semibold">{selectedOut.redirType}</span>. Для фонового подтверждения переключите его на{' '}
                <span className="font-mono font-semibold">IFRAME</span>.
              </div>
            )}

            <div className="text-[11px] text-slate-500">
              Можно вставить как <span className="font-mono">/api/campaign?...</span>, так и готовый{' '}
              <span className="font-mono">/api/vcheck?...</span> — параметры <span className="font-mono">uid, sid, kid, token</span> подхватятся автоматически.
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void handleSaveSync(false)}
              disabled={syncSaving || syncFetching}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {syncSaving ? 'Сохранение...' : 'Сохранить'}
            </button>

            <button
              type="button"
              onClick={() => void handleFetchSync(false)}
              disabled={!canFetch || syncFetching || syncSaving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncFetching ? 'animate-spin' : ''}`} />
              Получить (предпросмотр)
            </button>

            <button
              type="button"
              onClick={() => void handleFetchSync(true)}
              disabled={!canFetch || syncFetching || syncSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Загрузить и обновить
            </button>
          </div>

          {syncError && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3.5 py-2.5 rounded-md">
              {syncError}
            </div>
          )}

          {syncNotice && !syncError && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-3.5 py-2.5 rounded-md flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{syncNotice}</span>
            </div>
          )}

          {!syncNotice && !syncError && syncConfig?.lastMessage && (
            <div className="text-xs text-slate-600">
              Последний статус: <span className="font-medium text-slate-800">{syncConfig.lastMessage}</span>
            </div>
          )}

          {extractedItems.length > 0 && (
            <div className="border border-slate-200 rounded-md overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  Найденные ссылки ({extractedItems.length})
                </span>
                <span className="text-slate-500">
                  Нажмите «Подставить», чтобы записать выбранный URL в аут #{targetOutId}
                </span>
              </div>
              <div className="overflow-x-auto max-h-72">
                <table className="w-full text-xs">
                  <thead className="bg-white text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="text-left px-4 py-2">URL</th>
                      <th className="text-left px-3 py-2">Заголовок / GEO</th>
                      <th className="text-right px-4 py-2">Действие</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {extractedItems.map((item) => (
                      <tr key={item.url} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2 font-mono text-slate-800 max-w-md truncate" title={item.url}>
                          {truncateMiddle(item.url, 64)}
                        </td>
                        <td className="px-3 py-2 text-slate-600 max-w-[200px] truncate">
                          {[item.title, item.geo, item.kid ? `kid:${item.kid}` : undefined].filter(Boolean).join(' · ') ||
                            item.source.toUpperCase()}
                        </td>
                        <td className="px-4 py-2 text-right whitespace-nowrap">
                          {item.url.includes('=***') ? (
                            <span className="text-[11px] text-slate-500">Нажмите «Загрузить и обновить»</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleApplySelectedUrl(item)}
                              disabled={applyingUrl === item.url || !selectedOut}
                              className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded transition-colors cursor-pointer"
                            >
                              {applyingUrl === item.url ? '...' : `Подставить → #${targetOutId}`}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {rawPreview && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => setShowRawPreview((v) => !v)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
              >
                {showRawPreview ? 'Скрыть фрагмент ответа API' : 'Показать фрагмент ответа API'}
              </button>
              {showRawPreview && (
                <pre className="bg-slate-950 text-slate-200 text-[11px] font-mono p-3 rounded-md overflow-x-auto whitespace-pre-wrap break-all max-h-48">
                  {rawPreview}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Existing uptimebot.php run summary */}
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
