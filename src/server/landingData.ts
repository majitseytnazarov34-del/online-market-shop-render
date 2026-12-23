/**
 * Public landing-page data (/promo/:slug, /lp/:slug, legacy /p/:slug, /oqim/:code, ?stream=CODE).
 *
 * Shared by the JSON API (productRoutes) and the HTML route in server.ts, which inlines the same
 * payload into index.html so the landing renders without a second network round trip.
 * Results are cached in memory (landingCache.ts) and invalidated on every admin change.
 */
import { and, eq, getTableColumns } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { affiliateStreams, ownerStreams, products } from '../db/schema.ts';
import { normalizeProductType } from '../lib/productType.ts';
import { normalizeLandingLanguage } from '../lib/landingLanguage.ts';
import { resolveKaaProductTexts } from '../lib/kaaTranslator.ts';
import { resolveRegionFieldVisibility } from '../lib/leadValidation.ts';
import { getSiteSettings } from './siteSettings.ts';
import { getOrLoadLanding, type CachedResponse } from './landingCache.ts';
import { applyStreamOverrides } from '../lib/streamOverrides.ts';
import { normalizeStreamLandingTheme } from '../lib/landingTheme.ts';
import { isStreamId } from '../lib/slugRules.ts';
import { findAffiliateStreamByKey, resolveProductRef } from './productLinks.ts';

/** Columns never sent to buyers (CPA economics, vendor and ranking internals). */
const INTERNAL_PRODUCT_COLUMNS = [
  'cpaEnabled',
  'cpaModel',
  'cpaCommissionValue',
  'cpaTargetStatus',
  'vendorId',
  'vendorName',
  'vendorDispatchTime',
  'salesCount',
  'conversionRate',
  'isTop',
  'isSandbox',
  'leadBonus',
  'preorderCount',
  'isContest',
  'deactivatedAt',
  'stockManual',
] as const;

const allProductColumns = getTableColumns(products);

/** Projection for public landing queries: only the fields the landing page renders. */
export const publicProductColumns = Object.fromEntries(
  Object.entries(allProductColumns).filter(([key]) => !(INTERNAL_PRODUCT_COLUMNS as readonly string[]).includes(key))
) as Omit<typeof allProductColumns, (typeof INTERNAL_PRODUCT_COLUMNS)[number]>;

export function stripInternalCpaFields<T extends Record<string, any>>(product: T): T {
  const copy: Record<string, any> = { ...product };
  for (const key of INTERNAL_PRODUCT_COLUMNS) delete copy[key];
  delete copy.creatives;
  return copy as T;
}

/** Adds the resolved `showRegionField` flag (product override or global site setting) for the order form. */
export async function withRegionFieldVisibility<T extends { regionFieldMode?: string | null }>(
  list: T[]
): Promise<Array<T & { showRegionField: boolean }>> {
  const settings = await getSiteSettings();
  return list.map(p => ({
    ...p,
    showRegionField: resolveRegionFieldVisibility(p.regionFieldMode, settings.orderFormRegionEnabled),
  }));
}

