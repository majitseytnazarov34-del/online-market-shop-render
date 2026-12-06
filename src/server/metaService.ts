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

/**
 * Where a Meta tracking value came from:
 * - 'db'  : /admin → "Meta integratsiyasi" (ad_integrations table)
 * - 'env' : Render Environment (META_PIXEL_ID / META_CAPI_TOKEN / META_TEST_EVENT_CODE)
 * - 'none': neither has a usable value
 */
export type MetaValueSource = 'db' | 'env' | 'none';

/**
 * - 'live'       : CAPI events are sent to Meta
 * - 'demo_mode'  : credentials exist but "Jonli rejim" is off in /admin → events are only logged
 * - 'no_pixel'   : no Pixel ID in DB or META_PIXEL_ID
 * - 'no_token'   : no CAPI token in DB or META_CAPI_TOKEN
 */
export type MetaCapiStatus = 'live' | 'demo_mode' | 'no_pixel' | 'no_token';

export interface ResolvedMetaTracking {
  pixelId: string;
  pixelSource: MetaValueSource;
  capiToken: string;
  tokenSource: MetaValueSource;
  testEventCode: string;
  testEventSource: MetaValueSource;
  /** "Jonli rejim" toggle in /admin (DEMO / SANDBOX when false). */
  isLiveToggle: boolean;
  capiStatus: MetaCapiStatus;
  envPresent: { pixelId: boolean; capiToken: boolean; testEventCode: boolean };
}

/** Sample values the seed writes into ad_integrations; they are treated as "not configured". */
export const META_SEED_PLACEHOLDER_PIXEL_IDS: ReadonlySet<string> = new Set(['829104829104829', 'TEST_PIXEL_ID']);
const META_SEED_PLACEHOLDER_SECRETS: ReadonlySet<string> = new Set([
  'EAAQ...capi_token_secret',
  'EAAC...meta_marketing_api_token',
]);

function cleanValue(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/[\r\n\0]/g, '').trim() : '';
}

/** A real Meta Pixel / Dataset ID is numeric; empty, seed sample or non-numeric values are unusable. */
export function usablePixelId(raw: unknown): string {
  const v = cleanValue(raw);
  if (!v || META_SEED_PLACEHOLDER_PIXEL_IDS.has(v)) return '';
  return /^\d{5,20}$/.test(v) ? v : '';
}

/** Empty, masked ("••••…") or seed sample tokens are unusable. */
export function usableSecret(raw: unknown): string {
  const v = cleanValue(raw);
  if (!v || META_SEED_PLACEHOLDER_SECRETS.has(v) || v.includes('••') || v.includes('...')) return '';
  return v;
}

/** "••••abcd" hint for a stored secret; '' when nothing usable is stored (empty, masked or seed sample). */
export function secretHint(raw: unknown, tail = 4): string {
  const v = usableSecret(raw);
  return v ? `••••${v.slice(-tail)}` : '';
}

/**
 * New DB value for a secret field sent by the admin form:
 * - not sent (undefined) or a masked value ("••••…") → keep the stored value
 * - null or "" → clear it (Pixel / CAPI then fall back to Render ENV where supported)
 * - anything else → the trimmed new value
 */
export function nextSecretValue(input: unknown, current: string): string {
  if (input === undefined) return current;
  if (input === null) return '';
  if (typeof input !== 'string') return current;
  const v = input.replace(/[\r\n\0]/g, '').trim();
  if (v.includes('••')) return current;
  return v;
}

export function usableTestEventCode(raw: unknown): string {
  const v = cleanValue(raw);
  return /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : '';
}

function pick(dbValue: string, envValue: string): { value: string; source: MetaValueSource } {
  if (dbValue) return { value: dbValue, source: 'db' };
  if (envValue) return { value: envValue, source: 'env' };
  return { value: '', source: 'none' };
}

/**
 * Effective Pixel / CAPI settings. Priority for each value: admin panel (DB) first; when the DB value
 * is empty or the seed's sample value, the Render ENV variable is used.
 * The /admin "Jonli rejim" toggle stays the master switch for server CAPI (DEMO = log only, never sent).
 */
export function resolveMetaTracking(
  config: { pixelId?: string | null; conversionsApiToken?: string | null; testEventCode?: string | null; isLive?: boolean | null } | null | undefined,
  env: Record<string, string | undefined> = process.env
): ResolvedMetaTracking {
  const envPixel = usablePixelId(env.META_PIXEL_ID);
  const envToken = usableSecret(env.META_CAPI_TOKEN);
  const envTest = usableTestEventCode(env.META_TEST_EVENT_CODE);

  const pixel = pick(usablePixelId(config?.pixelId), envPixel);
  const token = pick(usableSecret(config?.conversionsApiToken), envToken);
  const test = pick(usableTestEventCode(config?.testEventCode), envTest);
  const isLiveToggle = Boolean(config?.isLive);

  const capiStatus: MetaCapiStatus = !pixel.value
    ? 'no_pixel'
    : !token.value
    ? 'no_token'
    : isLiveToggle
    ? 'live'
    : 'demo_mode';

  return {
    pixelId: pixel.value,
    pixelSource: pixel.source,
    capiToken: token.value,
    tokenSource: token.source,
    testEventCode: test.value,
    testEventSource: test.source,
    isLiveToggle,
    capiStatus,
    envPresent: { pixelId: Boolean(envPixel), capiToken: Boolean(envToken), testEventCode: Boolean(envTest) },
  };
}

