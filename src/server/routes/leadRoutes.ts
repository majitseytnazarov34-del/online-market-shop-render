import { notifyLeadMainChat } from '../leadTelegram.ts';
import crypto from 'crypto';
import { findAffiliateStreamByKey } from '../productLinks.ts';
import { Router, type Request } from 'express';
import { db } from '../../db/index.ts';
import { affiliates, affiliateStreams, leads, leadNotes, ownerStreams, products, trackingEvents } from '../../db/schema.ts';
import { eq, desc, and, gte } from 'drizzle-orm';
import { requireAuth, requirePermission, AuthRequest } from '../auth.ts';
import { logAudit } from '../audit.ts';
import { MetaMarketingService } from '../metaService.ts';
import { NotificationService } from '../telegramService.ts';
import { sendLeadToYuboraman } from '../yuboramanService.ts';
import { resolveDeliveryChannel } from '../../lib/deliveryChannel.ts';
import { runSiteLeadIntegrations } from '../integrationService.ts';
import { getSiteSettings } from '../siteSettings.ts';
import { isCatalogInStock, resolveCatalogDelivery } from '../../lib/catalogDelivery.ts';
import { normalizeProductType } from '../../lib/productType.ts';
import { leadBucketOf, normalizeLeadBucket } from '../../lib/leadBuckets.ts';
import { consumeOtpToken, requestOtp, verifyOtp } from '../otpService.ts';
import { uz as uzTexts } from '../../i18n/translations/uz.ts';
import { normalizeProductVariants, normalizeSizeOptions, resolveCatalogUnitPrice } from '../../lib/productCatalog.ts';
import {
  checkCustomerPhone,
  fillOperatorCodes,
  isTooFastFormSubmit,
  ORDER_LIMIT_MAX,
  ORDER_LIMIT_WINDOW_MS,
  isOtpCodeFormat,
  normalizeOtpChannel,
  normalizeUzbekPhone,
  productRequiresOtp,
} from '../../lib/phoneSecurity.ts';
import { resolveAutoRedirectSeconds, resolveOwnerRedirectUrl, normalizeRedirectTarget,
  isMeaninglessCustomerName,
  normalizeOptionalOrderRegion,
  resolveRegionFieldVisibility,
  parseProductSizes,
  sanitizeHttpUrl,
  normalizeOrderQuantity,
} from '../../lib/leadValidation.ts';
import {
  buildLeadsCsv,
  filterLeadsForExport,
  normalizeQualityFilter,
  normalizeSourceFilter,
  leadMatchesSourceFilter,
  leadPrimarySource,
  computeLeadPrimarySource,
  countLeadsBySource,
} from '../../lib/leadExport.ts';
import {
  buildCpaRedirectUrl,
  dispatchLeadToCpaNetwork,
  generateClickId,
  loadExternalCpaForProduct,
  stripCpaLeadFields,
  canManageCpaNetworks,
} from '../cpaNetworkService.ts';
import {
  computeInitialAffiliateCommission,
  evaluateCommissionForStatusChange,
  TrafficSourceType,
} from '../../lib/affiliateCommission.ts';
import { leadMatchesStatusFilter } from '../../lib/leadStatusFilter.ts';

const router = Router();

// In-memory rate limiting map for lead submissions by IP (window + cooldown burst guard)
const submissionRateMap = new Map<string, { count: number; windowStart: number; lastSubmittedAt: number }>();

