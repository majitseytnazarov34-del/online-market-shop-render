/**
 * /api/cpa-networks — external CPA networks module. SITE OWNER ONLY:
 * SUPER_ADMIN, or an admin explicitly granted `cpa_networks.manage`.
 * Partners (/api/partner) and merchants have their own auth and can never reach these routes.
 */
import { Router, Response, NextFunction, Request } from 'express';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { cpaDeliveries, cpaNetworks, externalCpaProducts, leads, products } from '../../db/schema.ts';
import { requireAuth, AuthRequest } from '../auth.ts';
import { logAudit } from '../audit.ts';
import { calculateDiscountPercent } from '../../lib/leadValidation.ts';
import { normalizeProductType } from '../../lib/productType.ts';
import { invalidateLandingCache } from '../landingCache.ts';
import {
  buildCpaRedirectUrl,
  canManageCpaNetworks,
  dispatchLeadToCpaNetwork,
  generatePostbackSecret,
  getCpaNetworkStats,
  listExternalCpaProducts,
  serializeCpaNetwork,
  validateCpaNetworkInput,
} from '../cpaNetworkService.ts';

const router = Router();

function requireCpaNetworksAccess(req: AuthRequest, res: Response, next: NextFunction) {
  if (!canManageCpaNetworks(req.user)) {
    return res.status(403).json({ error: 'Tashqi CPA tarmoqlar bo‘limi faqat sayt egasi (admin) uchun.' });
  }
  next();
}

router.use(requireAuth, requireCpaNetworksAccess);

/** Public base URL for the postback link (APP_URL when set, otherwise the request host). */
function publicBaseUrl(req: Request): string | null {
  const appUrl = (process.env.APP_URL || '').trim();
  if (/^https?:\/\/[a-z0-9.\-:]+\/?$/i.test(appUrl)) return appUrl.replace(/\/+$/, '');
  const host = (req.get('host') || '').trim();
  if (!host || !/^[a-z0-9.\-:\[\]]+$/i.test(host)) return null;
  return `${req.protocol === 'http' ? 'http' : 'https'}://${host}`;
}

