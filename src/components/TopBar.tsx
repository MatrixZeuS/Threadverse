import type { RefObject } from 'react';
import { History, Moon, Plus, Search, Sun, X } from 'lucide-react';

interface TopBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onNewSummary: () => void;
  onOpenMobileHistory: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  historyCount: number;
  searchInputRef?: RefObject<HTMLInputElement | null>;
}

export function TopBar({
  searchQuery,
  onSearchChange,
  onNewSummary,
  onOpenMobileHistory,
  theme,
  onToggleTheme,
  historyCount,
  searchInputRef,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF]/95 dark:bg-[#0E1113]/95 backdrop-blur-sm">
      <div className="w-full max-w-[1340px] mx-auto px-3 sm:px-4 min-[900px]:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4 min-[900px]:gap-8">
        {/* Brand */}
        <div className="flex items-center gap-2 shrink-0">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-lg bg-[#FF4500] flex items-center justify-center text-white text-[14px] font-bold"
          >
            T
          </span>
          <span className="text-[17px] font-bold tracking-tight text-[#11161A] dark:text-[#F2F5F7] whitespace-nowrap">
            Threadwise
          </span>
        </div>

        {/* Search saved threads */}
        <div className="hidden sm:flex flex-1 max-w-[460px] relative items-center">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-[#626F77] dark:text-[#7F8C94] absolute left-3.5 pointer-events-none"
          />
          <label htmlFor="topbar-search" className="sr-only">
            Search recent threads
          </label>
          <input
            ref={searchInputRef}
            id="topbar-search"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search saved threads by title"
            className="w-full min-h-[42px] pl-10 pr-10 rounded-xl text-[14px] bg-[#EEF1F4] dark:bg-[#161B1E] border border-[#E1E5E8] dark:border-[#2A3236] text-[#11161A] dark:text-[#F2F5F7] placeholder:text-[#626F77] dark:placeholder:text-[#7F8C94] focus:border-[#8FA5FF]"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 w-8 h-8 rounded-lg flex items-center justify-center text-[#626F77] dark:text-[#7F8C94] hover:text-[#11161A] dark:hover:text-[#F2F5F7]"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <kbd
              aria-hidden="true"
              className="hidden md:inline-flex items-center justify-center px-1.5 py-0.5 text-[12px] leading-none font-mono rounded border border-[#E1E5E8] dark:border-[#2A3236] text-[#626F77] dark:text-[#7F8C94] bg-[#FFFFFF] dark:bg-[#0E1113] absolute right-3 pointer-events-none"
            >
              /
            </kbd>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenMobileHistory}
            aria-label={`Open recent threads history (${historyCount})`}
            className="min-[900px]:hidden min-h-[44px] px-3 rounded-xl text-[13px] sm:text-[14px] font-medium bg-[#EEF1F4] dark:bg-[#161B1E] text-[#11161A] dark:text-[#F2F5F7] border border-[#E1E5E8] dark:border-[#2A3236] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <History className="hidden min-[440px]:inline w-4 h-4" aria-hidden="true" />
            <span>History</span>
          </button>

          <button
            type="button"
            onClick={onNewSummary}
            aria-label="New summary"
            className="min-h-[42px] px-3 sm:px-4 rounded-xl text-[13px] sm:text-[14px] font-semibold bg-[#11161A] text-white dark:bg-[#F2F5F7] dark:text-[#0E1113] hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span className="min-[520px]:hidden">New</span>
            <span className="hidden min-[520px]:inline">New summary</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="w-11 h-11 rounded-xl border border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7] hover:bg-[#EEF1F4] dark:hover:bg-[#2A3236] inline-flex items-center justify-center shrink-0 transition-colors"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
