import crypto from 'crypto';
import { Router } from 'express';
import { db } from '../../db/index.ts';
import { affiliateStreams, leads, ownerStreams, products } from '../../db/schema.ts';
import { desc, eq } from 'drizzle-orm';
import { normalizeLandingLanguage } from '../../lib/landingLanguage.ts';
import { kaaSourceKey, translateUzToKaa } from '../../lib/kaaTranslator.ts';
import { AuthRequest, requireAuth, requirePermission, requireRole, PRODUCT_MANAGER_ROLES } from '../auth.ts';
import { logAudit } from '../audit.ts';
import {
  normalizeAutoRedirectSeconds,
  normalizeRedirectTarget,
  sanitizeHttpUrl,
  sanitizeOwnerRedirectUrl,
  SITE_REDIRECT_DEFAULT_CTA,
  SITE_REDIRECT_NETWORK_NAME,
} from '../../lib/leadValidation.ts';
import { invalidateLandingCacheOnWrite } from '../landingCache.ts';
import { normalizeCoverImage, normalizeStreamChannelOverride, normalizeStreamIdOverride } from '../../lib/deliveryChannel.ts';
import { LANDING_TEMPLATES } from '../../lib/landingTemplates.ts';
import { normalizeStreamLandingTheme } from '../../lib/landingTheme.ts';
import { isCatalogProduct } from '../../lib/productType.ts';

const CATALOG_PRODUCT_STREAM_ERROR = 'Oqim faqat CPA mahsulot uchun yaratiladi. Katalog mahsulotini tanlab bo‘lmaydi.';

type StreamOverrides = {
  landingTemplate: string | null;
  coverImage: string | null;
  cpaStreamId: string | null;
  deliveryChannel: string | null;
  landingTheme: string | null;
};

/**
 * Optional A/B overrides of a stream. A field that is not sent keeps its stored value (older admin
 * clients never touch them); '' / null clears it (= the product's own setting).
 */
function parseStreamOverrides(body: any, existing: Partial<StreamOverrides> | null): { value?: StreamOverrides; error?: string } {
  const keep = (k: keyof StreamOverrides) => (existing?.[k] ?? null) as string | null;
  let landingTemplate = keep('landingTemplate');
  if (body?.landingTemplate !== undefined) {
    const raw = body.landingTemplate === null ? '' : String(body.landingTemplate).trim();
    if (raw && !LANDING_TEMPLATES.some(t => t.id === raw)) return { error: 'Tanlangan landing shabloni topilmadi.' };
    landingTemplate = raw || null;
  }
  let coverImage = keep('coverImage');
  if (body?.coverImage !== undefined) {
    const v = normalizeCoverImage(body.coverImage);
    if (v === undefined) return { error: 'Oqim rasmi manzili noto‘g‘ri (yuklangan rasm yoki https:// havola bo‘lishi kerak).' };
    coverImage = v;
  }
  let cpaStreamId = keep('cpaStreamId');
  if (body?.cpaStreamId !== undefined) {
    const v = normalizeStreamIdOverride(body.cpaStreamId);
    if (v === undefined) return { error: 'Oqim ID (stream_id) faqat lotin harf, raqam va _ . : - belgilaridan iborat bo‘lsin.' };
    cpaStreamId = v;
  }
  let deliveryChannel = keep('deliveryChannel');
  if (body?.deliveryChannel !== undefined) deliveryChannel = normalizeStreamChannelOverride(body.deliveryChannel);
  let landingTheme = keep('landingTheme');
  if (body?.landingTheme !== undefined) landingTheme = normalizeStreamLandingTheme(body.landingTheme);
  return { value: { landingTemplate, coverImage, cpaStreamId, deliveryChannel, landingTheme } };
}

const router = Router();
// Owner stream create / edit / delete → public landing cache is cleared
router.use(invalidateLandingCacheOnWrite);

const ALLOWED_ADMIN_ROLES = new Set(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']);

router.use(requireAuth, (req: AuthRequest, res, next) => {
  if (!req.user || !ALLOWED_ADMIN_ROLES.has(req.user.role)) {
    return res.status(403).json({ error: 'Faqat adminlar uchun ruxsat etilgan.' });
  }
  next();
});

/**
 * Karakalpak product texts stored with a 'kaa' stream: the admin's (edited) text when sent,
 * otherwise an automatic translation of the product's Uzbek title/description.
 */
function buildKaaTexts(body: any, product: { title: string; description: string }) {
  const sentTitle = typeof body?.kaaTitle === 'string' ? body.kaaTitle.trim().slice(0, 300) : '';
  const sentDesc = typeof body?.kaaDescription === 'string' ? body.kaaDescription.trim().slice(0, 20000) : '';
  return {
    kaaTitle: sentTitle || translateUzToKaa(product.title),
    kaaDescription: sentDesc || translateUzToKaa(product.description),
    kaaSourceKey: kaaSourceKey(product.title, product.description),
  };
}

async function generateUniqueOwnerStreamCode(): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const code = `own-${crypto.randomBytes(3).toString('hex')}`;
    const [clashOwner, clashAff] = await Promise.all([
      db.select({ id: ownerStreams.id }).from(ownerStreams).where(eq(ownerStreams.streamCode, code)).limit(1),
      db.select({ id: affiliateStreams.id }).from(affiliateStreams).where(eq(affiliateStreams.streamCode, code)).limit(1),
    ]);
    if (clashOwner.length === 0 && clashAff.length === 0) {
      return code;
    }
  }
  return `own-${Date.now().toString(36)}`;
}

