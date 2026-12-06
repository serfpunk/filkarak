import { LayoutGrid, Lightbulb, MessageSquare, PackageCheck } from 'lucide-react';

export type CustomerTab = 'catalog' | 'orders' | 'ideas' | 'support';
export type AppMode = 'miniapp' | 'admin';

interface TopBarProps {
  mode: AppMode;
  activeTab: CustomerTab;
  onSelectTab: (tab: CustomerTab) => void;
  onToggleMode: (mode: AppMode) => void;
  ordersCount: number;
  pendingIdeasActionCount: number;
}

export function TopBar({
  mode,
  activeTab,
  onSelectTab,
  onToggleMode,
  ordersCount,
  pendingIdeasActionCount,
}: TopBarProps) {
  const navItems: { id: CustomerTab; label: string; shortLabel: string; count?: number }[] = [
    { id: 'catalog', label: 'Каталог', shortLabel: 'Каталог' },
    { id: 'orders', label: 'Мои заказы', shortLabel: 'Заказы', count: ordersCount },
    { id: 'ideas', label: 'Идеи', shortLabel: 'Идеи', count: pendingIdeasActionCount },
    { id: 'support', label: 'Поддержка', shortLabel: 'Чат' },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => {
              onToggleMode('miniapp');
              onSelectTab('catalog');
            }}
            className="font-display text-lg font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
          >
            CreatorHub
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          {mode === 'miniapp' ? (
            <nav aria-label="Основная навигация" className="hidden md:flex items-center gap-7">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    className={`relative py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
                      isActive ? 'text-zinc-950' : 'text-zinc-500 hover:text-zinc-900'
                    }`}
                  >
                    <span>
                      {item.label}
                      {typeof item.count === 'number' && item.count > 0 ? ` (${item.count})` : ''}
                    </span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-blue-700"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          ) : (
            <nav aria-label="Навигация панели" className="hidden md:flex items-center gap-6">
              <span className="text-sm font-medium text-zinc-600 whitespace-nowrap shrink-0">
                Панель администратора и CRM
              </span>
            </nav>
          )}

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            {mode === 'miniapp' ? (
              <button
                type="button"
                onClick={() => onToggleMode('admin')}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-zinc-900 rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Админ CRM
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onToggleMode('miniapp')}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                В Mini App
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile ergonomic bottom navigation bar (<= 15% mobile height combined with 56px header) */}
      {mode === 'miniapp' && (
        <nav
          aria-label="Мобильное меню"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 border-t border-zinc-200 bg-white/95 backdrop-blur-md grid grid-cols-4 items-center px-1"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            const Icon =
              item.id === 'catalog'
                ? LayoutGrid
                : item.id === 'orders'
                ? PackageCheck
                : item.id === 'ideas'
                ? Lightbulb
                : MessageSquare;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? 'text-blue-700' : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.2 : 1.75} />
                <span>
                  {item.shortLabel}
                  {typeof item.count === 'number' && item.count > 0 ? ` · ${item.count}` : ''}
                </span>
              </button>
            );
          })}
        </nav>
      )}
    </>
  );
}
