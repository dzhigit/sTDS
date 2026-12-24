import { ArrowRightLeft, Check, Copy, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { RedirectType, TdsFilter, TdsOut, TdsSchema } from '../types/tds';
import { apiRequest } from '../lib/api';
import { FILTER_TYPE_LABELS, formatNumber, REDIR_TYPE_LABELS, truncateMiddle } from '../lib/format';
import { Modal } from './Modal';

interface OutFormState {
  id: number | null;
  url: string;
  geo: string;
  weight: string;
  redirType: RedirectType;
  active: boolean;
  isParam: boolean;
  reserved: boolean;
  exitOut: boolean;
  changeRef: boolean;
  emptyRef: string;
  isSale: boolean;
  saleLimit: string;
  hits: string;
  unics: string;
  filterIds: number[];
  note: string;
}

const DEFAULT_OUT_FORM: OutFormState = {
  id: null,
  url: 'https://',
  geo: 'ALL',
  weight: '100',
  redirType: 'location',
  active: true,
  isParam: true,
  reserved: false,
  exitOut: false,
  changeRef: false,
  emptyRef: '',
  isSale: false,
  saleLimit: '0',
  hits: '0',
  unics: '0',
  filterIds: [],
  note: '',
};

export function SchemasView() {
  const [schemas, setSchemas] = useState<TdsSchema[]>([]);
  const [outs, setOuts] = useState<TdsOut[]>([]);
  const [filters, setFilters] = useState<TdsFilter[]>([]);
  const [selectedSchemaId, setSelectedSchemaId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Schema modals
  const [schemaModalOpen, setSchemaModalOpen] = useState(false);
  const [editingSchema, setEditingSchema] = useState<TdsSchema | null>(null);
  const [schemaName, setSchemaName] = useState('');

  // Out modal
  const [outModalOpen, setOutModalOpen] = useState(false);
  const [outForm, setOutForm] = useState<OutFormState>(DEFAULT_OUT_FORM);
  const [outFormError, setOutFormError] = useState('');
  const [savingOut, setSavingOut] = useState(false);

  // Move out modal (replaces to_schema.php)
  const [movingOut, setMovingOut] = useState<TdsOut | null>(null);
  const [moveTargetSchemaId, setMoveTargetSchemaId] = useState<string>('');

  // Confirm delete
  const [confirmDelete, setConfirmDelete] = useState<{ type: 'schema' | 'out'; id: number; label: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [scRes, flRes] = await Promise.all([
        apiRequest<{ schemas: TdsSchema[]; outs: TdsOut[] }>('/api/schemas'),
        apiRequest<{ filters: TdsFilter[] }>('/api/filters'),
      ]);
      setSchemas(scRes.schemas);
      setOuts(scRes.outs);
      setFilters(flRes.filters);
      setSelectedSchemaId((prev) => {
        if (prev && scRes.schemas.some((s) => s.id === prev)) return prev;
        return scRes.schemas[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const currentSchema = schemas.find((s) => s.id === selectedSchemaId) || null;
  const schemaOuts = outs.filter((o) => o.schemaId === selectedSchemaId);
  const totalRegularWeight = schemaOuts
    .filter((o) => o.active && !o.reserved && !o.exitOut)
    .reduce((acc, o) => acc + Math.max(1, o.weight), 0);

  function copyText(text: string, key: string) {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    });
  }

  function openNewSchema() {
    setEditingSchema(null);
    setSchemaName('');
    setSchemaModalOpen(true);
  }

  function openEditSchema(s: TdsSchema) {
    setEditingSchema(s);
    setSchemaName(s.name);
    setSchemaModalOpen(true);
  }

  async function handleSaveSchema(e: FormEvent) {
    e.preventDefault();
    if (!schemaName.trim()) return;
    try {
      if (editingSchema) {
        await apiRequest(`/api/schemas/${editingSchema.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name: schemaName.trim() }),
        });
      } else {
        const created = await apiRequest<TdsSchema>('/api/schemas', {
          method: 'POST',
          body: JSON.stringify({ name: schemaName.trim() }),
        });
        setSelectedSchemaId(created.id);
      }
      setSchemaModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сохранения схемы');
    }
  }

  function openNewOut() {
    setOutForm(DEFAULT_OUT_FORM);
    setOutFormError('');
    setOutModalOpen(true);
  }

  function openEditOut(o: TdsOut) {
    setOutForm({
      id: o.id,
      url: o.url,
      geo: o.geo,
      weight: String(o.weight),
      redirType: o.redirType,
      active: o.active,
      isParam: o.isParam,
      reserved: o.reserved,
      exitOut: o.exitOut,
      changeRef: o.changeRef,
      emptyRef: o.emptyRef || '',
      isSale: o.isSale,
      saleLimit: String(o.saleLimit || 0),
      hits: String(o.hits || 0),
      unics: String(o.unics || 0),
      filterIds: [...o.filterIds],
      note: o.note || '',
    });
    setOutFormError('');
    setOutModalOpen(true);
  }

  async function handleSaveOut(e: FormEvent) {
    e.preventDefault();
    if (!selectedSchemaId) return;
    setOutFormError('');
    setSavingOut(true);
    try {
      const payload = {
        schemaId: selectedSchemaId,
        url: outForm.url.trim(),
        geo: outForm.geo.trim() || 'ALL',
        weight: Number(outForm.weight) || 1,
        redirType: outForm.redirType,
        active: outForm.active,
        isParam: outForm.isParam,
        reserved: outForm.reserved,
        exitOut: outForm.exitOut,
        changeRef: outForm.changeRef,
        emptyRef: outForm.emptyRef.trim(),
        isSale: outForm.isSale,
        saleLimit: Number(outForm.saleLimit) || 0,
        hits: Number(outForm.hits) || 0,
        unics: Number(outForm.unics) || 0,
        filterIds: outForm.filterIds,
        note: outForm.note.trim(),
      };
      if (outForm.id) {
        await apiRequest(`/api/outs/${outForm.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/outs', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setOutModalOpen(false);
      await load();
    } catch (err) {
      setOutFormError(err instanceof Error ? err.message : 'Ошибка сохранения аута');
    } finally {
      setSavingOut(false);
    }
  }

  async function handleToggleOut(o: TdsOut) {
    try {
      await apiRequest(`/api/outs/${o.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !o.active }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось изменить статус');
    }
  }

  async function handleMoveOut(e: FormEvent) {
    e.preventDefault();
    if (!movingOut || !moveTargetSchemaId) return;
    try {
      await apiRequest(`/api/outs/${movingOut.id}/move`, {
        method: 'POST',
        body: JSON.stringify({ targetSchemaId: Number(moveTargetSchemaId) }),
      });
      setMovingOut(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка переноса');
    }
  }

  async function handleConfirmedDelete() {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.type === 'schema') {
        await apiRequest(`/api/schemas/${confirmDelete.id}`, { method: 'DELETE' });
      } else {
        await apiRequest(`/api/outs/${confirmDelete.id}`, { method: 'DELETE' });
      }
      setConfirmDelete(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка удаления');
    }
  }

  function toggleFilterSelection(fid: number) {
    setOutForm((prev) => ({
      ...prev,
      filterIds: prev.filterIds.includes(fid)
        ? prev.filterIds.filter((id) => id !== fid)
        : [...prev.filterIds, fid],
    }));
  }

  const origin = window.location.origin;

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-md">
          {error}
        </div>
      )}

      {/* Schemas selector strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="text-sm font-semibold text-slate-900">Схемы трафика</h2>
          <button
            type="button"
            onClick={openNewSchema}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Новая схема
          </button>
        </div>

        {loading && schemas.length === 0 ? (
          <div className="h-10 bg-slate-100 rounded-md animate-pulse" />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {schemas.map((s) => {
              const active = s.id === selectedSchemaId;
              const count = outs.filter((o) => o.schemaId === s.id).length;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSchemaId(s.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-mono mr-1.5 text-slate-500">#{s.id}</span>
                  {s.name}
                  <span className="ml-1.5 text-slate-400 tabular-nums">({count})</span>
                </button>
              );
            })}
            {schemas.length === 0 && (
              <p className="text-xs text-slate-500">Создайте первую схему, чтобы добавить ауты.</p>
            )}
          </div>
        )}
      </div>

      {/* Selected schema details & outs */}
      {currentSchema && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-slate-900">
                  <span className="font-mono text-sm text-slate-500 mr-2">#{currentSchema.id}</span>
                  {currentSchema.name}
                </h3>
                <button
                  type="button"
                  onClick={() => openEditSchema(currentSchema)}
                  title="Переименовать схему"
                  className="p-1 text-slate-400 hover:text-slate-900 rounded cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDelete({ type: 'schema', id: currentSchema.id, label: currentSchema.name })
                  }
                  title="Удалить схему"
                  className="p-1 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                <button
                  type="button"
                  onClick={() => copyText(`${origin}/to/${currentSchema.id}`, 'to')}
                  className="inline-flex items-center gap-1 font-mono text-blue-700 hover:underline cursor-pointer"
                >
                  {origin}/to/{currentSchema.id}
                  {copiedKey === 'to' ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => copyText(`${origin}/go?sid=${currentSchema.id}`, 'go')}
                  className="inline-flex items-center gap-1 font-mono text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                >
                  /go?sid={currentSchema.id}
                  {copiedKey === 'go' ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={openNewOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Добавить аут
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 font-medium text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="text-left px-5 py-2.5">ID / Статус</th>
                  <th className="text-left px-4 py-2.5">URL назначения</th>
                  <th className="text-left px-4 py-2.5">GEO</th>
                  <th className="text-left px-4 py-2.5">Тип / Редирект</th>
                  <th className="text-right px-4 py-2.5">Вес / Доля</th>
                  <th className="text-right px-4 py-2.5">Хиты / Уники</th>
                  <th className="text-right px-5 py-2.5">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schemaOuts.map((o) => {
                  const isRegularActive = o.active && !o.reserved && !o.exitOut;
                  const sharePct =
                    isRegularActive && totalRegularWeight > 0
                      ? Math.round((Math.max(1, o.weight) / totalRegularWeight) * 1000) / 10
                      : 0;
                  const statusLabel = o.upbotDisabled
                    ? 'Откл. ботом'
                    : o.active
                      ? 'Активен'
                      : 'Пауза';
                  const statusClass = o.upbotDisabled
                    ? 'text-amber-700'
                    : o.active
                      ? 'text-emerald-700'
                      : 'text-slate-500';
                  const roleText = o.reserved ? 'Резерв' : o.exitOut ? 'Exit-аут' : 'Обычный';

                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 whitespace-nowrap">
                        <div className="font-mono text-slate-700">#{o.id}</div>
                        <div className={`font-medium ${statusClass}`}>{statusLabel}</div>
                      </td>
                      <td className="px-4 py-3 max-w-sm">
                        <div className="font-mono text-slate-900 truncate" title={o.url}>
                          {truncateMiddle(o.url, 54)}
                        </div>
                        <div className="mt-0.5 text-slate-500 flex flex-wrap items-center gap-x-2">
                          {o.note && <span>{o.note}</span>}
                          {o.filterIds.length > 0 && (
                            <span>Фильтров: {o.filterIds.length}</span>
                          )}
                          {o.isSale && o.saleLimit > 0 && (
                            <span className="text-amber-700 tabular-nums">
                              Лимит: {formatNumber(o.unics)}/{formatNumber(o.saleLimit)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-800 whitespace-nowrap max-w-[140px] truncate" title={o.geo}>
                        {o.geo}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                        <div>{roleText}</div>
                        <div className="text-slate-500">
                          {REDIR_TYPE_LABELS[o.redirType]}
                          {o.isParam ? ' · +GET' : ''}
                          {o.changeRef ? ' · без ref' : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                        <div className="font-medium text-slate-900">{o.weight}</div>
                        <div className="text-slate-500">
                          {isRegularActive ? `${sharePct}%` : '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                        <div className="font-medium text-slate-900">{formatNumber(o.hits)}</div>
                        <div className="text-slate-500">{formatNumber(o.unics)} ун.</div>
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleToggleOut(o)}
                            title={o.active ? 'Приостановить' : 'Включить'}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditOut(o)}
                            title="Редактировать"
                            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMovingOut(o);
                              const other = schemas.find((s) => s.id !== o.schemaId);
                              setMoveTargetSchemaId(other ? String(other.id) : String(o.schemaId));
                            }}
                            title="Перенести в другую схему"
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ type: 'out', id: o.id, label: `Аут #${o.id}` })
                            }
                            title="Удалить"
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {schemaOuts.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                      В этой схеме пока нет аутов. Нажмите «Добавить аут», чтобы настроить распределение.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Schema Create/Edit Modal */}
      <Modal
        open={schemaModalOpen}
        title={editingSchema ? `Переименовать схему #${editingSchema.id}` : 'Новая схема трафика'}
        onClose={() => setSchemaModalOpen(false)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveSchema} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Название схемы</label>
            <input
              type="text"
              required
              autoFocus
              value={schemaName}
              onChange={(e) => setSchemaName(e.target.value)}
              placeholder="Например: Мобильный трафик RU"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSchemaModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
            >
              Сохранить
            </button>
          </div>
        </form>
      </Modal>

      {/* Out Create/Edit Modal */}
      <Modal
        open={outModalOpen}
        title={outForm.id ? `Редактировать аут #${outForm.id}` : 'Новый аут'}
        onClose={() => setOutModalOpen(false)}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveOut} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              URL назначения (поддержка макросов {'{{key}}'}, {'{{tds-key}}'}, {'{{tds-sub}}'})
            </label>
            <input
              type="text"
              required
              value={outForm.url}
              onChange={(e) => setOutForm((p) => ({ ...p, url: e.target.value }))}
              placeholder="https://example.com/offer?q={{key}}"
              className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                GEO (ALL, RU, US или исключения !CN)
              </label>
              <input
                type="text"
                value={outForm.geo}
                onChange={(e) => setOutForm((p) => ({ ...p, geo: e.target.value }))}
                placeholder="ALL"
                className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Вес</label>
              <input
                type="number"
                min={1}
                value={outForm.weight}
                onChange={(e) => setOutForm((p) => ({ ...p, weight: e.target.value }))}
                className="w-full px-3 py-2 text-xs tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Тип редиректа</label>
              <select
                value={outForm.redirType}
                onChange={(e) => setOutForm((p) => ({ ...p, redirType: e.target.value as RedirectType }))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              >
                {Object.entries(REDIR_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Заметка (необязательно)</label>
              <input
                type="text"
                value={outForm.note}
                onChange={(e) => setOutForm((p) => ({ ...p, note: e.target.value }))}
                placeholder="Описание для себя"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Подмена пустого реферера (empty_ref)
            </label>
            <input
              type="text"
              value={outForm.emptyRef}
              onChange={(e) => setOutForm((p) => ({ ...p, emptyRef: e.target.value }))}
              placeholder="https://... (оставьте пустым, если не нужно)"
              className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          {/* Flags */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 pt-2 border-t border-slate-100 text-xs text-slate-700">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={outForm.active}
                onChange={(e) => setOutForm((p) => ({ ...p, active: e.target.checked }))}
              />
              Активен
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={outForm.isParam}
                onChange={(e) => setOutForm((p) => ({ ...p, isParam: e.target.checked }))}
              />
              Передавать GET (isparam)
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={outForm.changeRef}
                onChange={(e) => setOutForm((p) => ({ ...p, changeRef: e.target.checked }))}
              />
              Скрыть реферер (change_ref)
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={outForm.exitOut}
                onChange={(e) =>
                  setOutForm((p) => ({ ...p, exitOut: e.target.checked, reserved: e.target.checked ? false : p.reserved }))
                }
              />
              Exit-аут (повторные клики)
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={outForm.reserved}
                onChange={(e) =>
                  setOutForm((p) => ({ ...p, reserved: e.target.checked, exitOut: e.target.checked ? false : p.exitOut }))
                }
              />
              Резервный аут схемы
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={outForm.isSale}
                onChange={(e) => setOutForm((p) => ({ ...p, isSale: e.target.checked }))}
              />
              Проданный (Sale-лимит)
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Хиты</label>
              <input
                type="number"
                min={0}
                value={outForm.hits}
                onChange={(e) => setOutForm((p) => ({ ...p, hits: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs tabular-nums border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Уники</label>
              <input
                type="number"
                min={0}
                value={outForm.unics}
                onChange={(e) => setOutForm((p) => ({ ...p, unics: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs tabular-nums border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Лимит уников (Sale)</label>
              <input
                type="number"
                min={0}
                disabled={!outForm.isSale}
                value={outForm.saleLimit}
                onChange={(e) => setOutForm((p) => ({ ...p, saleLimit: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs tabular-nums border border-slate-300 rounded-md disabled:bg-slate-50 disabled:text-slate-400"
              />
            </div>
          </div>

          {/* Attach filters */}
          {filters.length > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <div className="text-xs font-medium text-slate-700 mb-2">Прикреплённые фильтры</div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {filters.map((f) => (
                  <label key={f.id} className="flex items-center justify-between gap-2 text-xs py-1 cursor-pointer">
                    <span className="flex items-center gap-2 text-slate-800">
                      <input
                        type="checkbox"
                        checked={outForm.filterIds.includes(f.id)}
                        onChange={() => toggleFilterSelection(f.id)}
                      />
                      <span>{f.name}</span>
                      <span className="text-slate-400 font-mono">{FILTER_TYPE_LABELS[f.type]}</span>
                    </span>
                    <span className={f.act === 'allow' ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                      {f.act.toUpperCase()}
                      {!f.active ? ' (выкл)' : ''}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {outFormError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{outFormError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOutModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={savingOut}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md cursor-pointer"
            >
              {savingOut ? 'Сохранение...' : 'Сохранить аут'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Move Out Modal */}
      <Modal
        open={Boolean(movingOut)}
        title={movingOut ? `Перенести аут #${movingOut.id}` : ''}
        onClose={() => setMovingOut(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleMoveOut} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Выберите новую схему</label>
            <select
              value={moveTargetSchemaId}
              onChange={(e) => setMoveTargetSchemaId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {schemas.map((s) => (
                <option key={s.id} value={s.id}>
                  #{s.id} — {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMovingOut(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
            >
              Перенести
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete confirm modal */}
      <Modal
        open={Boolean(confirmDelete)}
        title="Подтверждение удаления"
        onClose={() => setConfirmDelete(null)}
        maxWidth="max-w-sm"
      >
        <p className="text-sm text-slate-600 mb-5">
          Удалить «{confirmDelete?.label}»?
          {confirmDelete?.type === 'schema' && ' Все ауты внутри этой схемы также будут удалены.'}
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmDelete(null)}
            className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={() => void handleConfirmedDelete()}
            className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
          >
            Удалить
          </button>
        </div>
      </Modal>
    </div>
  );
}
