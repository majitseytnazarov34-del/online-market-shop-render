import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { Router } from 'express';
import { db } from '../../db/index.ts';
import {
  affiliateApplications,
  affiliates,
  affiliatePayouts,
  affiliateStreams,
  leads,
  productCreatives,
  products,
  vendors,
} from '../../db/schema.ts';
import { and, desc, eq, or } from 'drizzle-orm';
import { verifyPassword } from '../auth.ts';
import { logAudit } from '../audit.ts';
import {
  createPartnerSession,
  invalidatePartnerSession,
  PartnerAuthRequest,
  requirePartnerAuth,
} from '../partnerAuth.ts';
import {
  calculateCommissionAmount,
  computeEffectiveCpaTerms,
  computePartnerBalanceSummary,
  maskPhoneForPartner,
  validateAffiliateApplicationInput,
} from '../../lib/affiliateCommission.ts';
import { buildPartnerSafeOffer, partnerVisibleStock } from '../../lib/productCatalog.ts';
import { invalidateLandingCache } from '../landingCache.ts';
// External CPA network products are admin-only: never offered to our partners
import { getExternalCpaProductIds } from '../cpaNetworkService.ts';
import { allocatePartnerStreamId } from '../productLinks.ts';

const router = Router();

const applicationRateMap = new Map<string, { count: number; windowStart: number; lastSubmittedAt: number }>();

function checkApplicationRateLimit(ip: string): { allowed: boolean; reason?: 'cooldown' | 'window' } {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const cooldownMs = 10 * 1000;
  const entry = applicationRateMap.get(ip);

  if (!entry || now - entry.windowStart > windowMs) {
    applicationRateMap.set(ip, { count: 1, windowStart: now, lastSubmittedAt: now });
    return { allowed: true };
  }

  if (now - entry.lastSubmittedAt < cooldownMs) {
    return { allowed: false, reason: 'cooldown' };
  }

  if (entry.count >= 5) {
    return { allowed: false, reason: 'window' };
  }

  entry.count += 1;
  entry.lastSubmittedAt = now;
  return { allowed: true };
}

// POST /api/partner/apply (Public CPA partner application -> stored as PENDING for admin review)
router.post('/apply', async (req, res) => {
  try {
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : '') ||
      req.ip ||
      req.socket?.remoteAddress ||
      'unknown';

    const rate = checkApplicationRateLimit(ip);
    if (!rate.allowed) {
      return res.status(429).json({
        error:
          rate.reason === 'cooldown'
            ? 'Juda tez ariza yuborildi. Iltimos, bir necha soniya kuting.'
            : 'Ariza yuborish limiti oshdi. Birozdan so‘ng qayta urinib ko‘ring.',
      });
    }

    const validation = validateAffiliateApplicationInput(req.body || {});
    if (!validation.valid) {
      return res.status(400).json({ error: validation.message, code: validation.errorCode });
    }

    const { fullName, phone, username, email, telegram, trafficSources } = validation.sanitized;

    const [existingPartner, existingPending] = await Promise.all([
      db
        .select({ id: affiliates.id })
        .from(affiliates)
        .where(or(eq(affiliates.username, username), eq(affiliates.email, email)))
        .limit(1),
      db
        .select({ id: affiliateApplications.id })
        .from(affiliateApplications)
        .where(
          and(
            eq(affiliateApplications.status, 'PENDING'),
            or(
              eq(affiliateApplications.username, username),
              eq(affiliateApplications.email, email),
              eq(affiliateApplications.phone, phone)
            )
          )
        )
        .limit(1),
    ]);

    if (existingPartner.length > 0) {
      return res.status(400).json({
        error: 'Ushbu login yoki email bilan hamkor hisobi allaqachon mavjud. Portalga kirishni sinab ko‘ring.',
      });
    }

    if (existingPending.length > 0) {
      return res.status(400).json({
        error: 'Sizning arizangiz allaqachon ko‘rib chiqilmoqda. Administrator tasdig‘ini kuting.',
      });
    }

    const now = new Date();
    const [created] = await db
      .insert(affiliateApplications)
      .values({
        uuid: `app-${crypto.randomUUID()}`,
        fullName,
        phone,
        username,
        email,
        telegram,
        trafficSources,
        agreedToTerms: true,
        agreedAt: now,
        status: 'PENDING',
        ipAddress: ip,
      })
      .returning();

    await logAudit(
      `Ariza beruvchi: ${fullName}`,
      null,
      'APPLY_AFFILIATE_PARTNER',
      'AFFILIATE_APPLICATION',
      String(created.id),
      `Yangi CPA hamkorlik arizasi kelib tushdi: @${username} (${phone}, ${email})`,
      req
    );

    res.status(201).json({
      success: true,
      application: {
        uuid: created.uuid,
        status: created.status,
        fullName: created.fullName,
        username: created.username,
        email: created.email,
        createdAt: created.createdAt,
      },
      message: 'Arizangiz muvaffaqiyatli qabul qilindi va administrator tekshiruviga yuborildi.',
    });
  } catch (error) {
    console.error('Partner application error:', error);
    res.status(500).json({ error: 'Arizani yuborishda texnik xatolik yuz berdi.' });
  }
});

