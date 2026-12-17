import crypto from 'crypto';
import { normalizeOtpChannel } from '../../lib/phoneSecurity.ts';
import fs from 'fs/promises';
import path from 'path';
import express, { Router } from 'express';
import { db } from '../../db/index.ts';
import { products, productCreatives, sessions, vendors, leads, externalCpaProducts, ownerStreams } from '../../db/schema.ts';
import {
  cleanOptionalText,
  normalizeSupportPhone,
  normalizeTelegramLink,
  parseOptionalDeliveryFee,
} from '../../lib/catalogDelivery.ts';
import { computeProductCardStats, parseOptionalStock, type ProductCardLeadGroup, type ProductCardStats } from '../../lib/productCardStats.ts';
import { eq, desc, and, gt, sql } from 'drizzle-orm';
import { normalizeProductType } from '../../lib/productType.ts';
import { normalizeTimerStyle, normalizeTimerMode, normalizeTimerAccent } from '../../lib/timerStyles.ts';
import {
  normalizeCtaAutoHide,
  normalizeGalleryInterval,
  normalizeGalleryMode,
  normalizeLandingTemplate,
} from '../../lib/landingTemplates.ts';
import { normalizeLandingTheme } from '../../lib/landingTheme.ts';
import { requireAuth, requirePermission, AuthRequest } from '../auth.ts';
import { logAudit } from '../audit.ts';
import {
  calculateDiscountPercent,
  parseProductSizes,
  normalizeRegionFieldMode,
} from '../../lib/leadValidation.ts';
import { normalizeCpaModel, normalizeCpaTargetStatus } from '../../lib/affiliateCommission.ts';
import {
  normalizeDiscountBadgeText,
  normalizeProductTrustBadges,
  normalizeProductVariants,
  normalizeSizeOptions,
  parseUnavailableSizes,
} from '../../lib/productCatalog.ts';

/** Per-size prices + availability for the saved size list; also returns the derived sold-out list. */
function buildSizeColumns(
  body: Record<string, any>,
  sizes: string[],
  existing?: { sizeOptions: string; unavailableSizes: string }
): { sizeOptions: string; unavailableSizes: string } {
  const sizeOptionsInput = body.sizeOptions !== undefined ? body.sizeOptions : existing?.sizeOptions ?? '[]';
  // Explicit sold-out list wins only when no per-size rows were sent (older admin clients)
  const unavailableInput =
    body.sizeOptions !== undefined ? [] : body.unavailableSizes !== undefined ? body.unavailableSizes : existing?.unavailableSizes ?? '[]';
  const options = normalizeSizeOptions(sizeOptionsInput, sizes, unavailableInput);
  return {
    sizeOptions: JSON.stringify(options.map(o => ({ label: o.label, price: o.price, oldPrice: o.oldPrice, available: o.available }))),
    unavailableSizes: JSON.stringify(options.filter(o => !o.available).map(o => o.label)),
  };
}
import { saveUploadedFile } from '../storage.ts';
import {
  isValidStreamCode,
  loadPublicLandingBySlug,
  loadPublicLandingByStream,
  stripInternalCpaFields,
  withRegionFieldVisibility,
} from '../landingData.ts';
import { invalidateLandingCacheOnWrite, PUBLIC_LANDING_CACHE_CONTROL } from '../landingCache.ts';

const router = Router();
// Product create / edit / publish / move / duplicate / delete → public landing cache is cleared
router.use(invalidateLandingCacheOnWrite);

// Reserved system subdomains that products cannot use
const RESERVED_SUBDOMAINS = ['admin', 'api', 'www', 'app', 'mail', 'auth', 'cdn', 'static', 'dashboard'];

// Helper to sanitize slug
function sanitizeSlug(slug: string): string {
  return slug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}


async function hasValidAdminSession(req: AuthRequest): Promise<boolean> {
  let token = req.cookies?.admin_session;
  const authHeader = req.headers.authorization;
  if (!token && authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split('Bearer ')[1].trim();
  }
  if (!token) return false;
  try {
    const rows = await db.select().from(sessions)
      .where(and(eq(sessions.token, token), gt(sessions.expiresAt, new Date())))
      .limit(1);
    return rows.length > 0;
  } catch {
    return false;
  }
}

function parseOptionalNonNegativeNumber(raw: unknown, fallback: number): number | null {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num);
}