// GET /api/owner-streams
router.get('/', requirePermission('products.view'), async (_req: AuthRequest, res) => {
  try {
    const [streamRows, prodRows, leadRows] = await Promise.all([
      db.select().from(ownerStreams).orderBy(desc(ownerStreams.createdAt)),
      db
        .select({
          id: products.id,
          title: products.title,
          slug: products.slug,
          mainImage: products.mainImage,
          discountPrice: products.discountPrice,
          currency: products.currency,
        })
        .from(products),
      db.select({ ownerStreamId: leads.ownerStreamId }).from(leads),
    ]);

    const prodMap = new Map(prodRows.map(p => [p.id, p]));
    const leadCountMap = new Map<number, number>();
    for (const l of leadRows) {
      if (l.ownerStreamId) {
        leadCountMap.set(l.ownerStreamId, (leadCountMap.get(l.ownerStreamId) || 0) + 1);
      }
    }

    const enriched = streamRows.map(s => {
      const prod = prodMap.get(s.productId);
      return {
        ...s,
        redirectUrl: s.socialUrl,
        leadsCount: leadCountMap.get(s.id) || 0,
        productTitle: prod?.title ?? 'Mahsulot',
        productSlug: prod?.slug ?? '',
        productMainImage: prod?.mainImage ?? '',
        productDiscountPrice: prod?.discountPrice ?? 0,
        productCurrency: prod?.currency ?? "so'm",
      };
    });

    res.json({ streams: enriched });
  } catch (error) {
    console.error('Fetch owner streams error:', error);
    res.status(500).json({ error: 'Sayt egasi oqimlarini yuklashda xatolik yuz berdi.' });
  }
});

