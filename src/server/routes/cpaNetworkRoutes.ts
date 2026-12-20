/**
 * /api/cpa-networks — external CPA networks module. SUPER_ADMIN ONLY (every route answers 403 otherwise).
 * Partners (/api/partner) and merchants have their own auth and can never reach these routes.
 */
import { Router, Response, NextFunction, Request } from 'express';
import { isDeliveryChannel, isValidWebhookUrl, normalizeDeliveryChannel } from '../../lib/deliveryChannel.ts';
import { and, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { cpaDeliveries, cpaNetworks, externalCpaProducts, leads, products } from '../../db/schema.ts';
import { requireAuth, AuthRequest } from '../auth.ts';
import { logAudit } from '../audit.ts';
import { calculateDiscountPercent } from '../../lib/leadValidation.ts';
import { normalizeProductType } from '../../lib/productType.ts';
import { invalidateLandingCache } from '../landingCache.ts';
import { is100kNetwork } from '../../lib/cpa100k.ts';
import { isSotuvchiNetwork } from '../../lib/cpaSotuvchi.ts';
import { checkSotuvchiConnection, getSotuvchiOffers, syncSotuvchiOrders } from '../sotuvchiService.ts';
import { validateTelegramSettings } from '../integrationService.ts';
import {
  buildCpaRedirectUrl,
  canManageCpaNetworks,
  CPA_DELIVERY_STATUSES,
  dispatchLeadToCpaNetwork,
  generatePostbackSecret,
  isAllowedOutboundUrl,
  getCpaNetworkStats,
  listExternalCpaProducts,
  safeJsonObject,
  serializeCpaNetwork,
  summarizeCpaStats,
  testCpaNetworkConnection,
  validateCpaNetworkInput,
} from '../cpaNetworkService.ts';

const router = Router();

function requireCpaNetworksAccess(req: AuthRequest, res: Response, next: NextFunction) {
  if (!canManageCpaNetworks(req.user)) {
    return res.status(403).json({ error: 'Tashqi CPA tarmoqlar bo‘limi faqat SUPER_ADMIN uchun.' });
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

/**
 * "Ulanishni tekshirish": sends one sample (TEST) order with the settings from the form — saved or not.
 * When editing, an empty token field means "use the stored token". Nothing is saved.
 */
router.post('/test', async (req: AuthRequest, res) => {
  try {
    const id = parseId(req.body?.id);
    let existing: typeof cpaNetworks.$inferSelect | null = null;
    if (id) {
      [existing] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Tarmoq topilmadi.' });
    }
    const parsed = validateCpaNetworkInput(req.body, existing);
    if (parsed.error || !parsed.values) return res.status(400).json({ error: parsed.error });
    let offerId = typeof req.body?.testOfferId === 'string' ? req.body.testOfferId.trim().slice(0, 120) : '';
    // 100k.uz needs a real stream_id: the card's quick test uses the network's first product binding
    if (!offerId && id && is100kNetwork(parsed.values as { slug?: string; apiUrl?: string })) {
      const [binding] = await db
        .select({ flowId: externalCpaProducts.externalFlowId, offerId: externalCpaProducts.offerId })
        .from(externalCpaProducts)
        .where(eq(externalCpaProducts.networkId, id))
        .orderBy(desc(externalCpaProducts.isActive), desc(externalCpaProducts.updatedAt))
        .limit(1);
      offerId = (binding?.flowId || binding?.offerId || '').trim();
    }
    const result = await testCpaNetworkConnection(parsed.values as any, offerId);
    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'TEST_CPA_NETWORK',
      'CPA_NETWORK',
      String(id || 0),
      `${parsed.values.name}: test so‘rov → ${result.ok ? 'OK' : 'XATO'}${result.httpStatus ? ` (HTTP ${result.httpStatus})` : ''}`,
      req
    );
    res.json({ result });
  } catch (err) {
    console.error('[CPA] test request error:', err);
    res.status(500).json({ error: 'Test so‘rovini yuborishda xatolik.' });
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

// ---------------- Sotuvchi.com tools (API key / webhook secret stay on the server) ----------------

async function loadSotuvchiNetwork(req: AuthRequest, res: Response) {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Noto‘g‘ri ID.' });
    return null;
  }
  const [network] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, id)).limit(1);
  if (!network) {
    res.status(404).json({ error: 'Tarmoq topilmadi.' });
    return null;
  }
  if (!isSotuvchiNetwork(network)) {
    res.status(400).json({ error: 'Bu amal faqat Sotuvchi.com tarmog‘i uchun.' });
    return null;
  }
  return network;
}

/** GET apiv3 /me — checks the API key without sending a test order. */
router.post('/:id/sotuvchi/check', async (req: AuthRequest, res) => {
  try {
    const network = await loadSotuvchiNetwork(req, res);
    if (!network) return;
    const result = await checkSotuvchiConnection(network);
    await logAudit(req.user!.fullName, req.user!.id, 'TEST_CPA_NETWORK', 'CPA_NETWORK', String(network.id), `${network.name}: /me → ${result.ok ? 'OK' : 'XATO'}${result.httpStatus ? ` (HTTP ${result.httpStatus})` : ''}`, req);
    res.json({ result });
  } catch (err) {
    console.error('[Sotuvchi] check error:', err);
    res.status(500).json({ error: 'Ulanishni tekshirishda xatolik.' });
  }
});

/** Back-sync of order statuses (GET apiv3 /orders?updated_since=…, next_cursor pages). */
router.post('/:id/sotuvchi/sync', async (req: AuthRequest, res) => {
  try {
    const network = await loadSotuvchiNetwork(req, res);
    if (!network) return;
    const result = await syncSotuvchiOrders(network);
    await logAudit(req.user!.fullName, req.user!.id, 'SYNC_CPA_ORDERS', 'CPA_NETWORK', String(network.id), `${network.name}: ${result.received} ta buyurtma o‘qildi, ${result.updated} ta yangilandi${result.error ? ` (xato: ${result.error})` : ''}`, req);
    const [fresh] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, network.id)).limit(1);
    res.json({ result, network: serializeCpaNetwork(fresh || network, publicBaseUrl(req)) });
  } catch (err) {
    console.error('[Sotuvchi] sync error:', err);
    res.status(500).json({ error: 'Buyurtmalarni sinxronlashda xatolik.' });
  }
});