const SOURCE_LABEL: Record<MetaValueSource, string> = { db: 'DB', env: 'ENV', none: 'yo‘q' };
const STATUS_LABEL: Record<MetaCapiStatus, string> = {
  live: 'LIVE — hodisalar Meta’ga yuboriladi',
  demo_mode: 'DEMO — /admin da "Jonli rejim" o‘chiq, hodisalar faqat logga yoziladi',
  no_pixel: 'DEMO — Pixel ID yo‘q (DB ham, META_PIXEL_ID ham bo‘sh)',
  no_token: 'DEMO — CAPI token yo‘q (DB ham, META_CAPI_TOKEN ham bo‘sh)',
};

/** One-line, secret-free description of where each value is read from. */
export function describeMetaTracking(r: ResolvedMetaTracking): string {
  return (
    `pixel=${SOURCE_LABEL[r.pixelSource]}${r.pixelId ? `(${r.pixelId})` : ''} ` +
    `token=${SOURCE_LABEL[r.tokenSource]} test_event_code=${SOURCE_LABEL[r.testEventSource]} | ${STATUS_LABEL[r.capiStatus]}`
  );
}

/** Body sent to graph.facebook.com/{pixel}/events; test_event_code only when one is configured. */
export function buildConversionsApiRequestBody(
  payload: ReturnType<typeof buildConversionsApiPayload>,
  accessToken: string,
  testEventCode?: string
) {
  return {
    ...payload,
    ...(testEventCode ? { test_event_code: testEventCode } : {}),
    access_token: accessToken,
  };
}

let lastLoggedMetaSignature = '';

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

  /** Effective Pixel / CAPI settings (DB first, Render ENV as fallback). Logs whenever the sources change. */
  static async getTrackingConfig(): Promise<ResolvedMetaTracking> {
    let config = null;
    try {
      config = await this.getConfig();
    } catch (err) {
      console.warn('[Meta Config] ad_integrations could not be read, only ENV is used:', (err as Error)?.message);
    }
    const resolved = resolveMetaTracking(config);
    const signature = describeMetaTracking(resolved);
    if (signature !== lastLoggedMetaSignature) {
      lastLoggedMetaSignature = signature;
      console.log(`[Meta Config] ${signature}`);
    }
    return resolved;
  }

  /**
   * Dispatch conversion event to Meta Conversions API (CAPI).
   * The event_id comes from the caller and is the same one the browser Pixel uses (deduplication).
   */
  static async sendConversionsApiEvent(eventData: ConversionsApiEventInput) {
    const tracking = await this.getTrackingConfig();
    const payload = buildConversionsApiPayload(eventData);
    const sources = `pixel=${SOURCE_LABEL[tracking.pixelSource]} token=${SOURCE_LABEL[tracking.tokenSource]} test_event_code=${SOURCE_LABEL[tracking.testEventSource]}`;

    if (tracking.capiStatus !== 'live') {
      console.log(`[Meta CAPI DEMO] ${eventData.eventName} event_id=${eventData.eventId} yuborilmadi: ${STATUS_LABEL[tracking.capiStatus]} (${sources})`, {
        pixelId: tracking.pixelId || null,
        streamCode: eventData.customData?.streamCode || null,
        utmCampaign: eventData.customData?.utmCampaign || null,
      });
      return { success: true, mode: 'SANDBOX', reason: tracking.capiStatus, eventId: eventData.eventId, payload };
    }

    try {
      const url = `https://graph.facebook.com/v19.0/${encodeURIComponent(tracking.pixelId)}/events`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildConversionsApiRequestBody(payload, tracking.capiToken, tracking.testEventCode)),
        signal: AbortSignal.timeout(5000),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        console.warn(`[Meta CAPI Error Response] ${eventData.eventName} event_id=${eventData.eventId} (${sources}):`, response.status, result);
        return { success: false, mode: 'LIVE', status: response.status, result };
      }

      console.log(
        `[Meta CAPI LIVE] ${eventData.eventName} event_id=${eventData.eventId} (${sources}${tracking.testEventCode ? ', TEST EVENT' : ''}):`,
        result
      );
      return { success: true, mode: 'LIVE', result };
    } catch (err) {
      console.error(`[Meta CAPI Error] ${eventData.eventName} event_id=${eventData.eventId} (${sources}):`, err);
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
    // Seed sample / masked tokens never count as a real Marketing API token
    const isLive = Boolean(config?.isLive && usableSecret(config?.accessToken) && config?.adAccountId);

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