// POST /api/owner-streams
router.post('/', requireRole(...PRODUCT_MANAGER_ROLES), requirePermission('products.create'), async (req: AuthRequest, res) => {
  try {
    const productId = parseInt(String(req.body?.productId || ''), 10);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    // redirectTarget: 'social' (default, old behaviour) | 'site' (our catalog); redirectUrl is an alias of socialUrl
    const redirectTarget = normalizeRedirectTarget(req.body?.redirectTarget);
    const rawRedirectUrl = req.body?.redirectUrl !== undefined ? req.body.redirectUrl : req.body?.socialUrl;
    const socialNetworkName =
      redirectTarget === 'site'
        ? SITE_REDIRECT_NETWORK_NAME
        : typeof req.body?.socialNetworkName === 'string' ? req.body.socialNetworkName.trim() : '';
    const safeSocialUrl = sanitizeOwnerRedirectUrl(rawRedirectUrl, redirectTarget);
    const rawCta = typeof req.body?.ctaButtonText === 'string' ? req.body.ctaButtonText.trim() : '';
    const ctaButtonText = redirectTarget === 'site' && !rawCta ? SITE_REDIRECT_DEFAULT_CTA : rawCta;
    const utmSource =
      typeof req.body?.utmSource === 'string' && req.body.utmSource.trim()
        ? req.body.utmSource.trim().slice(0, 64)
        : null;
    const utmMedium =
      typeof req.body?.utmMedium === 'string' && req.body.utmMedium.trim()
        ? req.body.utmMedium.trim().slice(0, 64)
        : null;
    const utmCampaign =
      typeof req.body?.utmCampaign === 'string' && req.body.utmCampaign.trim()
        ? req.body.utmCampaign.trim().slice(0, 64)
        : null;

    if (isNaN(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Mahsulotni tanlang.' });
    }
    if (name.length < 2 || name.length > 120) {
      return res.status(400).json({ error: 'Oqim nomi 2 dan 120 tagacha belgidan iborat bo‘lishi kerak.' });
    }
    if (socialNetworkName.length < 2 || socialNetworkName.length > 60) {
      return res.status(400).json({ error: 'Ijtimoiy tarmoq nomini kiriting (2-60 belgi).' });
    }
    if (!safeSocialUrl) {
      return res.status(400).json({
        error:
          redirectTarget === 'site'
            ? 'Sayt havolasi /shop kabi sayt ichidagi yo‘l yoki https:// bilan boshlanadigan URL bo‘lishi kerak.'
            : 'Ijtimoiy tarmoq havolasi faqat https:// yoki http:// bilan boshlanadigan haqiqiy URL bo‘lishi kerak.',
      });
    }
    if (ctaButtonText.length < 2 || ctaButtonText.length > 80) {
      return res.status(400).json({ error: 'Tugma matni 2 dan 80 tagacha belgidan iborat bo‘lishi kerak.' });
    }

    const prodRows = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    if (prodRows.length === 0) {
      return res.status(404).json({ error: 'Tanlangan mahsulot topilmadi.' });
    }
    if (isCatalogProduct(prodRows[0])) {
      return res.status(400).json({ error: CATALOG_PRODUCT_STREAM_ERROR });
    }

    const overrides = parseStreamOverrides(req.body, null);
    if (overrides.error) return res.status(400).json({ error: overrides.error });

    const streamCode = await generateUniqueOwnerStreamCode();
    const createLanguage = normalizeLandingLanguage(req.body?.landingLanguage);
    const kaaTexts = createLanguage === 'kaa' ? buildKaaTexts(req.body, prodRows[0]) : {};

    const [created] = await db
      .insert(ownerStreams)
      .values({
        uuid: `own-${crypto.randomUUID()}`,
        streamCode,
        productId,
        createdByAdminId: req.user!.id,
        name,
        socialNetworkName,
        socialUrl: safeSocialUrl,
        redirectTarget,
        ctaButtonText,
        landingLanguage: createLanguage,
        ...kaaTexts,
        autoRedirectEnabled: req.body?.autoRedirectEnabled === true,
        autoRedirectSeconds: normalizeAutoRedirectSeconds(req.body?.autoRedirectSeconds),
        utmSource,
        utmMedium,
        utmCampaign,
        ...overrides.value!,
      })
      .returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'CREATE_OWNER_STREAM',
      'OWNER_STREAM',
      String(created.id),
      `Sayt egasi oqimi yaratildi: "${created.name}" (${created.socialNetworkName} -> ${created.ctaButtonText})`,
      req
    );

    const prod = prodRows[0];
    res.status(201).json({
      success: true,
      stream: {
        ...created,
        redirectUrl: created.socialUrl,
        leadsCount: 0,
        productTitle: prod.title,
        productSlug: prod.slug,
        productMainImage: prod.mainImage,
        productDiscountPrice: prod.discountPrice,
        productCurrency: prod.currency,
      },
    });
  } catch (error: any) {
    console.error('Create owner stream error:', error);
    res.status(500).json({ error: error.message || 'Sayt egasi oqimini yaratishda xatolik.' });
  }
});

