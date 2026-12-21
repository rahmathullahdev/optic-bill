/**
 * What the browser showed last, kept between visits and tabs.
 *
 * IndexedDB, with sessionStorage when that is not available (some private windows). Entries are keyed by who asked
 * and for which branch (api-client requestKey), so one person's answer is never shown for another; everything is
 * wiped on sign-out and lock. Loaded once into memory when the app opens (api-client preloadRemembered), because
 * the first render of a page is synchronous; writes are batched a moment later.
 */
const DB_NAME = "optic-bill";
const STORE = "responses";
const SESSION_KEY = "ob_responses";
/** Entries kept, newest first. */
export const MAX_ENTRIES = 150;
/** An answer larger than this is not kept: it would slow every open. */
export const MAX_ENTRY_BYTES = 400_000;
/** Older than this is not shown. */
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface StoredEntry {
  key: string;
  at: number;
  value: unknown;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "key" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function readSession(): StoredEntry[] {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredEntry[]) : [];
  } catch {
    return [];
  }
}

function writeSession(entries: StoredEntry[]): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(entries));
  } catch {
    // Full or unavailable: the memory copy still serves this tab.
  }
}

/** Every stored entry that is still young enough to show. */
export async function loadEntries(): Promise<StoredEntry[]> {
  if (typeof window === "undefined") return [];
  const cutoff = Date.now() - MAX_AGE_MS;
  const db = await openDb();
  if (!db) return readSession().filter((e) => e.at > cutoff);
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredEntry[]).filter((e) => e.at > cutoff));
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

const pending = new Map<string, StoredEntry | null>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/** Keep (or with null, drop) an entry; written a moment later together with the others. */
export function queueEntry(key: string, entry: StoredEntry | null): void {
  if (typeof window === "undefined") return;
  pending.set(key, entry);
  if (!flushTimer) flushTimer = setTimeout(() => void flush(), 300);
}

async function flush(): Promise<void> {
  flushTimer = null;
  const batch = new Map(pending);
  pending.clear();
  const db = await openDb();
  if (!db) {
    const kept = readSession().filter((e) => !batch.has(e.key));
    for (const entry of batch.values()) if (entry) kept.push(entry);
    writeSession(trim(kept));
    return;
  }
  try {
    const store = db.transaction(STORE, "readwrite").objectStore(STORE);
    for (const [key, entry] of batch) {
      if (entry) store.put(entry);
      else store.delete(key);
    }
  } catch {
    // Nothing to do: the memory copy still serves this tab.
  }
}

/** Newest MAX_ENTRIES. */
function trim(entries: StoredEntry[]): StoredEntry[] {
  return entries.sort((a, b) => b.at - a.at).slice(0, MAX_ENTRIES);
}

/** Drop entries beyond MAX_ENTRIES, oldest first (IndexedDB only; sessionStorage is trimmed on every write). */
export async function trimStore(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const store = db.transaction(STORE, "readwrite").objectStore(STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const all = req.result as StoredEntry[];
      if (all.length <= MAX_ENTRIES) return;
      for (const e of all.sort((a, b) => b.at - a.at).slice(MAX_ENTRIES)) store.delete(e.key);
    };
  } catch {
    // Nothing to do.
  }
}

/** Forget everything, e.g. on sign-out. */
export async function wipeStore(): Promise<void> {
  if (typeof window === "undefined") return;
  pending.clear();
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* unavailable */ }
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const req = db.transaction(STORE, "readwrite").objectStore(STORE).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Rough size of a value, to skip the ones too large to keep. */
export function roughBytes(value: unknown): number {
  try {
    return JSON.stringify(value).length;
  } catch {
    return Infinity;
  }
}
