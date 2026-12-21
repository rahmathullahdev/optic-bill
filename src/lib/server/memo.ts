import { writeVersion } from '@/lib/server/write-signal';

/**
 * Keeps the answer of a slow load for a short while on this server instance, so the next request (or the next
 * caller inside the same request) gets it at once. An entry is dropped as soon as this instance writes to the
 * database (lib/server/write-signal) or after `ttlMs`; a write by another instance shows once the entry expires.
 * Callers in flight share one promise, so a page that asks for the same thing twice loads it once.
 */
const entries = new Map<string, { version: number; at: number; promise: Promise<unknown> }>();
const MAX_ENTRIES = 200;

export function remember<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const version = writeVersion();
  const hit = entries.get(key);
  if (hit && hit.version === version && Date.now() - hit.at < ttlMs) return hit.promise as Promise<T>;
  const entry = { version, at: Date.now(), promise: load() };
  entries.delete(key);
  entries.set(key, entry);
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value as string);
  entry.promise.catch(() => { if (entries.get(key) === entry) entries.delete(key); });
  return entry.promise;
}