function parseId(raw: unknown): number | null {
  const n = parseInt(String(raw ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseMoney(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(String(raw).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 1e10 ? Math.round(n * 100) / 100 : NaN;
}

// ------------------------------------------------------------------ Networks

router.get('/', async (req: AuthRequest, res) => {
  try {
    const rows = await db.select().from(cpaNetworks).orderBy(cpaNetworks.name);
    const base = publicBaseUrl(req);
    res.json({ networks: rows.map(n => serializeCpaNetwork(n, base)), baseUrl: base });
  } catch (err) {
    console.error('[CPA] list networks error:', err);
    res.status(500).json({ error: 'CPA tarmoqlarni yuklashda xatolik.' });
  }
});

router.post('/', async (req: AuthRequest, res) => {
  try {
    const parsed = validateCpaNetworkInput(req.body, null);
    if (parsed.error || !parsed.values) return res.status(400).json({ error: parsed.error });
    const clash = await db.select({ id: cpaNetworks.id }).from(cpaNetworks).where(eq(cpaNetworks.slug, parsed.values.slug!)).limit(1);
    if (clash.length > 0) return res.status(400).json({ error: `"${parsed.values.slug}" kodli tarmoq allaqachon mavjud.` });

    const [created] = await db
      .insert(cpaNetworks)
      .values({ ...(parsed.values as typeof cpaNetworks.$inferInsert), postbackSecret: generatePostbackSecret() })
      .returning();
    await logAudit(req.user!.fullName, req.user!.id, 'CREATE_CPA_NETWORK', 'CPA_NETWORK', String(created.id), `Tashqi CPA tarmoq qo‘shildi: ${created.name} (${created.mode})`, req);
    res.status(201).json({ network: serializeCpaNetwork(created, publicBaseUrl(req)) });
  } catch (err) {
    console.error('[CPA] create network error:', err);
    res.status(500).json({ error: 'CPA tarmoqni saqlashda xatolik.' });
  }
});

router.put('/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Noto‘g‘ri ID.' });
  try {
    const [existing] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Tarmoq topilmadi.' });
    const parsed = validateCpaNetworkInput(req.body, existing);
    if (parsed.error || !parsed.values) return res.status(400).json({ error: parsed.error });
    if (parsed.values.slug !== existing.slug) {
      const clash = await db.select({ id: cpaNetworks.id }).from(cpaNetworks).where(eq(cpaNetworks.slug, parsed.values.slug!)).limit(1);
      if (clash.length > 0) return res.status(400).json({ error: `"${parsed.values.slug}" kodli tarmoq allaqachon mavjud.` });
    }
    const [updated] = await db
      .update(cpaNetworks)
      .set({ ...parsed.values, updatedAt: new Date() })
      .where(eq(cpaNetworks.id, id))
      .returning();
    await logAudit(req.user!.fullName, req.user!.id, 'UPDATE_CPA_NETWORK', 'CPA_NETWORK', String(id), `Tashqi CPA tarmoq yangilandi: ${updated.name}`, req);
    res.json({ network: serializeCpaNetwork(updated, publicBaseUrl(req)) });
  } catch (err) {
    console.error('[CPA] update network error:', err);
    res.status(500).json({ error: 'CPA tarmoqni saqlashda xatolik.' });
  }
});

router.patch('/:id/toggle', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Noto‘g‘ri ID.' });
  try {
    const [existing] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Tarmoq topilmadi.' });
    const isEnabled = req.body?.isEnabled !== undefined ? Boolean(req.body.isEnabled) : !existing.isEnabled;
    const [updated] = await db.update(cpaNetworks).set({ isEnabled, updatedAt: new Date() }).where(eq(cpaNetworks.id, id)).returning();
    await logAudit(req.user!.fullName, req.user!.id, 'TOGGLE_CPA_NETWORK', 'CPA_NETWORK', String(id), `${updated.name}: ${isEnabled ? 'yoqildi' : 'o‘chirildi'}`, req);
    res.json({ network: serializeCpaNetwork(updated, publicBaseUrl(req)) });
  } catch (err) {
    res.status(500).json({ error: 'Holatni o‘zgartirishda xatolik.' });
  }
});

router.post('/:id/rotate-secret', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Noto‘g‘ri ID.' });
  try {
    const [updated] = await db
      .update(cpaNetworks)
      .set({ postbackSecret: generatePostbackSecret(), updatedAt: new Date() })
      .where(eq(cpaNetworks.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Tarmoq topilmadi.' });
    await logAudit(req.user!.fullName, req.user!.id, 'ROTATE_CPA_POSTBACK_SECRET', 'CPA_NETWORK', String(id), `${updated.name}: postback secret yangilandi`, req);
    res.json({ network: serializeCpaNetwork(updated, publicBaseUrl(req)) });
  } catch (err) {
    res.status(500).json({ error: 'Secret yangilashda xatolik.' });
  }
});

router.delete('/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Noto‘g‘ri ID.' });
  try {
    const [existing] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Tarmoq topilmadi.' });
    const [linked] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(externalCpaProducts)
      .where(eq(externalCpaProducts.networkId, id));
    if (Number(linked?.count || 0) > 0) {
      return res.status(400).json({
        error: `Bu tarmoqqa ${linked.count} ta mahsulot ulangan. Avval mahsulotlarni boshqa tarmoqqa o‘tkazing yoki tarmoqni o‘chirib (disable) qo‘ying.`,
      });
    }
    await db.delete(cpaNetworks).where(eq(cpaNetworks.id, id));
    await logAudit(req.user!.fullName, req.user!.id, 'DELETE_CPA_NETWORK', 'CPA_NETWORK', String(id), `Tashqi CPA tarmoq o‘chirildi: ${existing.name}`, req);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Tarmoqni o‘chirishda xatolik.' });
  }
});