export function sanitizeSlug(slug: string): string {
  return String(slug || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export type LandingView = 'catalog' | 'promo' | null;

/** Buyer-facing (non-admin) by-slug response, exactly as GET /api/products/by-slug/:slug returns it. */
export function loadPublicLandingBySlug(rawSlug: string, view: LandingView): Promise<CachedResponse> {
  const slug = sanitizeSlug(rawSlug);
  return getOrLoadLanding(`slug:${slug}:${view || 'any'}`, async () => {
    let rows = await db.select(publicProductColumns).from(products).where(eq(products.slug, slug)).limit(1);
    if (rows.length === 0) {
      // Old slug (before /k/<number> and /<letter-code>): serve the product; the client moves to its new address
      const ref = await resolveProductRef(slug);
      if (ref?.viaAlias) rows = await db.select(publicProductColumns).from(products).where(eq(products.id, ref.id)).limit(1);
    }
    if (rows.length === 0) return { status: 404, body: { error: 'Mahsulot topilmadi.' } };
    const product = rows[0];
    if (!product.isPublished) {
      return { status: 404, body: { error: 'Ushbu mahsulot hozirda e\'lon qilinmagan.' } };
    }
    if (view) {
      // Catalog products open only as catalog pages; CPA products only as target landings
      const type = normalizeProductType(product.productType);
      if (view === 'catalog' && type !== 'catalog') {
        return { status: 404, body: { error: 'Ushbu mahsulot katalogda mavjud emas.', promoAvailable: true } };
      }
      if (view === 'promo' && type !== 'cpa') {
        return { status: 404, body: { error: 'Ushbu mahsulot uchun reklama sahifasi yo‘q.', catalogAvailable: true } };
      }
    }
    const [publicProduct] = await withRegionFieldVisibility([product]);
    return { status: 200, body: { product: publicProduct } };
  });
}

export function isValidStreamCode(code: string): boolean {
  // old codes (6-digit partner codes, own-xxxxxx) and partner stream ids from /oqim/<id>
  return /^[A-Za-z0-9_-]{3,32}$/.test(code) || isStreamId(code);
}

/** GET /api/products/by-stream/:code response (partner or site-owner stream). */
export function loadPublicLandingByStream(rawCode: string): Promise<CachedResponse> {
  const code = String(rawCode || '').trim();
  if (!isValidStreamCode(code)) return Promise.resolve({ status: 400, body: { error: 'Noto‘g‘ri oqim kodi.' } });
  return getOrLoadLanding(`stream:${code}`, async () => {
    let targetProductId: number | null = null;
    // Karakalpak landing is available ONLY for site-owner streams (never for CPA partner streams)
    let landingLanguage: 'uz' | 'kaa' = 'uz';
    let kaaStream: { kaaTitle: string | null; kaaDescription: string | null; kaaSourceKey: string | null } | null = null;
    // Site-owner stream A/B overrides (own landing template / cover image); null = product's own
    let streamOverrides: { landingTemplate: string | null; coverImage: string | null; landingTheme?: 'dark' | 'light' } | null = null;
    const affStream = await findAffiliateStreamByKey(code);

    if (affStream) {
      targetProductId = affStream.productId;
    } else {
      const ownStreamRows = await db
        .select({
          productId: ownerStreams.productId,
          landingLanguage: ownerStreams.landingLanguage,
          kaaTitle: ownerStreams.kaaTitle,
          kaaDescription: ownerStreams.kaaDescription,
          kaaSourceKey: ownerStreams.kaaSourceKey,
          landingTemplate: ownerStreams.landingTemplate,
          coverImage: ownerStreams.coverImage,
          landingTheme: ownerStreams.landingTheme,
        })
        .from(ownerStreams)
        .where(eq(ownerStreams.streamCode, code))
        .limit(1);
      if (ownStreamRows.length > 0) {
        targetProductId = ownStreamRows[0].productId;
        landingLanguage = normalizeLandingLanguage(ownStreamRows[0].landingLanguage);
        kaaStream = ownStreamRows[0];
        const { landingTemplate, coverImage } = ownStreamRows[0];
        const landingTheme = normalizeStreamLandingTheme(ownStreamRows[0].landingTheme);
        if (landingTemplate || coverImage || landingTheme) {
          streamOverrides = { landingTemplate: landingTemplate || null, coverImage: coverImage || null };
          if (landingTheme) streamOverrides.landingTheme = landingTheme;
        }
      }
    }

    if (!targetProductId) return { status: 404, body: { error: 'Oqim topilmadi.' } };

    const prodRows = await db
      .select(publicProductColumns)
      .from(products)
      .where(and(eq(products.id, targetProductId), eq(products.isPublished, true)))
      .limit(1);
    if (prodRows.length === 0) return { status: 404, body: { error: 'Mahsulot topilmadi.' } };

    const [baseStreamProduct] = await withRegionFieldVisibility([prodRows[0]]);
    const streamProduct = applyStreamOverrides(baseStreamProduct, streamOverrides);
    if (landingLanguage === 'kaa' && kaaStream) {
      // Karakalpak landing: product name and description in Karakalpak (stored or auto-translated)
      const kaa = resolveKaaProductTexts(kaaStream, prodRows[0]);
      return {
        status: 200,
        body: { product: { ...streamProduct, title: kaa.title, description: kaa.description }, landingLanguage, ...(streamOverrides ? { streamOverrides } : {}) },
      };
    }
    return { status: 200, body: { product: streamProduct, landingLanguage, ...(streamOverrides ? { streamOverrides } : {}) } };
  });
}