function isSafeMediaUrl(url: string): boolean {
  if (url.startsWith('/uploads/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function parseOptionalVendorId(
  raw: unknown
): Promise<{ vendorId: number | null } | { error: string }> {
  if (raw === null || raw === undefined || raw === '') {
    return { vendorId: null };
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return { error: 'Tanlangan do‘kon ID si noto‘g‘ri.' };
  }
  const existing = await db
    .select({ id: vendors.id })
    .from(vendors)
    .where(eq(vendors.id, parsed))
    .limit(1);
  if (existing.length === 0) {
    return { error: 'Tanlangan do‘kon egasi bazada topilmadi.' };
  }
  return { vendorId: parsed };
}

function parseNonNegativeInt(raw: unknown, fallback: number): number | null {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num);
}

type CatalogFields = {
  category: string;
  inStock: boolean;
  deliveryFeeOverride: number | null;
  deliveryTime: string | null;
  supportTelegram: string | null;
  supportPhone: string | null;
  supportHours: string | null;
};

/**
 * Catalog product fields (category, availability, delivery / support overrides). A field that is not
 * sent keeps its stored value (older admin clients and the CPA editor never send them).
 */
function parseCatalogFields(body: any, existing: Partial<CatalogFields> | null): { value?: CatalogFields; error?: string } {
  const v: CatalogFields = {
    category: existing?.category ?? '',
    inStock: existing?.inStock ?? true,
    deliveryFeeOverride: existing?.deliveryFeeOverride ?? null,
    deliveryTime: existing?.deliveryTime ?? null,
    supportTelegram: existing?.supportTelegram ?? null,
    supportPhone: existing?.supportPhone ?? null,
    supportHours: existing?.supportHours ?? null,
  };
  if (body?.category !== undefined) v.category = cleanOptionalText(body.category, 60) ?? '';
  if (body?.inStock !== undefined) v.inStock = body.inStock !== false && body.inStock !== 'false';
  if (body?.deliveryFeeOverride !== undefined) {
    const fee = parseOptionalDeliveryFee(body.deliveryFeeOverride);
    if (fee === undefined) return { error: 'Yetkazib berish narxi 0 dan 1 000 000 so‘mgacha bo‘lishi kerak.' };
    v.deliveryFeeOverride = fee;
  }
  if (body?.deliveryTime !== undefined) v.deliveryTime = cleanOptionalText(body.deliveryTime);
  if (body?.supportTelegram !== undefined) {
    const tg = normalizeTelegramLink(body.supportTelegram);
    if (tg === null) return { error: 'Telegram: @username yoki https://t.me/... ko‘rinishida kiriting.' };
    v.supportTelegram = tg || null;
  }
  if (body?.supportPhone !== undefined) {
    const phone = normalizeSupportPhone(body.supportPhone);
    if (phone === null) return { error: 'Aloqa telefoni noto‘g‘ri. Masalan: +998 90 123 45 67' };
    v.supportPhone = phone || null;
  }
  if (body?.supportHours !== undefined) v.supportHours = cleanOptionalText(body.supportHours, 60);
  return { value: v };
}

const CONFIRMED_OR_COMPLETED = new Set([
  'Tasdiqlandi',
  'Yetkazishga berildi',
  'Yakunlandi',
]);

/**
 * Admin product cards: real "Zaxira / Sotuv" numbers only (src/lib/productCardStats.ts).
 * Never fails the list — on any error the cards simply show no stats.
 */
async function attachAdminCardStats<T extends { id: number; stockManual?: number | null }>(rows: T[]): Promise<(T & { cardStats?: ProductCardStats })[]> {
  if (rows.length === 0) return rows;
  try {
    const [leadGroups, bindings, streamRows] = await Promise.all([
      db
        .select({
          productId: leads.productId,
          status: leads.status,
          cpaStatus: leads.cpaStatus,
          count: sql<number>`count(*)::int`,
          units: sql<number>`coalesce(sum(greatest(${leads.quantity}, 1)), 0)::int`,
        })
        .from(leads)
        .where(sql`${leads.isTest} = false`)
        .groupBy(leads.productId, leads.status, leads.cpaStatus),
      db
        .select({
          productId: externalCpaProducts.productId,
          isActive: externalCpaProducts.isActive,
          externalFlowId: externalCpaProducts.externalFlowId,
        })
        .from(externalCpaProducts),
      db
        .select({ productId: ownerStreams.productId, count: sql<number>`count(*)::int` })
        .from(ownerStreams)
        .where(sql`coalesce(trim(${ownerStreams.cpaStreamId}), '') <> ''`)
        .groupBy(ownerStreams.productId),
    ]);
    const leadMap = new Map<number, ProductCardLeadGroup[]>();
    for (const g of leadGroups) {
      if (!g.productId) continue;
      const list = leadMap.get(g.productId) || [];
      list.push({ status: g.status, cpaStatus: g.cpaStatus, count: Number(g.count), units: Number(g.units) });
      leadMap.set(g.productId, list);
    }
    const bindingMap = new Map(bindings.map(b => [b.productId, b]));
    const streamMap = new Map(streamRows.map(r => [r.productId, Number(r.count)]));
    return rows.map(p => ({
      ...p,
      cardStats: computeProductCardStats({
        stockManual: p.stockManual ?? null,
        binding: bindingMap.get(p.id) || null,
        streamIdOverrides: streamMap.get(p.id) || 0,
        leads: leadMap.get(p.id) || [],
      }),
    }));
  } catch (error) {
    console.error('[products] card stats failed:', error);
    return rows;
  }
}

async function enrichProductsList(rows: (typeof products.$inferSelect)[]) {
  if (rows.length === 0) return [];
  const [vendorRows, leadRows, creativeRows] = await Promise.all([
    db
      .select({
        id: vendors.id,
        storeName: vendors.storeName,
        avgDispatchTime: vendors.avgDispatchTime,
      })
      .from(vendors),
    db
      .select({
        productId: leads.productId,
        status: leads.status,
        quantity: leads.quantity,
      })
      .from(leads),
    db.select().from(productCreatives).orderBy(desc(productCreatives.createdAt)),
  ]);

  const vendorMap = new Map(vendorRows.map(v => [v.id, v]));
  const leadStatsMap = new Map<number, { total: number; confirmed: number; confirmedUnits: number }>();
  const creativesMap = new Map<number, (typeof productCreatives.$inferSelect)[]>();

  for (const l of leadRows) {
    if (!l.productId) continue;
    const prev = leadStatsMap.get(l.productId) || { total: 0, confirmed: 0, confirmedUnits: 0 };
    prev.total += 1;
    if (CONFIRMED_OR_COMPLETED.has(l.status)) {
      prev.confirmed += 1;
      prev.confirmedUnits += Math.max(1, Number(l.quantity || 1));
    }
    leadStatsMap.set(l.productId, prev);
  }

  for (const c of creativeRows) {
    const list = creativesMap.get(c.productId) || [];
    list.push(c);
    creativesMap.set(c.productId, list);
  }

  return rows.map(p => {
    const v = p.vendorId ? vendorMap.get(p.vendorId) : undefined;
    const stats = leadStatsMap.get(p.id) || { total: 0, confirmed: 0, confirmedUnits: 0 };
    const storedSales = Math.max(0, Number(p.salesCount || 0));
    const effectiveSales = Math.max(storedSales, stats.confirmedUnits);
    const conversionRate = stats.total > 0 ? Math.round((stats.confirmed / stats.total) * 100) : 0;
    const parsedVariants = normalizeProductVariants(p.variantsJson, {
      sizes: p.sizes,
      originalPrice: p.originalPrice,
      discountPrice: p.discountPrice,
    });

    return {
      ...p,
      vendorName: v?.storeName ?? null,
      vendorDispatchTime: v?.avgDispatchTime ?? null,
      salesCount: effectiveSales,
      conversionRate,
      variants: parsedVariants,
      creatives: creativesMap.get(p.id) || [],
    };
  });
}

// GET /api/products (Public returns published only; authenticated admins see all)
router.get('/', async (req: AuthRequest, res) => {
  try {
    const search = req.query.search as string;
    const isAdmin = await hasValidAdminSession(req);
    const isPublishedOnly = req.query.published === 'true' || !isAdmin;

    const allProducts = await db.select().from(products).orderBy(desc(products.createdAt));

    let filtered = allProducts;
    if (isPublishedOnly) {
      filtered = filtered.filter(p => p.isPublished);
    }
    if (req.query.type === 'catalog' || req.query.type === 'cpa') {
      filtered = filtered.filter(p => normalizeProductType(p.productType) === req.query.type);
    }
    if (search) {
      const s = search.toLowerCase();
      filtered = filtered.filter(p => p.title.toLowerCase().includes(s) || p.slug.toLowerCase().includes(s));
    }

    if (isAdmin) {
      const enriched = await attachAdminCardStats(await enrichProductsList(filtered));
      return res.json({ products: await withRegionFieldVisibility(enriched) });
    }

    res.json({
      products: await withRegionFieldVisibility(filtered.map(stripInternalCpaFields)),
    });
  } catch (error) {
    console.error('Fetch products error:', error);
    res.status(500).json({ error: 'Mahsulotlarni yuklashda xatolik yuz berdi.' });
  }
});

// GET /api/products/catalog (PUBLIC storefront: light product cards for the catalog home)
router.get('/catalog', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: products.id,
        slug: products.slug,
        title: products.title,
        mainImage: products.mainImage,
        originalPrice: products.originalPrice,
        discountPrice: products.discountPrice,
        discountPercent: products.discountPercent,
        currency: products.currency,
        salesCount: products.salesCount,
        isTop: products.isTop,
        createdAt: products.createdAt,
        category: products.category,
        inStock: products.inStock,
      })
      .from(products)
      .where(and(eq(products.isPublished, true), eq(products.productType, 'catalog')))
      .orderBy(desc(products.createdAt));

    // Popularity = real orders count (all time) + manual sales counter; "TOP" products first
    const leadCounts = await db
      .select({ productId: leads.productId, total: sql<number>`count(*)::int` })
      .from(leads)
      .where(sql`${leads.isTest} = false`)
      .groupBy(leads.productId);
    const countMap = new Map(leadCounts.map((r) => [r.productId, Number(r.total) || 0]));

    const cards = rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      mainImage: r.mainImage,
      originalPrice: r.originalPrice,
      discountPrice: r.discountPrice,
      discountPercent:
        r.originalPrice > r.discountPrice ? calculateDiscountPercent(r.originalPrice, r.discountPrice) : 0,
      currency: r.currency,
      category: r.category || '',
      inStock: r.inStock !== false,
      popularity: (r.isTop ? 1_000_000 : 0) + (countMap.get(r.id) || 0) + (r.salesCount || 0),
      createdAt: r.createdAt,
    }));
    const popularity = new Map(cards.map((c) => [c.id, c.popularity]));

    const newest = cards.slice(0, 12);
    const popular = [...cards]
      .sort((a, b) => (popularity.get(b.id) || 0) - (popularity.get(a.id) || 0))
      .slice(0, 12);

    res.setHeader('Cache-Control', 'public, max-age=30');
    res.json({ newest, popular, all: cards });
  } catch (error) {
    console.error('Catalog fetch error:', error);
    res.status(500).json({ error: 'Katalogni yuklashda xatolik yuz berdi.' });
  }
});