// ------------------------------------------------------------------ Products (admin only)

router.get('/products', async (_req: AuthRequest, res) => {
  try {
    res.json({ products: await listExternalCpaProducts() });
  } catch (err) {
    console.error('[CPA] list products error:', err);
    res.status(500).json({ error: 'Tashqi CPA mahsulotlarni yuklashda xatolik.' });
  }
});

/** Link a CPA product to a network (or update the link). */
router.put('/products/:productId', async (req: AuthRequest, res) => {
  const productId = parseId(req.params.productId);
  if (!productId) return res.status(400).json({ error: 'Noto‘g‘ri mahsulot ID.' });
  try {
    const [product] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    if (!product) return res.status(404).json({ error: 'Mahsulot topilmadi.' });
    if (normalizeProductType(product.productType) !== 'cpa') {
      return res.status(400).json({ error: 'Tashqi CPA faqat "CPA mahsulotlar" bo‘limidagi mahsulotlar uchun.' });
    }
    const networkId = parseId(req.body?.networkId);
    if (!networkId) return res.status(400).json({ error: 'CPA tarmoqni tanlang.' });
    const [network] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, networkId)).limit(1);
    if (!network) return res.status(400).json({ error: 'Tanlangan CPA tarmoq topilmadi.' });

    const offerId = typeof req.body?.offerId === 'string' ? req.body.offerId.trim().slice(0, 120) : '';
    const streamUrl = typeof req.body?.streamUrl === 'string' ? req.body.streamUrl.trim().slice(0, 1000) : '';
    const expectedPayout = parseMoney(req.body?.expectedPayout);
    if (Number.isNaN(expectedPayout)) return res.status(400).json({ error: 'Kutilayotgan komissiya noto‘g‘ri.' });
    if (streamUrl && !buildCpaRedirectUrl(streamUrl, { clickId: 'x', offerId: 'x' }, network.clickIdParam)) {
      return res.status(400).json({ error: 'Oqim havolasi noto‘g‘ri (http/https bo‘lishi kerak).' });
    }
    if (network.mode === 'redirect' && !streamUrl && !network.redirectUrlTemplate) {
      return res.status(400).json({ error: 'Redirect rejimidagi tarmoq uchun oqim havolasini kiriting.' });
    }
    if (network.mode === 'api' && !offerId) {
      return res.status(400).json({ error: 'API rejimidagi tarmoq uchun Offer ID kiriting.' });
    }

    const values = {
      networkId,
      offerId,
      streamUrl,
      expectedPayout: expectedPayout ?? 0,
      updatedAt: new Date(),
    };
    await db
      .insert(externalCpaProducts)
      .values({ productId, ...values })
      .onConflictDoUpdate({ target: externalCpaProducts.productId, set: values });

    // Optional sale price change from the same form
    const salePrice = parseMoney(req.body?.discountPrice);
    if (Number.isNaN(salePrice)) return res.status(400).json({ error: 'Sotuv narxi noto‘g‘ri.' });
    if (salePrice !== null && salePrice > 0 && salePrice !== product.discountPrice) {
      const originalPrice = Math.max(product.originalPrice, salePrice);
      await db
        .update(products)
        .set({ discountPrice: salePrice, originalPrice, discountPercent: calculateDiscountPercent(originalPrice, salePrice), updatedAt: new Date() })
        .where(eq(products.id, productId));
      invalidateLandingCache('cpa product price');
    }

    await logAudit(req.user!.fullName, req.user!.id, 'LINK_EXTERNAL_CPA_PRODUCT', 'PRODUCT', String(productId), `${product.title} → ${network.name} (offer: ${offerId || '-'})`, req);
    const rows = (await listExternalCpaProducts()).filter(r => r.productId === productId);
    res.json({ product: rows[0] || null });
  } catch (err) {
    console.error('[CPA] link product error:', err);
    res.status(500).json({ error: 'Tashqi CPA sozlamasini saqlashda xatolik.' });
  }
});

