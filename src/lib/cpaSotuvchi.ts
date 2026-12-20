/**
 * Sotuvchi.com external CPA network (API v2). Only networks detected by isSotuvchiNetwork() use this;
 * 100k.uz keeps its Lead Source API and every other network the universal field-mapping integration.
 * Pure helpers shared by the server and the admin UI (no Node-only imports here).
 *
 * Two hosts:
 *   - sotuvchi.com/api/v2/...        → create orders (POST /order), offers (GET /getOffers)
 *   - apiv3.sotuvchi.com/api/v2/...  → read orders (GET /orders), me (GET /me), streams, webhooks
 * Auth: `Authorization: Bearer <api key>` header only (sent by the server, never by the browser).
 */

export const SOTUVCHI_ORDER_URL = 'https://sotuvchi.com/api/v2/order';
export const SOTUVCHI_OFFERS_URL = 'https://sotuvchi.com/api/v2/getOffers';
export const SOTUVCHI_V3_BASE = 'https://apiv3.sotuvchi.com/api/v2';
export const SOTUVCHI_ORDERS_URL = `${SOTUVCHI_V3_BASE}/orders`;
export const SOTUVCHI_ME_URL = `${SOTUVCHI_V3_BASE}/me`;

/** Signature header of every webhook: "t=<unix seconds>,v1=<hex HMAC-SHA256(secret, t + '.' + raw body)>" */
export const SOTUVCHI_SIGNATURE_HEADER = 'X-Sotuvchi-Signature';
/** Webhooks older / newer than this (seconds) are rejected (replay protection). */
export const SOTUVCHI_SIGNATURE_TOLERANCE_SEC = 300;
/** Offers list cache (minutes). */
export const SOTUVCHI_OFFERS_TTL_MIN = 15;

export const SOTUVCHI_EVENTS = [
  'order.status_changed',
  'offer.status_changed',
  'offer.price_changed',
  'ad.video_requested',
  'webhook.test',
] as const;