// GET /api/products/by-slug/:slug (Public product landing page)
// Buyers get a cached payload (5 min in memory + short HTTP cache); admins always read the live row.
router.get('/by-slug/:slug', async (req: AuthRequest, res) => {
  const slug = sanitizeSlug(req.params.slug);
  // Storefront view: 'catalog' (/shop/product/:slug) or 'promo' (/promo/:slug, /lp/:slug, legacy /?p= and /p/)
  const view = req.query.view === 'catalog' ? 'catalog' : req.query.view === 'promo' ? 'promo' : null;
  res.setHeader('Vary', 'Authorization, Cookie');
  try {
    const isAdmin = await hasValidAdminSession(req);
    if (!isAdmin) {
      const cached = await loadPublicLandingBySlug(slug, view);
      if (cached.status === 200) res.setHeader('Cache-Control', PUBLIC_LANDING_CACHE_CONTROL);
      return res.status(cached.status).json(cached.body);
    }

    res.setHeader('Cache-Control', 'private, no-store');
    const rows = await db.select().from(products).where(eq(products.slug, slug)).limit(1);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Mahsulot topilmadi.' });
    }
    const product = rows[0];
    const isPreview = req.query.preview === 'true';

    if (!product.isPublished && !isPreview) {
      return res.status(404).json({ error: 'Ushbu mahsulot hozirda e\'lon qilinmagan.' });
    }

    if (view && !isPreview) {
      // Catalog products open only as catalog pages; CPA products only as target landings
      const type = normalizeProductType(product.productType);
      if (view === 'catalog' && type !== 'catalog') {
        return res.status(404).json({ error: 'Ushbu mahsulot katalogda mavjud emas.', promoAvailable: true });
      }
      if (view === 'promo' && type !== 'cpa') {
        return res.status(404).json({ error: 'Ushbu mahsulot uchun reklama sahifasi yo‘q.', catalogAvailable: true });
      }
    }

    const [enriched] = await enrichProductsList([product]);
    const [withRegion] = await withRegionFieldVisibility([enriched]);
    return res.json({ product: withRegion });
  } catch (error) {
    console.error('Fetch product by slug error:', error);
    res.status(500).json({ error: 'Mahsulot ma\'lumotini yuklashda xatolik yuz berdi.' });
  }
});

// GET /api/products/by-stream/:code (Resolve published product from partner or owner stream code)
router.get('/by-stream/:code', async (req: AuthRequest, res) => {
  const code = typeof req.params.code === 'string' ? req.params.code.trim() : '';
  if (!code || !isValidStreamCode(code)) {
    return res.status(400).json({ error: 'Noto‘g‘ri oqim kodi.' });
  }
  try {
    const cached = await loadPublicLandingByStream(code);
    if (cached.status === 200) res.setHeader('Cache-Control', PUBLIC_LANDING_CACHE_CONTROL);
    res.status(cached.status).json(cached.body);
  } catch (error) {
    console.error('Fetch product by stream error:', error);
    res.status(500).json({ error: 'Mahsulot ma\'lumotini yuklashda xatolik yuz berdi.' });
  }
});

// GET /api/products/:id
router.get('/:id', async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto\'g\'ri mahsulot ID' });

  try {
    const rows = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (rows.length === 0) return res.status(404).json({ error: 'Mahsulot topilmadi' });
    const isAdmin = await hasValidAdminSession(req);
    if (isAdmin) {
      const [enriched] = await enrichProductsList(rows);
      const [withRegion] = await withRegionFieldVisibility([enriched]);
      return res.json({ product: withRegion });
    }
    const [publicById] = await withRegionFieldVisibility([stripInternalCpaFields(rows[0])]);
    res.json({ product: publicById });
  } catch (error) {
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

// POST /api/products/upload-image (Requires auth and product create/edit permission)
router.post('/upload-image', requireAuth, async (req: AuthRequest, res) => {
  try {
    const canManage =
      req.user?.role === 'SUPER_ADMIN' ||
      req.user?.permissions.includes('products.create') ||
      req.user?.permissions.includes('products.edit');

    if (!canManage) {
      return res.status(403).json({ error: 'Rasm yuklash uchun ruxsatingiz yo\'q.' });
    }

    const { dataUrl } = req.body as { dataUrl?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      return res.status(400).json({ error: 'Rasm ma\'lumotlari yuborilmadi.' });
    }

    const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return res.status(400).json({ error: 'Faqat JPG, PNG, WEBP yoki GIF rasmlar yuklash mumkin.' });
    }

    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');

    if (buffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'Rasm hajmi 5 MB dan oshmasligi kerak.' });
    }

    const filename = `prod-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const imageMime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    const url = await saveUploadedFile(filename, buffer, imageMime);

    res.status(201).json({
      success: true,
      url,
    });
  } catch (error: any) {
    console.error('Image upload error:', error);
    res.status(500).json({ error: 'Rasmni saqlashda xatolik yuz berdi.' });
  }
});

// POST /api/products/upload-video (Requires auth and product create/edit permission)
router.post(
  '/upload-video',
  requireAuth,
  express.raw({
    type: ['video/mp4', 'video/webm', 'video/quicktime', 'application/octet-stream'],
    limit: '50mb',
  }),
  async (req: AuthRequest, res) => {
    try {
      const canManage =
        req.user?.role === 'SUPER_ADMIN' ||
        req.user?.permissions.includes('products.create') ||
        req.user?.permissions.includes('products.edit');

      if (!canManage) {
        return res.status(403).json({ error: 'Video yuklash uchun ruxsatingiz yo\'q.' });
      }

      let buffer: Buffer | null = null;
      let ext = 'mp4';

      if (Buffer.isBuffer(req.body)) {
        buffer = req.body;
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        if (contentType.includes('webm')) ext = 'webm';
        else if (contentType.includes('quicktime')) ext = 'mov';
      } else if (req.body && typeof req.body.dataUrl === 'string') {
        const match = req.body.dataUrl.match(/^data:video\/(mp4|webm|quicktime);base64,([A-Za-z0-9+/=]+)$/);
        if (!match) {
          return res.status(400).json({ error: 'Faqat MP4, WEBM yoki MOV video fayllarini yuklash mumkin.' });
        }
        ext = match[1] === 'quicktime' ? 'mov' : match[1];
        buffer = Buffer.from(match[2], 'base64');
      }

      if (!buffer || buffer.length === 0) {
        return res.status(400).json({ error: 'Video fayl yuborilmadi.' });
      }

      if (buffer.length > 50 * 1024 * 1024) {
        return res.status(400).json({ error: 'Video hajmi 50 MB dan oshmasligi kerak.' });
      }

      const filename = `vid-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
      const videoMime = ext === 'mov' ? 'video/quicktime' : `video/${ext}`;
      const url = await saveUploadedFile(filename, buffer, videoMime);

      res.status(201).json({
        success: true,
        url,
      });
    } catch (error: any) {
      console.error('Video upload error:', error);
      res.status(500).json({ error: 'Videoni saqlashda xatolik yuz berdi.' });
    }
  }
);

