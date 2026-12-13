/**
 * Organic catalog statistics: product page views on /shop/product/:slug and the orders placed there
 * (leads.lead_source = 'organic_catalog'). Kept fully separate from /promo (ads / CPA / streams) traffic.
 */
import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { catalogProductViews, leads, products } from '../db/schema.ts';

export const ORGANIC_LEAD_SOURCE = 'organic_catalog';

/** Uzbekistan time (UTC+5, no DST): day buckets and date filters follow the admin's local calendar. */
const TZ_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;

const CONFIRMED_STATUSES = new Set(['Tasdiqlandi', 'Yetkazishga berildi', 'Yakunlandi']);
const CANCELLED_STATUS = 'Bekor qilindi';

// ---------------------------------------------------------------------------------------------
// View recording (deduplicated: one view per visitor + product per 30 minutes)
// ---------------------------------------------------------------------------------------------
const VIEW_DEDUPE_MS = 30 * 60 * 1000;
const MAX_DEDUPE_ENTRIES = 50_000;
const recentViews = new Map<string, number>();

function pruneRecentViews(now: number) {
  if (recentViews.size < MAX_DEDUPE_ENTRIES) return;
  for (const [key, at] of recentViews) {
    if (now - at > VIEW_DEDUPE_MS) recentViews.delete(key);
  }
  // Still full (traffic spike): drop the oldest half
  if (recentViews.size >= MAX_DEDUPE_ENTRIES) {
    let i = 0;
    for (const key of recentViews.keys()) {
      if (i++ > MAX_DEDUPE_ENTRIES / 2) break;
      recentViews.delete(key);
    }
  }
}

/** Returns true when a new view row was stored. */
export async function recordCatalogProductView(productId: number, visitorKey: string): Promise<boolean> {
  if (!Number.isInteger(productId) || productId <= 0) return false;
  const now = Date.now();
  const key = `${visitorKey}|${productId}`;
  const last = recentViews.get(key);
  if (last !== undefined && now - last < VIEW_DEDUPE_MS) return false;
  pruneRecentViews(now);
  recentViews.set(key, now);
  await db.insert(catalogProductViews).values({ productId, visitorKey: visitorKey.slice(0, 64) });
  return true;
}

export function resetCatalogViewDedupe() {
  recentViews.clear();
}

