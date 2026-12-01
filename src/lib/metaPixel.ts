/**
 * Meta Pixel & Conversions API (CAPI) client-side bridge
 * Handles PageView, ViewContent, Lead events with deduplication eventId,
 * fbevents.js loading, cookie extraction (_fbp/_fbc), and UTM/stream session persistence.
 */

declare global {
  interface Window {
    fbq?: any;
    _fbq?: any;
  }
}

const AFFILIATE_SESSION_STORAGE_KEY = 'oms_affiliate_attribution';
const UTM_SESSION_STORAGE_KEY = 'oms_utm_attribution';
const STREAM_CLICK_SESSION_KEY = 'oms_stream_click_tracked';

let initializedPixelId: string | null = null;
let fbeventsLoaded = false;

export interface UtmTrackingParams {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  metaCampaignId?: string;
  metaAdsetId?: string;
  metaAdId?: string;
  fbclid?: string;
  referrer?: string;
  landingPage?: string;
}

export interface AffiliateTrackingParams {
  ref?: string;
  aff?: string;
  stream?: string;
  sub1?: string;
  sub2?: string;
}

export function getMetaBrowserCookies(): { fbp?: string; fbc?: string } {
  if (typeof document === 'undefined' || !document.cookie) return {};
  const cookies = document.cookie.split(';');
  let fbp: string | undefined;
  let fbc: string | undefined;

  for (const item of cookies) {
    const idx = item.indexOf('=');
    if (idx <= 0) continue;
    const key = item.slice(0, idx).trim();
    const val = item.slice(idx + 1).trim();
    if (!val) continue;
    if (key === '_fbp') fbp = decodeURIComponent(val);
    if (key === '_fbc') fbc = decodeURIComponent(val);
  }

  return { fbp, fbc };
}

export function initMetaPixel(pixelId?: string) {
  const cleanId = (pixelId || '').trim();
  if (!cleanId || typeof window === 'undefined') return;
  if (initializedPixelId === cleanId) return;

  if (!window.fbq) {
    const fbq: any = function (...args: any[]) {
      if (fbq.callMethod) {
        fbq.callMethod.apply(fbq, args);
      } else {
        fbq.queue.push(args);
      }
    };
    window.fbq = fbq;
    if (!window._fbq) window._fbq = fbq;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    fbq.queue = [];
  }

  // Inject official Meta Pixel script once for real numeric Pixel IDs
  if (!fbeventsLoaded && /^\d{10,20}$/.test(cleanId) && typeof document !== 'undefined') {
    const existingScript = document.querySelector('script[src*="connect.facebook.net"]');
    if (!existingScript) {
      const script = document.createElement('script');
      script.async = true;
      script.src = 'https://connect.facebook.net/en_US/fbevents.js';
      document.head.appendChild(script);
    }
    fbeventsLoaded = true;
  }

  initializedPixelId = cleanId;
  window.fbq('init', cleanId);
  trackPixelEvent('PageView');
}