/** getOffers (15-minute cache; ?refresh=1 fetches now). */
router.get('/:id/sotuvchi/offers', async (req: AuthRequest, res) => {
  try {
    const network = await loadSotuvchiNetwork(req, res);
    if (!network) return;
    const result = await getSotuvchiOffers(network, { force: req.query.refresh === '1' });
    res.json({ result });
  } catch (err) {
    console.error('[Sotuvchi] offers error:', err);
    res.status(500).json({ error: 'Offerlarni olishda xatolik.' });
  }
});

/** Clears the network's admin warnings (offer stopped / price changed). */
router.delete('/:id/alerts', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Noto‘g‘ri ID.' });
  try {
    const [updated] = await db.update(cpaNetworks).set({ alerts: '[]' }).where(eq(cpaNetworks.id, id)).returning();
    if (!updated) return res.status(404).json({ error: 'Tarmoq topilmadi.' });
    res.json({ network: serializeCpaNetwork(updated, publicBaseUrl(req)) });
  } catch (err) {
    res.status(500).json({ error: 'Ogohlantirishlarni tozalashda xatolik.' });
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

/** Local CPA products (promo / landing pages) that can be bound to a network. */
router.get('/local-products', async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: products.id,
        title: products.title,
        slug: products.slug,
        isPublished: products.isPublished,
        productType: products.productType,
        linkedNetworkId: externalCpaProducts.networkId,
      })
      .from(products)
      .leftJoin(externalCpaProducts, eq(externalCpaProducts.productId, products.id))
      .orderBy(products.title);
    res.json({ products: rows.filter(p => normalizeProductType(p.productType) === 'cpa').map(({ productType, ...p }) => p) });
  } catch (err) {
    console.error('[CPA] local products error:', err);
    res.status(500).json({ error: 'Mahsulotlarni yuklashda xatolik.' });
  }
});

const cleanId = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 120) : typeof v === 'number' ? String(v) : '');

