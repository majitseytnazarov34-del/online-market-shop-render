import { Router } from 'express';
import { db } from '../../db/index.ts';
import { adIntegrations, adCampaigns } from '../../db/schema.ts';
import { eq, desc } from 'drizzle-orm';
import { requireAuth, requirePermission, AuthRequest } from '../auth.ts';
import { logAudit } from '../audit.ts';
import { MetaMarketingService, usableTestEventCode } from '../metaService.ts';

const router = Router();

const ALLOWED_ADMIN_ROLES = new Set(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']);

router.use(requireAuth, (req: AuthRequest, res, next) => {
  if (!req.user || !ALLOWED_ADMIN_ROLES.has(req.user.role)) {
    return res.status(403).json({
      error: 'Bu bo‘lim faqat vakolatli adminlar uchun ruxsat etilgan.',
    });
  }
  next();
});

// GET /api/meta/settings (Requires settings.view)
router.get('/settings', requireAuth, requirePermission('settings.view'), async (req: AuthRequest, res) => {
  try {
    const config = await MetaMarketingService.getConfig();
    // Effective values (DB → Render ENV fallback); no secrets, only sources and status
    const tracking = await MetaMarketingService.getTrackingConfig();
    const effective = {
      pixelId: tracking.pixelId,
      pixelSource: tracking.pixelSource,
      tokenSource: tracking.tokenSource,
      testEventSource: tracking.testEventSource,
      capiStatus: tracking.capiStatus,
      envPresent: tracking.envPresent,
    };
    if (!config) {
      return res.json({
        settings: {
          appId: '',
          appSecret: '',
          adAccountId: '',
          pageId: '',
          instagramAccountId: '',
          pixelId: '',
          conversionsApiToken: '',
          accessToken: '',
          testEventCode: '',
          isLive: false,
        },
        effective,
      });
    }

    // Return masked secrets
    res.json({
      settings: {
        id: config.id,
        appId: config.appId,
        appSecret: config.appSecret ? '••••••••' + config.appSecret.slice(-4) : '',
        adAccountId: config.adAccountId,
        pageId: config.pageId,
        instagramAccountId: config.instagramAccountId,
        pixelId: config.pixelId,
        conversionsApiToken: config.conversionsApiToken ? '••••••••' + config.conversionsApiToken.slice(-4) : '',
        accessToken: config.accessToken ? '••••••••' + config.accessToken.slice(-6) : '',
        testEventCode: config.testEventCode,
        isLive: config.isLive,
        updatedAt: config.updatedAt,
      },
      effective,
    });
  } catch (error) {
    res.status(500).json({ error: 'Meta sozlamalarini yuklashda xatolik.' });
  }
});

// POST /api/meta/settings (Requires settings.edit)
router.post('/settings', requireAuth, requirePermission('settings.edit'), async (req: AuthRequest, res) => {
  try {
    const {
      appId,
      appSecret,
      adAccountId,
      pageId,
      instagramAccountId,
      pixelId,
      conversionsApiToken,
      accessToken,
      testEventCode,
      isLive,
    } = req.body;
    const cleanTestEventCode = testEventCode === undefined ? undefined : usableTestEventCode(testEventCode);
    if (typeof testEventCode === 'string' && testEventCode.trim() && !cleanTestEventCode) {
      return res.status(400).json({ error: 'Test Event Code faqat harf, raqam, "-" va "_" dan iborat bo‘lishi kerak (masalan TEST12345).' });
    }

    const existing = await db.select().from(adIntegrations).limit(1);

    let updated;
    if (existing.length === 0) {
      updated = await db.insert(adIntegrations).values({
        appId: appId || '',
        appSecret: appSecret || '',
        adAccountId: adAccountId || '',
        pageId: pageId || '',
        instagramAccountId: instagramAccountId || '',
        pixelId: pixelId || '',
        conversionsApiToken: conversionsApiToken || '',
        accessToken: accessToken || '',
        testEventCode: cleanTestEventCode || '',
        isLive: Boolean(isLive),
      }).returning();
    } else {
      const current = existing[0];
      updated = await db.update(adIntegrations).set({
        appId: appId !== undefined ? appId : current.appId,
        appSecret: appSecret && !appSecret.includes('••••') ? appSecret : current.appSecret,
        adAccountId: adAccountId !== undefined ? adAccountId : current.adAccountId,
        pageId: pageId !== undefined ? pageId : current.pageId,
        instagramAccountId: instagramAccountId !== undefined ? instagramAccountId : current.instagramAccountId,
        pixelId: pixelId !== undefined ? pixelId : current.pixelId,
        // Masked value = unchanged; an emptied field clears the DB token so META_CAPI_TOKEN (ENV) is used
        conversionsApiToken:
          typeof conversionsApiToken === 'string' && !conversionsApiToken.includes('••••')
            ? conversionsApiToken.trim()
            : current.conversionsApiToken,
        accessToken: accessToken && !accessToken.includes('••••') ? accessToken : current.accessToken,
        testEventCode: cleanTestEventCode !== undefined ? cleanTestEventCode : current.testEventCode,
        isLive: isLive !== undefined ? Boolean(isLive) : current.isLive,
        updatedAt: new Date(),
      }).where(eq(adIntegrations.id, current.id)).returning();
    }

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'UPDATE_META_SETTINGS',
      'SETTINGS',
      'META_CONFIG',
      `Meta sozlamalari yangilandi. Rejim: ${isLive ? 'LIVE' : 'DEMO/SANDBOX'}`,
      req
    );

    // Logs "[Meta Config] pixel=… token=… | LIVE/DEMO" when the effective sources changed
    await MetaMarketingService.getTrackingConfig();

    res.json({ success: true, message: 'Meta sozlamalari saqlandi.' });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Meta sozlamalarini saqlashda xatolik.' });
  }
});