function hostOf(raw: string): string {
  try {
    return new URL(String(raw || '').trim()).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Sotuvchi.com: an API URL on sotuvchi.com, or the code "sotuvchi" (also "sotuvchi-2", ...) with no API URL
 * pointing elsewhere (a custom / proxy URL keeps the universal integration). Never 100k.uz / Alijahon.uz.
 */
export function isSotuvchiNetwork(n: { slug?: string | null; apiUrl?: string | null } | null | undefined): boolean {
  if (!n) return false;
  const host = hostOf(n.apiUrl || '');
  if (host === 'sotuvchi.com' || host.endsWith('.sotuvchi.com')) return true;
  if (String(n.apiUrl || '').trim()) return false;
  const slug = String(n.slug || '').trim().toLowerCase();
  return slug === 'sotuvchi' || slug.startsWith('sotuvchi-');
}

/** 998901234567 — digits only (accepts +998 90 123-45-67, 901234567, 8 90 ...). */
export function sotuvchiPhone(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 9) return `998${digits}`;
  if (digits.length === 12 && digits.startsWith('998')) return digits;
  if (digits.length === 10 && digits.startsWith('8')) return `998${digits.slice(1)}`;
  return digits;
}

// ------------------------------------------------------------------------------------------
// Region → region_id (1..14)
// ------------------------------------------------------------------------------------------

export const SOTUVCHI_REGIONS: ReadonlyArray<{ id: number; name: string }> = [
  { id: 1, name: 'Andijon' },
  { id: 2, name: 'Buxoro' },
  { id: 3, name: 'Farg‘ona' },
  { id: 4, name: 'Jizzax' },
  { id: 5, name: 'Namangan' },
  { id: 6, name: 'Navoiy' },
  { id: 7, name: 'Qashqadaryo' },
  { id: 8, name: 'Qoraqalpog‘iston' },
  { id: 9, name: 'Samarqand' },
  { id: 10, name: 'Sirdaryo' },
  { id: 11, name: 'Surxondaryo' },
  { id: 12, name: 'Toshkent shahri' },
  { id: 13, name: 'Toshkent viloyati' },
  { id: 14, name: 'Xorazm' },
];

const REGION_PATTERNS: ReadonlyArray<[number, RegExp]> = [
  [8, /qoraqalpog|qoraqalpoq|karakalpak|qaraqalpaq|каракалп|қорақалп|nukus|nókis|nokis|нукус/],
  [1, /andijon|andijan|андижан|андижон/],
  [2, /buxoro|bukhara|buhara|бухар|бухоро/],
  [3, /fargona|fergana|farg'ona|ферган|фаргона/],
  [4, /jizzax|jizzakh|jizax|джизак|жиззах/],
  [5, /namangan|наманган/],
  [6, /navoiy|navoi|навои|навоий/],
  [7, /qashqadaryo|kashkadar|qashqadar|кашкадар|қашқадар/],
  [9, /samarqand|samarkand|самарканд|самарқанд/],
  [10, /sirdaryo|syrdar|sirdar|сырдар|сирдар/],
  [11, /surxondaryo|surkhandar|surxondar|сурхандар|сурхондар/],
  [14, /xorazm|khorezm|xorezm|horazm|хорезм|хоразм/],
];

/** Viloyat name as typed / chosen on the order form → Sotuvchi region_id; null when unknown. */
export function sotuvchiRegionId(region: unknown): number | null {
  const s = String(region ?? '')
    .toLowerCase()
    .replace(/[‘’ʻʼ`´']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return null;
  for (const [id, re] of REGION_PATTERNS) if (re.test(s)) return id;
  if (/toshkent|tashkent|ташкент|тошкент/.test(s)) {
    // "Toshkent viloyati" / "Ташкентская область" → 13; the city (or plain "Toshkent") → 12
    return /viloyat|oblast|област|обл\.|вилоят|region/.test(s) ? 13 : 12;
  }
  return null;
}

// ------------------------------------------------------------------------------------------
// POST /order
// ------------------------------------------------------------------------------------------

export interface SotuvchiOrderInput {
  offerId: string | number | null | undefined;
  phone: string;
  name?: string | null;
  /** Sotuvchi stream (oqim) code */
  stream?: string | null;
  /** Our order id */
  externalId?: string | null;
  region?: string | null;
  ip?: string | null;
  clickId?: string | null;
  fbclid?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  userAgent?: string | null;
  eventSourceUrl?: string | null;
  adId?: string | null;
  adSource?: string | null;
  campaignId?: string | null;
  adsetId?: string | null;
  adVideoUrl?: string | null;
}

/** JSON body for POST https://sotuvchi.com/api/v2/order. Empty optional fields are left out. */
export function buildSotuvchiOrderPayload(input: SotuvchiOrderInput): { payload?: Record<string, string | number>; error?: string } {
  const offerRaw = String(input.offerId ?? '').trim();
  if (!/^\d{1,12}$/.test(offerRaw)) {
    return { error: 'Sotuvchi.com offer_id raqam bo‘lishi kerak: mahsulot bog‘lamasida "Offer ID" ni kiriting.' };
  }
  const phone = sotuvchiPhone(input.phone);
  if (!/^998\d{9}$/.test(phone)) return { error: `Telefon raqami noto‘g‘ri (${phone || 'bo‘sh'}): 998XXXXXXXXX formatida bo‘lishi kerak.` };
  const payload: Record<string, string | number> = { offer_id: Number(offerRaw), phone };
  const put = (key: string, value: unknown, max = 500) => {
    const v = typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
    if (v) payload[key] = v.slice(0, max);
  };
  put('name', input.name, 120);
  put('stream', input.stream, 120);
  put('external_id', input.externalId, 120);
  const regionId = sotuvchiRegionId(input.region);
  if (regionId) payload.region_id = regionId;
  put('ip', input.ip, 64);
  put('click_id', input.clickId, 120);
  put('fbclid', input.fbclid);
  put('fbp', input.fbp, 200);
  put('fbc', input.fbc);
  put('client_ua', input.userAgent);
  put('event_source_url', input.eventSourceUrl, 1000);
  put('ad_id', input.adId, 120);
  put('ad_source', input.adSource, 120);
  put('campaign_id', input.campaignId, 120);
  put('adset_id', input.adsetId, 120);
  put('ad_video_url', input.adVideoUrl, 1000);
  return { payload };
}

/** Human (Uzbek) explanation of a Sotuvchi `code`; the raw `message` only goes to the log. */
export const SOTUVCHI_CODE_TEXTS: Record<string, string> = {
  duplicate_order: 'Buyurtma Sotuvchi.com da allaqachon qabul qilingan (dublikat) — qayta yuborilmadi.',
  offer_stopped: 'Offer Sotuvchi.com da to‘xtatilgan — buyurtma qabul qilinmadi.',
  offer_unavailable: 'Offer hozir mavjud emas (buyurtma qabul qilmayapti).',
  offer_not_found: 'Offer topilmadi: "Offer ID" noto‘g‘ri.',
  offer_not_available: 'Offer sizning hisobingiz uchun mavjud emas (ruxsat yo‘q).',
  invalid_phone: 'Telefon raqami noto‘g‘ri — Sotuvchi.com qabul qilmadi.',
  phone_blacklisted: 'Telefon raqami Sotuvchi.com qora ro‘yxatida.',
  rate_limited: 'So‘rovlar limiti oshdi (429) — keyinroq qayta urinib ko‘ring.',
  unauthorized: 'API kalit (Bearer token) noto‘g‘ri yoki muddati o‘tgan.',
  forbidden: 'API kalitga bu amal uchun ruxsat yo‘q.',
  validation_error: 'So‘rov maydonlari noto‘g‘ri.',
};

export type SotuvchiOrderOutcome = 'created' | 'duplicate' | 'failed';

export interface SotuvchiOrderVerdict {
  outcome: SotuvchiOrderOutcome;
  externalId: string | null;
  code: string;
  /** Short explanation for the admin (Uzbek) */
  reason: string;
  /** Raw `message` from Sotuvchi (log only) */
  message: string;
  warnings: string[];
  /** offer_stopped → admin warning */
  offerStopped: boolean;
  rateLimited: boolean;
}

export function parseJsonSafe(text: string): any {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function scalarId(...vals: unknown[]): string | null {
  for (const v of vals) {
    if ((typeof v === 'string' && v.trim()) || (typeof v === 'number' && Number.isFinite(v))) return String(v).trim().slice(0, 120);
  }
  return null;
}

/** `code` from {code}, {error: {code}}, {error: "code"} or {errors: [{code}]} */
export function sotuvchiCode(json: any): string {
  if (!json || typeof json !== 'object') return '';
  const c =
    json.code ??
    (json.error && typeof json.error === 'object' ? json.error.code : undefined) ??
    (typeof json.error === 'string' && /^[a-z_]{3,60}$/.test(json.error) ? json.error : undefined) ??
    (Array.isArray(json.errors) && json.errors[0] && typeof json.errors[0] === 'object' ? json.errors[0].code : undefined);
  return typeof c === 'string' ? c.trim().toLowerCase().slice(0, 60) : '';
}

export function sotuvchiMessage(json: any): string {
  if (!json || typeof json !== 'object') return '';
  const m = json.message ?? (json.error && typeof json.error === 'object' ? json.error.message : undefined) ?? json.detail;
  if (typeof m === 'string') return m.slice(0, 300);
  if (json.errors) {
    try {
      return JSON.stringify(json.errors).slice(0, 300);
    } catch {
      return '';
    }
  }
  return '';
}

function warningsOf(json: any): string[] {
  const w = json && typeof json === 'object' ? json.warnings ?? json.data?.warnings : null;
  if (!w) return [];
  const list = Array.isArray(w) ? w : [w];
  return list
    .map(x => (typeof x === 'string' ? x : x && typeof x === 'object' ? String(x.code || x.message || JSON.stringify(x)) : ''))
    .filter(Boolean)
    .map(x => x.slice(0, 200))
    .slice(0, 10);
}

/** Branches on HTTP status + `code` (never on `message`). */
export function interpretSotuvchiOrderResponse(httpStatus: number, text: string): SotuvchiOrderVerdict {
  const json = parseJsonSafe(text);
  const code = sotuvchiCode(json);
  const message = sotuvchiMessage(json);
  const data = json && typeof json === 'object' && json.data && typeof json.data === 'object' ? json.data : null;
  const externalId = scalarId(json?.id, data?.id, json?.order_id, data?.order_id);
  const warnings = warningsOf(json);
  const base = { externalId, code, message, warnings, offerStopped: false, rateLimited: false };
  const explain = (fallback: string) => SOTUVCHI_CODE_TEXTS[code] || fallback;

  if (httpStatus === 409 || code === 'duplicate_order') {
    return { ...base, outcome: 'duplicate', code: code || 'duplicate_order', reason: SOTUVCHI_CODE_TEXTS.duplicate_order };
  }
  if (httpStatus >= 200 && httpStatus < 300) {
    if (json && typeof json === 'object' && json.ok === false) {
      return { ...base, outcome: 'failed', reason: explain(`Sotuvchi.com rad etdi${code ? ` (${code})` : ''}`) };
    }
    if (!externalId) {
      return { ...base, outcome: 'failed', reason: `Sotuvchi.com HTTP ${httpStatus} qaytardi, lekin buyurtma id si yo‘q — buyurtma yaratilmadi.` };
    }
    return { ...base, outcome: 'created', reason: '' };
  }
  if (httpStatus === 429 || code === 'rate_limited') {
    return { ...base, outcome: 'failed', code: code || 'rate_limited', rateLimited: true, reason: SOTUVCHI_CODE_TEXTS.rate_limited };
  }
  if (httpStatus === 401) return { ...base, outcome: 'failed', code: code || 'unauthorized', reason: SOTUVCHI_CODE_TEXTS.unauthorized };
  if (httpStatus === 403) return { ...base, outcome: 'failed', code: code || 'forbidden', reason: explain(SOTUVCHI_CODE_TEXTS.forbidden) };
  if (code === 'offer_stopped') return { ...base, outcome: 'failed', offerStopped: true, reason: SOTUVCHI_CODE_TEXTS.offer_stopped };
  return {
    ...base,
    outcome: 'failed',
    reason: `HTTP ${httpStatus}${code ? ` [${code}]` : ''}: ${explain(httpStatus === 404 ? 'Offer topilmadi.' : httpStatus === 422 ? 'Sotuvchi.com buyurtmani qabul qilmadi.' : 'Sotuvchi.com xato qaytardi.')}`,
  };
}

/** Retry-After (seconds or HTTP date) → milliseconds, capped; null when absent. */
export function retryAfterMs(header: string | null | undefined, capMs = 30_000, nowMs = Date.now()): number | null {
  const raw = String(header ?? '').trim();
  if (!raw) return null;
  let ms: number;
  if (/^\d+(\.\d+)?$/.test(raw)) ms = Number(raw) * 1000;
  else {
    const at = Date.parse(raw);
    if (!Number.isFinite(at)) return null;
    ms = at - nowMs;
  }
  return Math.max(0, Math.min(capMs, Math.round(ms)));
}

// ------------------------------------------------------------------------------------------
// Webhook signature header + order status mapping
// ------------------------------------------------------------------------------------------

/** "t=1700000000,v1=abc..." → { t, v1: [hex...] } (several v1 entries are allowed during secret rotation). */
export function parseSotuvchiSignature(header: unknown): { t: string; v1: string[] } | null {
  const raw = typeof header === 'string' ? header.trim() : '';
  if (!raw) return null;
  let t = '';
  const v1: string[] = [];
  for (const part of raw.split(',')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === 't') t = v;
    else if (k === 'v1' && /^[0-9a-fA-F]{64}$/.test(v)) v1.push(v.toLowerCase());
  }
  if (!/^\d{9,12}$/.test(t) || v1.length === 0) return null;
  return { t, v1 };
}

export function isFreshSotuvchiTimestamp(t: string, nowMs = Date.now(), toleranceSec = SOTUVCHI_SIGNATURE_TOLERANCE_SEC): boolean {
  const n = Number(t);
  return Number.isFinite(n) && Math.abs(nowMs / 1000 - n) <= toleranceSec;
}

export const SOTUVCHI_ORDER_STATUSES = ['new', 'confirmed', 'sent', 'delivered', 'paid', 'cancelled', 'returned', 'trash'] as const;
export type SotuvchiOrderStatus = (typeof SOTUVCHI_ORDER_STATUSES)[number];

export interface SotuvchiStatusUpdate {
  /** Site CPA status (hold / approved / cancelled) */
  cpaStatus: 'hold' | 'approved' | 'cancelled';
  /** Site order status */
  leadStatus: string;
  payout: number | null;
}

const FINAL_OK = 'Yakunlandi';
const CANCELLED = 'Bekor qilindi';

/**
 * Sotuvchi status → site statuses:
 *   new → hold (status unchanged) · confirmed → Tasdiqlandi · sent → Yetkazishga berildi
 *   delivered / paid → Yakunlandi (paid also stores pay_for) · cancelled / returned / trash → Bekor qilindi
 *   null / unknown → nothing changes (order is still under internal review).
 * Never moves a completed order back to an earlier stage.
 */
export function sotuvchiStatusUpdate(
  rawStatus: unknown,
  currentLeadStatus: string,
  currentPayout: number,
  payFor: number | null
): SotuvchiStatusUpdate | null {
  if (rawStatus === null || rawStatus === undefined) return null;
  const s = String(rawStatus).trim().toLowerCase();
  const done = currentLeadStatus === FINAL_OK;
  switch (s) {
    case 'new':
      return { cpaStatus: 'hold', leadStatus: currentLeadStatus, payout: null };
    case 'confirmed':
    case 'accepted':
      return {
        cpaStatus: 'approved',
        leadStatus: currentLeadStatus === 'Yangi' || currentLeadStatus === 'Bog‘lanildi' || currentLeadStatus === CANCELLED ? 'Tasdiqlandi' : currentLeadStatus,
        payout: payFor,
      };
    case 'sent':
      return { cpaStatus: 'approved', leadStatus: done ? currentLeadStatus : 'Yetkazishga berildi', payout: payFor };
    case 'delivered':
      return { cpaStatus: 'approved', leadStatus: FINAL_OK, payout: payFor };
    case 'paid':
      return { cpaStatus: 'approved', leadStatus: FINAL_OK, payout: payFor ?? currentPayout };
    case 'cancelled':
    case 'canceled':
    case 'returned':
    case 'trash':
      return { cpaStatus: 'cancelled', leadStatus: CANCELLED, payout: 0 };
    default:
      return null;
  }
}

export interface SotuvchiOffer {
  id: string;
  name: string;
  /** open | out_of_stock | stopped | other */
  status: string;
  price: number | null;
  payFor: number | null;
  acceptingOrders: boolean | null;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(typeof v === 'string' ? v.replace(/\s/g, '').replace(',', '.') : v);
  return Number.isFinite(n) ? n : null;
}

/** getOffers answer (array, {data: [...]}, {offers: [...]}) → normalized list (max 500). */
export function normalizeSotuvchiOffers(json: any): SotuvchiOffer[] {
  const list: any[] = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : Array.isArray(json?.offers) ? json.offers : Array.isArray(json?.items) ? json.items : [];
  return list
    .filter(o => o && typeof o === 'object')
    .slice(0, 500)
    .map(o => {
      const status = String(o.status ?? o.state ?? '').trim().toLowerCase();
      const accepting = typeof o.accepting_orders === 'boolean' ? o.accepting_orders : null;
      return {
        id: String(o.id ?? o.offer_id ?? '').slice(0, 40),
        name: String(o.name ?? o.title ?? '').slice(0, 200),
        status: status || (accepting === false ? 'stopped' : accepting === true ? 'open' : ''),
        price: num(o.price),
        payFor: num(o.pay_for ?? o.payout),
        acceptingOrders: accepting,
      };
    })
    .filter(o => o.id);
}

/** Orders page of GET /orders: items + next_cursor. */
export function normalizeSotuvchiOrdersPage(json: any): { items: any[]; nextCursor: string | null } {
  const items: any[] = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : Array.isArray(json?.orders) ? json.orders : Array.isArray(json?.items) ? json.items : [];
  const raw = json && typeof json === 'object' && !Array.isArray(json) ? json.next_cursor ?? json.meta?.next_cursor ?? json.pagination?.next_cursor : null;
  const nextCursor = raw === null || raw === undefined || raw === '' ? null : String(raw).slice(0, 500);
  return { items: items.filter(x => x && typeof x === 'object'), nextCursor };
}

export function parseSotuvchiPayout(raw: unknown): number | null {
  const n = num(raw);
  return n !== null && n >= 0 && n < 100_000_000 ? n : null;
}
