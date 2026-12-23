import { Router } from 'express';
import { findAffiliateStreamByKey } from '../productLinks.ts';
import { isStreamId } from '../../lib/slugRules.ts';
import { db } from '../../db/index.ts';
import crypto from 'crypto';
import { adIntegrations, affiliateStreams, ownerStreams, products, trackingEvents } from '../../db/schema.ts';
import { eq, sql } from 'drizzle-orm';
import { MetaMarketingService } from '../metaService.ts';
import { recordCatalogProductView } from '../organicStats.ts';

const router = Router();

// GET /api/tracking/pixel-config (PUBLIC read-only non-secret Meta Pixel ID)
router.get('/pixel-config', async (_req, res) => {
  try {
    // DB (/admin) first; empty or seed sample value → META_PIXEL_ID from Render ENV
    const tracking = await MetaMarketingService.getTrackingConfig();

    return res.json({
      pixelId: tracking.pixelId || null,
      isLive: tracking.capiStatus === 'live',
    });
  } catch {
    return res.json({ pixelId: null, isLive: false });
  }
});

// POST /api/tracking/catalog-view (PUBLIC): one organic catalog product page view.
// Deduplicated per visitor (hashed IP + browser) and product for 30 minutes. Never fails the page.
router.post('/catalog-view', async (req, res) => {
  try {
    const productId = Number(req.body?.productId);
    if (!Number.isInteger(productId) || productId <= 0) return res.json({ success: false });
    const ua = String(req.headers['user-agent'] || '');
    // Link previews / crawlers are not buyers
    if (/bot|crawler|spider|facebookexternalhit|preview|headless/i.test(ua)) return res.json({ success: false });
    const exists = await db.select({ id: products.id }).from(products).where(eq(products.id, productId)).limit(1);
    if (exists.length === 0) return res.json({ success: false });
    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || '';
    const visitorKey = crypto.createHash('sha256').update(`${ip}|${ua}`).digest('hex').slice(0, 32);
    const stored = await recordCatalogProductView(productId, visitorKey);
    res.json({ success: true, stored });
  } catch {
    res.json({ success: false });
  }
});

// POST /api/tracking/stream-click
router.post('/stream-click', async (req, res) => {
  try {
    const rawCode = typeof req.body?.streamCode === 'string' ? req.body.streamCode.trim() : '';
    if (!rawCode || !(/^[A-Za-z0-9_-]{3,32}$/.test(rawCode) || isStreamId(rawCode))) {
      return res.json({ success: false });
    }

    // Partner stream by code or /oqim/<id>: the click is counted on that stream (partner_id + product_id)
    const partnerStream = await findAffiliateStreamByKey(rawCode);
    const updatedAffiliate = partnerStream
      ? await db
          .update(affiliateStreams)
          .set({
            clicksCount: sql`${affiliateStreams.clicksCount} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(affiliateStreams.id, partnerStream.id))
          .returning({ id: affiliateStreams.id })
      : [];

    if (updatedAffiliate.length === 0) {
      await db
        .update(ownerStreams)
        .set({
          clicksCount: sql`${ownerStreams.clicksCount} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(ownerStreams.streamCode, rawCode));
    }

    res.json({ success: true });
  } catch {
    res.json({ success: false });
  }
});

// POST /api/tracking/event
router.post('/event', async (req, res) => {
  try {
    const {
      eventName,
      eventId,
      productSubdomain,
      productId,
      fbclid,
      fbp,
      fbc,
      utmSource,
      utmMedium,
      utmCampaign,
      streamCode,
      eventSourceUrl,
      value,
      currency,
      contentName,
    } = req.body;
    if (!eventName || !eventId) {
      return res.status(400).json({ error: 'eventName and eventId required' });
    }

    const clientIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0] || req.socket.remoteAddress || '127.0.0.1';
    const userAgent = req.headers['user-agent'] || '';

    const cookieFbp = typeof req.cookies?._fbp === 'string' ? req.cookies._fbp : undefined;
    const cookieFbc = typeof req.cookies?._fbc === 'string' ? req.cookies._fbc : undefined;
    const resolvedFbp = (typeof fbp === 'string' && fbp.trim()) || cookieFbp || undefined;
    const resolvedFbc =
      (typeof fbc === 'string' && fbc.trim()) ||
      cookieFbc ||
      (fbclid ? `fb.1.${Date.now()}.${fbclid}` : undefined);

    // Resolve stream-inherited UTMs when not passed explicitly in URL
    let resolvedUtmSource = typeof utmSource === 'string' && utmSource.trim() ? utmSource.trim() : null;
    let resolvedUtmMedium = typeof utmMedium === 'string' && utmMedium.trim() ? utmMedium.trim() : null;
    let resolvedUtmCampaign = typeof utmCampaign === 'string' && utmCampaign.trim() ? utmCampaign.trim() : null;
    const cleanStreamCode = typeof streamCode === 'string' && streamCode.trim() ? streamCode.trim() : null;

    if (cleanStreamCode && (!resolvedUtmSource || !resolvedUtmCampaign)) {
      const affStream = await findAffiliateStreamByKey(cleanStreamCode);
      const affRows = affStream ? [affStream] : [];
      if (affRows.length > 0) {
        resolvedUtmSource = resolvedUtmSource || affRows[0].utmSource || null;
        resolvedUtmMedium = resolvedUtmMedium || affRows[0].utmMedium || null;
        resolvedUtmCampaign = resolvedUtmCampaign || affRows[0].utmCampaign || null;
      } else {
        const ownRows = await db
          .select()
          .from(ownerStreams)
          .where(eq(ownerStreams.streamCode, cleanStreamCode))
          .limit(1);
        if (ownRows.length > 0) {
          resolvedUtmSource = resolvedUtmSource || ownRows[0].utmSource || null;
          resolvedUtmMedium = resolvedUtmMedium || ownRows[0].utmMedium || null;
          resolvedUtmCampaign = resolvedUtmCampaign || ownRows[0].utmCampaign || null;
        }
      }
    }

    // Insert tracking event with deduplication check — do not re-send CAPI if eventId already exists
    const inserted = await db
      .insert(trackingEvents)
      .values({
        eventId,
        eventName,
        productSubdomain: productSubdomain || '',
        productId: productId ? Number(productId) : null,
        source: 'BROWSER',
        fbclid: fbclid || null,
        utmCampaign: resolvedUtmCampaign,
      })
      .onConflictDoNothing()
      .returning({ id: trackingEvents.id });

    if (inserted.length > 0) {
      MetaMarketingService.sendConversionsApiEvent({
        eventName,
        eventId,
        eventSourceUrl: typeof eventSourceUrl === 'string' ? eventSourceUrl : undefined,
        userData: {
          clientIpAddress: clientIp,
          clientUserAgent: userAgent,
          fbc: resolvedFbc,
          fbp: resolvedFbp,
        },
        customData: {
          currency: typeof currency === 'string' ? currency : undefined,
          value: typeof value === 'number' ? value : undefined,
          contentName: typeof contentName === 'string' ? contentName : undefined,
          contentId: productId ? String(productId) : undefined,
          utmSource: resolvedUtmSource || undefined,
          utmMedium: resolvedUtmMedium || undefined,
          utmCampaign: resolvedUtmCampaign || undefined,
          streamCode: cleanStreamCode || undefined,
        },
      }).catch(err => console.error('Tracking CAPI error:', err));
    }

    res.json({ success: true, eventId, deduplicated: inserted.length === 0 });
  } catch {
    res.status(500).json({ error: 'Failed to record tracking event' });
  }
});

export default router;