/** Create / update the binding of a CPA product to a network. Fields not sent keep their saved value. */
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
    const [existing] = await db.select().from(externalCpaProducts).where(eq(externalCpaProducts.productId, productId)).limit(1);

    const pick = <T,>(key: string, parse: (v: unknown) => T, fallback: T): T =>
      req.body?.[key] !== undefined ? parse(req.body[key]) : fallback;
    const offerId = pick('offerId', cleanId, existing?.offerId || '');
    const externalProductId = pick('externalProductId', cleanId, existing?.externalProductId || '');
    const externalFlowId = pick('externalFlowId', cleanId, existing?.externalFlowId || '');
    const streamUrl = pick('streamUrl', v => (typeof v === 'string' ? v.trim().slice(0, 1000) : ''), existing?.streamUrl || '');
    const isActive = pick('isActive', v => Boolean(v), existing?.isActive ?? true);
    const expectedPayoutRaw = req.body?.expectedPayout !== undefined ? parseMoney(req.body.expectedPayout) : existing?.expectedPayout ?? null;
    if (Number.isNaN(expectedPayoutRaw)) return res.status(400).json({ error: 'Kutilayotgan komissiya noto‘g‘ri.' });

    let extraPayload = existing?.extraPayload || '{}';
    if (req.body?.extraPayload !== undefined) {
      const raw = req.body.extraPayload;
      if (typeof raw === 'string' && raw.trim()) {
        try {
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
        } catch {
          return res.status(400).json({ error: 'Qo‘shimcha payload parametrlari JSON obyekt bo‘lishi kerak, masalan {"sub2":"abc"}.' });
        }
      } else if (raw !== null && typeof raw === 'object' && Array.isArray(raw)) {
        return res.status(400).json({ error: 'Qo‘shimcha payload parametrlari JSON obyekt bo‘lishi kerak.' });
      }
      extraPayload = JSON.stringify(safeJsonObject(raw));
    }

    // Single delivery channel (site CPA call | Yuboraman.uz | Targenix); kept when not sent
    if (req.body?.deliveryChannel !== undefined && !isDeliveryChannel(req.body.deliveryChannel)) {
      return res.status(400).json({ error: 'Yuborish kanalini tanlang: Sayt CPA, Yuboraman.uz yoki Targenix.' });
    }
    const deliveryChannel = normalizeDeliveryChannel(pick('deliveryChannel', v => v, existing?.deliveryChannel || 'site'));
    const yuboramanUrl = pick('yuboramanUrl', v => (typeof v === 'string' ? v.trim().slice(0, 1000) : ''), existing?.yuboramanUrl || '');
    const targenixUrl = pick('targenixUrl', v => (typeof v === 'string' ? v.trim().slice(0, 1000) : ''), existing?.targenixUrl || '');
    if (!isValidWebhookUrl(yuboramanUrl) || (yuboramanUrl && !isAllowedOutboundUrl(yuboramanUrl))) {
      return res.status(400).json({ error: 'Yuboraman.uz webhook URL noto‘g‘ri (https://… bo‘lishi kerak).' });
    }
    if (!isValidWebhookUrl(targenixUrl) || (targenixUrl && !isAllowedOutboundUrl(targenixUrl))) {
      return res.status(400).json({ error: 'Targenix webhook URL noto‘g‘ri (https://… bo‘lishi kerak).' });
    }
    if (deliveryChannel === 'targenix' && !targenixUrl) {
      return res.status(400).json({ error: 'Targenix orqali yuborish uchun Targenix webhook URL ni kiriting.' });
    }
    const siteChannel = deliveryChannel === 'site';

    if (streamUrl && !buildCpaRedirectUrl(streamUrl, { clickId: 'x', offerId: 'x' }, network.clickIdParam)) {
      return res.status(400).json({ error: 'Oqim havolasi noto‘g‘ri (http/https bo‘lishi kerak).' });
    }
    if (!siteChannel) {
      // Yuboraman.uz / Targenix: the network call is not made by the site, so its ids are optional
    } else if (network.mode === 'redirect' && !streamUrl && !network.redirectUrlTemplate) {
      return res.status(400).json({ error: 'Redirect rejimidagi tarmoq uchun oqim havolasini kiriting.' });
    } else if (network.mode === 'api' && is100kNetwork(network)) {
      // 100k.uz Lead Source API needs stream_id (flow ID, or the offer ID as a fallback)
      if (!externalFlowId && !offerId) return res.status(400).json({ error: '100k.uz uchun "Oqim ID" (stream_id) kiriting.' });
    } else if (network.mode === 'api' && !offerId && !externalProductId) {
      return res.status(400).json({ error: 'API rejimidagi tarmoq uchun tashqi Offer ID yoki Product ID kiriting.' });
    }

    // Optional Telegram copy of every order (product editor "Telegram'ga ham xabar yuborish"); kept when not sent
    let telegram: { tgEnabled: boolean; tgChatId: string; tgForum: boolean; tgTopicId: string } | null = null;
    if (req.body?.telegram !== undefined) {
      const tg = validateTelegramSettings(req.body.telegram);
      if (tg.error) return res.status(400).json({ error: tg.error });
      telegram = { tgEnabled: tg.value!.enabled, tgChatId: tg.value!.chatId, tgForum: tg.value!.forum, tgTopicId: tg.value!.topicId };
    }

    const values = {
      networkId,
      offerId,
      externalProductId,
      externalFlowId,
      streamUrl,
      isActive,
      extraPayload,
      expectedPayout: expectedPayoutRaw ?? 0,
      ...(telegram || {}),
      deliveryChannel,
      yuboramanUrl,
      targenixUrl,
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

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      existing ? 'UPDATE_EXTERNAL_CPA_PRODUCT' : 'LINK_EXTERNAL_CPA_PRODUCT',
      'PRODUCT',
      String(productId),
      `${product.title} → ${network.name} (offer: ${offerId || '-'}, product: ${externalProductId || '-'}, flow: ${externalFlowId || '-'}, ${isActive ? 'faol' : 'nofaol'})`,
      req
    );
    const rows = (await listExternalCpaProducts()).filter(r => r.productId === productId);
    res.json({ product: rows[0] || null });
  } catch (err) {
    console.error('[CPA] link product error:', err);
    res.status(500).json({ error: 'Tashqi CPA sozlamasini saqlashda xatolik.' });
  }
});