// POST /api/partner/login (Partner portal authentication - isolated from admin users)
router.post('/login', async (req, res) => {
  try {
    const login = typeof req.body?.login === 'string' ? req.body.login.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!login || !password) {
      return res.status(400).json({ error: 'Login (yoki email) va parolni kiriting.' });
    }

    const rows = await db
      .select()
      .from(affiliates)
      .where(or(eq(affiliates.username, login), eq(affiliates.email, login)))
      .limit(1);

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Hamkor logini yoki paroli noto‘g‘ri.' });
    }

    const partner = rows[0];
    if (partner.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Sizning hamkor hisobingiz bloklangan. Administrator bilan bog‘laning.' });
    }

    const valid = await verifyPassword(password, partner.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Hamkor logini yoki paroli noto‘g‘ri.' });
    }

    const token = await createPartnerSession(partner.id);
    res.cookie('partner_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      success: true,
      token,
      partner: {
        id: partner.id,
        uuid: partner.uuid,
        fullName: partner.fullName,
        username: partner.username,
        email: partner.email,
        phone: partner.phone,
        referralCode: partner.referralCode,
        status: partner.status,
        commissionOverrideEnabled: partner.commissionOverrideEnabled,
        customCommissionModel: partner.customCommissionModel,
        customCommissionValue: partner.customCommissionValue,
        paymentDetails: partner.paymentDetails,
      },
    });
  } catch (error) {
    console.error('Partner login error:', error);
    res.status(500).json({ error: 'Kirishda texnik xatolik yuz berdi.' });
  }
});

// POST /api/partner/logout
router.post('/logout', async (req, res) => {
  let token = req.cookies?.partner_session;
  const authHeader = req.headers.authorization;
  if (!token && authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split('Bearer ')[1].trim();
  }
  if (token) {
    await invalidatePartnerSession(token).catch(() => {});
  }
  res.clearCookie('partner_session');
  res.json({ success: true });
});

// GET /api/partner/me
router.get('/me', requirePartnerAuth, async (req: PartnerAuthRequest, res) => {
  res.json({ partner: req.partner });
});

// GET /api/partner/dashboard (Strictly scoped to req.partner.id & sourceType === 'affiliate')
router.get('/dashboard', requirePartnerAuth, async (req: PartnerAuthRequest, res) => {
  try {
    const partnerId = req.partner!.id;

    const [partnerLeads, partnerPayouts] = await Promise.all([
      db
        .select({
          id: leads.id,
          commissionStatus: leads.commissionStatus,
          commissionAmount: leads.commissionAmount,
        })
        .from(leads)
        .where(and(eq(leads.affiliateId, partnerId), eq(leads.sourceType, 'affiliate'))),
      db.select().from(affiliatePayouts).where(eq(affiliatePayouts.affiliateId, partnerId)),
    ]);

    const balance = computePartnerBalanceSummary(partnerLeads, partnerPayouts);

    res.json({
      stats: {
        totalLeads: partnerLeads.length,
        holdLeads: partnerLeads.filter(l => l.commissionStatus === 'HOLD').length,
        approvedLeads: partnerLeads.filter(l => l.commissionStatus === 'APPROVED').length,
        cancelledLeads: partnerLeads.filter(l => l.commissionStatus === 'CANCELLED').length,
        frozenLeads: partnerLeads.filter(l => l.commissionStatus === 'FROZEN').length,
        ...balance,
      },
    });
  } catch (error) {
    console.error('Partner dashboard error:', error);
    res.status(500).json({ error: 'Hamkor statistikasi yuklanmadi.' });
  }
});

