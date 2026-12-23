/**
 * Product / stream URL resolution on the server:
 *  - canonical paths (/k/<number> for catalog, /<letter-code> for CPA)
 *  - old slugs (product_slug_aliases) → 301 to the canonical path, query string kept
 *  - partner streams: /oqim/<id> (new) and the old 6-digit stream codes
 */
import type express from 'express';
import { eq, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { affiliateStreams, ownerStreams, productSlugAliases, products } from '../db/schema.ts';
import { isCatalogCode, isCpaCode, isReservedTopLevel, isStreamId } from '../lib/slugRules.ts';
import { normalizeProductType } from '../lib/productType.ts';
import { landingCacheGeneration } from './landingCache.ts';

export interface ResolvedProductRef {
  id: number;
  slug: string;
  productType: string;
  /** true when the key was an old slug (the caller should redirect to the canonical address) */
  viaAlias: boolean;
}

/** Canonical public path of a product: /k/<number> (catalog) or /<letter-code> (CPA). */
export function canonicalProductPath(p: { slug: string; productType?: string | null }): string {
  const slug = String(p.slug || '');
  if (normalizeProductType(p.productType) === 'catalog') {
    return isCatalogCode(slug) ? `/k/${slug}` : `/shop/product/${encodeURIComponent(slug)}`;
  }
  return isCpaCode(slug) ? `/${slug}` : `/promo/${encodeURIComponent(slug)}`;
}

const RESOLVE_TTL_MS = 60_000;
const resolveCache = new Map<string, { at: number; gen: number; value: ResolvedProductRef | null }>();

export function clearProductRefCache(): void {
  resolveCache.clear();
}

/** Current product by its code, or by an old slug (viaAlias). Never throws. */
export async function resolveProductRef(rawKey: string): Promise<ResolvedProductRef | null> {
  const key = String(rawKey || '').trim().toLowerCase();
  if (!key || key.length > 120 || !/^[a-z0-9-]+$/.test(key)) return null;
  const hit = resolveCache.get(key);
  if (hit && hit.gen === landingCacheGeneration() && Date.now() - hit.at < RESOLVE_TTL_MS) return hit.value;
  let value: ResolvedProductRef | null = null;
  try {
    const cols = { id: products.id, slug: products.slug, productType: products.productType };
    const [direct] = await db.select(cols).from(products).where(eq(products.slug, key)).limit(1);
    if (direct) value = { ...direct, viaAlias: false };
    else {
      const [alias] = await db
        .select(cols)
        .from(productSlugAliases)
        .innerJoin(products, eq(products.id, productSlugAliases.productId))
        .where(eq(productSlugAliases.slug, key))
        .limit(1);
      if (alias) value = { ...alias, viaAlias: true };
    }
  } catch {
    return null;
  }
  resolveCache.set(key, { at: Date.now(), gen: landingCacheGeneration(), value });
  if (resolveCache.size > 2000) resolveCache.delete(resolveCache.keys().next().value as string);
  return value;
}

function queryStringWithout(req: express.Request, drop: string[] = []): string {
  const raw = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?') + 1) : '';
  if (!raw) return '';
  const params = new URLSearchParams(raw);
  for (const k of drop) params.delete(k);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * 301 for old addresses (query string — stream, utm_*, fbclid, … — always kept):
 *   /promo/<slug>, /lp/<slug>, /p/<slug>, /shop/product/<slug>, /product/<slug>, /?p=<slug>
 *   and old slugs used as /k/<x> or /<x>
 * → /k/<number> (catalog) or /<letter-code> (CPA). Unknown slugs fall through to the SPA.
 */
export function legacyLinkRedirect(): express.RequestHandler {
  return async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const path = req.path.replace(/\/+$/, '') || '/';
    try {
      let key: string | null = null;
      let dropParams: string[] = [];
      let onlyAlias = false;
      let m: RegExpExecArray | null;
      if ((m = /^\/(?:promo|lp|p|shop\/product|product)\/([^/]+)$/.exec(path))) {
        key = safeDecode(m[1]);
      } else if (path === '/' && typeof req.query.p === 'string' && req.query.p.trim()) {
        key = req.query.p.trim();
        dropParams = ['p'];
      } else if ((m = /^\/k\/([^/]+)$/.exec(path))) {
        key = safeDecode(m[1]);
        onlyAlias = true; // a current catalog code is already canonical
      } else if ((m = /^\/([a-z0-9]+(?:-[a-z0-9]+)*)$/i.exec(path)) && !isReservedTopLevel(m[1])) {
        key = m[1];
        onlyAlias = true;
      }
      if (!key) return next();
      const ref = await resolveProductRef(key);
      if (!ref) return next();
      const target = canonicalProductPath(ref);
      if (onlyAlias && !ref.viaAlias && target === path) return next();
      if (target === path && !dropParams.length) return next();
      // /lp/<slug> is a deliberate alternative landing path: keep it for current CPA codes
      if (/^\/lp\//.test(path) && !ref.viaAlias && normalizeProductType(ref.productType) !== 'catalog') return next();
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.redirect(301, `${target}${queryStringWithout(req, dropParams)}`);
    } catch {
      return next();
    }
  };
}

// ---------------------------------------------------------------- partner streams

/**
 * Partner stream by its public key: the stream code (old 6-digit codes and new ones, which equal the id)
 * first, then — for numbers only — the stream id (/oqim/<id> of streams created before ids were public).
 */
export async function findAffiliateStreamByKey(rawKey: string): Promise<typeof affiliateStreams.$inferSelect | null> {
  const key = String(rawKey || '').trim();
  if (!key) return null;
  const [byCode] = await db.select().from(affiliateStreams).where(eq(affiliateStreams.streamCode, key)).limit(1);
  if (byCode) return byCode;
  if (!isStreamId(key)) return null;
  const id = Number(key);
  if (!Number.isSafeInteger(id) || id > 2147483647) return null;
  const [byId] = await db.select().from(affiliateStreams).where(eq(affiliateStreams.id, id)).limit(1);
  return byId || null;
}

/**
 * Next partner stream id from the table's own sequence (atomic, race-free; ids start at 1) and the
 * stream code that equals it. An id whose number is already some older stream's code is skipped.
 */
export async function allocatePartnerStreamId(): Promise<{ id: number; streamCode: string }> {
  for (let i = 0; i < 20; i++) {
    const res = await db.execute(sql`SELECT nextval(pg_get_serial_sequence('affiliate_streams', 'id'))::bigint AS id`);
    const id = Number((res as any).rows?.[0]?.id);
    if (!Number.isSafeInteger(id) || id <= 0) break;
    const code = String(id);
    const clash = await db
      .select({ id: affiliateStreams.id })
      .from(affiliateStreams)
      .where(or(eq(affiliateStreams.streamCode, code), eq(affiliateStreams.id, id)))
      .limit(1);
    const ownerClash = await db.select({ id: ownerStreams.id }).from(ownerStreams).where(eq(ownerStreams.streamCode, code)).limit(1);
    if (clash.length === 0 && ownerClash.length === 0) return { id, streamCode: code };
  }
  throw new Error('Oqim ID ajratib bo‘lmadi.');
}
