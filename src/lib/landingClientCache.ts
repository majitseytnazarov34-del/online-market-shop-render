/**
 * Browser cache for public landing payloads (stale-while-revalidate).
 *
 * The server normally inlines the landing data into the HTML. When it cannot (its own cache was cold
 * and the database answered slower than the inline timeout), a returning visitor still sees the page
 * at once from this cache, while the fresh copy is fetched in the background and replaces it.
 *
 * Only the public buyer payload is stored (never admin preview data). Prices shown from a stale copy
 * are corrected by the background refresh; orders are always priced by the server from the database.
 */

const PREFIX = 'oms_lp_cache:';
/** Older copies are ignored (the page then waits for the network as before). */
export const LANDING_CLIENT_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 12;

interface StoredEntry<T> {
  t: number;
  v: T;
}

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readLandingCache<T>(key: string, maxAgeMs = LANDING_CLIENT_CACHE_MAX_AGE_MS): T | null {
  const ls = storage();
  if (!ls) return null;
  try {
    const raw = ls.getItem(PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as StoredEntry<T>;
    if (!entry || typeof entry.t !== 'number' || Date.now() - entry.t > maxAgeMs) return null;
    return entry.v ?? null;
  } catch {
    return null;
  }
}

export function writeLandingCache<T>(key: string, value: T): void {
  const ls = storage();
  if (!ls) return;
  try {
    ls.setItem(PREFIX + key, JSON.stringify({ t: Date.now(), v: value } satisfies StoredEntry<T>));
    // Keep only the newest entries
    const keys: Array<{ k: string; t: number }> = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (!k || !k.startsWith(PREFIX)) continue;
      try {
        keys.push({ k, t: (JSON.parse(ls.getItem(k) || '{}') as StoredEntry<unknown>).t || 0 });
      } catch {
        keys.push({ k, t: 0 });
      }
    }
    if (keys.length > MAX_ENTRIES) {
      keys.sort((a, b) => a.t - b.t);
      keys.slice(0, keys.length - MAX_ENTRIES).forEach(({ k }) => ls.removeItem(k));
    }
  } catch {
    // Quota / private mode: the cache is only an optimisation
  }
}

export function removeLandingCache(key: string): void {
  try {
    storage()?.removeItem(PREFIX + key);
  } catch {
    // ignore
  }
}