// GET /api/meta/campaigns (Requires ads.view)
router.get('/campaigns', requireAuth, requirePermission('ads.view'), async (req: AuthRequest, res) => {
  try {
    const campaigns = await db.select().from(adCampaigns).orderBy(desc(adCampaigns.createdAt));
    res.json({ campaigns });
  } catch (error) {
    res.status(500).json({ error: 'Reklama kampaniyalarini yuklashda xatolik.' });
  }
});

// POST /api/meta/campaigns (Requires ads.create)
router.post('/campaigns', requireAuth, requirePermission('ads.create'), async (req: AuthRequest, res) => {
  try {
    const body = req.body;

    // Safety checks
    if (!body.isConfirmed) {
      return res.status(400).json({
        error: 'Xavfsizlik talabi: Kampaniya byudjeti va shartlarini tasdiqlamasdan e\'lon qilib bo\'lmaydi.',
      });
    }

    if (!body.name || !body.headline || !body.adText || !body.productId) {
      return res.status(400).json({ error: 'Barcha majburiy maydonlarni to‘ldiring.' });
    }

    const result = await MetaMarketingService.createCampaign({
      productId: Number(body.productId),
      name: body.name,
      objective: body.objective || 'OUTCOME_LEADS',
      headline: body.headline,
      adText: body.adText,
      imageUrl: body.imageUrl || 'https://images.unsplash.com/photo-1579586337278-3befd40fd17a',
      targetSubdomain: body.targetSubdomain,
      placements: Array.isArray(body.placements) ? body.placements : ['facebook', 'instagram'],
      publisherPlatforms: Array.isArray(body.publisherPlatforms) ? body.publisherPlatforms : undefined,
      facebookPositions: Array.isArray(body.facebookPositions) ? body.facebookPositions : undefined,
      instagramPositions: Array.isArray(body.instagramPositions) ? body.instagramPositions : undefined,
      audienceNetworkPositions: Array.isArray(body.audienceNetworkPositions) ? body.audienceNetworkPositions : undefined,
      whatsappPositions: Array.isArray(body.whatsappPositions) ? body.whatsappPositions : undefined,
      threadsPositions: Array.isArray(body.threadsPositions) ? body.threadsPositions : undefined,
      targetingCountry: body.targetingCountry || 'UZ',
      targetingAgeMin: Number(body.targetingAgeMin) || 18,
      targetingAgeMax: Number(body.targetingAgeMax) || 65,
      targetingGender: body.targetingGender || 'ALL',
      targetingInterests: Array.isArray(body.targetingInterests) ? body.targetingInterests : undefined,
      targetingLanguage: typeof body.targetingLanguage === 'string' ? body.targetingLanguage : 'ALL',
      deviceType: body.deviceType === 'MOBILE' || body.deviceType === 'DESKTOP' ? body.deviceType : 'ALL',
      devicePlatforms: Array.isArray(body.devicePlatforms) ? body.devicePlatforms : undefined,
      osTypes: Array.isArray(body.osTypes) ? body.osTypes : undefined,
      wifiOnly: Boolean(body.wifiOnly),
      dailyBudget: body.dailyBudget ? Number(body.dailyBudget) : undefined,
      lifetimeBudget: body.lifetimeBudget ? Number(body.lifetimeBudget) : undefined,
      currency: body.currency || 'USD',
      isConfirmed: true,
    });

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'CREATE_AD_CAMPAIGN',
      'CAMPAIGN',
      String(result.campaign.id),
      `Yangi reklama kampaniyasi yaratildi: ${result.campaign.name} (${result.campaign.campaignId})`,
      req
    );

    res.status(201).json(result);
  } catch (error: any) {
    console.error('Create campaign error:', error);
    res.status(500).json({ error: error.message || 'Kampaniya yaratishda xatolik.' });
  }
});

