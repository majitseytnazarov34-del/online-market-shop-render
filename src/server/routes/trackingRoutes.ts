import { Router } from 'express';
import { db } from '../../db/index.ts';
import { adIntegrations, affiliateStreams, ownerStreams, trackingEvents } from '../../db/schema.ts';
import { eq, sql } from 'drizzle-orm';
import { MetaMarketingService } from '../metaService.ts';

const router = Router();

// GET /api/tracking/pixel-config (PUBLIC read-only non-secret Meta Pixel ID)
router.get('/pixel-config', async (_req, res) => {
  try {
    const config = await MetaMarketingService.getConfig();
    const pixelId = (config?.pixelId || '').trim();
    const isConfigured = Boolean(pixelId && pixelId !== 'TEST_PIXEL_ID');

    return res.json({
      pixelId: isConfigured ? pixelId : null,
      isLive: Boolean(config?.isLive && isConfigured),
    });
  } catch {
    return res.json({ pixelId: null, isLive: false });
  }
});

// POST /api/tracking/stream-click
router.post('/stream-click', async (req, res) => {
  try {
    const rawCode = typeof req.body?.streamCode === 'string' ? req.body.streamCode.trim() : '';
    if (!rawCode || !/^[A-Za-z0-9_-]{3,32}$/.test(rawCode)) {
      return res.json({ success: false });
    }

    const updatedAffiliate = await db
      .update(affiliateStreams)
      .set({
        clicksCount: sql`${affiliateStreams.clicksCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(affiliateStreams.streamCode, rawCode))
      .returning({ id: affiliateStreams.id });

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
      const affRows = await db
        .select()
        .from(affiliateStreams)
        .where(eq(affiliateStreams.streamCode, cleanStreamCode))
        .limit(1);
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
