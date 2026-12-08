import type {
  BookmarkItem,
  HistoryEntry,
  SearchHistoryItem,
  SearchScope,
} from '../types/thread.ts';

const HISTORY_KEY = 'threadwise_history_v1';
const THEME_KEY = 'threadwise_theme_v1';
const BOOKMARKS_KEY = 'threadwise_bookmarks_v1';
const SEARCH_HISTORY_KEY = 'threadwise_search_history_v1';

export const MAX_HISTORY_ITEMS = 10;
export const MAX_BOOKMARKS = 50;
export const MAX_SEARCH_HISTORY = 15;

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
      notes: typeof entry.notes === 'string' ? entry.notes : '',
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

export function loadBookmarks(storage?: StorageLike | null): BookmarkItem[] {
  const store = getBrowserStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is BookmarkItem =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              typeof item.url === 'string' &&
              typeof item.title === 'string',
          ),
      )
      .slice(0, MAX_BOOKMARKS);
  } catch {
    return [];
  }
}

export function saveBookmarks(
  items: BookmarkItem[],
  storage?: StorageLike | null,
): BookmarkItem[] {
  const bounded = items.slice(0, MAX_BOOKMARKS);
  const store = getBrowserStorage(storage);
  if (!store) return bounded;
  try {
    store.setItem(BOOKMARKS_KEY, JSON.stringify(bounded));
  } catch {
    // Ignore storage errors
  }
  return bounded;
}

export function toggleBookmarkItem(
  items: BookmarkItem[],
  candidate: Omit<BookmarkItem, 'id' | 'savedAt'>,
  storage?: StorageLike | null,
): BookmarkItem[] {
  const normalizedUrl = candidate.url.trim();
  const exists = items.some((b) => b.url === normalizedUrl);
  if (exists) {
    return saveBookmarks(
      items.filter((b) => b.url !== normalizedUrl),
      storage,
    );
  }
  const created: BookmarkItem = {
    ...candidate,
    url: normalizedUrl,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    savedAt: new Date().toISOString(),
  };
  return saveBookmarks([created, ...items], storage);
}

export function deleteBookmarkItem(
  items: BookmarkItem[],
  id: string,
  storage?: StorageLike | null,
): BookmarkItem[] {
  return saveBookmarks(
    items.filter((b) => b.id !== id),
    storage,
  );
}

export function clearBookmarks(storage?: StorageLike | null): BookmarkItem[] {
  const store = getBrowserStorage(storage);
  if (store) {
    try {
      store.removeItem(BOOKMARKS_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return [];
}

export function loadSearchHistory(storage?: StorageLike | null): SearchHistoryItem[] {
  const store = getBrowserStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(SEARCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SearchHistoryItem =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.query === 'string' &&
              item.query.trim().length > 0,
          ),
      )
      .slice(0, MAX_SEARCH_HISTORY);
  } catch {
    return [];
  }
}

export function addSearchHistoryItem(
  items: SearchHistoryItem[],
  query: string,
  scope: SearchScope,
  storage?: StorageLike | null,
): SearchHistoryItem[] {
  const trimmed = query.trim();
  if (!trimmed) return items;
  const lower = trimmed.toLowerCase();
  const next: SearchHistoryItem[] = [
    { query: trimmed, scope, searchedAt: new Date().toISOString() },
    ...items.filter((i) => i.query.toLowerCase() !== lower),
  ].slice(0, MAX_SEARCH_HISTORY);
  const store = getBrowserStorage(storage);
  if (store) {
    try {
      store.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

export function removeSearchHistoryItem(
  items: SearchHistoryItem[],
  query: string,
  storage?: StorageLike | null,
): SearchHistoryItem[] {
  const lower = query.trim().toLowerCase();
  const next = items.filter((i) => i.query.toLowerCase() !== lower);
  const store = getBrowserStorage(storage);
  if (store) {
    try {
      store.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

export function clearSearchHistory(storage?: StorageLike | null): SearchHistoryItem[] {
  const store = getBrowserStorage(storage);
  if (store) {
    try {
      store.removeItem(SEARCH_HISTORY_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return [];
}
