import { createHash, randomBytes } from 'crypto';
import { SanityStore } from '@/lib/sanity/db';
import { API_KEY_PREFIX, apiKeyMayRead, type ApiScope } from '@/lib/auth/api-scopes';

const hashOf = (key: string) => createHash('sha256').update(key).digest('hex');

export interface ApiKey { id: string; name: string; scopes: ApiScope[]; hint: string; hash: string; createdByName?: string; createdAt: string; lastUsedAt?: string | null; revokedAt?: string | null }

/** A new key. Only its hash is stored, so it can be shown once and never again. */
export function newApiKey(): { key: string; hash: string; hint: string } {
  const key = API_KEY_PREFIX + randomBytes(32).toString('base64url');
  return { key, hash: hashOf(key), hint: `${key.slice(0, 8)}…${key.slice(-4)}` };
}

/** The key behind a request, when it is live and may read this path. */
export async function apiKeyFor(key: string, method: string, path: string): Promise<ApiKey | null> {
  const found = await SanityStore.findWhere<ApiKey>('apiKey', 'hash == $hash && !defined(revokedAt)', { hash: hashOf(key) });
  if (!found || !apiKeyMayRead(method, path, found.scopes)) return null;
  // Once an hour is enough to see whether a key is still in use.
  if (!found.lastUsedAt || Date.now() - Date.parse(found.lastUsedAt) > 3_600_000) {
    await SanityStore.update('apiKey', found.id, { lastUsedAt: new Date().toISOString() }).catch(() => {});
  }
  return found;
}