// POST /api/products (Requires products.create)
router.post('/', requireAuth, requirePermission('products.create'), async (req: AuthRequest, res) => {
  try {
    const body = req.body;
    const slug = sanitizeSlug(body.slug || body.title || '');

    if (!body.title || body.title.trim().length < 2) {
      return res.status(400).json({ error: 'Mahsulot nomi kamida 2 ta belgidan iborat bo‘lishi kerak.' });
    }

    if (!slug || slug.length < 2) {
      return res.status(400).json({ error: 'Subdomen (slug) kamida 2 ta lotin harfi yoki raqamdan iborat bo‘lishi kerak.' });
    }

    if (RESERVED_SUBDOMAINS.includes(slug)) {
      return res.status(400).json({ error: `"${slug}" zaxiralangan tizim subdomeni bo'lib, mahsulot uchun ishlatilmaydi.` });
    }

    // Check unique slug
    const existing = await db.select().from(products).where(eq(products.slug, slug)).limit(1);
    if (existing.length > 0) {
      return res.status(400).json({ error: `"${slug}" subdomeni allaqachon band! Iltimos, boshqa unikal subdomen nomini kiriting.` });
    }

    const origPrice = Number(body.originalPrice);
    const discPrice = Number(body.discountPrice);
    if (!Number.isFinite(discPrice) || discPrice <= 0) {
      return res.status(400).json({ error: 'Chegirmali narx 0 dan katta bo‘lishi kerak.' });
    }
    if (!Number.isFinite(origPrice) || origPrice < 0) {
      return res.status(400).json({ error: 'Eski narx manfiy bo‘lmasligi kerak.' });
    }

    const allowQuantitySelection = Boolean(body.allowQuantitySelection);
    const parsedMaxQty = Number(body.maxQuantity ?? 10);
    const maxQuantity = Number.isFinite(parsedMaxQty)
      ? Math.max(1, Math.min(99, Math.round(parsedMaxQty)))
      : 10;
    const parsedDefaultQty = Number(body.defaultQuantity ?? 1);
    const defaultQuantity = Number.isFinite(parsedDefaultQty)
      ? Math.max(1, Math.min(maxQuantity, Math.round(parsedDefaultQty)))
      : 1;

    const allowSizeSelection = Boolean(body.allowSizeSelection);
    const sizeRequired = body.sizeRequired !== undefined ? Boolean(body.sizeRequired) : true;
    const normalizedSizes = parseProductSizes(body.sizes);

    if (allowSizeSelection && sizeRequired && normalizedSizes.length === 0) {
      return res.status(400).json({
        error: 'O‘lcham tanlash majburiy bo‘lganda kamida bitta o‘lcham kiritilishi shart.',
      });
    }

    const productType = normalizeProductType(body.productType);
    // Catalog products are never CPA offers
    const cpaEnabled = productType === 'catalog' ? false : Boolean(body.cpaEnabled);
    const cpaModel = normalizeCpaModel(body.cpaModel);
    const rawCpaValue = Number(body.cpaCommissionValue ?? 0);
    if (cpaEnabled && (!Number.isFinite(rawCpaValue) || rawCpaValue < 0)) {
      return res.status(400).json({ error: 'CPA komissiya qiymati manfiy bo‘lmasligi kerak.' });
    }
    if (cpaEnabled && cpaModel === 'CPS' && rawCpaValue > 100) {
      return res.status(400).json({ error: 'CPS foiz stavkasi 100% dan oshmasligi kerak.' });
    }
    const cpaCommissionValue = Number.isFinite(rawCpaValue) && rawCpaValue >= 0 ? rawCpaValue : 0;
    const cpaTargetStatus = normalizeCpaTargetStatus(body.cpaTargetStatus);

    const vendorResolution = await parseOptionalVendorId(body.vendorId);
    if ('error' in vendorResolution) {
      return res.status(400).json({ error: vendorResolution.error });
    }

    // Optional manual stock ('' / null = unknown, not shown on the admin card)
    const stockManual = body.stockManual !== undefined ? parseOptionalStock(body.stockManual) : null;
    if (stockManual === undefined) {
      return res.status(400).json({ error: 'Zaxira (ombor qoldig‘i) manfiy bo‘lmasligi kerak.' });
    }
    const stockQuantity = stockManual ?? parseNonNegativeInt(body.stockQuantity, 50);
    if (stockQuantity === null) {
      return res.status(400).json({ error: 'Zaxira (ombor qoldig‘i) manfiy bo‘lmasligi kerak.' });
    }
    const catalogFields = parseCatalogFields(body, null);
    if (catalogFields.error) return res.status(400).json({ error: catalogFields.error });

    const salesCount = parseNonNegativeInt(body.salesCount, 0);
    if (salesCount === null) {
      return res.status(400).json({ error: 'Sotuvlar soni manfiy bo‘lmasligi kerak.' });
    }

    const isTop = Boolean(body.isTop);
    const isSandbox = Boolean(body.isSandbox);
    const isContest = Boolean(body.isContest);
    const leadBonus = parseOptionalNonNegativeNumber(body.leadBonus, 0);
    if (leadBonus === null) {
      return res.status(400).json({ error: 'Lid bonusi manfiy bo‘lmasligi kerak.' });
    }
    const preorderCount = parseNonNegativeInt(body.preorderCount, 0);
    if (preorderCount === null) {
      return res.status(400).json({ error: 'Predzakaz soni manfiy bo‘lmasligi kerak.' });
    }
    const normalizedVariants = normalizeProductVariants(body.variants ?? body.variantsJson, {
      sizes: normalizedSizes,
      originalPrice: origPrice,
      discountPrice: discPrice,
    });

    const discountPercent = calculateDiscountPercent(origPrice, discPrice);
    const newUuid = `prod-${crypto.randomUUID()}`;
    const isPublishedFlag = body.isPublished !== false;

    const inserted = await db.insert(products).values({
      uuid: newUuid,
      vendorId: vendorResolution.vendorId,
      title: body.title.trim(),
      slug,
      description: body.description || '',
      mainImage: body.mainImage || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80',
      additionalImages: typeof body.additionalImages === 'string' ? body.additionalImages : JSON.stringify(body.additionalImages || []),
      videoUrl: typeof body.videoUrl === 'string' ? body.videoUrl.trim() : '',
      originalPrice: origPrice,
      discountPrice: discPrice,
      discountPercent,
      currency: body.currency || "so'm",
      countdownExpiry: body.countdownExpiry ? new Date(body.countdownExpiry) : (body.timerEnabled === false ? null : new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)),
      timerEnabled: body.timerEnabled !== false,
      evergreenTimerEnabled: Boolean(body.evergreenTimerEnabled),
      timerStyle: normalizeTimerStyle(body.timerStyle),
      timerMode: normalizeTimerMode(body.timerMode),
      timerAccent: normalizeTimerAccent(body.timerAccent),
      landingTemplate: normalizeLandingTemplate(body.landingTemplate),
      landingTheme: normalizeLandingTheme(body.landingTheme),
      ctaAutoHide: normalizeCtaAutoHide(body.ctaAutoHide),
      galleryMode: normalizeGalleryMode(body.galleryMode),
      galleryIntervalSec: normalizeGalleryInterval(body.galleryIntervalSec),
      expiredMessage: body.expiredMessage !== undefined ? body.expiredMessage : 'Ushbu taklif muddati tugadi!',
      promoBadge: body.promoBadge !== undefined ? body.promoBadge : '50% CHEGIRMA',
      discountBadgeText: normalizeDiscountBadgeText(body.discountBadgeText),
      ...buildSizeColumns(body, normalizedSizes),
      orderButtonText: body.orderButtonText || '🛒 BUYURTMA BERISH',
      subButtonText: body.subButtonText !== undefined ? body.subButtonText : '💰To‘lovni mahsulot qo‘lingizga yetib borgach amalga oshirasiz',
      nameFieldRequired: body.nameFieldRequired !== false,
      regionFieldMode: normalizeRegionFieldMode(body.regionFieldMode),
      productType,
      showInCatalog: productType === 'catalog',
      promoEnabled: productType === 'cpa',
      catalogTimerEnabled: body.catalogTimerEnabled === true,
      catalogPromoEnabled: body.catalogPromoEnabled === true,
      requirePhoneOtp: body.requirePhoneOtp === true,
      otpChannel: normalizeOtpChannel(body.otpChannel),
      phoneFieldRequired: body.phoneFieldRequired !== false,
      consentCheckbox: body.consentCheckbox !== undefined ? Boolean(body.consentCheckbox) : true,
      allowQuantitySelection,
      maxQuantity,
      defaultQuantity,
      allowSizeSelection,
      sizes: JSON.stringify(normalizedSizes),
      sizeRequired,
      cpaEnabled,
      cpaModel,
      cpaCommissionValue,
      cpaTargetStatus,
      stockQuantity,
      stockManual,
      ...catalogFields.value!,
      salesCount,
      isTop,
      isSandbox,
      leadBonus,
      preorderCount,
      isContest,
      variantsJson: JSON.stringify(normalizedVariants),
      deactivatedAt: isPublishedFlag ? null : new Date(),
      trustBadges: JSON.stringify(normalizeProductTrustBadges(body.trustBadges)),
      footerText: body.footerText !== undefined ? body.footerText : 'Online Market Shop © 2026. Barcha huquqlar himoyalangan.',
      seoTitle: body.seoTitle || body.title.trim(),
      seoDescription: body.seoDescription || String(body.description || '').replace(/\*\*([\s\S]+?)\*\*/g, '$1').slice(0, 160) || '',
      isPublished: isPublishedFlag,
    }).returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'CREATE_PRODUCT',
      'PRODUCT',
      String(inserted[0].id),
      `Yangi mahsulot yaratildi: ${inserted[0].title} (${inserted[0].slug})`,
      req
    );

    const [enriched] = await enrichProductsList(inserted);
    res.status(201).json({ success: true, product: enriched, message: 'Mahsulot muvaffaqiyatli yaratildi.' });
  } catch (error: any) {
    console.error('Create product error:', error);
    res.status(500).json({ error: error.message || 'Mahsulot yaratishda xatolik yuz berdi.' });
  }
});