// PUT /api/owner-streams/:id
router.put('/:id', requireRole(...PRODUCT_MANAGER_ROLES), requirePermission('products.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri oqim ID.' });

  try {
    const existingRows = await db.select().from(ownerStreams).where(eq(ownerStreams.id, id)).limit(1);
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Sayt egasi oqimi topilmadi.' });
    }

    const productId = parseInt(String(req.body?.productId || existingRows[0].productId), 10);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    // redirectTarget: 'social' (default, old behaviour) | 'site' (our catalog); redirectUrl is an alias of socialUrl
    const redirectTarget = normalizeRedirectTarget(
      req.body?.redirectTarget !== undefined ? req.body.redirectTarget : existingRows[0].redirectTarget
    );
    const rawRedirectUrl = req.body?.redirectUrl !== undefined ? req.body.redirectUrl : req.body?.socialUrl;
    const socialNetworkName =
      redirectTarget === 'site'
        ? SITE_REDIRECT_NETWORK_NAME
        : typeof req.body?.socialNetworkName === 'string' ? req.body.socialNetworkName.trim() : '';
    const safeSocialUrl = sanitizeOwnerRedirectUrl(rawRedirectUrl, redirectTarget);
    const rawCta = typeof req.body?.ctaButtonText === 'string' ? req.body.ctaButtonText.trim() : '';
    const ctaButtonText = redirectTarget === 'site' && !rawCta ? SITE_REDIRECT_DEFAULT_CTA : rawCta;
    const utmSource =
      typeof req.body?.utmSource === 'string' && req.body.utmSource.trim()
        ? req.body.utmSource.trim().slice(0, 64)
        : null;
    const utmMedium =
      typeof req.body?.utmMedium === 'string' && req.body.utmMedium.trim()
        ? req.body.utmMedium.trim().slice(0, 64)
        : null;
    const utmCampaign =
      typeof req.body?.utmCampaign === 'string' && req.body.utmCampaign.trim()
        ? req.body.utmCampaign.trim().slice(0, 64)
        : null;

    if (isNaN(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Mahsulotni tanlang.' });
    }
    if (name.length < 2 || name.length > 120) {
      return res.status(400).json({ error: 'Oqim nomi 2 dan 120 tagacha belgidan iborat bo‘lishi kerak.' });
    }
    if (socialNetworkName.length < 2 || socialNetworkName.length > 60) {
      return res.status(400).json({ error: 'Ijtimoiy tarmoq nomini kiriting (2-60 belgi).' });
    }
    if (!safeSocialUrl) {
      return res.status(400).json({
        error:
          redirectTarget === 'site'
            ? 'Sayt havolasi /shop kabi sayt ichidagi yo‘l yoki https:// bilan boshlanadigan URL bo‘lishi kerak.'
            : 'Ijtimoiy tarmoq havolasi faqat https:// yoki http:// bilan boshlanadigan haqiqiy URL bo‘lishi kerak.',
      });
    }
    if (ctaButtonText.length < 2 || ctaButtonText.length > 80) {
      return res.status(400).json({ error: 'Tugma matni 2 dan 80 tagacha belgidan iborat bo‘lishi kerak.' });
    }

    const prodRows = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    if (prodRows.length === 0) {
      return res.status(404).json({ error: 'Tanlangan mahsulot topilmadi.' });
    }
    // Existing streams keep their product; switching to a catalog product is not allowed
    if (productId !== existingRows[0].productId && isCatalogProduct(prodRows[0])) {
      return res.status(400).json({ error: CATALOG_PRODUCT_STREAM_ERROR });
    }

    const overrides = parseStreamOverrides(req.body, existingRows[0]);
    if (overrides.error) return res.status(400).json({ error: overrides.error });

    const nextLanguage =
      req.body?.landingLanguage !== undefined
        ? normalizeLandingLanguage(req.body.landingLanguage)
        : normalizeLandingLanguage(existingRows[0].landingLanguage);
    const kaaTexts = nextLanguage === 'kaa' ? buildKaaTexts(req.body, prodRows[0]) : {};

    const [updated] = await db
      .update(ownerStreams)
      .set({
        productId,
        name,
        socialNetworkName,
        socialUrl: safeSocialUrl,
        redirectTarget,
        ctaButtonText,
        landingLanguage: nextLanguage,
        ...kaaTexts,
        autoRedirectEnabled:
          typeof req.body?.autoRedirectEnabled === 'boolean'
            ? req.body.autoRedirectEnabled
            : existingRows[0].autoRedirectEnabled,
        autoRedirectSeconds:
          req.body?.autoRedirectSeconds !== undefined
            ? normalizeAutoRedirectSeconds(req.body.autoRedirectSeconds)
            : normalizeAutoRedirectSeconds(existingRows[0].autoRedirectSeconds),
        utmSource,
        utmMedium,
        utmCampaign,
        ...overrides.value!,
        updatedAt: new Date(),
      })
      .where(eq(ownerStreams.id, id))
      .returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'UPDATE_OWNER_STREAM',
      'OWNER_STREAM',
      String(id),
      `Sayt egasi oqimi yangilandi: "${updated.name}" (${updated.socialNetworkName})`,
      req
    );

    const prod = prodRows[0];
    res.json({
      success: true,
      stream: {
        ...updated,
        redirectUrl: updated.socialUrl,
        productTitle: prod.title,
        productSlug: prod.slug,
        productMainImage: prod.mainImage,
        productDiscountPrice: prod.discountPrice,
        productCurrency: prod.currency,
      },
    });
  } catch (error: any) {
    console.error('Update owner stream error:', error);
    res.status(500).json({ error: error.message || 'Sayt egasi oqimini yangilashda xatolik.' });
  }
});

// DELETE /api/owner-streams/:id
router.delete('/:id', requireRole(...PRODUCT_MANAGER_ROLES), requirePermission('products.delete'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'Noto‘g‘ri oqim ID.' });

  try {
    const existing = await db.select().from(ownerStreams).where(eq(ownerStreams.id, id)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Sayt egasi oqimi topilmadi.' });
    }

    await db.delete(ownerStreams).where(eq(ownerStreams.id, id));

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'DELETE_OWNER_STREAM',
      'OWNER_STREAM',
      String(id),
      `Sayt egasi oqimi o‘chirildi: "${existing[0].name}"`,
      req
    );

    res.json({ success: true });
  } catch (error: any) {
    console.error('Delete owner stream error:', error);
    res.status(500).json({ error: error.message || 'Sayt egasi oqimini o‘chirishda xatolik.' });
  }
});

export default router;
