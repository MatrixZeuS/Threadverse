import { Command, Moon, Plus, Sun } from 'lucide-react';
import type { AppView } from '../types/thread';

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
  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E6EB] dark:border-white/[0.08] bg-[#FFFFFF]/90 dark:bg-[#0A0B0D]/86 backdrop-blur-xl">
      <div className="w-full max-w-[1360px] mx-auto px-3.5 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onChangeView('search')}
          className="inline-flex items-center gap-2.5 text-left shrink-0 whitespace-nowrap group rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5B5BF0]"
        >
          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-[8px] relative inline-flex shrink-0 overflow-hidden bg-[#141414] ring-1 ring-black/10 dark:ring-white/15 transition-transform duration-150 group-hover:scale-[1.04]"
          >
            <img
              src="/assets/aistudio/image_681357a1.png"
              alt=""
              className="w-full h-full object-cover scale-[2.16] select-none pointer-events-none"
            />
          </span>
          <span className="font-landing text-[16.5px] font-semibold tracking-[-0.025em] text-[#0F1419] dark:text-white whitespace-nowrap">
            Threadwise
          </span>
        </button>

        {/* Zone 2: Clean single-line text nav links with indigo active underline */}
        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-4 sm:gap-7 overflow-x-auto no-scrollbar min-w-0"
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
                className={`relative h-16 inline-flex items-center gap-1.5 text-[14px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[#5B5BF0] ${
                  active
                    ? 'text-[#0F1419] dark:text-white font-semibold'
                    : 'text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                {count !== null && (
                  <span className="hidden md:inline text-[13px] tabular-nums text-[#4B5563] dark:text-[#9BA6B2]">
                    {count}
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className={`absolute left-0 right-0 bottom-0 h-[2.5px] rounded-full bg-[#5B5BF0] transition-[opacity,transform] duration-150 ${
                    active ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-50'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Quick command menu, theme switch & pill primary CTA */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              aria-label="Open quick command menu (Cmd+K)"
              title="Quick menu (⌘K)"
              className="hidden lg:inline-flex min-h-[38px] px-3 rounded-full border border-[#D4DBE2] dark:border-white/[0.12] bg-[#F7F8FA] dark:bg-white/[0.04] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-white hover:border-[#5B5BF0]/50 items-center gap-1.5 text-[13px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B5BF0]"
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
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-white hover:bg-[#EEF2F5] dark:hover:bg-white/[0.08] inline-flex items-center justify-center shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B5BF0]"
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
            className="min-h-[38px] sm:min-h-[40px] px-3.5 sm:px-4 rounded-full text-[13px] font-semibold bg-[#0F1419] text-white dark:bg-white dark:text-[#0A0B0D] hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B5BF0]"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">New summary</span>
          </button>
        </div>
      </div>
    </header>
  );
}
