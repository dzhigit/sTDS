import { Menu } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { AuthStatusResponse } from './types/tds';
import { apiRequest, setOnUnauthorized, setSessionToken } from './lib/api';
import { AuthGate } from './components/AuthGate';
import { CountriesView } from './components/CountriesView';
import { FiltersView } from './components/FiltersView';
import { OverviewView } from './components/OverviewView';
import { ReferersKeysView } from './components/ReferersKeysView';
import { SchemasView } from './components/SchemasView';
import { SettingsView } from './components/SettingsView';
import { Sidebar, type NavTab } from './components/Sidebar';
import { SimulatorView } from './components/SimulatorView';
import { StatsView } from './components/StatsView';
import { UptimeBotView } from './components/UptimeBotView';

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Обзор трафика',
  schemas: 'Схемы и ауты',
  filters: 'Фильтры',
  simulator: 'Симулятор маршрутизации',
  stats: 'Журнал статистики',
  countries: 'Статистика по странам',
  referers: 'Рефереры и ключевые слова',
  uptime: 'UpTime-бот',
  settings: 'Настройки системы',
};

export default function App() {
  const [authState, setAuthState] = useState<AuthStatusResponse | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const checkAuth = useCallback(async () => {
    try {
      const res = await apiRequest<AuthStatusResponse>('/api/auth/status');
      setAuthState(res);
    } catch {
      setAuthState({ configured: true, envManaged: false, authenticated: false });
    }
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      setAuthState((prev) => (prev ? { ...prev, authenticated: false } : { configured: true, envManaged: false, authenticated: false }));
    });
    void checkAuth();
  }, [checkAuth]);

  function handleLogout() {
    void apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setSessionToken(null);
    setAuthState((prev) => (prev ? { ...prev, authenticated: false } : prev));
  }

  if (!authState) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Загрузка...
      </div>
    );
  }

  if (!authState.authenticated) {
    return (
      <AuthGate
        configured={authState.configured}
        envManaged={authState.envManaged}
        onAuthenticated={() =>
          setAuthState((prev) => ({
            configured: true,
            envManaged: prev?.envManaged ?? false,
            authenticated: true,
          }))
        }
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        activeTab={activeTab}
        onSelect={setActiveTab}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Открыть меню"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold text-slate-900 truncate whitespace-nowrap">
              {TAB_TITLES[activeTab]}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('simulator')}
            className="px-3.5 py-2 text-xs font-semibold text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Проверить маршрут
          </button>
        </header>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && <OverviewView onNavigate={setActiveTab} />}
          {activeTab === 'schemas' && <SchemasView />}
          {activeTab === 'filters' && <FiltersView />}
          {activeTab === 'simulator' && <SimulatorView />}
          {activeTab === 'stats' && <StatsView />}
          {activeTab === 'countries' && <CountriesView />}
          {activeTab === 'referers' && <ReferersKeysView />}
          {activeTab === 'uptime' && <UptimeBotView />}
          {activeTab === 'settings' && <SettingsView />}
        </main>
      </div>
    </div>
  );
}