// PUT /api/products/:id (Requires products.edit)
router.put('/:id', requireAuth, requirePermission('products.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto\'g\'ri mahsulot ID' });

  try {
    const existingRows = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (existingRows.length === 0) return res.status(404).json({ error: 'Mahsulot topilmadi.' });

    const body = req.body;
    let slug = body.slug ? sanitizeSlug(body.slug) : existingRows[0].slug;

    if (RESERVED_SUBDOMAINS.includes(slug)) {
      return res.status(400).json({ error: `"${slug}" zaxiralangan tizim subdomeni.` });
    }

    // If slug changed, ensure unique
    if (slug !== existingRows[0].slug) {
      const clash = await db.select().from(products).where(eq(products.slug, slug)).limit(1);
      if (clash.length > 0 && clash[0].id !== id) {
        return res.status(400).json({ error: `"${slug}" subdomeni band. Boshqa nom tanlang.` });
      }
    }

    if (body.discountPrice !== undefined) {
      const discPrice = Number(body.discountPrice);
      if (!Number.isFinite(discPrice) || discPrice <= 0) {
        return res.status(400).json({ error: 'Chegirmali narx 0 dan katta bo‘lishi kerak.' });
      }
    }
    if (body.originalPrice !== undefined) {
      const origPrice = Number(body.originalPrice);
      if (!Number.isFinite(origPrice) || origPrice < 0) {
        return res.status(400).json({ error: 'Eski narx manfiy bo‘lmasligi kerak.' });
      }
    }

    const nextOriginalPrice =
      body.originalPrice !== undefined ? Number(body.originalPrice) : existingRows[0].originalPrice;
    const nextDiscountPrice =
      body.discountPrice !== undefined ? Number(body.discountPrice) : existingRows[0].discountPrice;

    const nextAllowQty =
      body.allowQuantitySelection !== undefined
        ? Boolean(body.allowQuantitySelection)
        : existingRows[0].allowQuantitySelection;
    const rawMaxQty =
      body.maxQuantity !== undefined ? Number(body.maxQuantity) : existingRows[0].maxQuantity;
    const nextMaxQty = Number.isFinite(rawMaxQty)
      ? Math.max(1, Math.min(99, Math.round(rawMaxQty)))
      : 10;
    const rawDefQty =
      body.defaultQuantity !== undefined ? Number(body.defaultQuantity) : existingRows[0].defaultQuantity;
    const nextDefaultQty = Number.isFinite(rawDefQty)
      ? Math.max(1, Math.min(nextMaxQty, Math.round(rawDefQty)))
      : 1;

    const nextAllowSize =
      body.allowSizeSelection !== undefined
        ? Boolean(body.allowSizeSelection)
        : existingRows[0].allowSizeSelection;
    const nextSizeRequired =
      body.sizeRequired !== undefined ? Boolean(body.sizeRequired) : existingRows[0].sizeRequired;
    const nextSizes =
      body.sizes !== undefined
        ? parseProductSizes(body.sizes)
        : parseProductSizes(existingRows[0].sizes);

    if (nextAllowSize && nextSizeRequired && nextSizes.length === 0) {
      return res.status(400).json({
        error: 'O‘lcham tanlash majburiy bo‘lganda kamida bitta o‘lcham kiritilishi shart.',
      });
    }

    const nextProductType =
      body.productType !== undefined ? normalizeProductType(body.productType) : normalizeProductType(existingRows[0].productType);
    const nextCpaEnabled =
      nextProductType === 'catalog'
        ? false
        : body.cpaEnabled !== undefined
        ? Boolean(body.cpaEnabled)
        : existingRows[0].cpaEnabled;
    const nextCpaModel =
      body.cpaModel !== undefined ? normalizeCpaModel(body.cpaModel) : normalizeCpaModel(existingRows[0].cpaModel);
    const rawNextCpaValue =
      body.cpaCommissionValue !== undefined
        ? Number(body.cpaCommissionValue)
        : Number(existingRows[0].cpaCommissionValue ?? 0);

    if (nextCpaEnabled && (!Number.isFinite(rawNextCpaValue) || rawNextCpaValue < 0)) {
      return res.status(400).json({ error: 'CPA komissiya qiymati manfiy bo‘lmasligi kerak.' });
    }
    if (nextCpaEnabled && nextCpaModel === 'CPS' && rawNextCpaValue > 100) {
      return res.status(400).json({ error: 'CPS foiz stavkasi 100% dan oshmasligi kerak.' });
    }
    const nextCpaValue = Number.isFinite(rawNextCpaValue) && rawNextCpaValue >= 0 ? rawNextCpaValue : 0;
    const nextCpaTargetStatus =
      body.cpaTargetStatus !== undefined
        ? normalizeCpaTargetStatus(body.cpaTargetStatus)
        : normalizeCpaTargetStatus(existingRows[0].cpaTargetStatus);

    let nextVendorId = existingRows[0].vendorId;
    if (body.vendorId !== undefined) {
      const vendorResolution = await parseOptionalVendorId(body.vendorId);
      if ('error' in vendorResolution) {
        return res.status(400).json({ error: vendorResolution.error });
      }
      nextVendorId = vendorResolution.vendorId;
    }

    // Optional manual stock: not sent = unchanged; '' / null = cleared (card shows no stock)
    const nextCatalogFields = parseCatalogFields(body, existingRows[0]);
    if (nextCatalogFields.error) return res.status(400).json({ error: nextCatalogFields.error });
    const nextStockManual =
      body.stockManual !== undefined ? parseOptionalStock(body.stockManual) : existingRows[0].stockManual;
    if (nextStockManual === undefined) {
      return res.status(400).json({ error: 'Zaxira (ombor qoldig‘i) manfiy bo‘lmasligi kerak.' });
    }
    const nextStockQuantity =
      body.stockManual !== undefined && nextStockManual !== null
        ? nextStockManual
        : body.stockQuantity !== undefined
        ? parseNonNegativeInt(body.stockQuantity, existingRows[0].stockQuantity)
        : existingRows[0].stockQuantity;
    if (nextStockQuantity === null) {
      return res.status(400).json({ error: 'Zaxira (ombor qoldig‘i) manfiy bo‘lmasligi kerak.' });
    }

    const nextSalesCount =
      body.salesCount !== undefined
        ? parseNonNegativeInt(body.salesCount, existingRows[0].salesCount)
        : existingRows[0].salesCount;
    if (nextSalesCount === null) {
      return res.status(400).json({ error: 'Sotuvlar soni manfiy bo‘lmasligi kerak.' });
    }

    const nextIsTop = body.isTop !== undefined ? Boolean(body.isTop) : existingRows[0].isTop;
    const nextIsSandbox =
      body.isSandbox !== undefined ? Boolean(body.isSandbox) : existingRows[0].isSandbox;
    const nextIsContest =
      body.isContest !== undefined ? Boolean(body.isContest) : existingRows[0].isContest;

    const nextLeadBonus =
      body.leadBonus !== undefined
        ? parseOptionalNonNegativeNumber(body.leadBonus, existingRows[0].leadBonus)
        : existingRows[0].leadBonus;
    if (nextLeadBonus === null) {
      return res.status(400).json({ error: 'Lid bonusi manfiy bo‘lmasligi kerak.' });
    }

    const nextPreorderCount =
      body.preorderCount !== undefined
        ? parseNonNegativeInt(body.preorderCount, existingRows[0].preorderCount)
        : existingRows[0].preorderCount;
    if (nextPreorderCount === null) {
      return res.status(400).json({ error: 'Predzakaz soni manfiy bo‘lmasligi kerak.' });
    }

    const nextVariantsJson =
      body.variants !== undefined || body.variantsJson !== undefined
        ? JSON.stringify(
            normalizeProductVariants(body.variants ?? body.variantsJson, {
              sizes: nextSizes,
              originalPrice: nextOriginalPrice,
              discountPrice: nextDiscountPrice,
            })
          )
        : existingRows[0].variantsJson;

    const nextIsPublished =
      body.isPublished !== undefined ? Boolean(body.isPublished) : existingRows[0].isPublished;
    let nextDeactivatedAt = existingRows[0].deactivatedAt;
    if (existingRows[0].isPublished && !nextIsPublished) {
      nextDeactivatedAt = new Date();
    } else if (!existingRows[0].isPublished && nextIsPublished) {
      nextDeactivatedAt = null;
    }

    const nextDiscountPercent = calculateDiscountPercent(nextOriginalPrice, nextDiscountPrice);

    const updated = await db.update(products).set({
      vendorId: nextVendorId,
      title: body.title !== undefined ? body.title.trim() : existingRows[0].title,
      slug,
      description: body.description !== undefined ? body.description : existingRows[0].description,
      mainImage: body.mainImage !== undefined ? body.mainImage : existingRows[0].mainImage,
      additionalImages: body.additionalImages !== undefined
        ? (typeof body.additionalImages === 'string' ? body.additionalImages : JSON.stringify(body.additionalImages))
        : existingRows[0].additionalImages,
      videoUrl: body.videoUrl !== undefined ? String(body.videoUrl || '').trim() : existingRows[0].videoUrl,
      originalPrice: nextOriginalPrice,
      discountPrice: nextDiscountPrice,
      discountPercent: nextDiscountPercent,
      currency: body.currency !== undefined ? body.currency : existingRows[0].currency,
      countdownExpiry: body.countdownExpiry !== undefined
        ? (body.countdownExpiry ? new Date(body.countdownExpiry) : null)
        : existingRows[0].countdownExpiry,
      timerEnabled: body.timerEnabled !== undefined ? Boolean(body.timerEnabled) : existingRows[0].timerEnabled,
      evergreenTimerEnabled: body.evergreenTimerEnabled !== undefined ? Boolean(body.evergreenTimerEnabled) : existingRows[0].evergreenTimerEnabled,
      timerStyle: body.timerStyle !== undefined ? normalizeTimerStyle(body.timerStyle) : existingRows[0].timerStyle,
      timerMode: body.timerMode !== undefined ? normalizeTimerMode(body.timerMode) : existingRows[0].timerMode,
      timerAccent: body.timerAccent !== undefined ? normalizeTimerAccent(body.timerAccent) : existingRows[0].timerAccent,
      landingTemplate:
        body.landingTemplate !== undefined ? normalizeLandingTemplate(body.landingTemplate) : existingRows[0].landingTemplate,
      landingTheme: body.landingTheme !== undefined ? normalizeLandingTheme(body.landingTheme) : existingRows[0].landingTheme,
      ctaAutoHide: body.ctaAutoHide !== undefined ? normalizeCtaAutoHide(body.ctaAutoHide) : existingRows[0].ctaAutoHide,
      galleryMode: body.galleryMode !== undefined ? normalizeGalleryMode(body.galleryMode) : existingRows[0].galleryMode,
      galleryIntervalSec:
        body.galleryIntervalSec !== undefined
          ? normalizeGalleryInterval(body.galleryIntervalSec)
          : existingRows[0].galleryIntervalSec,
      expiredMessage: body.expiredMessage !== undefined ? body.expiredMessage : existingRows[0].expiredMessage,
      promoBadge: body.promoBadge !== undefined ? body.promoBadge : existingRows[0].promoBadge,
      discountBadgeText:
        body.discountBadgeText !== undefined
          ? normalizeDiscountBadgeText(body.discountBadgeText)
          : existingRows[0].discountBadgeText,
      ...buildSizeColumns(body, parseProductSizes(nextSizes), existingRows[0]),
      orderButtonText: body.orderButtonText !== undefined ? body.orderButtonText : existingRows[0].orderButtonText,
      subButtonText: body.subButtonText !== undefined ? body.subButtonText : existingRows[0].subButtonText,
      nameFieldRequired: body.nameFieldRequired !== undefined ? Boolean(body.nameFieldRequired) : existingRows[0].nameFieldRequired,
      regionFieldMode:
        body.regionFieldMode !== undefined
          ? normalizeRegionFieldMode(body.regionFieldMode)
          : normalizeRegionFieldMode(existingRows[0].regionFieldMode),
      productType: nextProductType,
      showInCatalog: nextProductType === 'catalog',
      promoEnabled: nextProductType === 'cpa',
      catalogTimerEnabled:
        body.catalogTimerEnabled !== undefined ? Boolean(body.catalogTimerEnabled) : existingRows[0].catalogTimerEnabled,
      catalogPromoEnabled:
        body.catalogPromoEnabled !== undefined ? Boolean(body.catalogPromoEnabled) : existingRows[0].catalogPromoEnabled,
      requirePhoneOtp:
        body.requirePhoneOtp !== undefined ? body.requirePhoneOtp === true : existingRows[0].requirePhoneOtp,
      otpChannel: normalizeOtpChannel(body.otpChannel !== undefined ? body.otpChannel : existingRows[0].otpChannel),
      phoneFieldRequired: body.phoneFieldRequired !== undefined ? Boolean(body.phoneFieldRequired) : existingRows[0].phoneFieldRequired,
      consentCheckbox: body.consentCheckbox !== undefined ? Boolean(body.consentCheckbox) : existingRows[0].consentCheckbox,
      allowQuantitySelection: nextAllowQty,
      maxQuantity: nextMaxQty,
      defaultQuantity: nextDefaultQty,
      allowSizeSelection: nextAllowSize,
      sizes: JSON.stringify(nextSizes),
      sizeRequired: nextSizeRequired,
      trustBadges: body.trustBadges !== undefined
        ? JSON.stringify(normalizeProductTrustBadges(body.trustBadges))
        : existingRows[0].trustBadges,
      footerText: body.footerText !== undefined ? body.footerText : existingRows[0].footerText,
      seoTitle: body.seoTitle !== undefined ? body.seoTitle : existingRows[0].seoTitle,
      seoDescription: body.seoDescription !== undefined ? body.seoDescription : existingRows[0].seoDescription,
      isPublished: nextIsPublished,
      deactivatedAt: nextDeactivatedAt,
      cpaEnabled: nextCpaEnabled,
      cpaModel: nextCpaModel,
      cpaCommissionValue: nextCpaValue,
      cpaTargetStatus: nextCpaTargetStatus,
      stockQuantity: nextStockQuantity,
      stockManual: nextStockManual,
      ...nextCatalogFields.value!,
      salesCount: nextSalesCount,
      isTop: nextIsTop,
      isSandbox: nextIsSandbox,
      leadBonus: nextLeadBonus,
      preorderCount: nextPreorderCount,
      isContest: nextIsContest,
      variantsJson: nextVariantsJson,
      updatedAt: new Date(),
    }).where(eq(products.id, id)).returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'UPDATE_PRODUCT',
      'PRODUCT',
      String(id),
      `Mahsulot tahrirlandi: ${updated[0].title}`,
      req
    );

    const [enriched] = await enrichProductsList(updated);
    res.json({ success: true, product: enriched, message: 'Mahsulot yangilandi.' });
  } catch (error: any) {
    console.error('Update product error:', error);
    res.status(500).json({ error: error.message || 'Mahsulotni yangilashda xatolik yuz berdi.' });
  }
});

