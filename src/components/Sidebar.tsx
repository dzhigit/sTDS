import {
  Activity,
  BarChart3,
  Filter,
  GitBranch,
  Globe,
  Link2,
  LogOut,
  Play,
  Settings,
  TableProperties,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';

export type NavTab =
  | 'overview'
  | 'schemas'
  | 'filters'
  | 'simulator'
  | 'stats'
  | 'countries'
  | 'referers'
  | 'uptime'
  | 'settings';

interface SidebarProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Обзор', icon: BarChart3 },
  { id: 'schemas', label: 'Схемы и ауты', icon: GitBranch },
  { id: 'filters', label: 'Фильтры', icon: Filter },
  { id: 'simulator', label: 'Симулятор', icon: Play },
  { id: 'stats', label: 'Статистика', icon: TableProperties },
  { id: 'countries', label: 'Страны', icon: Globe },
  { id: 'referers', label: 'Рефереры и ключи', icon: Link2 },
  { id: 'uptime', label: 'UpTime-бот', icon: Activity },
  { id: 'settings', label: 'Настройки', icon: Settings },
];

export function Sidebar({ activeTab, onSelect, onLogout, mobileOpen, onCloseMobile }: SidebarProps) {
  const content = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-60">
      <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200 shrink-0">
        <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          SimpleTDS
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          aria-label="Закрыть меню"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5" aria-label="Основная навигация">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 shrink-0">
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Выйти</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{content}</aside>
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={onCloseMobile} />
          <div className="relative z-50 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
