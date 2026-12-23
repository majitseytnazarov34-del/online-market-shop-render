/**
 * Tiny in-memory TTL cache for public landing-page payloads (/promo/:slug, /lp/:slug, stream links).
 *
 * - Keyed by `slug:<slug>:<view>` or `stream:<code>`; entries are fresh for 5 minutes.
 * - Stale-while-revalidate: for 30 more minutes an expired entry is still served at once while one
 *   background query refreshes it, so an ad visitor never waits on the database after the TTL.
 * - Concurrent misses for the same key share one database query (ad traffic bursts).
 * - Any admin/merchant change to products, streams or site settings calls `invalidateLandingCache()`,
 *   which empties the whole cache. Writes are rare compared to visits, so clearing everything is the
 *   simplest way to never serve a stale page (slug renames, publish/unpublish, type moves, region toggle).
 */

export const LANDING_CACHE_TTL_MS = 5 * 60 * 1000;
/** How long after expiry an entry may still be served while it is refreshed in the background. */
export const LANDING_CACHE_STALE_MS = 30 * 60 * 1000;
const MAX_ENTRIES = 1000;

export interface CachedResponse {
  status: number;
  body: unknown;
}

interface Entry {
  expiresAt: number;
  value: CachedResponse;
}

const entries = new Map<string, Entry>();
const inFlight = new Map<string, Promise<CachedResponse>>();
/** Bumped on every invalidation so a query that started before it never repopulates stale data. */
let generation = 0;
const stats = { hits: 0, misses: 0, staleHits: 0, invalidations: 0 };

export async function getOrLoadLanding(key: string, loader: () => Promise<CachedResponse>): Promise<CachedResponse> {
  const now = Date.now();
  const hit = entries.get(key);
  if (hit && hit.expiresAt > now) {
    stats.hits += 1;
    return hit.value;
  }
  if (hit && hit.expiresAt + LANDING_CACHE_STALE_MS > now) {
    // Serve the stale copy now; one background load refreshes it (errors keep the stale copy)
    stats.staleHits += 1;
    if (!inFlight.has(key)) startLoad(key, loader).catch(() => {});
    return hit.value;
  }
  if (hit) entries.delete(key);

  const pending = inFlight.get(key);
  if (pending) return pending;
  return startLoad(key, loader);
}

function startLoad(key: string, loader: () => Promise<CachedResponse>): Promise<CachedResponse> {
  stats.misses += 1;
  const startedAt = generation;
  const promise = loader()
    .then(value => {
      // Server errors are never cached; 200 and 404 (unknown / unpublished slug) are.
      if (value.status < 500 && startedAt === generation) {
        if (entries.size >= MAX_ENTRIES) {
          const oldest = entries.keys().next().value;
          if (oldest !== undefined) entries.delete(oldest);
        }
        entries.set(key, { expiresAt: Date.now() + LANDING_CACHE_TTL_MS, value });
      }
      return value;
    })
    .finally(() => {
      inFlight.delete(key);
    });
  inFlight.set(key, promise);
  return promise;
}

/** Bumped on every invalidation (other small caches compare it to drop stale entries). */
export function landingCacheGeneration(): number {
  return generation;
}

export function invalidateLandingCache(_reason?: string): void {
  generation += 1;
  stats.invalidations += 1;
  entries.clear();
  inFlight.clear();
}

/** Tests only: moves an entry's expiry into the past by `ms`. */
export function ageLandingCacheEntryForTests(key: string, ms: number): void {
  const e = entries.get(key);
  if (e) e.expiresAt -= ms;
}

export function landingCacheStats() {
  return { ...stats, size: entries.size };
}

/** HTTP caching for public landing JSON: browsers / CDN may reuse it briefly while revalidating. */
export const PUBLIC_LANDING_CACHE_CONTROL = 'public, max-age=60, stale-while-revalidate=300';

/**
 * Express middleware for admin/merchant routers: after any successful write request
 * (POST / PUT / PATCH / DELETE answered with 2xx/3xx) the landing cache is emptied.
 */
export function invalidateLandingCacheOnWrite(
  req: { method: string; originalUrl?: string },
  res: { statusCode: number; on: (event: 'finish', cb: () => void) => unknown },
  next: () => void
): void {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    res.on('finish', () => {
      if (res.statusCode < 400) invalidateLandingCache(`${req.method} ${req.originalUrl || ''}`);
    });
  }
  next();
}
