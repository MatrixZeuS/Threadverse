import { Command, Moon, Plus, Sun } from 'lucide-react';
import { motion } from 'motion/react';
import type { AppView } from '../types/thread';
import { ThreadwiseLogoMark, usePrefersReducedMotion } from './ThreadVisualPrimitives';

interface TopBarProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  onNewSummary: () => void;
  onOpenCommandPalette?: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  historyCount: number;
  bookmarksCount: number;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'search', label: 'Search' },
  { id: 'summarize', label: 'Summarize' },
  { id: 'saved', label: 'Saved' },
  { id: 'bookmarks', label: 'Bookmarks' },
];

export function TopBar({
  activeView,
  onChangeView,
  onNewSummary,
  onOpenCommandPalette,
  theme,
  onToggleTheme,
  historyCount,
  bookmarksCount,
}: TopBarProps) {
  const reducedMotion = usePrefersReducedMotion();

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E6EC] dark:border-white/[0.06] bg-[#FFFFFF]/90 dark:bg-[#141416]/90 backdrop-blur-xl rounded-t-[28px] sm:rounded-t-[32px]">
      <div className="w-full px-4 sm:px-6 py-2.5 md:py-0 md:h-16 flex flex-wrap md:flex-nowrap items-center justify-between gap-y-2.5 gap-x-3 sm:gap-x-6">
        {/* Zone 1: Brand mark & wordmark */}
        <button
          type="button"
          aria-label="Threadwise"
          onClick={() => onChangeView('search')}
          className="inline-flex items-center gap-2.5 text-left shrink-0 whitespace-nowrap group rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5B5BF0]"
        >
          <ThreadwiseLogoMark
            className="w-8 h-8 transition-transform duration-150 group-hover:scale-[1.04]"
            variant="adaptive"
          />
          <span className="font-display text-[17.5px] font-semibold tracking-[-0.02em] text-[#0F1419] dark:text-[#F2F2F3] whitespace-nowrap">
            Threadwise
          </span>
        </button>

        {/* Zone 2: Pill switcher matching hybrid reference */}
        <nav
          aria-label="Primary navigation"
          className="order-3 md:order-none w-full md:w-auto flex items-center justify-between md:justify-start gap-0.5 rounded-full p-1 border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F2F4F7] dark:bg-[#1B1B1F] overflow-x-auto no-scrollbar min-w-0"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            const count =
              item.id === 'saved' && historyCount > 0
                ? historyCount
                : item.id === 'bookmarks' && bookmarksCount > 0
                  ? bookmarksCount
                  : null;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onChangeView(item.id)}
                className={`relative flex-1 md:flex-initial justify-center min-h-[34px] px-2.5 sm:px-4 rounded-full inline-flex items-center gap-1.5 text-[12.5px] sm:text-[13.5px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B5BF0] ${
                  active
                    ? 'text-[#FFFFFF] dark:text-[#141416] font-semibold'
                    : 'text-[#4B5563] dark:text-[#8A8F98] hover:text-[#0F1419] dark:hover:text-[#F2F2F3]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : 'topbar-nav-pill'}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[#0F1419] dark:bg-[#F2F2F3] shadow-xs"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
                {count !== null && (
                  <span
                    className={`relative z-10 hidden md:inline text-[12px] tabular-nums ${
                      active
                        ? 'text-white/80 dark:text-[#141416]/75'
                        : 'text-[#6B7280] dark:text-[#8A8F98]'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Quick command menu, theme switch & New summary pill */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              aria-label="Open quick command menu (Cmd+K)"
              title="Quick menu (⌘K)"
              className="hidden lg:inline-flex min-h-[36px] px-3 rounded-full border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F] text-[#374151] dark:text-[#C9CED6] hover:text-[#0F1419] dark:hover:text-[#F2F2F3] hover:border-[#5B5BF0]/50 active:scale-[0.98] items-center gap-1.5 text-[13px] font-medium transition-[color,border-color,transform] duration-150 whitespace-nowrap shrink-0"
            >
              <Command className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-mono">K</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="w-9 h-9 rounded-full border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F] text-[#374151] dark:text-[#C9CED6] hover:text-[#0F1419] dark:hover:text-[#F2F2F3] active:scale-[0.98] inline-flex items-center justify-center shrink-0 transition-[color,transform] duration-150"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onNewSummary}
            aria-label="New summary"
            className="min-h-[36px] px-3.5 sm:px-4 rounded-full text-[13px] font-semibold bg-[#0F1419] text-white dark:bg-[#F2F2F3] dark:text-[#0B0B0D] hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">New summary</span>
          </button>
        </div>
      </div>
    </header>
  );
}