// POST /api/products/:id/toggle-publish
router.post('/:id/toggle-publish', requireAuth, async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  const rows = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (rows.length === 0) return res.status(404).json({ error: 'Mahsulot topilmadi' });

  const current = rows[0];
  const requiredPerm = current.isPublished ? 'products.unpublish' : 'products.publish';

  if (req.user?.role !== 'SUPER_ADMIN' && !req.user?.permissions.includes(requiredPerm)) {
    return res.status(403).json({ error: `Sizda ushbu amalni bajarish ruxsati yo'q (${requiredPerm})` });
  }

  const nextPub = !current.isPublished;
  const updated = await db.update(products).set({
    isPublished: nextPub,
    deactivatedAt: nextPub ? null : new Date(),
    updatedAt: new Date(),
  }).where(eq(products.id, id)).returning();

  await logAudit(
    req.user!.fullName,
    req.user!.id,
    updated[0].isPublished ? 'PUBLISH_PRODUCT' : 'UNPUBLISH_PRODUCT',
    'PRODUCT',
    String(id),
    `Mahsulot holati o'zgartirildi: ${updated[0].isPublished ? 'E\'lon qilindi' : 'E\'londan olindi'}`,
    req
  );

  const [enriched] = await enrichProductsList(updated);
  res.json({ success: true, product: enriched });
});

