import { useEffect, useState, type FormEvent } from 'react';
import type { TdsSettings } from '../types/tds';
import { apiRequest } from '../lib/api';
import { formatNumber } from '../lib/format';

interface SettingsResponse {
  settings: TdsSettings;
  legacyAssets: {
    worldIpLoaded: boolean;
    worldIpRanges: number;
    geoIpDatExists: boolean;
    ppcKeysFileCount: number;
  };
  envPasswordManaged: boolean;
}

export function SettingsView() {
  const [settings, setSettings] = useState<TdsSettings | null>(null);
  const [ppcKeysText, setPpcKeysText] = useState('');
  const [legacyAssets, setLegacyAssets] = useState<SettingsResponse['legacyAssets'] | null>(null);
  const [envPasswordManaged, setEnvPasswordManaged] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');

  useEffect(() => {
    void apiRequest<SettingsResponse>('/api/settings')
      .then((res) => {
        setSettings(res.settings);
        setPpcKeysText((res.settings.ppcKeys || []).join('\n'));
        setLegacyAssets(res.legacyAssets);
        setEnvPasswordManaged(res.envPasswordManaged);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Ошибка загрузки настроек'));
  }, []);

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const ppcKeys = ppcKeysText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiRequest<{ settings: TdsSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ ...settings, ppcKeys }),
      });
      setSettings(res.settings);
      setMessage('Настройки сохранены');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwMsg('');
    setPwErr('');
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg('Пароль успешно обновлён');
    } catch (err) {
      setPwErr(err instanceof Error ? err.message : 'Не удалось изменить пароль');
    }
  }

  if (!settings) {
    return <div className="h-48 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <form
        onSubmit={handleSaveSettings}
        className="xl:col-span-2 bg-white border border-slate-200 rounded-lg p-6 space-y-5 text-sm"
      >
        <h2 className="text-sm font-semibold text-slate-900">Глобальные параметры распределения</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Глобальный резервный URL (reserved_url)
            </label>
            <input
              type="text"
              required
              value={settings.reservedUrl}
              onChange={(e) => setSettings((s) => (s ? { ...s, reservedUrl: e.target.value } : s))}
              className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Источник определения страны (GeoIP)
            </label>
            <select
              value={settings.geoIpMode || 'auto'}
              onChange={(e) =>
                setSettings((s) =>
                  s
                    ? { ...s, geoIpMode: e.target.value as 'auto' | 'cloudflare' | 'vercel' | 'worldip' }
                    : s,
                )
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="auto">Авто: CF-IPCountry → Vercel → worldip</option>
              <option value="cloudflare">Только Cloudflare (CF-IPCountry)</option>
              <option value="vercel">Только Vercel (x-vercel-ip-country)</option>
              <option value="worldip">Только база worldip.en.txt</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Если страна не определена (nogeoip)
            </label>
            <select
              value={settings.noGeoIp}
              onChange={(e) =>
                setSettings((s) => (s ? { ...s, noGeoIp: e.target.value as 'allow' | 'block' } : s))
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="allow">allow — пропускать на любые ауты</option>
              <option value="block">block — только на ауты с ALL</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Время уникальности посетителя, сек (user_unic_time)
            </label>
            <input
              type="number"
              min={60}
              value={settings.userUnicTime}
              onChange={(e) => setSettings((s) => (s ? { ...s, userUnicTime: Number(e.target.value) } : s))}
              className="w-full px-3 py-2 text-xs tabular-nums border border-slate-300 rounded-md"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              URL для посетителей без cookie (nocookies_bot_url)
            </label>
            <input
              type="text"
              value={settings.noCookiesBotUrl}
              onChange={(e) => setSettings((s) => (s ? { ...s, noCookiesBotUrl: e.target.value } : s))}
              className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-100 text-xs text-slate-700">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.reservedSendParam}
              onChange={(e) => setSettings((s) => (s ? { ...s, reservedSendParam: e.target.checked } : s))}
            />
            Передавать GET-параметры на резервный URL
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.noCookiesBot}
              onChange={(e) => setSettings((s) => (s ? { ...s, noCookiesBot: e.target.checked } : s))}
            />
            Считать запросы без контрольной cookie ботами (nocookies_bot)
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.botIsStats}
              onChange={(e) => setSettings((s) => (s ? { ...s, botIsStats: e.target.checked } : s))}
            />
            Записывать переходы ботов в журнал статистики
          </label>
        </div>

        <div className="pt-2 border-t border-slate-100">
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Резервные ключи для пустого {'{{key}}'} (по одному в строке, из ppc_keys.txt)
          </label>
          <textarea
            rows={6}
            value={ppcKeysText}
            onChange={(e) => setPpcKeysText(e.target.value)}
            className="w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md"
          />
        </div>

        {error && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</p>
        )}
        {message && (
          <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
            {message}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md cursor-pointer"
          >
            {saving ? 'Сохранение...' : 'Сохранить настройки'}
          </button>
        </div>
      </form>

      <div className="space-y-6">
        {legacyAssets && (
          <div className="bg-white border border-slate-200 rounded-lg p-5 text-xs space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900">Унаследованные файлы PHP 5.6</h3>
            <div className="flex justify-between text-slate-600">
              <span>PHP/worldip/worldip.en.txt</span>
              <span className="font-mono text-slate-900 tabular-nums">
                {legacyAssets.worldIpLoaded ? `${formatNumber(legacyAssets.worldIpRanges)} IP` : 'нет'}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>PHP/geoip/GeoIP.dat</span>
              <span className="font-mono text-slate-900">{legacyAssets.geoIpDatExists ? 'в архиве' : 'нет'}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>PHP/ppc_keys.txt</span>
              <span className="font-mono text-slate-900 tabular-nums">
                {legacyAssets.ppcKeysFileCount} строк
              </span>
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-lg p-5 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Пароль администратора</h3>
          {envPasswordManaged ? (
            <p className="text-slate-600 leading-relaxed">
              Пароль управляется через переменную окружения{' '}
              <span className="font-mono text-slate-900">TDS_ADMIN_PASSWORD</span>.
            </p>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-3">
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Текущий пароль"
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Новый пароль (от 6 символов)"
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
              {pwErr && <p className="text-red-700">{pwErr}</p>}
              {pwMsg && <p className="text-emerald-700">{pwMsg}</p>}
              <button
                type="submit"
                className="w-full py-2 px-3 font-semibold text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                Обновить пароль
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