// ---------------------------------------------------------------------------------------------
// Date range
// ---------------------------------------------------------------------------------------------
export interface OrganicRange {
  /** Inclusive local (UTC+5) dates, YYYY-MM-DD */
  from: string;
  to: string;
  startUtc: Date;
  endUtc: Date;
  days: string[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function localDayKey(ts: number): string {
  return new Date(ts + TZ_OFFSET_MS).toISOString().slice(0, 10);
}

function localDayStartUtc(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) - TZ_OFFSET_MS;
}

/** Parses ?from=&to= (YYYY-MM-DD, local time). Defaults to the last 7 days including today. */
export function resolveOrganicRange(rawFrom: unknown, rawTo: unknown, now = Date.now()): OrganicRange {
  const today = localDayKey(now);
  let to = typeof rawTo === 'string' && DATE_RE.test(rawTo) && !Number.isNaN(localDayStartUtc(rawTo)) ? rawTo : today;
  let from =
    typeof rawFrom === 'string' && DATE_RE.test(rawFrom) && !Number.isNaN(localDayStartUtc(rawFrom))
      ? rawFrom
      : localDayKey(localDayStartUtc(to) + TZ_OFFSET_MS - 6 * DAY_MS);
  if (from > to) [from, to] = [to, from];
  let startMs = localDayStartUtc(from);
  const endMs = localDayStartUtc(to) + DAY_MS;
  if ((endMs - startMs) / DAY_MS > MAX_RANGE_DAYS) {
    startMs = endMs - MAX_RANGE_DAYS * DAY_MS;
    from = localDayKey(startMs + 1);
  }
  const days: string[] = [];
  for (let t = startMs; t < endMs; t += DAY_MS) days.push(localDayKey(t + 1));
  return { from, to, startUtc: new Date(startMs), endUtc: new Date(endMs), days };
}

// ---------------------------------------------------------------------------------------------
// Aggregation
// ---------------------------------------------------------------------------------------------
export interface OrganicLeadRow {
  productId: number | null;
  productTitleSnapshot: string;
  status: string;
  totalAmount: number;
  discountPriceSnapshot: number;
  quantity: number;
  selectedVariant: string | null;
  selectedSize: string | null;
  createdAt: Date;
}

export interface OrganicViewRow {
  productId: number;
  day: string;
  count: number;
}

export interface OrganicProductInfo {
  id: number;
  title: string;
  slug: string;
  mainImage: string;
}

export interface OrganicProductStats {
  productId: number;
  title: string;
  slug: string;
  image: string;
  views: number;
  leads: number;
  conversion: number;
  topOption: string | null;
  topOptionCount: number;
  totalAmount: number;
}

export interface OrganicStatsResult {
  range: { from: string; to: string };
  kpis: {
    views: number;
    leads: number;
    conversion: number;
    /** Confirmed / delivering / completed orders */
    revenue: number;
    /** All orders except cancelled */
    pipelineAmount: number;
    averageOrder: number;
  };
  statuses: Array<{ status: string; count: number }>;
  daily: Array<{ date: string; views: number; leads: number }>;
  products: OrganicProductStats[];
}

const STATUS_ORDER = ['Yangi', 'Bog‘lanildi', 'Tasdiqlandi', 'Yetkazishga berildi', 'Yakunlandi', 'Bekor qilindi'];

function leadTotal(l: OrganicLeadRow): number {
  return l.totalAmount && l.totalAmount > 0
    ? l.totalAmount
    : (l.discountPriceSnapshot || 0) * Math.max(1, l.quantity || 1);
}

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

/** Pure aggregation (unit-tested): views + organic leads → KPIs, daily series and per-product table. */
export function aggregateOrganicStats(
  range: Pick<OrganicRange, 'from' | 'to' | 'days'>,
  views: OrganicViewRow[],
  leadRows: OrganicLeadRow[],
  productInfo: OrganicProductInfo[]
): OrganicStatsResult {
  const daily = new Map(range.days.map(d => [d, { date: d, views: 0, leads: 0 }]));
  const perProduct = new Map<
    number,
    { views: number; leads: number; amount: number; options: Map<string, number>; title: string }
  >();
  const ensure = (id: number, title = '') => {
    let rec = perProduct.get(id);
    if (!rec) {
      rec = { views: 0, leads: 0, amount: 0, options: new Map(), title };
      perProduct.set(id, rec);
    }
    if (!rec.title && title) rec.title = title;
    return rec;
  };

  let totalViews = 0;
  for (const v of views) {
    const count = Number(v.count) || 0;
    totalViews += count;
    const day = daily.get(v.day);
    if (day) day.views += count;
    ensure(v.productId).views += count;
  }

  const statusCounts = new Map<string, number>();
  let revenue = 0;
  let pipelineAmount = 0;
  for (const l of leadRows) {
    const amount = leadTotal(l);
    statusCounts.set(l.status, (statusCounts.get(l.status) || 0) + 1);
    if (CONFIRMED_STATUSES.has(l.status)) revenue += amount;
    if (l.status !== CANCELLED_STATUS) pipelineAmount += amount;
    const day = daily.get(localDayKey(new Date(l.createdAt).getTime()));
    if (day) day.leads += 1;
    if (l.productId) {
      const rec = ensure(l.productId, l.productTitleSnapshot);
      rec.leads += 1;
      if (l.status !== CANCELLED_STATUS) rec.amount += amount;
      const option = [l.selectedVariant, l.selectedSize].filter(Boolean).join(' / ');
      if (option) rec.options.set(option, (rec.options.get(option) || 0) + 1);
    }
  }

  const infoById = new Map(productInfo.map(p => [p.id, p]));
  const productsOut: OrganicProductStats[] = [];
  for (const [productId, rec] of perProduct) {
    const info = infoById.get(productId);
    let topOption: string | null = null;
    let topOptionCount = 0;
    for (const [option, count] of rec.options) {
      if (count > topOptionCount) {
        topOption = option;
        topOptionCount = count;
      }
    }
    productsOut.push({
      productId,
      title: info?.title || rec.title || `#${productId}`,
      slug: info?.slug || '',
      image: info?.mainImage || '',
      views: rec.views,
      leads: rec.leads,
      conversion: pct(rec.leads, rec.views),
      topOption,
      topOptionCount,
      totalAmount: rec.amount,
    });
  }
  productsOut.sort((a, b) => b.leads - a.leads || b.views - a.views);

  const statuses = [
    ...STATUS_ORDER.filter(s => statusCounts.has(s)).map(s => ({ status: s, count: statusCounts.get(s)! })),
    ...[...statusCounts.entries()]
      .filter(([s]) => !STATUS_ORDER.includes(s))
      .map(([status, count]) => ({ status, count })),
  ];

  return {
    range: { from: range.from, to: range.to },
    kpis: {
      views: totalViews,
      leads: leadRows.length,
      conversion: pct(leadRows.length, totalViews),
      revenue,
      pipelineAmount,
      averageOrder: leadRows.length > 0 ? Math.round(pipelineAmount / Math.max(1, leadRows.length - (statusCounts.get(CANCELLED_STATUS) || 0))) : 0,
    },
    statuses,
    daily: [...daily.values()],
    products: productsOut,
  };
}

export async function loadOrganicStats(range: OrganicRange): Promise<OrganicStatsResult> {
  const dayExpr = sql<string>`to_char(${catalogProductViews.createdAt} + interval '5 hours', 'YYYY-MM-DD')`;
  const viewRows = await db
    .select({
      productId: catalogProductViews.productId,
      day: dayExpr,
      count: sql<number>`count(*)::int`,
    })
    .from(catalogProductViews)
    .where(and(gte(catalogProductViews.createdAt, range.startUtc), lt(catalogProductViews.createdAt, range.endUtc)))
    .groupBy(catalogProductViews.productId, dayExpr);

  const leadRows = await db
    .select({
      productId: leads.productId,
      productTitleSnapshot: leads.productTitleSnapshot,
      status: leads.status,
      totalAmount: leads.totalAmount,
      discountPriceSnapshot: leads.discountPriceSnapshot,
      quantity: leads.quantity,
      selectedVariant: leads.selectedVariant,
      selectedSize: leads.selectedSize,
      createdAt: leads.createdAt,
    })
    .from(leads)
    .where(
      and(
        eq(leads.leadSource, ORGANIC_LEAD_SOURCE),
        gte(leads.createdAt, range.startUtc),
        lt(leads.createdAt, range.endUtc)
      )
    );

  const ids = [
    ...new Set([
      ...viewRows.map(v => v.productId),
      ...leadRows.map(l => l.productId).filter((id): id is number => typeof id === 'number'),
    ]),
  ];
  const info =
    ids.length > 0
      ? await db
          .select({ id: products.id, title: products.title, slug: products.slug, mainImage: products.mainImage })
          .from(products)
          .where(inArray(products.id, ids))
      : [];

  return aggregateOrganicStats(
    range,
    viewRows.map(v => ({ productId: v.productId, day: v.day, count: Number(v.count) || 0 })),
    leadRows.map(l => ({ ...l, productTitleSnapshot: l.productTitleSnapshot || '' })),
    info.map(p => ({ ...p, mainImage: p.mainImage || '' }))
  );
}
