import { Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { FilterAction, FilterType, TdsFilter } from '../types/tds';
import { apiRequest } from '../lib/api';
import { FILTER_TYPE_HINTS, FILTER_TYPE_LABELS } from '../lib/format';
import { Modal } from './Modal';

interface FilterWithCount extends TdsFilter {
  attachedCount?: number;
}

export function FiltersView() {
  const [filters, setFilters] = useState<FilterWithCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<FilterType>('ref_cont');
  const [cond, setCond] = useState('');
  const [act, setAct] = useState<FilterAction>('block');
  const [active, setActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<FilterWithCount | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const resp = await apiRequest<{ filters: FilterWithCount[] }>('/api/filters');
      setFilters(resp.filters);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки фильтров');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openNew() {
    setEditingId(null);
    setName('');
    setType('ref_cont');
    setCond('');
    setAct('block');
    setActive(true);
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(f: FilterWithCount) {
    setEditingId(f.id);
    setName(f.name);
    setType(f.type);
    setCond(f.cond);
    setAct(f.act);
    setActive(f.active);
    setFormError('');
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    try {
      const payload = {
        name: name.trim() || FILTER_TYPE_LABELS[type],
        type,
        cond: type === 'ref_pres' || type === 'ref_pres_no' ? '' : cond.trim(),
        act,
        active,
      };
      if (editingId) {
        await apiRequest(`/api/filters/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/filters', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Ошибка сохранения');
    }
  }

  async function handleToggle(f: FilterWithCount) {
    try {
      await apiRequest(`/api/filters/${f.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !f.active }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка изменения статуса');
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/filters/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка удаления');
    }
  }

  const needsCond = type !== 'ref_pres' && type !== 'ref_pres_no';

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-md">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Правила фильтрации трафика</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Поддерживаются все 6 типов фильтров SimpleTDS. Прикрепляются к аутам в разделе «Схемы и ауты».
            </p>
          </div>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Новый фильтр
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 font-medium text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left px-5 py-2.5">ID / Название</th>
                <th className="text-left px-4 py-2.5">Тип</th>
                <th className="text-left px-4 py-2.5">Условие</th>
                <th className="text-left px-4 py-2.5">Действие</th>
                <th className="text-right px-4 py-2.5">Аутов</th>
                <th className="text-left px-4 py-2.5">Статус</th>
                <th className="text-right px-5 py-2.5">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading &&
                filters.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-medium text-slate-900">
                      <span className="font-mono text-slate-400 mr-2">#{f.id}</span>
                      {f.name}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {FILTER_TYPE_LABELS[f.type]}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">{f.cond || '—'}</td>
                    <td className="px-4 py-3 whitespace-nowrap font-medium">
                      <span className={f.act === 'allow' ? 'text-emerald-700' : 'text-red-700'}>
                        {f.act === 'allow' ? 'ALLOW (Разрешить)' : 'BLOCK (Блокировать)'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                      {f.attachedCount ?? 0}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={f.active ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                        {f.active ? 'Активен' : 'Выключен'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleToggle(f)}
                          title={f.active ? 'Выключить' : 'Включить'}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(f)}
                          title="Редактировать"
                          className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(f)}
                          title="Удалить"
                          className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              {!loading && filters.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    Фильтров пока нет
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        title={editingId ? `Редактировать фильтр #${editingId}` : 'Новый фильтр'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Название</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Например: Только мобильные устройства"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Тип фильтра</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as FilterType)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              {Object.entries(FILTER_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {needsCond && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Условие ({FILTER_TYPE_HINTS[type]})
              </label>
              <input
                type="text"
                required
                value={cond}
                onChange={(e) => setCond(e.target.value)}
                placeholder={FILTER_TYPE_HINTS[type]}
                className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Действие при совпадении</label>
            <select
              value={act}
              onChange={(e) => setAct(e.target.value as FilterAction)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="block">BLOCK — отсеять аут при совпадении</option>
              <option value="allow">ALLOW — оставить аут только при совпадении</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Фильтр активен
          </label>
          {formError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{formError}</p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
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

      <Modal
        open={Boolean(deleteTarget)}
        title="Удалить фильтр"
        onClose={() => setDeleteTarget(null)}
        maxWidth="max-w-sm"
      >
        <p className="text-sm text-slate-600 mb-5">
          Удалить фильтр «{deleteTarget?.name}»? Он будет автоматически откреплён от всех аутов.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
          >
            Удалить
          </button>
        </div>
      </Modal>
    </div>
  );
}
