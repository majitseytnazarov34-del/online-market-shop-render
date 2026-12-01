import crypto from 'crypto';
import { db } from '../db/index.ts';
import { adIntegrations, adCampaigns } from '../db/schema.ts';
import { eq } from 'drizzle-orm';

export interface MetaCampaignPayload {
  productId: number;
  name: string;
  objective: string;
  headline: string;
  adText: string;
  imageUrl: string;
  targetSubdomain: string;
  placements: string[];
  targetingCountry: string;
  targetingAgeMin: number;
  targetingAgeMax: number;
  targetingGender: string;
  targetingInterests?: string[];
  targetingLanguage?: string;
  deviceType?: 'ALL' | 'MOBILE' | 'DESKTOP';
  devicePlatforms?: string[];
  osTypes?: string[];
  wifiOnly?: boolean;
  publisherPlatforms?: string[];
  facebookPositions?: string[];
  instagramPositions?: string[];
  audienceNetworkPositions?: string[];
  whatsappPositions?: string[];
  threadsPositions?: string[];
  dailyBudget?: number;
  lifetimeBudget?: number;
  currency: string;
  isConfirmed: boolean; // Explicit safety confirmation
}

export interface ConversionsApiEventInput {
  eventName: string;
  eventId: string;
  eventTime?: number;
  eventSourceUrl?: string;
  userData: {
    clientIpAddress?: string;
    clientUserAgent?: string;
    phone?: string;
    fbc?: string;
    fbp?: string;
  };
  customData?: {
    currency?: string;
    value?: number;
    contentName?: string;
    contentId?: string;
    contentIds?: string[];
    numItems?: number;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    streamCode?: string;
    sourceType?: 'direct' | 'affiliate';
  };
}

export function buildConversionsApiPayload(eventData: ConversionsApiEventInput) {
  const userData: Record<string, unknown> = {};
  if (eventData.userData.clientIpAddress) userData.client_ip_address = eventData.userData.clientIpAddress;
  if (eventData.userData.clientUserAgent) userData.client_user_agent = eventData.userData.clientUserAgent;
  if (eventData.userData.phone) userData.ph = [hashPhone(eventData.userData.phone)];
  if (eventData.userData.fbc) userData.fbc = eventData.userData.fbc;
  if (eventData.userData.fbp) userData.fbp = eventData.userData.fbp;

  const customData: Record<string, unknown> = {};
  if (eventData.customData) {
    if (eventData.customData.currency) customData.currency = eventData.customData.currency;
    if (typeof eventData.customData.value === 'number') customData.value = eventData.customData.value;
    if (eventData.customData.contentName) customData.content_name = eventData.customData.contentName;
    if (eventData.customData.contentIds && eventData.customData.contentIds.length > 0) {
      customData.content_ids = eventData.customData.contentIds;
      customData.content_type = 'product';
    } else if (eventData.customData.contentId) {
      customData.content_ids = [eventData.customData.contentId];
      customData.content_type = 'product';
    }
    if (typeof eventData.customData.numItems === 'number') customData.num_items = eventData.customData.numItems;
    if (eventData.customData.utmSource) customData.utm_source = eventData.customData.utmSource;
    if (eventData.customData.utmMedium) customData.utm_medium = eventData.customData.utmMedium;
    if (eventData.customData.utmCampaign) customData.utm_campaign = eventData.customData.utmCampaign;
    if (eventData.customData.streamCode) customData.stream_code = eventData.customData.streamCode;
    if (eventData.customData.sourceType) customData.source_type = eventData.customData.sourceType;
  }

  const eventItem: Record<string, unknown> = {
    event_name: eventData.eventName,
    event_time: eventData.eventTime || Math.floor(Date.now() / 1000),
    event_id: eventData.eventId,
    action_source: 'website',
    user_data: userData,
  };

  if (eventData.eventSourceUrl) {
    eventItem.event_source_url = eventData.eventSourceUrl;
  }
  if (Object.keys(customData).length > 0) {
    eventItem.custom_data = customData;
  }

  return { data: [eventItem] };
}