// POST /api/products/:id/move-type  { productType: 'catalog' | 'cpa' }
// Moves a product between "Katalog mahsulotlari" and "CPA mahsulotlar". Moving to the catalog
// switches CPA off (partners stop seeing the offer); existing streams/leads are kept.
router.post('/:id/move-type', requireAuth, requirePermission('products.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  const target = req.body?.productType;
  if (target !== 'catalog' && target !== 'cpa') {
    return res.status(400).json({ error: 'Noto‘g‘ri mahsulot turi.' });
  }
  const rows = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (rows.length === 0) return res.status(404).json({ error: 'Mahsulot topilmadi' });

  const updated = await db
    .update(products)
    .set({
      productType: target,
      showInCatalog: target === 'catalog',
      promoEnabled: target === 'cpa',
      ...(target === 'catalog' ? { cpaEnabled: false } : {}),
      updatedAt: new Date(),
    })
    .where(eq(products.id, id))
    .returning();

  await logAudit(
    req.user!.fullName,
    req.user!.id,
    'MOVE_PRODUCT_TYPE',
    'PRODUCT',
    String(id),
    `Mahsulot turi o'zgartirildi: ${target === 'catalog' ? 'Katalog mahsuloti' : 'CPA mahsulot'} (${updated[0].slug})`,
    req
  );

  const [enriched] = await enrichProductsList(updated);
  res.json({ success: true, product: enriched });
});

// POST /api/products/:id/duplicate
router.post('/:id/duplicate', requireAuth, requirePermission('products.create'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  const rows = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (rows.length === 0) return res.status(404).json({ error: 'Mahsulot topilmadi' });

  const orig = rows[0];
  const baseSlug = orig.slug.replace(/-nusxa-[a-z0-9-]+$/i, '');
  const baseTitle = orig.title.replace(/\s*\(Nusxa\)$/i, '').trim();

  let newSlug = `${baseSlug}-nusxa-${Math.floor(100 + Math.random() * 900)}`;
  for (let attempt = 0; attempt < 8; attempt++) {
    const clash = await db.select().from(products).where(eq(products.slug, newSlug)).limit(1);
    if (clash.length === 0) break;
    newSlug = `${baseSlug}-nusxa-${crypto.randomBytes(2).toString('hex')}`;
  }

  const newUuid = `prod-${crypto.randomUUID()}`;

  const duplicated = await db.insert(products).values({
    ...orig,
    id: undefined, // auto serial
    uuid: newUuid,
    slug: newSlug,
    title: `${baseTitle} (Nusxa)`,
    isPublished: false, // Always saved as Draft
    createdAt: new Date(),
    updatedAt: new Date(),
  }).returning();

  await logAudit(
    req.user!.fullName,
    req.user!.id,
    'DUPLICATE_PRODUCT',
    'PRODUCT',
    String(duplicated[0].id),
    `Mahsulotdan nusxa olindi: ${duplicated[0].title} (${duplicated[0].slug})`,
    req
  );

  const [enriched] = await enrichProductsList(duplicated);
  res.json({ success: true, product: enriched, message: 'Mahsulotdan nusxa Qoralama holatida yaratildi.' });
});

// DELETE /api/products/:id (Requires products.delete)
router.delete('/:id', requireAuth, requirePermission('products.delete'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    const rows = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (rows.length === 0) return res.status(404).json({ error: 'Mahsulot topilmadi' });

    // Note: Due to ON DELETE SET NULL on leads.productId, historical leads will keep their title and price snapshots safely!
    await db.delete(products).where(eq(products.id, id));

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'DELETE_PRODUCT',
      'PRODUCT',
      String(id),
      `Mahsulot o'chirildi: ${rows[0].title} (${rows[0].slug})`,
      req
    );

    res.json({ success: true, message: 'Mahsulot muvaffaqiyatli o\'chirildi. Tarixiy buyurtmalar saqlanib qoldi.' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Mahsulotni o\'chirishda xatolik yuz berdi.' });
  }
});