function checkSubmissionRateLimit(ip: string): { allowed: boolean; reason?: 'cooldown' | 'window' } {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000; // 5 minutes
  const cooldownMs = 15 * 1000; // 15 seconds minimum between distinct orders from same IP
  const entry = submissionRateMap.get(ip);

  if (!entry) {
    submissionRateMap.set(ip, { count: 1, windowStart: now, lastSubmittedAt: now });
    return { allowed: true };
  }

  if (now - entry.windowStart > windowMs) {
    submissionRateMap.set(ip, { count: 1, windowStart: now, lastSubmittedAt: now });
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

// POST /api/leads/submit (PUBLIC order form)
/** Absolute promo URL on the domain the order came from (no hardcoded domains). */
function buildProductUrlFromRequest(req: Request, slug: string): string | null {
  const host = (req.get('host') || '').trim();
  if (!host || !/^[a-z0-9.\-:\[\]]+$/i.test(host)) return null;
  const proto = req.protocol === 'http' ? 'http' : 'https';
  return `${proto}://${host}/promo/${encodeURIComponent(slug)}`;
}

// Uzbek server messages are the same texts as the buyer dictionary (Karakalpak pages translate them)
export const PHONE_OPERATOR_ERROR = fillOperatorCodes(uzTexts.public.errPhoneOperator);
export const PHONE_PATTERN_ERROR = uzTexts.public.errPhonePattern;
export const TOO_FAST_ERROR = uzTexts.public.errTooFast;
export const ORDER_LIMIT_ERROR = uzTexts.public.errTooManyOrders;

// New orders per phone number and per IP within ORDER_LIMIT_WINDOW_MS (duplicates are not counted)
const orderHistoryByPhone = new Map<string, number[]>();
const orderHistoryByIp = new Map<string, number[]>();

function recentOrders(map: Map<string, number[]>, key: string, now: number): number[] {
  const list = (map.get(key) || []).filter(t => now - t < ORDER_LIMIT_WINDOW_MS);
  if (list.length) map.set(key, list);
  else map.delete(key);
  return list;
}

export function isOrderLimitReached(phone: string, ip: string, now = Date.now()): boolean {
  return (
    recentOrders(orderHistoryByPhone, phone, now).length >= ORDER_LIMIT_MAX ||
    recentOrders(orderHistoryByIp, ip, now).length >= ORDER_LIMIT_MAX
  );
}

export function recordOrderForLimit(phone: string, ip: string, now = Date.now()): void {
  orderHistoryByPhone.set(phone, [...recentOrders(orderHistoryByPhone, phone, now), now]);
  orderHistoryByIp.set(ip, [...recentOrders(orderHistoryByIp, ip, now), now]);
}

export function resetOrderLimitsForTests(): void {
  orderHistoryByPhone.clear();
  orderHistoryByIp.clear();
}
export const PHONE_FORMAT_ERROR = 'Telefon raqami +998 va 9 ta raqamdan iborat bo‘lishi kerak. Masalan: +998 90 123 45 67';
export const OTP_REQUIRED_ERROR = 'Buyurtmani yuborish uchun telefon raqamingizni tasdiqlash kodi bilan tasdiqlang.';

function phoneErrorFor(raw: string): { error: string; code: string } | null {
  const reason = checkCustomerPhone(raw);
  if (reason === 'format') return { error: PHONE_FORMAT_ERROR, code: 'PHONE_FORMAT' };
  if (reason === 'operator') return { error: PHONE_OPERATOR_ERROR, code: 'PHONE_OPERATOR' };
  if (reason === 'pattern') return { error: PHONE_PATTERN_ERROR, code: 'PHONE_PATTERN' };
  return null;
}

function clientIpOf(req: Request): string {
  return (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || '127.0.0.1';
}

async function findOrderProduct(productId: unknown, productSubdomain: unknown) {
  if (productId !== undefined && productId !== null && productId !== '' && Number.isFinite(Number(productId))) {
    const p = await db.select().from(products).where(eq(products.id, Number(productId))).limit(1);
    if (p.length > 0) return p[0];
  } else if (typeof productSubdomain === 'string' && productSubdomain) {
    const p = await db.select().from(products).where(eq(products.slug, productSubdomain)).limit(1);
    if (p.length > 0) return p[0];
  }
  return null;
}

// POST /api/leads/otp/request (PUBLIC) — send a 4-digit order confirmation code (OTP products only)
/** Origin of the page that sent the order (Origin header, else the request host). */
function requestSiteOrigin(req: Request): string {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (/^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(origin)) return origin;
  const host = req.get('host') || '';
  return host ? `${req.protocol}://${host}` : '';
}

router.post('/otp/request', async (req, res) => {
  try {
    if (req.body?.website_url || req.body?.fax_number) {
      return res.json({ success: true, required: true, channel: 'sms', expiresIn: 300, resendIn: 60, testMode: false });
    }
    const phoneError = phoneErrorFor(String(req.body?.phoneNumber || ''));
    if (phoneError) return res.status(400).json(phoneError);
    const phone = normalizeUzbekPhone(String(req.body.phoneNumber))!;

    const productRow = await findOrderProduct(req.body?.productId, req.body?.productSubdomain);
    if (!productRow) return res.status(400).json({ error: 'Mahsulot topilmadi.', code: 'PRODUCT_NOT_FOUND' });
    if (!productRequiresOtp(productRow)) return res.json({ success: true, required: false });

    const result = await requestOtp({
      productId: productRow.id,
      phone,
      ip: clientIpOf(req),
      channel: normalizeOtpChannel(productRow.otpChannel),
    });
    if (!result.ok) {
      return res.status(429).json({ error: 'Juda ko‘p urinish. Iltimos, biroz kutib qayta urinib ko‘ring.', code: result.code, retryAfter: result.retryAfter });
    }
    const { ok: _ok, ...payload } = result;
    return res.json({ success: true, required: true, ...payload });
  } catch (error) {
    console.error('OTP request error:', error);
    return res.status(500).json({ error: 'Serverda xatolik yuz berdi.' });
  }
});

// POST /api/leads/otp/verify (PUBLIC) — check the code, return a single-use order token
router.post('/otp/verify', async (req, res) => {
  try {
    const phone = normalizeUzbekPhone(String(req.body?.phoneNumber || ''));
    if (!phone) return res.status(400).json({ error: PHONE_FORMAT_ERROR, code: 'PHONE_FORMAT' });
    if (!isOtpCodeFormat(req.body?.code)) {
      return res.status(400).json({ error: 'Kod noto‘g‘ri.', code: 'OTP_INVALID' });
    }
    const productRow = await findOrderProduct(req.body?.productId, req.body?.productSubdomain);
    if (!productRow) return res.status(400).json({ error: 'Mahsulot topilmadi.', code: 'PRODUCT_NOT_FOUND' });

    const result = verifyOtp({ productId: productRow.id, phone, code: req.body.code });
    if (!result.ok) {
      const message =
        result.code === 'OTP_EXPIRED'
          ? 'Kod muddati tugagan. Yangi kod so‘rang.'
          : result.code === 'OTP_TOO_MANY_ATTEMPTS'
          ? 'Urinishlar soni tugadi. Yangi kod so‘rang.'
          : 'Kod noto‘g‘ri.';
      return res.status(400).json({ error: message, code: result.code, attemptsLeft: result.attemptsLeft });
    }
    return res.json({ success: true, otpToken: result.token });
  } catch (error) {
    console.error('OTP verify error:', error);
    return res.status(500).json({ error: 'Serverda xatolik yuz berdi.' });
  }
});

router.post('/submit', async (req, res) => {
  try {
    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0] || req.socket.remoteAddress || '127.0.0.1';
    const userAgent = req.headers['user-agent'] || '';

    // 1. Honeypot check for bots
    if (req.body.website_url || req.body.fax_number) {
      // Silently return success to fool spam bots
      return res.json({ success: true, message: 'Buyurtmangiz qabul qilindi!' });
    }

    // 1b. Bot speed check: form submitted less than 2 seconds after it was opened
    if (isTooFastFormSubmit(req.body.formFillMs)) {
      return res.status(400).json({ error: TOO_FAST_ERROR, code: 'TOO_FAST' });
    }

    // 2. IP rate limiting
    const rateCheck = checkSubmissionRateLimit(clientIp);
    if (!rateCheck.allowed) {
      return res.status(429).json({
        error:
          rateCheck.reason === 'cooldown'
            ? 'Biroz kuting! Qayta buyurtma yuborish uchun kamida 15 soniya tanaffus kerak.'
            : 'Juda ko‘p buyurtma yuborildi. Iltimos, bir oz kutib qayta urinib ko‘ring.',
      });
    }

    const {
      customerName,
      phoneNumber,
      productId,
      productSubdomain,
      selectedSize,
      selectedVariant,
      leadSource,
      quantity,
      region,
      utmSource,
      utmMedium,
      utmCampaign,
      utmContent,
      utmTerm,
      metaCampaignId,
      metaAdsetId,
      metaAdId,
      fbclid,
      fbp,
      fbc,
      landingPage,
      referrer,
      ref,
      aff,
      stream,
      sub1,
      sub2,
    } = req.body;

    // 3. Validation
    const trimmedName = typeof customerName === 'string' ? customerName.trim() : '';
    const letterCount = (trimmedName.match(/\p{L}/gu) || []).length;
    if (trimmedName.length < 2 || letterCount < 2) {
      return res.status(400).json({ error: 'Iltimos, ismingizni to‘liq kiriting (kamida 2 ta harf).' });
    }

    // Lenient on purpose: extra words / digits next to the name are fine; only empty-like or pure gibberish is refused
    if (isMeaninglessCustomerName(trimmedName)) {
      return res.status(400).json({
        error: 'Iltimos, haqiqiy ismingizni kiriting (tasodifiy harflar yoki test so‘zlari qabul qilinmaydi).',
      });
    }

    const cleanPhone = (phoneNumber || '').replace(/[\s\-\(\)]/g, '');
    // Uzbekistan phone regex (+998 followed by 9 digits, or 998 followed by 9 digits, or 9 digits)
    const uzPhoneRegex = /^(\+?998)?[0-9]{9}$/;
    if (!uzPhoneRegex.test(cleanPhone)) {
      return res.status(400).json({ error: 'Telefon raqami +998 va 9 ta raqamdan iborat bo‘lishi kerak. Masalan: +998 90 123 45 67' });
    }

    // Mobile operator code + repeated/sequential digits (all products)
    const phoneSpamError = phoneErrorFor(cleanPhone);
    if (phoneSpamError) {
      return res.status(400).json(phoneSpamError);
    }

    const normalizedPhone = cleanPhone.startsWith('+')
      ? cleanPhone
      : cleanPhone.startsWith('998')
      ? `+${cleanPhone}`
      : `+998${cleanPhone}`;

    // 4. Retrieve Product Snapshot
    let productRow = null;
    if (productId) {
      const p = await db.select().from(products).where(eq(products.id, Number(productId))).limit(1);
      if (p.length > 0) productRow = p[0];
    } else if (productSubdomain) {
      const p = await db.select().from(products).where(eq(products.slug, productSubdomain)).limit(1);
      if (p.length > 0) productRow = p[0];
    }

    if (!productRow) {
      return res.status(400).json({ error: 'Mahsulot topilmadi.' });
    }

    let phoneVerified = false;
    // 4b. Optional 18+ / phone confirmation (only products with requirePhoneOtp + a delivery channel)
    if (productRequiresOtp(productRow)) {
      const tokenOk = consumeOtpToken({ productId: productRow.id, phone: normalizedPhone, token: req.body.otpToken });
      if (!tokenOk) {
        return res.status(400).json({ error: OTP_REQUIRED_ERROR, code: 'OTP_REQUIRED' });
      }
      phoneVerified = true;
    }

    // Catalog product (/k/<number>): source = catalog, no partner / stream, never sent to an external
    // CPA network (100k.uz, Sotuvchi …) or to the Yuboraman / Targenix / site webhooks
    const isCatalogProductOrder = normalizeProductType(productRow.productType) === 'catalog';

    // 4c. External CPA network product (admin-only module): never attributed to our own partners
    const externalCpa = isCatalogProductOrder
      ? null
      : await loadExternalCpaForProduct(productRow.id).catch(err => {
          console.error('[CPA] external product lookup failed:', err);
          return null;
        });

    // 5. Duplicate Submission Prevention (5 min window for same phone + same product)
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
    const existingRecentLead = await db.select().from(leads).where(
      and(
        eq(leads.phoneNumber, normalizedPhone),
        eq(leads.productId, productRow.id),
        gte(leads.createdAt, fiveMinutesAgo)
      )
    ).limit(1);

    if (existingRecentLead.length > 0) {
      const dupLead = existingRecentLead[0];
      let dupOwnerStreamCta: { socialNetworkName: string; socialUrl: string; ctaButtonText: string; autoRedirectSeconds: number | null; redirectTarget: 'social' | 'site' } | null = null;
      let dupStreamChannel: string | null = null;
      if (dupLead.sourceType !== 'affiliate' && dupLead.ownerStreamId) {
        const ownRows = await db
          .select()
          .from(ownerStreams)
          .where(eq(ownerStreams.id, dupLead.ownerStreamId))
          .limit(1);
        if (ownRows.length > 0) {
          dupStreamChannel = ownRows[0].deliveryChannel;
          const safeUrl = resolveOwnerRedirectUrl(ownRows[0].socialUrl, requestSiteOrigin(req));
          if (safeUrl) {
            dupOwnerStreamCta = {
              socialNetworkName: ownRows[0].socialNetworkName,
              socialUrl: safeUrl,
              ctaButtonText: ownRows[0].ctaButtonText,
              autoRedirectSeconds: resolveAutoRedirectSeconds(ownRows[0]),
              redirectTarget: normalizeRedirectTarget(ownRows[0].redirectTarget),
            };
          }
        }
      }
      return res.json({
        success: true,
        isDuplicate: true,
        leadUuid: dupLead.leadUuid,
        quantity: dupLead.quantity,
        totalAmount: dupLead.totalAmount || dupLead.discountPriceSnapshot,
        selectedSize: dupLead.selectedSize,
        region: dupLead.region,
        sourceType: dupLead.sourceType === 'affiliate' ? 'affiliate' : 'direct',
        ownerStreamCta: dupOwnerStreamCta,
        cpaRedirectUrl:
          externalCpa &&
          externalCpa.network.isEnabled &&
          externalCpa.link.isActive &&
          externalCpa.network.mode === 'redirect' &&
          dupLead.clickId &&
          resolveDeliveryChannel(externalCpa.link.deliveryChannel, dupStreamChannel) === 'site'
            ? buildCpaRedirectUrl(
                externalCpa.link.streamUrl || externalCpa.network.redirectUrlTemplate,
                {
                  clickId: dupLead.clickId,
                  offerId: externalCpa.link.offerId,
                  utmSource: dupLead.utmSource,
                  utmMedium: dupLead.utmMedium,
                  utmCampaign: dupLead.utmCampaign,
                },
                externalCpa.network.clickIdParam
              )
            : null,
        message: 'Buyurtmangiz allaqachon qabul qilingan! Operatorimiz tez orada siz bilan bog‘lanadi.',
      });
    }

    // 5b. Resolve Affiliate & Stream Attribution (?ref=KOD or ?aff=ID or ?stream=CODE)
    let resolvedRef = typeof ref === 'string' ? ref.trim() : '';
    let resolvedAffId = aff !== undefined && aff !== null ? String(aff).trim() : '';
    let resolvedStreamCode = typeof stream === 'string' ? stream.trim() : '';
    let resolvedSub1 = typeof sub1 === 'string' && sub1.trim() ? sub1.trim().slice(0, 64) : null;
    let resolvedSub2 = typeof sub2 === 'string' && sub2.trim() ? sub2.trim().slice(0, 64) : null;

    let urlUtmSource: string | null = null;
    let urlUtmMedium: string | null = null;
    let urlUtmCampaign: string | null = null;
    let urlUtmContent: string | null = null;
    let urlUtmTerm: string | null = null;
    let urlMetaCampaignId: string | null = null;
    let urlMetaAdsetId: string | null = null;
    let urlMetaAdId: string | null = null;
    let urlFbclid: string | null = null;

    if (typeof landingPage === 'string' && landingPage.includes('?')) {
      try {
        const parsedLandingUrl = new URL(landingPage, 'https://onlinemarket.uz');
        if (!resolvedRef) resolvedRef = (parsedLandingUrl.searchParams.get('ref') || '').trim();
        if (!resolvedAffId) resolvedAffId = (parsedLandingUrl.searchParams.get('aff') || '').trim();
        if (!resolvedStreamCode) resolvedStreamCode = (parsedLandingUrl.searchParams.get('stream') || '').trim();
        if (!resolvedStreamCode) {
          // /oqim/<id> landing without ?stream=
          const oqim = /^\/oqim\/([A-Za-z0-9_-]{1,32})\/?$/.exec(parsedLandingUrl.pathname);
          if (oqim) resolvedStreamCode = oqim[1];
        }
        if (!resolvedSub1) {
          const s1 = (parsedLandingUrl.searchParams.get('sub1') || '').trim();
          if (s1) resolvedSub1 = s1.slice(0, 64);
        }
        if (!resolvedSub2) {
          const s2 = (parsedLandingUrl.searchParams.get('sub2') || '').trim();
          if (s2) resolvedSub2 = s2.slice(0, 64);
        }
        urlUtmSource = (parsedLandingUrl.searchParams.get('utm_source') || '').trim() || null;
        urlUtmMedium = (parsedLandingUrl.searchParams.get('utm_medium') || '').trim() || null;
        urlUtmCampaign = (parsedLandingUrl.searchParams.get('utm_campaign') || '').trim() || null;
        urlUtmContent = (parsedLandingUrl.searchParams.get('utm_content') || '').trim() || null;
        urlUtmTerm = (parsedLandingUrl.searchParams.get('utm_term') || '').trim() || null;
        urlMetaCampaignId = (parsedLandingUrl.searchParams.get('campaign_id') || '').trim() || null;
        urlMetaAdsetId = (parsedLandingUrl.searchParams.get('adset_id') || '').trim() || null;
        urlMetaAdId = (parsedLandingUrl.searchParams.get('ad_id') || '').trim() || null;
        urlFbclid = (parsedLandingUrl.searchParams.get('fbclid') || '').trim() || null;
      } catch {
        // Ignore malformed landingPage URL
      }
    }

    let matchedStream: typeof affiliateStreams.$inferSelect | null = null;
    if (resolvedStreamCode) {
      // Stream code or /oqim/<id>. The stream decides partner_id and product_id: a stream of another
      // product never gets attribution / commission for this order.
      const found = await findAffiliateStreamByKey(resolvedStreamCode);
      if (found && found.productId === productRow.id) {
        matchedStream = found;
      }
    }

    let matchedAffiliate: typeof affiliates.$inferSelect | null = null;
    if (resolvedRef) {
      const normalizedRef = resolvedRef.toUpperCase();
      const affRows = await db
        .select()
        .from(affiliates)
        .where(and(eq(affiliates.referralCode, normalizedRef), eq(affiliates.status, 'ACTIVE')))
        .limit(1);
      if (affRows.length > 0) matchedAffiliate = affRows[0];
    } else if (resolvedAffId) {
      const numericAffId = parseInt(resolvedAffId, 10);
      if (!isNaN(numericAffId) && numericAffId > 0) {
        const affRows = await db
          .select()
          .from(affiliates)
          .where(and(eq(affiliates.id, numericAffId), eq(affiliates.status, 'ACTIVE')))
          .limit(1);
        if (affRows.length > 0) matchedAffiliate = affRows[0];
      }
    } else if (matchedStream) {
      const affRows = await db
        .select()
        .from(affiliates)
        .where(and(eq(affiliates.id, matchedStream.affiliateId), eq(affiliates.status, 'ACTIVE')))
        .limit(1);
      if (affRows.length > 0) matchedAffiliate = affRows[0];
    }

    if (matchedStream && matchedAffiliate && matchedStream.affiliateId === matchedAffiliate.id) {
      if (!resolvedSub1 && matchedStream.subId1) resolvedSub1 = matchedStream.subId1;
      if (!resolvedSub2 && matchedStream.subId2) resolvedSub2 = matchedStream.subId2;
    } else {
      matchedStream = null;
    }

    // External CPA network products earn no commission for our own partners (admin-only offers)
    if (externalCpa || isCatalogProductOrder) {
      matchedAffiliate = null;
      matchedStream = null;
    }

    let matchedOwnerStream: typeof ownerStreams.$inferSelect | null = null;
    if (!isCatalogProductOrder && !matchedAffiliate && !matchedStream && resolvedStreamCode) {
      const ownerRows = await db
        .select()
        .from(ownerStreams)
        .where(eq(ownerStreams.streamCode, resolvedStreamCode))
        .limit(1);
      if (ownerRows.length > 0) {
        matchedOwnerStream = ownerRows[0];
      }
    }

    // Catalog product marked "Mahsulot tugagan": ordering is blocked (the page hides the order button too)
    if (normalizeProductType(productRow.productType) === 'catalog' && !isCatalogInStock(productRow)) {
      return res.status(400).json({ error: 'Afsuski, bu mahsulot hozircha tugagan.', code: 'OUT_OF_STOCK' });
    }

    // 5c. Validate & compute size, quantity, totalAmount, and region
    const allowedSizes = productRow.allowSizeSelection ? parseProductSizes(productRow.sizes) : [];
    const sizeOptions = normalizeSizeOptions(productRow.sizeOptions, allowedSizes, productRow.unavailableSizes);
    let finalSelectedSize: string | null = null;
    if (productRow.allowSizeSelection && allowedSizes.length > 0) {
      const incomingSize = typeof selectedSize === 'string' ? selectedSize.trim() : '';
      if (productRow.sizeRequired && !incomingSize) {
        return res.status(400).json({ error: 'Iltimos, mahsulot o‘lchamini tanlang.' });
      }
      if (incomingSize) {
        const matchedSize = allowedSizes.find(s => s.toLowerCase() === incomingSize.toLowerCase());
        if (!matchedSize) {
          return res.status(400).json({ error: 'Tanlangan o‘lcham mavjud emas.' });
        }
        finalSelectedSize = matchedSize;
        if (sizeOptions.find(o => o.label === matchedSize)?.available === false) {
          return res.status(400).json({ error: 'Tanlangan o‘lcham tugagan. Iltimos, boshqa o‘lchamni tanlang.', code: 'OUT_OF_STOCK' });
        }
      }
    }

    const maxAllowedQty = Math.max(1, Math.min(99, productRow.maxQuantity || 10));
    // The landing shows the "SONI" selector for products with quantity selection and for CPA partner traffic
    // (a site-owner stream follows the product setting, like the CPA landing). Whatever the buyer picked is
    // sent as `quantity` (1 when the selector is hidden), so it is always honoured here, clamped to 1..max.
    const finalQuantity = normalizeOrderQuantity(quantity, maxAllowedQty);

    // Variants ("Turlar"): each may have its own price and may be sold out. The landing pages that do not
    // show variants send nothing here and keep the product's base price, exactly as before.
    const productVariants = normalizeProductVariants(productRow.variantsJson, {
      originalPrice: productRow.originalPrice,
      discountPrice: productRow.discountPrice,
    });
    const incomingVariant = typeof selectedVariant === 'string' ? selectedVariant.trim() : '';
    let matchedVariant: (typeof productVariants)[number] | null = null;
    if (incomingVariant) {
      matchedVariant = productVariants.find(v => v.label.toLowerCase() === incomingVariant.toLowerCase()) ?? null;
      if (!matchedVariant) {
        return res.status(400).json({ error: 'Tanlangan tur mavjud emas. Sahifani yangilab qayta tanlang.' });
      }
      if (!matchedVariant.available) {
        return res.status(400).json({ error: 'Tanlangan tur tugagan. Iltimos, boshqasini tanlang.', code: 'OUT_OF_STOCK' });
      }
    }
    // Per-size prices apply on the catalog product page only (the ad landings keep their single price)
    const fromCatalogPage = leadSource === 'organic_catalog';
    const matchedSizeOption =
      fromCatalogPage && finalSelectedSize ? sizeOptions.find(o => o.label === finalSelectedSize) ?? null : null;
    const resolvedPrice = resolveCatalogUnitPrice(
      { originalPrice: Number(productRow.originalPrice), discountPrice: Number(productRow.discountPrice) },
      matchedVariant,
      matchedSizeOption
    );
    // No variant / size price chosen: exactly the product's own prices, as before
    const usesOptionPrice = Boolean(matchedVariant || (matchedSizeOption && matchedSizeOption.price > 0));
    const unitPrice = usesOptionPrice ? resolvedPrice.price : Number(productRow.discountPrice);
    const unitOriginalPrice = usesOptionPrice ? resolvedPrice.oldPrice : Number(productRow.originalPrice);

    const totalAmount = unitPrice * finalQuantity;
    // Region select may be hidden for this product (or globally): then never store a region
    const regionFieldVisible = resolveRegionFieldVisibility(
      productRow.regionFieldMode,
      (await getSiteSettings()).orderFormRegionEnabled
    );
    const finalRegion = regionFieldVisible ? normalizeOptionalOrderRegion(region) : null;

    const cleanOpt = (val: unknown): string | null =>
      typeof val === 'string' && val.trim() ? val.trim() : null;

    const effectiveUtmSource =
      cleanOpt(utmSource) || urlUtmSource || matchedStream?.utmSource || matchedOwnerStream?.utmSource || null;
    const effectiveUtmMedium =
      cleanOpt(utmMedium) || urlUtmMedium || matchedStream?.utmMedium || matchedOwnerStream?.utmMedium || null;
    const effectiveUtmCampaign =
      cleanOpt(utmCampaign) || urlUtmCampaign || matchedStream?.utmCampaign || matchedOwnerStream?.utmCampaign || null;
    const effectiveUtmContent = cleanOpt(utmContent) || urlUtmContent || null;
    const effectiveUtmTerm = cleanOpt(utmTerm) || urlUtmTerm || null;
    const effectiveMetaCampaignId = cleanOpt(metaCampaignId) || urlMetaCampaignId || null;
    const effectiveMetaAdsetId = cleanOpt(metaAdsetId) || urlMetaAdsetId || null;
    const effectiveMetaAdId = cleanOpt(metaAdId) || urlMetaAdId || null;
    const effectiveFbclid = cleanOpt(fbclid) || urlFbclid || null;
    const effectiveStreamCode = matchedStream
      ? matchedStream.streamCode
      : matchedOwnerStream
      ? matchedOwnerStream.streamCode
      : null;
    const effectiveStreamName = matchedStream
      ? matchedStream.name
      : matchedOwnerStream
      ? matchedOwnerStream.name
      : null;
    const effectiveLandingPage =
      cleanOpt(landingPage) || buildProductUrlFromRequest(req, productRow.slug) || `/promo/${productRow.slug}`;

    const cookieFbp = typeof req.cookies?._fbp === 'string' ? req.cookies._fbp : undefined;
    const cookieFbc = typeof req.cookies?._fbc === 'string' ? req.cookies._fbc : undefined;
    const resolvedFbp = cleanOpt(fbp) || cookieFbp || undefined;
    const resolvedFbc =
      cleanOpt(fbc) ||
      cookieFbc ||
      (effectiveFbclid ? `fb.1.${Date.now()}.${effectiveFbclid}` : undefined);

    const sourceType: TrafficSourceType = matchedAffiliate ? 'affiliate' : 'direct';
    // Organic catalog order: placed on /shop/product/:slug without any partner / stream / ad attribution
    const isOrganicCatalog =
      isCatalogProductOrder ||
      (leadSource === 'organic_catalog' && !matchedAffiliate && !matchedStream && !matchedOwnerStream);
    const finalLeadSource = isOrganicCatalog ? 'organic_catalog' : '';
    // Catalog delivery fee: the product's own fee, else Admin → Sozlamalar default (0 = "Bepul")
    const deliveryFee = isOrganicCatalog ? resolveCatalogDelivery(productRow, await getSiteSettings()).fee : 0;
    const initialCommission = computeInitialAffiliateCommission({
      sourceType,
      product: productRow,
      affiliate: matchedAffiliate,
      totalAmount,
      customerName: trimmedName,
      phoneNumber: normalizedPhone,
    });

    // 5c. Per phone / per IP order limit (more than ORDER_LIMIT_MAX new orders in 15 minutes)
    if (isOrderLimitReached(normalizedPhone, clientIp)) {
      return res.status(429).json({ error: ORDER_LIMIT_ERROR, code: 'ORDER_LIMIT' });
    }

    // 6. Save Lead to PostgreSQL (every order gets a unique click_id for S2S postbacks)
    const leadUuid = `lead-${crypto.randomUUID()}`;
    const clickId = generateClickId();
    const newLead = await db.insert(leads).values({
      leadUuid,
      customerName: trimmedName,
      phoneNumber: normalizedPhone,
      productId: productRow.id,
      productTitleSnapshot: productRow.title,
      productSubdomain: productRow.slug,
      originalPriceSnapshot: unitOriginalPrice,
      discountPriceSnapshot: unitPrice,
      selectedSize: finalSelectedSize,
      selectedVariant: matchedVariant ? matchedVariant.label : null,
      leadSource: finalLeadSource,
      deliveryFee,
      quantity: finalQuantity,
      totalAmount,
      region: finalRegion,
      phoneVerified,
      status: 'Yangi',
      utmSource: effectiveUtmSource,
      utmMedium: effectiveUtmMedium,
      utmCampaign: effectiveUtmCampaign,
      utmContent: effectiveUtmContent,
      utmTerm: effectiveUtmTerm,
      metaCampaignId: effectiveMetaCampaignId,
      metaAdsetId: effectiveMetaAdsetId,
      metaAdId: effectiveMetaAdId,
      fbclid: effectiveFbclid,
      fbp: resolvedFbp ? resolvedFbp.slice(0, 200) : null,
      fbc: resolvedFbc ? resolvedFbc.slice(0, 500) : null,
      landingPage: effectiveLandingPage,
      referrer: cleanOpt(referrer),
      ipAddress: clientIp,
      userAgent: userAgent.slice(0, 500),
      notes: null,
      sourceType,
      affiliateId: matchedAffiliate ? matchedAffiliate.id : null,
      affiliateCode: matchedAffiliate ? matchedAffiliate.referralCode : null,
      streamId: matchedStream ? matchedStream.id : null,
      ownerStreamId: matchedOwnerStream ? matchedOwnerStream.id : null,
      // One primary source (the DB trigger computes the same value)
      primarySource: computeLeadPrimarySource({
        leadSource: finalLeadSource,
        sourceType,
        affiliateId: matchedAffiliate ? matchedAffiliate.id : null,
        ownerStreamId: matchedOwnerStream ? matchedOwnerStream.id : null,
      }),
      streamCode: effectiveStreamCode,
      subId1: matchedAffiliate ? resolvedSub1 : null,
      subId2: matchedAffiliate ? resolvedSub2 : null,
      commissionStatus: initialCommission.commissionStatus,
      commissionAmount: initialCommission.commissionAmount,
      commissionModelSnapshot: initialCommission.commissionModelSnapshot,
      commissionRateSnapshot: initialCommission.commissionRateSnapshot,
      commissionTargetStatusSnapshot: initialCommission.commissionTargetStatusSnapshot,
      clickId,
      cpaNetworkId: externalCpa ? externalCpa.network.id : null,
      cpaStatus: externalCpa ? 'pending' : 'none',
      cpaExpectedPayout: externalCpa ? externalCpa.link.expectedPayout : 0,
    }).returning();
    recordOrderForLimit(normalizedPhone, clientIp);

    // 7. Track Event for Meta Conversions API with deduplication eventId
    const eventId = `lead_evt_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    await db.insert(trackingEvents).values({
      eventId,
      eventName: 'Lead',
      productSubdomain: productRow.slug,
      productId: productRow.id,
      source: 'CAPI',
      fbclid: effectiveFbclid,
      utmCampaign: effectiveUtmCampaign,
    });

    // Asynchronously dispatch to Meta Conversions API (non-blocking)
    MetaMarketingService.sendConversionsApiEvent({
      eventName: 'Lead',
      eventId,
      eventSourceUrl: effectiveLandingPage,
      userData: {
        clientIpAddress: clientIp,
        clientUserAgent: userAgent,
        phone: normalizedPhone,
        fbc: resolvedFbc,
        fbp: resolvedFbp,
      },
      customData: {
        currency: 'UZS',
        value: totalAmount,
        contentName: productRow.title,
        contentId: String(productRow.id),
        numItems: finalQuantity,
        utmSource: effectiveUtmSource || undefined,
        utmMedium: effectiveUtmMedium || undefined,
        utmCampaign: effectiveUtmCampaign || undefined,
        streamCode: effectiveStreamCode || undefined,
        sourceType,
      },
    }).catch(err => console.error('Background CAPI error:', err));

    // Telegram order alert (non-blocking): ONE unified message per lead and chat — the Telegram copies of a
    // CPA binding / integration that point at the same chat are skipped as duplicates (leadTelegram.ts)
    if (newLead[0]) void notifyLeadMainChat(newLead[0].id, { productUrl: buildProductUrlFromRequest(req, productRow.slug) });
    else NotificationService.notifyNewLead({
      leadUuid,
      customerName: trimmedName,
      phoneNumber: normalizedPhone,
      productTitle: productRow.title,
      discountPrice: unitPrice,
      quantity: finalQuantity,
      totalAmount,
      selectedSize: finalSelectedSize,
      selectedVariant: matchedVariant ? matchedVariant.label : null,
      leadSource: finalLeadSource,
      deliveryFee,
      region: finalRegion,
      phoneVerified,
      currency: productRow.currency,
      subdomain: productRow.slug,
      productUrl: buildProductUrlFromRequest(req, productRow.slug),
      sourceType,
      affiliateCode: matchedAffiliate ? matchedAffiliate.referralCode : null,
      affiliateName: matchedAffiliate ? matchedAffiliate.fullName : null,
      streamCode: effectiveStreamCode,
      streamName: effectiveStreamName,
      subId1: matchedAffiliate ? resolvedSub1 : null,
      subId2: matchedAffiliate ? resolvedSub2 : null,
      utmSource: effectiveUtmSource || undefined,
      utmMedium: effectiveUtmMedium || undefined,
      utmCampaign: effectiveUtmCampaign || undefined,
      utmContent: effectiveUtmContent || undefined,
      utmTerm: effectiveUtmTerm || undefined,
      fbclid: effectiveFbclid || undefined,
      referrer: cleanOpt(referrer) || undefined,
    }).catch(err => console.error('Background notification error:', err));

    // Delivery channel of an active "Tashqi CPA" product (stream override first): exactly ONE of
    // site CPA call / Yuboraman.uz / Targenix is used, inside dispatchLeadToCpaNetwork. Products
    // without an active binding keep the original behaviour (every order → Yuboraman.uz webhook).
    const cpaChannel = externalCpa ? resolveDeliveryChannel(externalCpa.link.deliveryChannel, matchedOwnerStream?.deliveryChannel) : null;
    const channelGoverned = Boolean(externalCpa && externalCpa.link.isActive);

    // Yuboraman.uz webhook: the order is already saved; fire-and-forget so a failing webhook
    // never affects the order, Telegram, CAPI, CPA dispatch or the buyer's response.
    if (!channelGoverned && !isOrganicCatalog) try {
      void sendLeadToYuboraman({
        leadUuid,
        leadId: newLead[0]?.id ?? null,
        eventId,
        customerName: trimmedName,
        phoneNumber: normalizedPhone,
        region: finalRegion,
        productId: productRow.id,
        productTitle: productRow.title,
        productSlug: productRow.slug,
        productUrl: buildProductUrlFromRequest(req, productRow.slug),
        landingPage: effectiveLandingPage,
        quantity: finalQuantity,
        unitPrice,
        totalAmount,
        deliveryFee,
        currency: productRow.currency,
        selectedSize: finalSelectedSize,
        selectedVariant: matchedVariant ? matchedVariant.label : null,
        sourceType,
        leadSource: finalLeadSource,
        streamCode: effectiveStreamCode,
        streamName: effectiveStreamName,
        affiliateCode: matchedAffiliate ? matchedAffiliate.referralCode : null,
        subId1: matchedAffiliate ? resolvedSub1 : null,
        subId2: matchedAffiliate ? resolvedSub2 : null,
        utmSource: effectiveUtmSource,
        utmMedium: effectiveUtmMedium,
        utmCampaign: effectiveUtmCampaign,
        utmContent: effectiveUtmContent,
        utmTerm: effectiveUtmTerm,
        fbclid: effectiveFbclid,
        fbc: resolvedFbc,
        fbp: resolvedFbp,
        clientIp,
        userAgent,
        referrer: cleanOpt(referrer),
      }).catch(err => console.error('[Yuboraman] background error:', err));
    } catch (err) {
      console.error('[Yuboraman] payload error:', err);
    }

    // 8. External CPA network: the order is already saved and Pixel / CAPI "Lead" is on its way.
    //    redirect mode → the buyer is sent to the network stream link (click_id appended);
    //    api mode → the order is handed to the network API in the background (log + retry in admin).
    //    An inactive binding / disabled network is logged as "skipped" — the order itself is never affected.
    let cpaRedirectUrl: string | null = null;
    if (externalCpa && newLead[0]) {
      if (externalCpa.network.mode === 'redirect' && cpaChannel === 'site') {
        const result = await dispatchLeadToCpaNetwork(newLead[0].id).catch(err => {
          console.error('[CPA] redirect build failed:', err);
          return null;
        });
        cpaRedirectUrl = result?.redirectUrl || null;
      } else {
        void dispatchLeadToCpaNetwork(newLead[0].id).catch(err => console.error('[CPA] background dispatch failed:', err));
      }
    }

    // Integrations (Telegram copy of the CPA product, "Sayt → Telegram / webhook"): background, never blocks the order
    if (newLead[0]) {
      const integrationLeadId = newLead[0].id;
      // Catalog orders: Telegram copies only, never a webhook
      setImmediate(() => void runSiteLeadIntegrations(integrationLeadId, undefined, { telegramOnly: isOrganicCatalog }));
    }

    // "Sayt" streams keep a path such as /shop; it is turned into a full link on the buyer's domain
    const safeOwnerUrl = matchedOwnerStream ? resolveOwnerRedirectUrl(matchedOwnerStream.socialUrl, requestSiteOrigin(req)) : null;
    const ownerStreamCta =
      matchedOwnerStream && safeOwnerUrl
        ? {
            socialNetworkName: matchedOwnerStream.socialNetworkName,
            socialUrl: safeOwnerUrl,
            ctaButtonText: matchedOwnerStream.ctaButtonText,
            autoRedirectSeconds: resolveAutoRedirectSeconds(matchedOwnerStream),
            redirectTarget: normalizeRedirectTarget(matchedOwnerStream.redirectTarget),
          }
        : null;

    return res.status(201).json({
      success: true,
      leadUuid,
      eventId,
      quantity: finalQuantity,
      totalAmount,
      selectedSize: finalSelectedSize,
      selectedVariant: matchedVariant ? matchedVariant.label : null,
      deliveryFee,
      region: finalRegion,
      sourceType,
      ownerStreamCta,
      cpaRedirectUrl,
      message: 'Tabriklaymiz! Buyurtmangiz qabul qilindi. Tez orada operatorimiz siz bilan bog‘lanadi.',
    });
  } catch (error: any) {
    console.error('Lead submission error:', error);
    return res.status(500).json({ error: 'Buyurtmani qabul qilishda texnik xatolik yuz berdi. Iltimos, qayta urinib ko‘ring.' });
  }
});

// GET /api/leads (Requires leads.view)
router.get('/', requireAuth, requirePermission('leads.view'), async (req: AuthRequest, res) => {
  try {
    const {
      status,
      source,
      productId,
      search,
      campaign,
      limit = '50',
      offset = '0',
    } = req.query;

    const storedLeads = await db.select().from(leads).orderBy(desc(leads.createdAt));
    // Bucket: 'active' (default) | 'archived' | 'test'. Archived / test orders never mix into the active list.
    const bucket = normalizeLeadBucket(req.query.bucket);
    const bucketCounts = {
      active: storedLeads.filter(l => leadBucketOf(l) === 'active').length,
      archived: storedLeads.filter(l => leadBucketOf(l) === 'archived').length,
      test: storedLeads.filter(l => leadBucketOf(l) === 'test').length,
    };
    const allLeads = storedLeads.filter(l => leadBucketOf(l) === bucket);
    const sourceFilter = normalizeSourceFilter(typeof source === 'string' ? source : 'all');

    // Scope = bucket + product / campaign / search. Source chips are counted inside the scope, so the
    // number on each chip equals the list it opens (status "Barchasi"), and the four sources add up to "Barchasi".
    let filtered = allLeads;

    if (productId && productId !== 'all') {
      filtered = filtered.filter(l => l.productId === Number(productId));
    }
    if (campaign && campaign !== 'all') {
      filtered = filtered.filter(l => l.utmCampaign === campaign || l.metaCampaignId === campaign);
    }
    if (search) {
      const s = (search as string).toLowerCase().trim();
      filtered = filtered.filter(l =>
        l.customerName.toLowerCase().includes(s) ||
        l.phoneNumber.includes(s) ||
        l.productTitleSnapshot.toLowerCase().includes(s) ||
        (l.region && l.region.toLowerCase().includes(s)) ||
        (l.selectedSize && l.selectedSize.toLowerCase().includes(s)) ||
        (l.affiliateCode && l.affiliateCode.toLowerCase().includes(s)) ||
        (l.subId1 && l.subId1.toLowerCase().includes(s)) ||
        (l.subId2 && l.subId2.toLowerCase().includes(s)) ||
        l.leadUuid.toLowerCase().includes(s)
      );
    }

    const scopedLeads = filtered;
    if (sourceFilter !== 'all') {
      filtered = filtered.filter(l => leadMatchesSourceFilter(l, sourceFilter));
    }
    const sourceScopedLeads = filtered;
    if (status && status !== 'all') {
      filtered = filtered.filter(l => leadMatchesStatusFilter(l.status, String(status)));
    }

    const total = filtered.length;
    const paginated = filtered.slice(Number(offset), Number(offset) + Number(limit));

    const productImages = await db
      .select({
        id: products.id,
        slug: products.slug,
        mainImage: products.mainImage,
      })
      .from(products);

    const imageById = new Map<number, string>();
    const imageBySlug = new Map<string, string>();
    for (const p of productImages) {
      if (p.mainImage) {
        imageById.set(p.id, p.mainImage);
        imageBySlug.set(p.slug, p.mainImage);
      }
    }

    const enrichedPaginated = paginated.map(l => ({
      ...l,
      primarySource: leadPrimarySource(l),
      productMainImage:
        (l.productId ? imageById.get(l.productId) : undefined) ||
        imageBySlug.get(l.productSubdomain) ||
        null,
    }));

    // Status counts scoped to the active source filter so tabs stay accurate
    const statusCounts = {
      total: sourceScopedLeads.length,
      yangi: sourceScopedLeads.filter(l => l.status === 'Yangi').length,
      boglanildi: sourceScopedLeads.filter(l => l.status === 'Bog‘lanildi').length,
      tasdiqlandi: sourceScopedLeads.filter(l => l.status === 'Tasdiqlandi').length,
      yetkazishda: sourceScopedLeads.filter(l => l.status === 'Yetkazishga berildi').length,
      yakunlandi: sourceScopedLeads.filter(l => l.status === 'Yakunlandi').length,
      bekor: sourceScopedLeads.filter(l => l.status === 'Bekor qilindi').length,
    };

    // One primary source per order: direct + cpa_partner + catalog + own_stream === all
    const bySource = countLeadsBySource(scopedLeads);
    const sourceCounts = {
      ...bySource,
      // older keys (same numbers) for clients that still read them
      affiliate: bySource.cpa_partner,
      owner: bySource.own_stream,
    };

    const canSeeCpa = canManageCpaNetworks(req.user);
    res.json({
      leads: canSeeCpa ? enrichedPaginated : enrichedPaginated.map(l => stripCpaLeadFields(l as Record<string, unknown>)),
      total,
      statusCounts,
      sourceCounts,
      bucketCounts,
    });
  } catch (error) {
    console.error('Fetch leads error:', error);
    res.status(500).json({ error: 'Buyurtmalarni yuklashda xatolik yuz berdi.' });
  }
});

// GET /api/leads/:id (Requires leads.view)
router.get('/:id', requireAuth, requirePermission('leads.view'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    const leadRows = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
    if (leadRows.length === 0) return res.status(404).json({ error: 'Buyurtma topilmadi.' });

    const leadRow = leadRows[0];
    let productMainImage: string | null = null;
    if (leadRow.productId) {
      const p = await db
        .select({ mainImage: products.mainImage })
        .from(products)
        .where(eq(products.id, leadRow.productId))
        .limit(1);
      productMainImage = p[0]?.mainImage || null;
    } else if (leadRow.productSubdomain) {
      const p = await db
        .select({ mainImage: products.mainImage })
        .from(products)
        .where(eq(products.slug, leadRow.productSubdomain))
        .limit(1);
      productMainImage = p[0]?.mainImage || null;
    }

    const notes = await db.select().from(leadNotes).where(eq(leadNotes.leadId, id)).orderBy(desc(leadNotes.createdAt));

    const leadPayload = { ...leadRow, productMainImage };
    res.json({ lead: canManageCpaNetworks(req.user) ? leadPayload : stripCpaLeadFields(leadPayload), notes });
  } catch (error) {
    res.status(500).json({ error: 'Server xatoligi' });
  }
});

// PATCH /api/leads/:id/status (Requires leads.edit)
router.patch('/:id/status', requireAuth, requirePermission('leads.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  const { status, note } = req.body;

  const validStatuses = ['Yangi', 'Bog‘lanildi', 'Tasdiqlandi', 'Yetkazishga berildi', 'Yakunlandi', 'Bekor qilindi'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Noto‘g‘ri buyurtma holati.' });
  }

  try {
    const existing = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
    if (existing.length === 0) return res.status(404).json({ error: 'Buyurtma topilmadi.' });

    const prevStatus = existing[0].status;
    const orderTotal =
      existing[0].totalAmount && existing[0].totalAmount > 0
        ? existing[0].totalAmount
        : existing[0].discountPriceSnapshot * Math.max(1, existing[0].quantity || 1);

    const commissionEval = evaluateCommissionForStatusChange({
      sourceType: existing[0].sourceType,
      affiliateId: existing[0].affiliateId,
      leadStatus: status,
      customerName: existing[0].customerName,
      phoneNumber: existing[0].phoneNumber,
      commissionModelSnapshot: existing[0].commissionModelSnapshot,
      commissionRateSnapshot: existing[0].commissionRateSnapshot,
      commissionTargetStatusSnapshot: existing[0].commissionTargetStatusSnapshot,
      totalAmount: orderTotal,
      existingApprovedAt: existing[0].commissionApprovedAt,
    });

    const updated = await db.update(leads).set({
      status,
      commissionStatus: commissionEval.commissionStatus,
      commissionAmount: commissionEval.commissionAmount,
      commissionApprovedAt: commissionEval.commissionApprovedAt,
      updatedAt: new Date(),
    }).where(eq(leads.id, id)).returning();

    // If an operator note was attached, save it
    if (note && note.trim().length > 0) {
      await db.insert(leadNotes).values({
        leadId: id,
        authorName: req.user!.fullName,
        note: note.trim(),
      });
    }

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'UPDATE_LEAD_STATUS',
      'LEAD',
      String(id),
      `Buyurtma holati o'zgartirildi: "${prevStatus}" -> "${status}". Mijoz: ${existing[0].customerName}`,
      req
    );

    res.json({ success: true, lead: updated[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Holatni yangilashda xatolik yuz berdi.' });
  }
});

// POST /api/leads/:id/notes (Requires leads.edit)
router.post('/:id/notes', requireAuth, requirePermission('leads.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  const { note } = req.body;
  if (!note || note.trim().length === 0) {
    return res.status(400).json({ error: 'Eslatma matnini kiriting.' });
  }

  try {
    const inserted = await db.insert(leadNotes).values({
      leadId: id,
      authorName: req.user!.fullName,
      note: note.trim(),
    }).returning();

    res.status(201).json({ success: true, note: inserted[0] });
  } catch (error) {
    res.status(500).json({ error: 'Eslatmani saqlashda xatolik.' });
  }
});

// DELETE /api/leads/:id (Requires leads.delete)
router.delete('/:id', requireAuth, requirePermission('leads.delete'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    const existing = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
    if (existing.length === 0) return res.status(404).json({ error: 'Buyurtma topilmadi.' });

    await db.delete(leads).where(eq(leads.id, id));

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'DELETE_LEAD',
      'LEAD',
      String(id),
      `Buyurtma o'chirildi: ${existing[0].customerName} (${existing[0].phoneNumber})`,
      req
    );

    res.json({ success: true, message: 'Buyurtma o\'chirildi.' });
  } catch (error) {
    res.status(500).json({ error: 'O\'chirishda xatolik.' });
  }
});

// PATCH /api/leads/:id/archive { archived: boolean } — archive / restore an order (kept in the database,
// excluded from the dashboard statistics while archived)
router.patch('/:id/archive', requireAuth, requirePermission('leads.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'Noto‘g‘ri buyurtma ID.' });
  try {
    const archived = req.body?.archived !== false;
    const existing = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
    if (existing.length === 0) return res.status(404).json({ error: 'Buyurtma topilmadi.' });
    const [updated] = await db
      .update(leads)
      .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
      .where(eq(leads.id, id))
      .returning();
    await logAudit(
      req.user!.fullName,
      req.user!.id,
      archived ? 'ARCHIVE_LEAD' : 'UNARCHIVE_LEAD',
      'LEAD',
      String(id),
      `Buyurtma ${archived ? 'arxivlandi' : 'arxivdan chiqarildi'}: ${existing[0].customerName} (${existing[0].phoneNumber})`,
      req
    );
    res.json({ success: true, lead: updated });
  } catch (error) {
    console.error('Archive lead error:', error);
    res.status(500).json({ error: 'Arxivlashda xatolik.' });
  }
});

// PATCH /api/leads/:id/test { isTest: boolean } — "O'chirish (Test)": marks a test order (kept in the
// database for audit, hidden from the active list and excluded from the dashboard statistics)
router.patch('/:id/test', requireAuth, requirePermission('leads.edit'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'Noto‘g‘ri buyurtma ID.' });
  try {
    const isTest = req.body?.isTest !== false;
    const existing = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
    if (existing.length === 0) return res.status(404).json({ error: 'Buyurtma topilmadi.' });
    const [updated] = await db
      .update(leads)
      .set({ isTest, updatedAt: new Date() })
      .where(eq(leads.id, id))
      .returning();
    await logAudit(
      req.user!.fullName,
      req.user!.id,
      isTest ? 'MARK_TEST_LEAD' : 'UNMARK_TEST_LEAD',
      'LEAD',
      String(id),
      `Buyurtma ${isTest ? 'test deb belgilandi' : 'testdan qaytarildi'}: ${existing[0].customerName} (${existing[0].phoneNumber})`,
      req
    );
    res.json({ success: true, lead: updated });
  } catch (error) {
    console.error('Mark test lead error:', error);
    res.status(500).json({ error: 'Belgilashda xatolik.' });
  }
});