// PATCH /api/meta/campaigns/:id/status (Requires ads.pause)
router.patch('/campaigns/:id/status', requireAuth, requirePermission('ads.pause'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  const { status } = req.body;

  if (!['ACTIVE', 'PAUSED', 'ARCHIVED'].includes(status)) {
    return res.status(400).json({ error: 'Noto‘g‘ri holat.' });
  }

  try {
    const existing = await db.select().from(adCampaigns).where(eq(adCampaigns.id, id)).limit(1);
    if (existing.length === 0) return res.status(404).json({ error: 'Kampaniya topilmadi.' });

    const updated = await db.update(adCampaigns).set({
      status,
      updatedAt: new Date(),
    }).where(eq(adCampaigns.id, id)).returning();

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'UPDATE_CAMPAIGN_STATUS',
      'CAMPAIGN',
      String(id),
      `Kampaniya holati o'zgartirildi: ${existing[0].status} -> ${status}`,
      req
    );

    res.json({ success: true, campaign: updated[0] });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Holatni yangilashda xatolik.' });
  }
});

// DELETE /api/meta/campaigns/:id (Requires ads.delete)
router.delete('/campaigns/:id', requireAuth, requirePermission('ads.delete'), async (req: AuthRequest, res) => {
  const id = parseInt(req.params.id, 10);
  try {
    const existing = await db.select().from(adCampaigns).where(eq(adCampaigns.id, id)).limit(1);
    if (existing.length === 0) return res.status(404).json({ error: 'Kampaniya topilmadi.' });

    await db.delete(adCampaigns).where(eq(adCampaigns.id, id));

    await logAudit(
      req.user!.fullName,
      req.user!.id,
      'DELETE_CAMPAIGN',
      'CAMPAIGN',
      String(id),
      `Kampaniya o'chirildi: ${existing[0].name}`,
      req
    );

    res.json({ success: true, message: 'Kampaniya o\'chirildi.' });
  } catch (error) {
    res.status(500).json({ error: 'Kampaniyani o\'chirishda xatolik.' });
  }
});

// GET /api/meta/insights (Requires ads.analytics)
router.get('/insights', requireAuth, requirePermission('ads.analytics'), async (req: AuthRequest, res) => {
  try {
    const insights = await MetaMarketingService.getInsights();
    res.json({ insights });
  } catch (error) {
    res.status(500).json({ error: 'Statistikani yuklashda xatolik.' });
  }
});

export default router;