router.patch('/products/:productId/active', async (req: AuthRequest, res) => {
  const productId = parseId(req.params.productId);
  if (!productId) return res.status(400).json({ error: 'Noto‘g‘ri mahsulot ID.' });
  try {
    const [link] = await db.select().from(externalCpaProducts).where(eq(externalCpaProducts.productId, productId)).limit(1);
    if (!link) return res.status(404).json({ error: 'Bog‘lama topilmadi.' });
    const isActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : !link.isActive;
    await db.update(externalCpaProducts).set({ isActive, updatedAt: new Date() }).where(eq(externalCpaProducts.productId, productId));
    await logAudit(req.user!.fullName, req.user!.id, 'TOGGLE_EXTERNAL_CPA_PRODUCT', 'PRODUCT', String(productId), `Tashqi CPA bog‘lama: ${isActive ? 'faol' : 'nofaol'}`, req);
    const rows = (await listExternalCpaProducts()).filter(r => r.productId === productId);
    res.json({ product: rows[0] || null });
  } catch (err) {
    res.status(500).json({ error: 'Holatni o‘zgartirishda xatolik.' });
  }
});

router.delete('/products/:productId', async (req: AuthRequest, res) => {
  const productId = parseId(req.params.productId);
  if (!productId) return res.status(400).json({ error: 'Noto‘g‘ri mahsulot ID.' });
  try {
    const removed = await db.delete(externalCpaProducts).where(eq(externalCpaProducts.productId, productId)).returning({ productId: externalCpaProducts.productId });
    if (removed.length === 0) return res.status(404).json({ error: 'Bog‘lama topilmadi.' });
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
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const conditions: SQL[] = [];
    if (networkId) conditions.push(eq(cpaDeliveries.networkId, networkId));
    if ((CPA_DELIVERY_STATUSES as string[]).includes(status)) conditions.push(eq(cpaDeliveries.status, status));
    if (q) {
      const like = `%${q.replace(/[%_\\]/g, m => `\\${m}`)}%`;
      const textMatch = or(
        ilike(leads.leadUuid, like),
        ilike(leads.clickId, like),
        ilike(leads.customerName, like),
        ilike(leads.phoneNumber, like),
        ilike(leads.productTitleSnapshot, like),
        ilike(cpaDeliveries.errorMessage, like),
        ilike(cpaDeliveries.externalOrderId, like)
      )!;
      const numeric = /^#?\d{1,9}$/.test(q) ? parseInt(q.replace('#', ''), 10) : null;
      conditions.push(numeric ? or(textMatch, eq(leads.id, numeric))! : textMatch);
    }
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
        attemptLog: cpaDeliveries.attemptLog,
        idempotencyKey: cpaDeliveries.idempotencyKey,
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
        cpaExternalStatus: leads.cpaExternalStatus,
        cpaStatusNote: leads.cpaStatusNote,
        utmSource: leads.utmSource,
        utmCampaign: leads.utmCampaign,
      })
      .from(cpaDeliveries)
      .innerJoin(leads, eq(cpaDeliveries.leadId, leads.id))
      .leftJoin(cpaNetworks, eq(cpaDeliveries.networkId, cpaNetworks.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(cpaDeliveries.updatedAt), desc(cpaDeliveries.id))
      .limit(limit);
    res.json({
      deliveries: rows.map(r => {
        let attemptLog: unknown[] = [];
        try {
          const parsed = JSON.parse(r.attemptLog || '[]');
          if (Array.isArray(parsed)) attemptLog = parsed;
        } catch {
          attemptLog = [];
        }
        return { ...r, attemptLog };
      }),
    });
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
    if (delivery.status === 'sent') {
      return res.status(409).json({ error: 'Bu buyurtma tarmoqqa allaqachon muvaffaqiyatli yuborilgan — dublikat yuborilmaydi.' });
    }
    const result = await dispatchLeadToCpaNetwork(delivery.leadId);
    await logAudit(req.user!.fullName, req.user!.id, 'RETRY_CPA_DELIVERY', 'LEAD', String(delivery.leadId), `CPA qayta yuborish: ${result.status}${result.duplicate ? ' (dublikat to‘xtatildi)' : ''}${result.error ? ` (${result.error})` : ''}`, req);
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
    res.json({ networks, totals: summarizeCpaStats(networks) });
  } catch (err) {
    console.error('[CPA] stats error:', err);
    res.status(500).json({ error: 'Statistikani yuklashda xatolik.' });
  }
});

export default router;