// GET /api/leads/export/csv (Requires leads.export)
router.get('/export/csv', requireAuth, requirePermission('leads.export'), async (req: AuthRequest, res) => {
  try {
    const allLeads = await db.select().from(leads).orderBy(desc(leads.createdAt));

    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const qualityFilter = normalizeQualityFilter(typeof req.query.quality === 'string' ? req.query.quality : 'all');
    const sourceFilter = normalizeSourceFilter(typeof req.query.source === 'string' ? req.query.source : 'all');
    const searchFilter = typeof req.query.search === 'string' ? req.query.search : '';

    const exportLeads = filterLeadsForExport(allLeads, {
      status: statusFilter,
      quality: qualityFilter,
      source: sourceFilter,
      search: searchFilter,
    });

    const csvContent = buildLeadsCsv(exportLeads);

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'EXPORT_LEADS',
      'LEADS',
      'CSV_EXPORT',
      `Jami ${exportLeads.length} ta buyurtma CSV formatida yuklab olindi (Manba: ${sourceFilter}, Holat: ${statusFilter || 'all'}, Sifat: ${qualityFilter}).`,
      req
    );

    const dateStamp = new Date().toISOString().slice(0, 10);
    const qualitySuffix = qualityFilter !== 'all' ? `_${qualityFilter}` : '';
    const sourceSuffix = sourceFilter !== 'all' ? `_${sourceFilter}` : '';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="online_market_leads_${dateStamp}${sourceSuffix}${qualitySuffix}.csv"`);
    res.send(csvContent);
  } catch (error) {
    console.error('Export CSV error:', error);
    res.status(500).json({ error: 'Eksport qilishda xatolik yuz berdi.' });
  }
});

export default router;
