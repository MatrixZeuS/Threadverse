import type { HistoryEntry } from '../types/thread.ts';

const HISTORY_KEY = 'threadwise_history_v1';
const THEME_KEY = 'threadwise_theme_v1';

export const MAX_HISTORY_ITEMS = 10;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getBrowserStorage(override?: StorageLike | null): StorageLike | null {
  if (override !== undefined) {
    return override;
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadHistory(storage?: StorageLike | null): HistoryEntry[] {
  const store = getBrowserStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_HISTORY_ITEMS).map((entry: HistoryEntry) => ({
      ...entry,
      result: {
        ...entry.result,
        action_items: Array.isArray(entry.result?.action_items)
          ? entry.result.action_items
          : [],
        highlighted_words: Array.isArray(entry.result?.highlighted_words)
          ? entry.result.highlighted_words
          : [],
        comparisons: Array.isArray(entry.result?.comparisons)
          ? entry.result.comparisons
          : [],
      },
    }));
  } catch {
    return [];
  }
}

export function saveHistory(
  entries: HistoryEntry[],
  storage?: StorageLike | null,
): HistoryEntry[] {
  const bounded = entries.slice(0, MAX_HISTORY_ITEMS);
  const store = getBrowserStorage(storage);
  if (!store) return bounded;
  try {
    store.setItem(HISTORY_KEY, JSON.stringify(bounded));
  } catch {
    // Gracefully continue in-memory if localStorage is full or blocked
  }
  return bounded;
}

export function addHistoryEntry(
  entries: HistoryEntry[],
  entry: HistoryEntry,
  storage?: StorageLike | null,
): HistoryEntry[] {
  const next = [entry, ...entries.filter((e) => e.id !== entry.id)].slice(
    0,
    MAX_HISTORY_ITEMS,
  );
  return saveHistory(next, storage);
}

export function updateHistoryEntry(
  entries: HistoryEntry[],
  updated: HistoryEntry,
  storage?: StorageLike | null,
): HistoryEntry[] {
  const next = entries.map((e) => (e.id === updated.id ? updated : e));
  return saveHistory(next, storage);
}

export function deleteHistoryEntry(
  entries: HistoryEntry[],
  id: string,
  storage?: StorageLike | null,
): HistoryEntry[] {
  const next = entries.filter((e) => e.id !== id);
  return saveHistory(next, storage);
}

export function clearHistory(storage?: StorageLike | null): HistoryEntry[] {
  const store = getBrowserStorage(storage);
  if (store) {
    try {
      store.removeItem(HISTORY_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return [];
}

export function loadTheme(storage?: StorageLike | null): 'dark' | 'light' {
  const store = getBrowserStorage(storage);
  if (!store) return 'dark';
  try {
    const saved = store.getItem(THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: 'dark' | 'light', storage?: StorageLike | null): void {
  const store = getBrowserStorage(storage);
  if (!store) return;
  try {
    store.setItem(THEME_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}