// GET /api/partner/offers (Only published products with cpaEnabled === true; strictly sanitized — NO vendor PII or internal admin data)
router.get('/offers', requirePartnerAuth, async (req: PartnerAuthRequest, res) => {
  try {
    const [cpaProductsAll, vendorRows, leadStatsRows, creativeRows, externalIds] = await Promise.all([
      db
        .select()
        .from(products)
        .where(and(eq(products.isPublished, true), eq(products.cpaEnabled, true), eq(products.productType, 'cpa')))
        .orderBy(desc(products.createdAt)),
      db
        .select({
          id: vendors.id,
          storeName: vendors.storeName,
          avgDispatchTime: vendors.avgDispatchTime,
          status: vendors.status,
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
      getExternalCpaProductIds(),
    ]);
    const cpaProducts = cpaProductsAll.filter(p => !externalIds.has(p.id));

    const vendorMap = new Map(vendorRows.map(v => [v.id, v]));
    const creativesMap = new Map<number, (typeof productCreatives.$inferSelect)[]>();
    for (const c of creativeRows) {
      const list = creativesMap.get(c.productId) || [];
      list.push(c);
      creativesMap.set(c.productId, list);
    }

    const acceptedStatuses = new Set(['Tasdiqlandi', 'Yetkazishga berildi', 'Yakunlandi']);
    const soldStatuses = new Set(['Yakunlandi']);
    const prodAggMap = new Map<
      number,
      { total: number; accepted: number; declined: number; sold: number; soldUnits: number }
    >();

    for (const row of leadStatsRows) {
      if (!row.productId) continue;
      const cur = prodAggMap.get(row.productId) || {
        total: 0,
        accepted: 0,
        declined: 0,
        sold: 0,
        soldUnits: 0,
      };
      cur.total += 1;
      if (acceptedStatuses.has(row.status)) {
        cur.accepted += 1;
      }
      if (row.status === 'Bekor qilindi') {
        cur.declined += 1;
      }
      if (soldStatuses.has(row.status)) {
        cur.sold += 1;
        cur.soldUnits += Math.max(1, Number(row.quantity || 1));
      }
      prodAggMap.set(row.productId, cur);
    }

    const usedVendorsMap = new Map<number, { id: number; storeName: string }>();

    const offers = cpaProducts.map(prod => {
      const terms = computeEffectiveCpaTerms(prod, req.partner!);
      const estimatedCommission = calculateCommissionAmount(
        terms.model,
        terms.rate,
        prod.discountPrice
      );
      const vendor = prod.vendorId ? vendorMap.get(prod.vendorId) ?? null : null;
      if (vendor) {
        usedVendorsMap.set(vendor.id, { id: vendor.id, storeName: vendor.storeName });
      }

      const agg = prodAggMap.get(prod.id) || {
        total: 0,
        accepted: 0,
        declined: 0,
        sold: 0,
        soldUnits: 0,
      };
      const totalSalesCount = Math.max(Number(prod.salesCount || 0), agg.soldUnits);
      const acceptRate = agg.total > 0 ? Math.round((agg.accepted / agg.total) * 100) : 0;
      const soldPlusDeclined = agg.sold + agg.declined;
      const conversionRate =
        soldPlusDeclined > 0 ? Math.round((agg.sold / soldPlusDeclined) * 100) : acceptRate;

      return buildPartnerSafeOffer({
        product: prod,
        vendor: vendor
          ? { id: vendor.id, storeName: vendor.storeName, avgDispatchTime: vendor.avgDispatchTime }
          : null,
        creatives: creativesMap.get(prod.id) || [],
        cpaModel: terms.model,
        effectiveCommissionValue: terms.rate,
        estimatedCommissionAmount: estimatedCommission,
        cpaTargetStatus: terms.targetStatus,
        isCustomRate: terms.isCustomOverride,
        totalSalesCount,
        conversionRate,
        acceptRate,
        soldCount: totalSalesCount,
        rejectedCount: agg.declined,
        acceptedCount: agg.accepted,
        declinedCount: agg.declined,
      });
    });

    const offerVendors = Array.from(usedVendorsMap.values()).sort((a, b) =>
      a.storeName.localeCompare(b.storeName)
    );

    res.json({ offers, vendors: offerVendors });
  } catch (error) {
    console.error('Partner offers error:', error);
    res.status(500).json({ error: 'CPA offerlarni yuklashda xatolik yuz berdi.' });
  }
});

// GET /api/partner/creatives/:creativeId/download (Streams original uncompressed creative file with path confinement)
router.get('/creatives/:creativeId/download', requirePartnerAuth, async (req: PartnerAuthRequest, res) => {
  const creativeId = parseInt(req.params.creativeId, 10);
  if (isNaN(creativeId)) return res.status(400).json({ error: 'Noto‘g‘ri kreativ ID.' });

  try {
    const rows = await db
      .select()
      .from(productCreatives)
      .where(eq(productCreatives.id, creativeId))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Kreativ topilmadi.' });
    }

    const creative = rows[0];
    const prodRows = await db
      .select({ id: products.id, isPublished: products.isPublished, cpaEnabled: products.cpaEnabled, productType: products.productType })
      .from(products)
      .where(eq(products.id, creative.productId))
      .limit(1);

    if (
      prodRows.length === 0 ||
      !prodRows[0].isPublished ||
      !prodRows[0].cpaEnabled ||
      prodRows[0].productType === 'catalog' ||
      (await getExternalCpaProductIds()).has(prodRows[0].id)
    ) {
      return res.status(403).json({ error: 'Ushbu kreativ hozirda hamkorlar uchun faol emas.' });
    }

    if (creative.fileUrl.startsWith('/uploads/')) {
      const uploadsRoot = path.resolve(process.cwd(), 'public', 'uploads');
      const relPath = creative.fileUrl.replace(/^\/uploads\//, '');
      const resolvedPath = path.resolve(uploadsRoot, relPath);

      if (!resolvedPath.startsWith(uploadsRoot + path.sep)) {
        return res.status(403).json({ error: 'Noto‘g‘ri fayl yo‘li.' });
      }

      try {
        await fs.access(resolvedPath);
      } catch {
        return res.status(404).json({ error: 'Kreativ fayli serverda topilmadi.' });
      }

      const fallbackExt = path.extname(resolvedPath) || (creative.mediaType === 'image' ? '.jpg' : '.mp4');
      const safeNameBase = (creative.originalFilename || `${creative.title}${fallbackExt}`)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 120);
      const downloadFilename = safeNameBase.includes('.') ? safeNameBase : `${safeNameBase}${fallbackExt}`;

      if (creative.mimeType) {
        res.setHeader('Content-Type', creative.mimeType);
      }
      return res.download(resolvedPath, downloadFilename);
    }

    if (/^https?:\/\//i.test(creative.fileUrl)) {
      return res.json({ downloadUrl: creative.fileUrl, filename: creative.originalFilename || creative.title });
    }

    return res.status(400).json({ error: 'Kreativ manzili qo‘llab-quvvatlanmaydi.' });
  } catch (error) {
    console.error('Partner creative download error:', error);
    res.status(500).json({ error: 'Kreativni yuklab olishda xatolik yuz berdi.' });
  }
});

// GET /api/partner/streams (Partner's own Oqimlar, strictly scoped to req.partner.id)
router.get('/streams', requirePartnerAuth, async (req: PartnerAuthRequest, res) => {
  try {
    const partnerId = req.partner!.id;

    const [streamRowsAll, prodRows, partnerLeads, externalIds] = await Promise.all([
      db
        .select()
        .from(affiliateStreams)
        .where(eq(affiliateStreams.affiliateId, partnerId))
        .orderBy(desc(affiliateStreams.createdAt)),
      db
        .select({
          id: products.id,
          title: products.title,
          slug: products.slug,
          mainImage: products.mainImage,
          discountPrice: products.discountPrice,
          currency: products.currency,
          stockManual: products.stockManual,
        })
        .from(products),
      db
        .select({
          streamId: leads.streamId,
          commissionStatus: leads.commissionStatus,
          commissionAmount: leads.commissionAmount,
        })
        .from(leads)
        .where(and(eq(leads.affiliateId, partnerId), eq(leads.sourceType, 'affiliate'))),
      getExternalCpaProductIds(),
    ]);
    const streamRows = streamRowsAll.filter(st => !externalIds.has(st.productId));

    const prodMap = new Map(prodRows.map(p => [p.id, p]));
    const streamAggMap = new Map<
      number,
      { leadsCount: number; approvedLeadsCount: number; approvedEarnings: number; holdEarnings: number }
    >();

    for (const l of partnerLeads) {
      if (!l.streamId) continue;
      const cur = streamAggMap.get(l.streamId) || {
        leadsCount: 0,
        approvedLeadsCount: 0,
        approvedEarnings: 0,
        holdEarnings: 0,
      };
      cur.leadsCount += 1;
      const amt = Math.max(0, Math.round(Number(l.commissionAmount || 0)));
      if (l.commissionStatus === 'APPROVED') {
        cur.approvedLeadsCount += 1;
        cur.approvedEarnings += amt;
      } else if (l.commissionStatus === 'HOLD') {
        cur.holdEarnings += amt;
      }
      streamAggMap.set(l.streamId, cur);
    }

    const streams = streamRows.map(s => {
      const prod = prodMap.get(s.productId);
      const agg = streamAggMap.get(s.id) || {
        leadsCount: 0,
        approvedLeadsCount: 0,
        approvedEarnings: 0,
        holdEarnings: 0,
      };

      return {
        ...s,
        leadsCount: agg.leadsCount,
        approvedLeadsCount: agg.approvedLeadsCount,
        approvedEarnings: agg.approvedEarnings,
        holdEarnings: agg.holdEarnings,
        productTitle: prod?.title ?? 'Mahsulot',
        productSlug: prod?.slug ?? '',
        productMainImage: prod?.mainImage ?? '',
        productDiscountPrice: prod?.discountPrice ?? 0,
        productCurrency: prod?.currency ?? "so'm",
        productStockQuantity: partnerVisibleStock(prod?.stockManual),
      };
    });

    res.json({ streams });
  } catch (error) {
    console.error('Partner streams error:', error);
    res.status(500).json({ error: 'Oqimlarni yuklashda xatolik yuz berdi.' });
  }
});

// POST /api/partner/streams (Create a new Oqim for a published CPA offer)
router.post('/streams', requirePartnerAuth, async (req: PartnerAuthRequest, res) => {
  try {
    const partnerId = req.partner!.id;
    const productId = parseInt(String(req.body?.productId || ''), 10);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const subId1 = typeof req.body?.subId1 === 'string' && req.body.subId1.trim() ? req.body.subId1.trim().slice(0, 64) : null;
    const subId2 = typeof req.body?.subId2 === 'string' && req.body.subId2.trim() ? req.body.subId2.trim().slice(0, 64) : null;
    const utmSource = typeof req.body?.utmSource === 'string' && req.body.utmSource.trim() ? req.body.utmSource.trim().slice(0, 64) : null;
    const utmMedium = typeof req.body?.utmMedium === 'string' && req.body.utmMedium.trim() ? req.body.utmMedium.trim().slice(0, 64) : null;
    const utmCampaign = typeof req.body?.utmCampaign === 'string' && req.body.utmCampaign.trim() ? req.body.utmCampaign.trim().slice(0, 64) : null;

    if (isNaN(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Taklifni (mahsulotni) tanlang.' });
    }
    if (name.length < 2 || name.length > 120) {
      return res.status(400).json({ error: 'Oqim nomi 2 dan 120 tagacha belgidan iborat bo‘lishi kerak.' });
    }

    const prodRows = await db
      .select()
      .from(products)
      .where(
        and(eq(products.id, productId), eq(products.isPublished, true), eq(products.cpaEnabled, true), eq(products.productType, 'cpa'))
      )
      .limit(1);

    if (prodRows.length === 0 || (await getExternalCpaProductIds()).has(prodRows[0].id)) {
      return res.status(404).json({ error: 'Tanlangan CPA taklif faol emas yoki topilmadi.' });
    }

    // partner_id comes from the session token, product_id was checked above; the id (public /oqim/<id>)
    // and the stream code are generated by the server only — anything sent in the body is ignored.
    // Every call creates a NEW stream, also for a product this partner already has streams for.
    const { id: streamId, streamCode } = await allocatePartnerStreamId();
    const [created] = await db
      .insert(affiliateStreams)
      .values({
        id: streamId,
        uuid: `str-${crypto.randomUUID()}`,
        streamCode,
        affiliateId: partnerId,
        productId,
        name,
        subId1,
        subId2,
        utmSource,
        utmMedium,
        utmCampaign,
      })
      .returning();
    await logAudit(
      `${req.partner!.fullName || "Hamkor"} (hamkor #${partnerId})`,
      null,
      'CREATE_PARTNER_STREAM',
      'AFFILIATE_STREAM',
      String(created.id),
      `Hamkor oqimi yaratildi: /oqim/${created.id} (hamkor #${partnerId}, mahsulot #${productId})`,
      req
    );
    invalidateLandingCache('partner stream created');

    const prod = prodRows[0];
    res.status(201).json({
      success: true,
      stream: {
        ...created,
        leadsCount: 0,
        approvedLeadsCount: 0,
        approvedEarnings: 0,
        holdEarnings: 0,
        productTitle: prod.title,
        productSlug: prod.slug,
        productMainImage: prod.mainImage,
        productDiscountPrice: prod.discountPrice,
        productCurrency: prod.currency,
        productStockQuantity: partnerVisibleStock(prod.stockManual),
      },
    });
  } catch (error: any) {
    console.error('Create partner stream error:', error);
    res.status(500).json({ error: error.message || 'Oqim yaratishda xatolik yuz berdi.' });
  }
});

// DELETE /api/partner/streams/:id (Strict partner isolation: only delete own stream)
router.delete('/streams/:id', requirePartnerAuth, async (req: PartnerAuthRequest, res) => {
  const streamId = parseInt(req.params.id, 10);
  if (isNaN(streamId)) return res.status(400).json({ error: 'Noto‘g‘ri oqim ID.' });

  try {
    const partnerId = req.partner!.id;
    const deleted = await db
      .delete(affiliateStreams)
      .where(and(eq(affiliateStreams.id, streamId), eq(affiliateStreams.affiliateId, partnerId)))
      .returning({ id: affiliateStreams.id });

    if (deleted.length === 0) {
      return res.status(404).json({ error: 'Oqim topilmadi yoki sizga tegishli emas.' });
    }
    invalidateLandingCache('partner stream deleted');

    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Oqimni o‘chirishda xatolik yuz berdi.' });
  }
});

// POST /api/partner/support-inquiry (Safe inquiry to platform manager — NO vendor PII exposed)
router.post('/support-inquiry', requirePartnerAuth, async (req: PartnerAuthRequest, res) => {
  try {
    const partner = req.partner!;
    const offerId = parseInt(String(req.body?.offerId || ''), 10);
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

    if (message.length < 5 || message.length > 500) {
      return res.status(400).json({ error: 'Xabaringiz 5 dan 500 tagacha belgidan iborat bo‘lishi kerak.' });
    }

    await logAudit(
      `Hamkor: ${partner.fullName} (@${partner.username})`,
      null,
      'PARTNER_OFFER_INQUIRY',
      'PRODUCT',
      isNaN(offerId) ? 'general' : String(offerId),
      `Hamkor murojaati (taklif #${isNaN(offerId) ? '-' : offerId}): ${message}`,
      req
    );

    res.status(201).json({
      success: true,
      message: 'So‘rovingiz platforma menejeriga yuborildi. Tez orada javob beriladi.',
    });
  } catch (error) {
    res.status(500).json({ error: 'Murojaat yuborishda xatolik yuz berdi.' });
  }
});

// GET /api/partner/leads (Strictly isolated to req.partner.id & sourceType === 'affiliate' with masked PII)
router.get('/leads', requirePartnerAuth, async (req: PartnerAuthRequest, res) => {
  try {
    const partnerId = req.partner!.id;
    const commissionStatusFilter =
      typeof req.query.commissionStatus === 'string' ? req.query.commissionStatus : 'all';

    const rows = await db
      .select({
        id: leads.id,
        leadUuid: leads.leadUuid,
        productTitleSnapshot: leads.productTitleSnapshot,
        productSubdomain: leads.productSubdomain,
        phoneNumber: leads.phoneNumber,
        region: leads.region,
        quantity: leads.quantity,
        totalAmount: leads.totalAmount,
        discountPriceSnapshot: leads.discountPriceSnapshot,
        status: leads.status,
        subId1: leads.subId1,
        subId2: leads.subId2,
        commissionStatus: leads.commissionStatus,
        commissionAmount: leads.commissionAmount,
        commissionModelSnapshot: leads.commissionModelSnapshot,
        commissionRateSnapshot: leads.commissionRateSnapshot,
        createdAt: leads.createdAt,
      })
      .from(leads)
      .where(and(eq(leads.affiliateId, partnerId), eq(leads.sourceType, 'affiliate')))
      .orderBy(desc(leads.createdAt));

    const filtered =
      commissionStatusFilter && commissionStatusFilter !== 'all'
        ? rows.filter(r => r.commissionStatus === commissionStatusFilter)
        : rows;

    // Strictly sanitize & mask PII and internal Meta/direct attribution fields
    const partnerLeads = filtered.map(r => ({
      id: r.id,
      leadUuid: r.leadUuid,
      productTitle: r.productTitleSnapshot,
      productSubdomain: r.productSubdomain,
      maskedPhone: maskPhoneForPartner(r.phoneNumber),
      region: r.region,
      quantity: Math.max(1, r.quantity || 1),
      totalAmount:
        r.totalAmount && r.totalAmount > 0
          ? r.totalAmount
          : r.discountPriceSnapshot * Math.max(1, r.quantity || 1),
      status: r.status,
      subId1: r.subId1,
      subId2: r.subId2,
      commissionStatus: r.commissionStatus,
      commissionAmount: r.commissionAmount,
      commissionModel: r.commissionModelSnapshot,
      commissionRate: r.commissionRateSnapshot,
      createdAt: r.createdAt,
    }));

    res.json({ leads: partnerLeads });
  } catch (error) {
    console.error('Partner leads error:', error);
    res.status(500).json({ error: 'Hamkor lidlarini yuklashda xatolik yuz berdi.' });
  }
});

// GET /api/partner/payouts (Partner's own payout history)
router.get('/payouts', requirePartnerAuth, async (req: PartnerAuthRequest, res) => {
  try {
    const partnerId = req.partner!.id;
    const rows = await db
      .select()
      .from(affiliatePayouts)
      .where(eq(affiliatePayouts.affiliateId, partnerId))
      .orderBy(desc(affiliatePayouts.createdAt));

    res.json({ payouts: rows });
  } catch (error) {
    console.error('Partner payouts error:', error);
    res.status(500).json({ error: 'To‘lovlar tarixini yuklashda xatolik yuz berdi.' });
  }
});

// POST /api/partner/payouts (Request a withdrawal within availableBalance)
router.post('/payouts', requirePartnerAuth, async (req: PartnerAuthRequest, res) => {
  try {
    const partner = req.partner!;
    const amount = Math.round(Number(req.body?.amount));
    const rawDetails =
      typeof req.body?.paymentDetails === 'string' && req.body.paymentDetails.trim()
        ? req.body.paymentDetails.trim()
        : partner.paymentDetails;

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Yechib olish summasi 0 dan katta bo‘lishi kerak.' });
    }

    if (!rawDetails || rawDetails.length < 4) {
      return res.status(400).json({ error: 'Iltimos, to‘lov rekvizitlarini (karta/hisob raqami) kiriting.' });
    }

    const [partnerLeads, partnerPayouts] = await Promise.all([
      db
        .select({
          commissionStatus: leads.commissionStatus,
          commissionAmount: leads.commissionAmount,
        })
        .from(leads)
        .where(and(eq(leads.affiliateId, partner.id), eq(leads.sourceType, 'affiliate'))),
      db.select().from(affiliatePayouts).where(eq(affiliatePayouts.affiliateId, partner.id)),
    ]);

    const balance = computePartnerBalanceSummary(partnerLeads, partnerPayouts);
    if (amount > balance.availableBalance) {
      return res.status(400).json({
        error: `Mavjud balans yetarli emas. Yechib olish mumkin: ${balance.availableBalance.toLocaleString('uz-UZ')} so'm.`,
      });
    }

    const inserted = await db
      .insert(affiliatePayouts)
      .values({
        payoutUuid: `pay-${crypto.randomUUID()}`,
        affiliateId: partner.id,
        amount,
        paymentDetails: rawDetails,
        status: 'PENDING',
      })
      .returning();

    res.status(201).json({
      success: true,
      payout: inserted[0],
      message: 'To‘lov so‘rovingiz muvaffaqiyatli yuborildi. Administrator tasdig‘idan so‘ng amalga oshiriladi.',
    });
  } catch (error: any) {
    console.error('Partner payout request error:', error);
    res.status(500).json({ error: error.message || 'To‘lov so‘rovini yuborishda xatolik.' });
  }
});

export default router;