// GET /api/products/:id/creatives (Admin only)
router.get('/:id/creatives', requireAuth, async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri mahsulot ID.' });

  try {
    const rows = await db
      .select()
      .from(productCreatives)
      .where(eq(productCreatives.productId, id))
      .orderBy(desc(productCreatives.createdAt));
    res.json({ creatives: rows });
  } catch (error: any) {
    res.status(500).json({ error: 'Kreativlarni yuklashda xatolik yuz berdi.' });
  }
});

// POST /api/products/:id/creatives/upload (Admin only — stores raw original uncompressed media)
router.post(
  '/:id/creatives/upload',
  requireAuth,
  express.raw({
    type: [
      'video/mp4',
      'video/webm',
      'video/quicktime',
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/gif',
      'application/octet-stream',
    ],
    limit: '100mb',
  }),
  async (req: AuthRequest, res) => {
    const productId = parseInt(req.params.id, 10);
    if (isNaN(productId)) return res.status(400).json({ error: 'Noto‘g‘ri mahsulot ID.' });

    try {
      const canManage =
        req.user?.role === 'SUPER_ADMIN' ||
        req.user?.permissions.includes('products.create') ||
        req.user?.permissions.includes('products.edit');

      if (!canManage) {
        return res.status(403).json({ error: 'Kreativ yuklash uchun ruxsatingiz yo‘q.' });
      }

      const prodRows = await db.select({ id: products.id }).from(products).where(eq(products.id, productId)).limit(1);
      if (prodRows.length === 0) {
        return res.status(404).json({ error: 'Mahsulot topilmadi.' });
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ error: 'Media fayl yuborilmadi.' });
      }

      if (req.body.length > 100 * 1024 * 1024) {
        return res.status(400).json({ error: 'Kreativ fayl hajmi 100 MB dan oshmasligi kerak.' });
      }

      const contentType = String(req.headers['content-type'] || 'application/octet-stream').toLowerCase();
      const rawFilenameHeader = String(req.headers['x-original-filename'] || '');
      let originalFilename = 'creative';
      try {
        originalFilename = rawFilenameHeader ? path.basename(decodeURIComponent(rawFilenameHeader)) : 'creative';
      } catch {
        originalFilename = path.basename(rawFilenameHeader) || 'creative';
      }

      let mediaType: 'video' | 'image' = 'video';
      let ext = 'mp4';

      if (contentType.includes('image/png') || /\.png$/i.test(originalFilename)) {
        mediaType = 'image';
        ext = 'png';
      } else if (contentType.includes('image/webp') || /\.webp$/i.test(originalFilename)) {
        mediaType = 'image';
        ext = 'webp';
      } else if (contentType.includes('image/gif') || /\.gif$/i.test(originalFilename)) {
        mediaType = 'image';
        ext = 'gif';
      } else if (contentType.includes('image/') || /\.jpe?g$/i.test(originalFilename)) {
        mediaType = 'image';
        ext = 'jpg';
      } else if (contentType.includes('webm') || /\.webm$/i.test(originalFilename)) {
        mediaType = 'video';
        ext = 'webm';
      } else if (contentType.includes('quicktime') || /\.mov$/i.test(originalFilename)) {
        mediaType = 'video';
        ext = 'mov';
      }

      const diskFilename = `creative-${productId}-${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
      const creativeUrl = await saveUploadedFile(`creatives/${diskFilename}`, req.body, contentType);

      res.status(201).json({
        success: true,
        url: creativeUrl,
        mediaType,
        originalFilename: originalFilename === 'creative' ? diskFilename : originalFilename,
        mimeType: contentType,
        fileSizeBytes: req.body.length,
      });
    } catch (error: any) {
      console.error('Creative binary upload error:', error);
      res.status(500).json({ error: 'Kreativ faylni saqlashda xatolik yuz berdi.' });
    }
  }
);

// POST /api/products/:id/creatives (Admin only)
router.post('/:id/creatives', requireAuth, async (req: AuthRequest, res) => {
  const productId = parseInt(req.params.id, 10);
  if (isNaN(productId)) return res.status(400).json({ error: 'Noto‘g‘ri mahsulot ID.' });

  try {
    const canManage =
      req.user?.role === 'SUPER_ADMIN' ||
      req.user?.permissions.includes('products.create') ||
      req.user?.permissions.includes('products.edit');

    if (!canManage) {
      return res.status(403).json({ error: 'Kreativ qo‘shish uchun ruxsatingiz yo‘q.' });
    }

    const prodRows = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    if (prodRows.length === 0) {
      return res.status(404).json({ error: 'Mahsulot topilmadi.' });
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const fileUrl = typeof req.body?.fileUrl === 'string' ? req.body.fileUrl.trim() : '';
    const mediaType = req.body?.mediaType === 'image' ? 'image' : 'video';
    const originalFilename =
      typeof req.body?.originalFilename === 'string' ? req.body.originalFilename.trim().slice(0, 200) : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().slice(0, 120) : '';
    const fileSizeBytes = Math.max(0, Math.round(Number(req.body?.fileSizeBytes ?? 0) || 0));

    if (!title || title.length < 2) {
      return res.status(400).json({ error: 'Kreativ nomini kiriting (kamida 2 ta belgi).' });
    }
    if (!fileUrl || !isSafeMediaUrl(fileUrl)) {
      return res.status(400).json({ error: 'Kreativ fayl manzili (URL) noto‘g‘ri.' });
    }

    const inserted = await db
      .insert(productCreatives)
      .values({
        uuid: `crv-${crypto.randomUUID()}`,
        productId,
        title: title.slice(0, 120),
        mediaType,
        fileUrl,
        originalFilename,
        mimeType,
        fileSizeBytes,
        createdByAdminId: req.user?.id ?? null,
      })
      .returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'ADD_PRODUCT_CREATIVE',
      'PRODUCT_CREATIVE',
      String(inserted[0].id),
      `Mahsulotga kreativ qo‘shildi (${prodRows[0].title}): ${inserted[0].title}`,
      req
    );

    res.status(201).json({ success: true, creative: inserted[0] });
  } catch (error: any) {
    console.error('Create creative error:', error);
    res.status(500).json({ error: error.message || 'Kreativ qo‘shishda xatolik yuz berdi.' });
  }
});

// DELETE /api/products/:id/creatives/:creativeId (Admin only)
router.delete('/:id/creatives/:creativeId', requireAuth, async (req: AuthRequest, res) => {
  const productId = parseInt(req.params.id, 10);
  const creativeId = parseInt(req.params.creativeId, 10);
  if (isNaN(productId) || isNaN(creativeId)) {
    return res.status(400).json({ error: 'Noto‘g‘ri ID parametrlar.' });
  }

  try {
    const canManage =
      req.user?.role === 'SUPER_ADMIN' ||
      req.user?.permissions.includes('products.edit') ||
      req.user?.permissions.includes('products.delete');

    if (!canManage) {
      return res.status(403).json({ error: 'Kreativni o‘chirish uchun ruxsatingiz yo‘q.' });
    }

    const existing = await db
      .select()
      .from(productCreatives)
      .where(and(eq(productCreatives.id, creativeId), eq(productCreatives.productId, productId)))
      .limit(1);

    if (existing.length === 0) {
      return res.status(404).json({ error: 'Kreativ topilmadi.' });
    }

    await db.delete(productCreatives).where(eq(productCreatives.id, creativeId));

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'DELETE_PRODUCT_CREATIVE',
      'PRODUCT_CREATIVE',
      String(creativeId),
      `Mahsulot kreativi o‘chirildi: ${existing[0].title}`,
      req
    );

    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Kreativni o‘chirishda xatolik yuz berdi.' });
  }
});

export default router;