export function generateEventId(prefix = 'evt'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

export function getUrlParam(name: string): string | null {
  if (typeof window === 'undefined') return null;
  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get(name);
}

export function extractUtmParams(): UtmTrackingParams {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);

  const urlPayload: UtmTrackingParams = {
    utmSource: (params.get('utm_source') || '').trim() || undefined,
    utmMedium: (params.get('utm_medium') || '').trim() || undefined,
    utmCampaign: (params.get('utm_campaign') || '').trim() || undefined,
    utmContent: (params.get('utm_content') || '').trim() || undefined,
    utmTerm: (params.get('utm_term') || '').trim() || undefined,
    metaCampaignId: (params.get('campaign_id') || '').trim() || undefined,
    metaAdsetId: (params.get('adset_id') || '').trim() || undefined,
    metaAdId: (params.get('ad_id') || '').trim() || undefined,
    fbclid: (params.get('fbclid') || '').trim() || undefined,
  };

  const hasUrlUtm = Boolean(
    urlPayload.utmSource ||
      urlPayload.utmMedium ||
      urlPayload.utmCampaign ||
      urlPayload.utmContent ||
      urlPayload.utmTerm ||
      urlPayload.metaCampaignId ||
      urlPayload.metaAdsetId ||
      urlPayload.metaAdId ||
      urlPayload.fbclid
  );

  let saved: UtmTrackingParams = {};
  try {
    const raw = window.sessionStorage.getItem(UTM_SESSION_STORAGE_KEY);
    if (raw) {
      saved = (JSON.parse(raw) as UtmTrackingParams) || {};
    }
  } catch {
    // Ignore storage errors
  }

  const merged: UtmTrackingParams = {
    utmSource: urlPayload.utmSource || saved.utmSource,
    utmMedium: urlPayload.utmMedium || saved.utmMedium,
    utmCampaign: urlPayload.utmCampaign || saved.utmCampaign,
    utmContent: urlPayload.utmContent || saved.utmContent,
    utmTerm: urlPayload.utmTerm || saved.utmTerm,
    metaCampaignId: urlPayload.metaCampaignId || saved.metaCampaignId,
    metaAdsetId: urlPayload.metaAdsetId || saved.metaAdsetId,
    metaAdId: urlPayload.metaAdId || saved.metaAdId,
    fbclid: urlPayload.fbclid || saved.fbclid,
    referrer: document.referrer || saved.referrer || undefined,
    landingPage: hasUrlUtm ? window.location.href : saved.landingPage || window.location.href,
  };

  if (hasUrlUtm) {
    try {
      window.sessionStorage.setItem(UTM_SESSION_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage errors
    }
  }

  return merged;
}

export function extractAffiliateParams(): AffiliateTrackingParams {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  const urlRef = (params.get('ref') || '').trim();
  const urlAff = (params.get('aff') || '').trim();
  const urlStream = (params.get('stream') || '').trim();
  const urlSub1 = (params.get('sub1') || '').trim();
  const urlSub2 = (params.get('sub2') || '').trim();

  if (urlRef || urlAff || urlStream) {
    const payload: AffiliateTrackingParams = {
      ref: urlRef || undefined,
      aff: urlAff || undefined,
      stream: urlStream || undefined,
      sub1: urlSub1 || undefined,
      sub2: urlSub2 || undefined,
    };
    try {
      window.sessionStorage.setItem(AFFILIATE_SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
    return payload;
  }

  try {
    const saved = window.sessionStorage.getItem(AFFILIATE_SESSION_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as AffiliateTrackingParams;
      if (parsed && (parsed.ref || parsed.aff || parsed.stream)) {
        return {
          ref: parsed.ref || undefined,
          aff: parsed.aff || undefined,
          stream: parsed.stream || undefined,
          sub1: parsed.sub1 || undefined,
          sub2: parsed.sub2 || undefined,
        };
      }
    }
  } catch {
    // Ignore storage errors
  }

  return {};
}

export function trackPixelEvent(
  eventName: string,
  parameters: Record<string, any> = {},
  eventId?: string,
  options?: { skipServerTrack?: boolean }
) {
  if (typeof window === 'undefined') return;

  const eid = eventId || generateEventId(eventName.toLowerCase());
  const utm = extractUtmParams();
  const aff = extractAffiliateParams();
  const { fbp, fbc } = getMetaBrowserCookies();

  const pixelParams: Record<string, any> = { ...parameters };
  if (utm.utmSource && !pixelParams.utm_source) pixelParams.utm_source = utm.utmSource;
  if (utm.utmMedium && !pixelParams.utm_medium) pixelParams.utm_medium = utm.utmMedium;
  if (utm.utmCampaign && !pixelParams.utm_campaign) pixelParams.utm_campaign = utm.utmCampaign;
  if (aff.stream && !pixelParams.stream_code) pixelParams.stream_code = aff.stream;

  if (window.fbq) {
    window.fbq('track', eventName, pixelParams, { eventID: eid });
  }

  if (!options?.skipServerTrack) {
    // Notify server endpoint for CAPI deduplication (skipped when lead submit already fired server CAPI with this eventId)
    fetch('/api/tracking/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventName,
        eventId: eid,
        productSubdomain: parameters.content_category || '',
        productId: parameters.content_ids?.[0] ? Number(parameters.content_ids[0]) : null,
        fbclid: utm.fbclid || null,
        fbp: fbp || null,
        fbc: fbc || null,
        utmSource: utm.utmSource || null,
        utmMedium: utm.utmMedium || null,
        utmCampaign: utm.utmCampaign || null,
        streamCode: aff.stream || null,
        eventSourceUrl: window.location.href,
        value: typeof parameters.value === 'number' ? parameters.value : undefined,
        currency: parameters.currency || undefined,
        contentName: parameters.content_name || undefined,
      }),
    }).catch(() => {});
  }

  return eid;
}

export function trackStreamVisitOnce(): void {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  const streamCode = (params.get('stream') || '').trim();
  if (!streamCode) return;

  try {
    const already = window.sessionStorage.getItem(STREAM_CLICK_SESSION_KEY);
    if (already === streamCode) return;
    window.sessionStorage.setItem(STREAM_CLICK_SESSION_KEY, streamCode);
  } catch {
    // Ignore storage errors
  }

  fetch('/api/tracking/stream-click', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ streamCode }),
  }).catch(() => {});
}