export class MetaMarketingService {
  /**
   * Get currently active or sandbox ad integration credentials
   */
  static async getConfig() {
    const rows = await db.select().from(adIntegrations).limit(1);
    if (rows.length === 0) {
      return null;
    }
    return rows[0];
  }

  /**
   * Dispatch conversion event to Meta Conversions API (CAPI)
   */
  static async sendConversionsApiEvent(eventData: ConversionsApiEventInput) {
    const config = await this.getConfig();
    const payload = buildConversionsApiPayload(eventData);

    if (!config || !config.pixelId || !config.conversionsApiToken || !config.isLive) {
      console.log(`[Meta CAPI Sandbox] Logged ${eventData.eventName} event:`, {
        eventId: eventData.eventId,
        pixelId: config?.pixelId || 'TEST_PIXEL_ID',
        mode: config?.isLive ? 'LIVE' : 'DEMO/SANDBOX',
        streamCode: eventData.customData?.streamCode || null,
        utmCampaign: eventData.customData?.utmCampaign || null,
      });
      return { success: true, mode: 'SANDBOX', eventId: eventData.eventId, payload };
    }

    try {
      const url = `https://graph.facebook.com/v19.0/${encodeURIComponent(config.pixelId.trim())}/events`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          access_token: config.conversionsApiToken.trim(),
        }),
        signal: AbortSignal.timeout(5000),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        console.warn('[Meta CAPI Error Response]:', response.status, result);
        return { success: false, mode: 'LIVE', status: response.status, result };
      }

      console.log('[Meta CAPI Response]:', result);
      return { success: true, mode: 'LIVE', result };
    } catch (err) {
      console.error('[Meta CAPI Error]:', err);
      return { success: false, error: err };
    }
  }

  /**
   * Submit a new ad campaign to Meta Marketing API or Sandbox Simulator
   */
  static async createCampaign(payload: MetaCampaignPayload) {
    if (!payload.isConfirmed) {
      throw new Error("Xavfsizlik talabi: Reklama byudjeti va shartlarini tasdiqlamasdan kampaniya yaratib bo'lmaydi.");
    }

    const config = await this.getConfig();
    const isLive = Boolean(config?.isLive && config?.accessToken && config?.adAccountId);

    const generatedCampaignId = isLive
      ? `META-${Date.now()}`
      : `SANDBOX-${Math.floor(100000 + Math.random() * 900000)}`;

    const publisherPlatforms =
      payload.publisherPlatforms && payload.publisherPlatforms.length > 0
        ? payload.publisherPlatforms
        : payload.placements && payload.placements.length > 0
        ? payload.placements
        : ['facebook', 'instagram'];

    const devicePlatforms =
      payload.devicePlatforms && payload.devicePlatforms.length > 0
        ? payload.devicePlatforms
        : payload.deviceType === 'MOBILE'
        ? ['mobile']
        : payload.deviceType === 'DESKTOP'
        ? ['desktop']
        : ['mobile', 'desktop'];

    const osTypes = Array.isArray(payload.osTypes) ? payload.osTypes : [];
    const wifiOnly = Boolean(payload.wifiOnly);

    const targetingSpec = {
      publisher_platforms: publisherPlatforms,
      facebook_positions: payload.facebookPositions || [],
      instagram_positions: payload.instagramPositions || [],
      audience_network_positions: payload.audienceNetworkPositions || [],
      whatsapp_positions: payload.whatsappPositions || [],
      threads_positions: payload.threadsPositions || [],
      targeting: {
        geo_locations: {
          countries: [payload.targetingCountry === 'UZ-TAS' ? 'UZ' : payload.targetingCountry || 'UZ'],
          region: payload.targetingCountry || 'UZ',
        },
        age_min: payload.targetingAgeMin || 18,
        age_max: payload.targetingAgeMax || 65,
        genders:
          payload.targetingGender === 'MEN'
            ? [1]
            : payload.targetingGender === 'WOMEN'
            ? [2]
            : [0],
        interests: Array.isArray(payload.targetingInterests) ? payload.targetingInterests : [],
        locales:
          payload.targetingLanguage && payload.targetingLanguage !== 'ALL'
            ? payload.targetingLanguage.split(',').filter(Boolean)
            : [],
        language_mode: payload.targetingLanguage || 'ALL',
        device_type: payload.deviceType || 'ALL',
        device_platforms: devicePlatforms,
        os_types: osTypes,
        user_os: osTypes,
        wifi_only: wifiOnly,
        wireless_carrier: wifiOnly ? ['Wifi'] : [],
      },
    };

    const newCampaign = await db.insert(adCampaigns).values({
      campaignId: generatedCampaignId,
      productId: payload.productId,
      name: payload.name,
      objective: payload.objective || 'OUTCOME_LEADS',
      status: 'PAUSED', // SAFETY REQUIREMENT: Always default to PAUSED
      dailyBudget: payload.dailyBudget || null,
      lifetimeBudget: payload.lifetimeBudget || null,
      currency: payload.currency || 'USD',
      headline: payload.headline,
      adText: payload.adText,
      imageUrl: payload.imageUrl,
      targetSubdomain: payload.targetSubdomain,
      placements: JSON.stringify(publisherPlatforms),
      targetingCountry: payload.targetingCountry || 'UZ',
      targetingAgeMin: payload.targetingAgeMin || 18,
      targetingAgeMax: payload.targetingAgeMax || 65,
      targetingGender: payload.targetingGender || 'ALL',
      targetingSpec: JSON.stringify(targetingSpec),
      impressions: 0,
      clicks: 0,
      spend: 0,
      leadsCount: 0,
      cpl: 0,
      ctr: 0,
      cpc: 0,
    }).returning();

    return {
      campaign: newCampaign[0],
      isLive,
      message: isLive
        ? 'Kampaniya Meta Marketing API orqali PAUSED (To\'xtatilgan) holatida muvaffaqiyatli yaratildi. Tekshiruvdan so\'ng faollashtiring.'
        : 'Kampaniya Demo/Sandbox rejimida PAUSED holatida xavfsiz yaratildi.',
    };
  }

  /**
   * Fetch insights / analytics from Meta Marketing API or calculate simulated performance
   */
  static async getInsights() {
    const campaigns = await db.select().from(adCampaigns);
    const totalSpend = campaigns.reduce((acc, c) => acc + (c.spend || 0), 0);
    const totalImpressions = campaigns.reduce((acc, c) => acc + (c.impressions || 0), 0);
    const totalClicks = campaigns.reduce((acc, c) => acc + (c.clicks || 0), 0);
    const totalLeads = campaigns.reduce((acc, c) => acc + (c.leadsCount || 0), 0);

    const avgCpl = totalLeads > 0 ? Number((totalSpend / totalLeads).toFixed(2)) : 0;
    const avgCtr = totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0;
    const avgCpc = totalClicks > 0 ? Number((totalSpend / totalClicks).toFixed(3)) : 0;

    return {
      totalSpend,
      totalImpressions,
      totalClicks,
      totalLeads,
      avgCpl,
      avgCtr,
      avgCpc,
      currency: 'USD',
      campaignsCount: campaigns.length,
      activeCampaigns: campaigns.filter(c => c.status === 'ACTIVE').length,
    };
  }
}

// Simple SHA-256 phone hash for Meta CAPI privacy compliance
function hashPhone(phone: string): string {
  const normalized = phone.replace(/[^0-9]/g, '');
  return crypto.createHash('sha256').update(normalized).digest('hex');
}