router.delete('/products/:productId', async (req: AuthRequest, res) => {
  const productId = parseId(req.params.productId);
  if (!productId) return res.status(400).json({ error: 'Noto‘g‘ri mahsulot ID.' });
  try {
    await db.delete(externalCpaProducts).where(eq(externalCpaProducts.productId, productId));
    await logAudit(req.user!.fullName, req.user!.id, 'UNLINK_EXTERNAL_CPA_PRODUCT', 'PRODUCT', String(productId), 'Mahsulot tashqi CPA tarmoqdan uzildi', req);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Tashqi CPA sozlamasini o‘chirishda xatolik.' });
  }
});

/** Inline edit in the admin products table: sale price, old price and expected commission. */
router.patch('/products/:productId/pricing', async (req: AuthRequest, res) => {
  const productId = parseId(req.params.productId);
  if (!productId) return res.status(400).json({ error: 'Noto‘g‘ri mahsulot ID.' });
  try {
    const [product] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    if (!product) return res.status(404).json({ error: 'Mahsulot topilmadi.' });
    const [link] = await db.select().from(externalCpaProducts).where(eq(externalCpaProducts.productId, productId)).limit(1);
    if (!link) return res.status(400).json({ error: 'Bu mahsulot tashqi CPA tarmoqqa ulanmagan.' });

    const discountPrice = parseMoney(req.body?.discountPrice);
    const originalPriceInput = parseMoney(req.body?.originalPrice);
    const expectedPayout = parseMoney(req.body?.expectedPayout);
    if ([discountPrice, originalPriceInput, expectedPayout].some(v => Number.isNaN(v))) {
      return res.status(400).json({ error: 'Narx yoki komissiya noto‘g‘ri.' });
    }
    if (discountPrice !== null && discountPrice <= 0) return res.status(400).json({ error: 'Sotuv narxi 0 dan katta bo‘lishi kerak.' });

    const nextDiscount = discountPrice ?? product.discountPrice;
    let nextOriginal = originalPriceInput ?? product.originalPrice;
    if (nextOriginal < nextDiscount) nextOriginal = nextDiscount;

    if (nextDiscount !== product.discountPrice || nextOriginal !== product.originalPrice) {
      await db
        .update(products)
        .set({
          discountPrice: nextDiscount,
          originalPrice: nextOriginal,
          discountPercent: calculateDiscountPercent(nextOriginal, nextDiscount),
          updatedAt: new Date(),
        })
        .where(eq(products.id, productId));
      invalidateLandingCache('cpa inline price');
    }
    if (expectedPayout !== null && expectedPayout !== link.expectedPayout) {
      await db
        .update(externalCpaProducts)
        .set({ expectedPayout, updatedAt: new Date() })
        .where(eq(externalCpaProducts.productId, productId));
    }
    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'UPDATE_EXTERNAL_CPA_PRICING',
      'PRODUCT',
      String(productId),
      `${product.title}: narx ${product.discountPrice} → ${nextDiscount}, komissiya ${link.expectedPayout} → ${expectedPayout ?? link.expectedPayout}`,
      req
    );
    res.json({
      success: true,
      productId,
      discountPrice: nextDiscount,
      originalPrice: nextOriginal,
      discountPercent: calculateDiscountPercent(nextOriginal, nextDiscount),
      expectedPayout: expectedPayout ?? link.expectedPayout,
    });
  } catch (err) {
    console.error('[CPA] inline pricing error:', err);
    res.status(500).json({ error: 'Narxni saqlashda xatolik.' });
  }
});

// ------------------------------------------------------------------ Deliveries log + retry

