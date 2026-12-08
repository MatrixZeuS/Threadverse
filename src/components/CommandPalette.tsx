import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  ExternalLink,
  FileText,
  Library,
  Moon,
  Plus,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type { AppView, BookmarkItem, HistoryEntry } from '../types/thread';
import { buildGoogleSearchUrl, safeHttpUrl } from '../utils/links';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  theme: 'dark' | 'light';
  savedThreads: HistoryEntry[];
  bookmarks: BookmarkItem[];
  onNavigate: (view: AppView) => void;
  onWebSearch: (query: string) => void;
  onNewSummary: () => void;
  onLoadSample: () => void;
  onOpenSaved: (entry: HistoryEntry) => void;
  onToggleTheme: () => void;
}

export function CommandPalette({
  isOpen,
  onClose,
  theme,
  savedThreads,
  bookmarks,
  onNavigate,
  onWebSearch,
  onNewSummary,
  onLoadSample,
  onOpenSaved,
  onToggleTheme,
}: CommandPaletteProps) {
  const [input, setInput] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setInput('');
      return;
    }
    window.setTimeout(() => inputRef.current?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const trimmed = input.trim();
  const q = trimmed.toLowerCase();

  const matchingThreads = savedThreads
    .filter((t) => !q || t.title.toLowerCase().includes(q) || t.result.tldr.toLowerCase().includes(q))
    .slice(0, 4);

  const matchingBookmarks = bookmarks
    .filter((b) => !q || b.title.toLowerCase().includes(q) || b.domain.toLowerCase().includes(q))
    .slice(0, 3);

  const handleEnterSearch = () => {
    if (!trimmed) return;
    onWebSearch(trimmed);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick command menu"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
    >
      <button
        type="button"
        aria-label="Close command menu"
        onClick={onClose}
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px] cursor-default"
      />
      <div className="relative z-10 w-full max-w-[580px] rounded-2xl border border-[#DCE2E7] dark:border-[#2A323A] bg-[#FFFFFF] dark:bg-[#14191F] shadow-xl overflow-hidden animate-fade-up">
        <div className="flex items-center gap-2.5 px-4 border-b border-[#E7ECF0] dark:border-[#20272F]">
          <Search className="w-4 h-4 text-[#5C6873] shrink-0" aria-hidden="true" />
          <label htmlFor="command-palette-input" className="sr-only">
            Type a search query or command
          </label>
          <input
            ref={inputRef}
            id="command-palette-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && trimmed) {
                e.preventDefault();
                handleEnterSearch();
              }
            }}
            placeholder="Search the web, jump to saved threads, or run a command…"
            className="w-full min-h-[52px] text-[15px] bg-transparent text-[#0F1419] dark:text-[#EFF3F6] placeholder:text-[#65727D] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5C6873] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-2">
          {trimmed && (
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={handleEnterSearch}
                className="w-full min-h-[44px] px-3 rounded-xl text-left flex items-center justify-between gap-3 bg-[#E8431B]/10 text-[#0F1419] dark:text-[#EFF3F6] hover:bg-[#E8431B]/15 transition-colors"
              >
                <span className="flex items-center gap-2.5 text-[14px] font-medium min-w-0">
                  <Search className="w-4 h-4 text-[#E8431B] shrink-0" aria-hidden="true" />
                  <span className="truncate">Search “{trimmed}” in Threadwise</span>
                </span>
                <kbd className="text-[11px] font-mono text-[#5C6873] dark:text-[#86939E] shrink-0">
                  Enter
                </kbd>
              </button>
              <a
                href={buildGoogleSearchUrl(trimmed)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="w-full min-h-[40px] px-3 rounded-xl flex items-center justify-between gap-3 text-[13.5px] font-medium text-[#1A56DB] dark:text-[#7EB2FF] hover:bg-[#F3F5F7] dark:hover:bg-[#1B222A] transition-colors"
              >
                <span className="truncate">Open “{trimmed}” directly on Google</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </a>
            </div>
          )}

          {/* Quick actions */}
          <div>
            <p className="px-3 py-1.5 text-[11.5px] font-semibold text-[#6E7A85] dark:text-[#7A8793]">
              Actions
            </p>
            <div className="space-y-0.5">
              {[
                {
                  label: 'New thread summary',
                  icon: Plus,
                  run: () => {
                    onNewSummary();
                    onClose();
                  },
                },
                {
                  label: 'Go to Search',
                  icon: Search,
                  run: () => {
                    onNavigate('search');
                    onClose();
                  },
                },
                {
                  label: 'Go to Summarize',
                  icon: FileText,
                  run: () => {
                    onNavigate('summarize');
                    onClose();
                  },
                },
                {
                  label: 'Go to Saved & Compare',
                  icon: Library,
                  run: () => {
                    onNavigate('saved');
                    onClose();
                  },
                },
                {
                  label: 'Go to Bookmarks',
                  icon: Bookmark,
                  run: () => {
                    onNavigate('bookmarks');
                    onClose();
                  },
                },
                {
                  label: 'Load sample thread',
                  icon: ArrowRight,
                  run: () => {
                    onLoadSample();
                    onClose();
                  },
                },
                {
                  label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
                  icon: theme === 'dark' ? Sun : Moon,
                  run: () => {
                    onToggleTheme();
                    onClose();
                  },
                },
              ]
                .filter((a) => !q || a.label.toLowerCase().includes(q))
                .map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.label}
                      type="button"
                      onClick={action.run}
                      className="w-full min-h-[40px] px-3 rounded-lg text-left flex items-center gap-2.5 text-[13.5px] font-medium text-[#1D2730] dark:text-[#DCE4EB] hover:bg-[#F3F5F7] dark:hover:bg-[#1B222A] transition-colors"
                    >
                      <Icon className="w-4 h-4 text-[#5C6873] shrink-0" aria-hidden="true" />
                      <span>{action.label}</span>
                    </button>
                  );
                })}
            </div>
          </div>

          {matchingThreads.length > 0 && (
            <div>
              <p className="px-3 py-1.5 text-[11.5px] font-semibold text-[#6E7A85] dark:text-[#7A8793]">
                Saved summaries
              </p>
              <div className="space-y-0.5">
                {matchingThreads.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      onOpenSaved(entry);
                      onClose();
                    }}
                    className="w-full min-h-[40px] px-3 rounded-lg text-left flex items-center justify-between gap-3 text-[13.5px] text-[#1D2730] dark:text-[#DCE4EB] hover:bg-[#F3F5F7] dark:hover:bg-[#1B222A] transition-colors"
                  >
                    <span className="truncate font-medium">{entry.title}</span>
                    <span className="text-[11.5px] font-mono text-[#6E7A85] shrink-0 tabular-nums">
                      {entry.result.agreement_level}%
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchingBookmarks.length > 0 && (
            <div>
              <p className="px-3 py-1.5 text-[11.5px] font-semibold text-[#6E7A85] dark:text-[#7A8793]">
                Bookmarks
              </p>
              <div className="space-y-0.5">
                {matchingBookmarks.map((b) => {
                  const href = safeHttpUrl(b.url) || buildGoogleSearchUrl(b.title);
                  return (
                    <a
                      key={b.id}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={onClose}
                      className="w-full min-h-[40px] px-3 rounded-lg flex items-center justify-between gap-3 text-[13.5px] text-[#1A56DB] dark:text-[#7EB2FF] hover:bg-[#F3F5F7] dark:hover:bg-[#1B222A] transition-colors"
                    >
                      <span className="truncate font-medium">{b.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