router.get('/deliveries', async (req: AuthRequest, res) => {
  try {
    const networkId = parseId(req.query.networkId);
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const conditions = [] as any[];
    if (networkId) conditions.push(eq(cpaDeliveries.networkId, networkId));
    if (['pending', 'sent', 'failed', 'redirected'].includes(status)) conditions.push(eq(cpaDeliveries.status, status));
    const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || '100'), 10) || 100));

    const rows = await db
      .select({
        id: cpaDeliveries.id,
        leadId: cpaDeliveries.leadId,
        networkId: cpaDeliveries.networkId,
        networkName: cpaNetworks.name,
        mode: cpaDeliveries.mode,
        status: cpaDeliveries.status,
        attempts: cpaDeliveries.attempts,
        httpStatus: cpaDeliveries.httpStatus,
        requestSummary: cpaDeliveries.requestSummary,
        responseBody: cpaDeliveries.responseBody,
        errorMessage: cpaDeliveries.errorMessage,
        externalOrderId: cpaDeliveries.externalOrderId,
        lastAttemptAt: cpaDeliveries.lastAttemptAt,
        createdAt: cpaDeliveries.createdAt,
        leadUuid: leads.leadUuid,
        clickId: leads.clickId,
        customerName: leads.customerName,
        phoneNumber: leads.phoneNumber,
        productTitle: leads.productTitleSnapshot,
        leadStatus: leads.status,
        cpaStatus: leads.cpaStatus,
        cpaPayout: leads.cpaPayout,
        cpaExpectedPayout: leads.cpaExpectedPayout,
        utmSource: leads.utmSource,
        utmCampaign: leads.utmCampaign,
      })
      .from(cpaDeliveries)
      .innerJoin(leads, eq(cpaDeliveries.leadId, leads.id))
      .leftJoin(cpaNetworks, eq(cpaDeliveries.networkId, cpaNetworks.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(cpaDeliveries.id))
      .limit(limit);
    res.json({ deliveries: rows });
  } catch (err) {
    console.error('[CPA] deliveries error:', err);
    res.status(500).json({ error: 'Yuborish logini yuklashda xatolik.' });
  }
});

router.post('/deliveries/:id/retry', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Noto‘g‘ri ID.' });
  try {
    const [delivery] = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.id, id)).limit(1);
    if (!delivery) return res.status(404).json({ error: 'Log yozuvi topilmadi.' });
    const result = await dispatchLeadToCpaNetwork(delivery.leadId);
    await logAudit(req.user!.fullName, req.user!.id, 'RETRY_CPA_DELIVERY', 'LEAD', String(delivery.leadId), `CPA qayta yuborish: ${result.status}${result.error ? ` (${result.error})` : ''}`, req);
    const [fresh] = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.id, id)).limit(1);
    res.json({ result, delivery: fresh });
  } catch (err) {
    console.error('[CPA] retry error:', err);
    res.status(500).json({ error: 'Qayta yuborishda xatolik.' });
  }
});

// ------------------------------------------------------------------ Stats

router.get('/stats', async (_req: AuthRequest, res) => {
  try {
    const networks = await getCpaNetworkStats();
    const totals = networks.reduce(
      (acc, n) => ({
        totalLeads: acc.totalLeads + n.totalLeads,
        approved: acc.approved + n.approved,
        pending: acc.pending + n.pending,
        cancelled: acc.cancelled + n.cancelled,
        failed: acc.failed + n.failed,
        netIncome: Math.round((acc.netIncome + n.netIncome) * 100) / 100,
        expectedIncome: Math.round((acc.expectedIncome + n.expectedIncome) * 100) / 100,
      }),
      { totalLeads: 0, approved: 0, pending: 0, cancelled: 0, failed: 0, netIncome: 0, expectedIncome: 0 }
    );
    res.json({ networks, totals });
  } catch (err) {
    console.error('[CPA] stats error:', err);
    res.status(500).json({ error: 'Statistikani yuklashda xatolik.' });
  }
});

export default router;
