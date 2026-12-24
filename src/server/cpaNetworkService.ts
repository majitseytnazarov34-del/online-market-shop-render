/**
 * Universal external CPA network integration (100k.uz, Alijahon.uz, Sotuvchi.com, Xavi.uz, ...).
 *
 * ADMIN ONLY: only the site owner (SUPER_ADMIN, or an admin granted `cpa_networks.manage`) manages
 * networks, their products and commissions. Partners (affiliates) and merchants never see them:
 * external products are removed from partner offers / streams and earn no partner commission.
 *
 * Order flow for a product linked to a network:
 *   1. the order is saved in our DB (with a unique click_id) and Meta Pixel + CAPI "Lead" fire as usual
 *   2. mode "api"      → the order is sent to the network API in the background (logged in cpa_deliveries,
 *                        retry button in the admin panel)
 *      mode "redirect" → the buyer is sent to the network stream link with click_id appended
 *   3. the network calls /api/cpa/postback?network=…&secret=…&click_id=…&status=…&payout=…
 *      → order status and the admin's real commission income are updated
 */
import crypto from 'crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { cpaDeliveries, cpaNetworks, externalCpaProducts, integrationLogs, leads, ownerStreams, products } from '../db/schema.ts';
import { buildYuboramanPayload, YUBORAMAN_WEBHOOK_URL, type YuboramanLeadInput } from './yuboramanService.ts';
import { resolveDeliveryChannel, type DeliveryChannel } from '../lib/deliveryChannel.ts';
import { nextSecretValue, secretHint } from './metaService.ts';
import {
  build100kWebhookUrl,
  hundredkEndpointKind,
  is100kNetwork,
  HUNDREDK_TARGET_ENDPOINT,
} from '../lib/cpa100k.ts';
import { interpretSotuvchiOrderResponse, isSotuvchiNetwork, SOTUVCHI_ORDER_URL } from '../lib/cpaSotuvchi.ts';
import {
  addNetworkAlert,
  buildSotuvchiOrderRequest,
  checkSotuvchiConnection,
  parseNetworkAlerts,
  sotuvchiCall,
} from './sotuvchiService.ts';
import { isCpaOutboundDisabled, logDryRunSkip } from './cpaOutbound.ts';

export type CpaNetworkRow = typeof cpaNetworks.$inferSelect;
export type ExternalCpaProductRow = typeof externalCpaProducts.$inferSelect;
export type CpaMode = 'api' | 'redirect';
export type CpaPostbackStatus = 'approved' | 'hold' | 'cancelled';

export const CPA_NETWORKS_PERMISSION = 'cpa_networks.manage';

/** Site owner check: the whole module (UI + every API) is SUPER_ADMIN only — no grantable permission. */
export function canManageCpaNetworks(user: { role?: string; permissions?: string[] } | null | undefined): boolean {
  return Boolean(user && user.role === 'SUPER_ADMIN');
}

export const CPA_AUTH_TYPES = ['none', 'api_key', 'bearer', 'custom_header', 'query_param', 'basic'] as const;
export type CpaAuthType = (typeof CPA_AUTH_TYPES)[number];

/** Rows saved before auth_type existed: a header name meant "send the token in that header". */
export function resolveCpaAuthType(n: { authType?: string | null; authHeaderName?: string | null }): CpaAuthType {
  const t = String(n.authType || '');
  if ((CPA_AUTH_TYPES as readonly string[]).includes(t)) return t as CpaAuthType;
  return (n.authHeaderName || '').trim() ? 'custom_header' : 'none';
}

export type CpaDeliveryStatus = 'pending' | 'sent' | 'failed' | 'redirected' | 'skipped';
export const CPA_DELIVERY_STATUSES: CpaDeliveryStatus[] = ['pending', 'sent', 'failed', 'redirected', 'skipped'];

export function cpaIdempotencyKey(leadId: number, networkId: number): string {
  return `${leadId}:${networkId}`;
}

/** Our order fields that can be mapped to a network's parameter names. */
export const CPA_CANONICAL_FIELDS = [
  'order_id',
  'name',
  'phone',
  'region',
  'address',
  'offer_id',
  'external_product_id',
  'flow_id',
  'click_id',
  'quantity',
  'price',
  'total',
  'product_title',
  'sku',
  'stream',
  'ip',
  'user_agent',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
] as const;

/** Optional fields are left out of the request when the order has no value for them. */
const OPTIONAL_CANONICAL_FIELDS = new Set<string>([
  'address', 'external_product_id', 'flow_id', 'sku', 'stream', 'ip', 'user_agent',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
]);
export type CpaCanonicalField = (typeof CPA_CANONICAL_FIELDS)[number];

/** Mapping a new network starts with (every order detail the networks usually expect). */
export const DEFAULT_FIELD_MAPPING: Record<string, string> = {
  order_id: 'order_id',
  name: 'name',
  phone: 'phone',
  region: 'region',
  offer_id: 'offer_id',
  external_product_id: 'product_id',
  flow_id: 'flow_id',
  click_id: 'click_id',
  quantity: 'quantity',
  total: 'total',
  product_title: 'product_name',
  sku: 'sku',
  stream: 'stream',
  utm_source: 'utm_source',
  utm_campaign: 'utm_campaign',
};

export const PHONE_FORMATS = ['plus998', '998', 'local9'] as const;
export type PhoneFormat = (typeof PHONE_FORMATS)[number];

export interface CpaOrderContext {
  /** Our order id (lead UUID) — stable across retries */
  orderId?: string;
  name: string;
  phone: string; // normalized +998XXXXXXXXX
  region?: string | null;
  address?: string | null;
  offerId: string;
  externalProductId?: string | null;
  flowId?: string | null;
  sku?: string | null;
  /** Stream / UTM source code the order came from */
  stream?: string | null;
  clickId: string;
  quantity: number;
  price: number;
  total: number;
  productTitle: string;
  ip?: string | null;
  userAgent?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  utmTerm?: string | null;
}

// ------------------------------------------------------------------------------------------
// Small pure helpers (unit tested)
// ------------------------------------------------------------------------------------------

export function generateClickId(): string {
  return `ck${Date.now().toString(36)}${crypto.randomBytes(6).toString('hex')}`;
}

export function generatePostbackSecret(): string {
  return crypto.randomBytes(16).toString('hex');
}

export function normalizeCpaSlug(raw: unknown): string {
  return String(raw ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

export function formatPhoneForNetwork(phone: string, format: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  const local = digits.startsWith('998') ? digits.slice(3) : digits;
  if (format === '998') return `998${local}`;
  if (format === 'local9') return local;
  return `+998${local}`;
}

export function safeJsonObject(raw: unknown): Record<string, string> {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = raw.trim() ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const key = String(k).trim();
    if (!key || key.length > 80) continue;
    if (v === null || v === undefined) continue;
    out[key] = String(v).slice(0, 500);
  }
  return out;
}

function placeholderValues(ctx: CpaOrderContext, extras: Record<string, string> = {}): Record<string, string> {
  return {
    click_id: ctx.clickId,
    sub_id: ctx.clickId,
    offer_id: ctx.offerId,
    order_id: ctx.orderId || '',
    product_id: ctx.externalProductId || '',
    flow_id: ctx.flowId || '',
    utm_source: ctx.utmSource || '',
    utm_medium: ctx.utmMedium || '',
    utm_campaign: ctx.utmCampaign || '',
    ...extras,
  };
}

/** Replaces {name} placeholders; unknown placeholders are left as they are. */
export function renderCpaTemplate(template: string, values: Record<string, string>, encode = false): string {
  return String(template || '').replace(/\{([a-z0-9_]+)\}/gi, (match, key: string) => {
    const k = key.toLowerCase();
    if (!(k in values)) return match;
    return encode ? encodeURIComponent(values[k]) : values[k];
  });
}

/** Only http(s); in production also no localhost / private network targets (admin-entered URLs). */
export function isAllowedOutboundUrl(raw: string, production = process.env.NODE_ENV === 'production'): boolean {
  let url: URL;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  if (!url.hostname) return false;
  if (!production) return true;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return false;
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(host)) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
  // IPv6 literals (::1, fc00::/7, fe80::/10, ...) are never needed for a CPA network API
  if (host.includes(':')) return false;
  return true;
}

export function canonicalFieldValue(field: string, ctx: CpaOrderContext, phoneFormat: string): string {
  switch (field) {
    case 'order_id':
      return ctx.orderId || '';
    case 'name':
      return ctx.name;
    case 'phone':
      return formatPhoneForNetwork(ctx.phone, phoneFormat);
    case 'region':
      return ctx.region || '';
    case 'address':
      return ctx.address || ctx.region || '';
    case 'offer_id':
      return ctx.offerId;
    case 'external_product_id':
      return ctx.externalProductId || '';
    case 'flow_id':
      return ctx.flowId || '';
    case 'sku':
      return ctx.sku || '';
    case 'stream':
      return ctx.stream || '';
    case 'click_id':
      return ctx.clickId;
    case 'quantity':
      return String(ctx.quantity);
    case 'price':
      return String(ctx.price);
    case 'total':
      return String(ctx.total);
    case 'product_title':
      return ctx.productTitle;
    case 'ip':
      return ctx.ip || '';
    case 'user_agent':
      return ctx.userAgent || '';
    case 'utm_source':
      return ctx.utmSource || '';
    case 'utm_medium':
      return ctx.utmMedium || '';
    case 'utm_campaign':
      return ctx.utmCampaign || '';
    case 'utm_content':
      return ctx.utmContent || '';
    case 'utm_term':
      return ctx.utmTerm || '';
    default:
      return '';
  }
}

export interface BuiltCpaRequest {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
  /** What was sent, with the auth token replaced by *** (stored in the delivery log). */
  summary: string;
}

export function buildCpaApiRequest(
  network: Pick<
    CpaNetworkRow,
    'apiUrl' | 'httpMethod' | 'bodyFormat' | 'authHeaderName' | 'authToken' | 'fieldMapping' | 'extraParams' | 'phoneFormat'
  > & { authType?: string | null; authUsername?: string | null },
  ctx: CpaOrderContext,
  options: { extraPayload?: string | Record<string, unknown> | null; idempotencyKey?: string | null } = {}
): BuiltCpaRequest {
  const token = network.authToken || '';
  const values = placeholderValues(ctx, { api_key: token, token });
  const params: Record<string, string> = {};

  const mapping = safeJsonObject(network.fieldMapping);
  for (const field of CPA_CANONICAL_FIELDS) {
    const target = (mapping[field] || '').trim();
    if (!target) continue;
    const value = canonicalFieldValue(field, ctx, network.phoneFormat);
    if (value === '' && OPTIONAL_CANONICAL_FIELDS.has(field)) continue;
    params[target] = value;
  }
  for (const [key, template] of Object.entries(safeJsonObject(network.extraParams))) {
    params[key] = renderCpaTemplate(template, values);
  }
  // product binding parameters override the network-wide ones
  for (const [key, template] of Object.entries(safeJsonObject(options.extraPayload ?? '{}'))) {
    params[key] = renderCpaTemplate(template, values);
  }

  const method: 'GET' | 'POST' = network.httpMethod === 'GET' ? 'GET' : 'POST';
  const headers: Record<string, string> = { Accept: 'application/json, text/plain, */*' };
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

  const authType = resolveCpaAuthType(network);
  const keyName = (network.authHeaderName || '').trim();
  const secretHeaders = new Set<string>();
  let queryAuth: [string, string] | null = null;
  if (token) {
    if (authType === 'bearer') {
      headers.Authorization = /^bearer\s/i.test(token) ? token : `Bearer ${token}`;
      secretHeaders.add('Authorization');
    } else if (authType === 'api_key' || authType === 'custom_header') {
      const name = keyName && /^[A-Za-z0-9-]{1,64}$/.test(keyName) ? keyName : authType === 'api_key' ? 'X-Api-Key' : '';
      if (name) {
        headers[name] = token;
        secretHeaders.add(name);
      }
    } else if (authType === 'basic') {
      headers.Authorization = `Basic ${Buffer.from(`${network.authUsername || ''}:${token}`, 'utf8').toString('base64')}`;
      secretHeaders.add('Authorization');
    } else if (authType === 'query_param') {
      const name = keyName && /^[A-Za-z0-9_.-]{1,64}$/.test(keyName) ? keyName : 'api_key';
      queryAuth = [name, token];
    }
  }

  let url = renderCpaTemplate(network.apiUrl, values, true);
  if (queryAuth) {
    const u = new URL(url);
    u.searchParams.set(queryAuth[0], queryAuth[1]);
    url = u.toString();
  }
  let body: string | undefined;
  if (method === 'GET') {
    const u = new URL(url);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    url = u.toString();
  } else if (network.bodyFormat === 'form') {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(params).toString();
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(params);
  }

  const secrets = token && token.length >= 4
    ? Array.from(new Set([token, encodeURIComponent(token), new URLSearchParams({ t: token }).toString().slice(2)]))
    : [];
  const mask = (text: string) => secrets.reduce((acc, sec) => acc.split(sec).join('***'), text);
  const shownHeaders = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, secretHeaders.has(k) ? '***' : v]));
  const summary = mask(`${method} ${url}\n${JSON.stringify(shownHeaders)}${body ? `\n${body}` : ''}`).slice(0, 4000);

  return { url, method, headers, body, summary };
}

// ------------------------------------------------------------------------------------------
// 100k.uz Lead Source API (only for is100kNetwork(); other networks use buildCpaApiRequest)
// ------------------------------------------------------------------------------------------

/** Values for integration field templates ({name}, {phone}, ...): every order detail as text. */
export function richOrderValues(ctx: CpaOrderContext): Record<string, string> {
  return {
    name: ctx.name || '',
    phone: formatPhoneForNetwork(ctx.phone, 'plus998'),
    region: ctx.region || '',
    address: ctx.address || ctx.region || '',
    quantity: String(ctx.quantity ?? ''),
    price: String(ctx.price ?? ''),
    total: String(ctx.total ?? ''),
    product_title: ctx.productTitle || '',
    order_id: ctx.orderId || '',
    click_id: ctx.clickId || '',
    offer_id: ctx.offerId || '',
    stream_id: String(ctx.flowId || ctx.offerId || ''),
    sku: ctx.sku || '',
    stream: ctx.stream || '',
    utm_source: ctx.utmSource || '',
    utm_medium: ctx.utmMedium || '',
    utm_campaign: ctx.utmCampaign || '',
    utm_content: ctx.utmContent || '',
    utm_term: ctx.utmTerm || '',
  };
}

/** stream_id: product binding "Oqim ID" (external_flow_id), otherwise its offer id. Digits go as a number. */
export function hundredkStreamId(ctx: Pick<CpaOrderContext, 'flowId' | 'offerId'>): string | number {
  const raw = String(ctx.flowId || ctx.offerId || '').trim();
  return /^\d{1,15}$/.test(raw) ? Number(raw) : raw;
}

export function build100kRequest(
  network: Pick<CpaNetworkRow, 'apiUrl' | 'authToken'> & { authUsername?: string | null },
  ctx: CpaOrderContext,
  options: { idempotencyKey?: string | null; extra?: Record<string, string> | null } = {}
): BuiltCpaRequest {
  const url = String(network.apiUrl || '').trim() || HUNDREDK_TARGET_ENDPOINT;
  const phone = formatPhoneForNetwork(ctx.phone, 'plus998');
  const streamId = hundredkStreamId(ctx);
  const name = String(ctx.name || '').trim();
  const payload: Record<string, unknown> =
    hundredkEndpointKind(url) === 'leads'
      ? { customer_name: name || 'Mijoz', customer_phone: phone, stream_id: streamId }
      : { customer_phone: phone, stream_id: streamId, ...(name ? { client_full_name: name } : {}) };
  // Extra lead fields from the integration ("+ Maydon qo‘shish"); they may also override the defaults
  for (const [key, value] of Object.entries(options.extra || {})) {
    if (!/^[A-Za-z0-9_.\-]{1,64}$/.test(key) || value === '') continue;
    payload[key] = key === 'stream_id' && /^\d{1,15}$/.test(value) ? Number(value) : value;
  }

  const username = String(network.authUsername || '');
  const password = String(network.authToken || '');
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    // Credentials only in the Authorization header — never in the JSON body, URL or query string
    Authorization: `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`,
  };
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  const body = JSON.stringify(payload);
  const shown = { ...headers, Authorization: `Basic *** (${username ? `${username.slice(0, 2)}…` : 'username yo‘q'})` };
  const summary = `POST ${url}\n${JSON.stringify(shown)}\n${body}`.slice(0, 4000);
  return { url, method: 'POST', headers, body, summary };
}

/**
 * 100k.uz answer: 2xx with data.order_id (target endpoint) or data.id / order_id (leads endpoint).
 * A 2xx with a null id means 100k.uz did NOT create the order — that is reported as a failure.
 */
export function interpret100kResponse(httpStatus: number, text: string): { ok: boolean; externalId: string | null; reason: string } {
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  const pickId = (...vals: unknown[]) => {
    for (const v of vals) if ((typeof v === 'string' && v.trim()) || (typeof v === 'number' && Number.isFinite(v))) return String(v).slice(0, 120);
    return null;
  };
  const data = json && typeof json === 'object' && json.data && typeof json.data === 'object' ? json.data : null;
  const externalId = pickId(data?.order_id, data?.id, json?.order_id, data?.lead_id);
  const message = (() => {
    if (!json || typeof json !== 'object') return '';
    const m = json.message ?? json.error ?? json.detail ?? json.errors;
    if (typeof m === 'string') return m;
    if (m && typeof m === 'object') {
      try {
        return JSON.stringify(m);
      } catch {
        return '';
      }
    }
    return '';
  })().slice(0, 300);

  if (httpStatus === 401 || httpStatus === 403) {
    return { ok: false, externalId, reason: `HTTP ${httpStatus}: 100k.uz Basic Auth login/paroli noto‘g‘ri yoki ruxsat yo‘q${message ? ` (${message})` : ''}` };
  }
  if (httpStatus < 200 || httpStatus >= 300) {
    return { ok: false, externalId, reason: `HTTP ${httpStatus}${message ? `: ${message}` : ''}` };
  }
  if (json && typeof json === 'object' && (json.success === false || json.ok === false)) {
    return { ok: false, externalId, reason: `100k.uz rad etdi${message ? `: ${message}` : ''}` };
  }
  if (!externalId) {
    return {
      ok: false,
      externalId: null,
      reason: `100k.uz HTTP ${httpStatus} qaytardi, lekin data.order_id = null — buyurtma 100k.uz da YARATILMADI${message ? ` (${message})` : ''}`,
    };
  }
  return { ok: true, externalId, reason: '' };
}

/** Network stream link + click_id. Uses {click_id} when present, otherwise appends ?<clickIdParam>=… */
export function buildCpaRedirectUrl(
  template: string,
  ctx: Pick<CpaOrderContext, 'clickId' | 'offerId' | 'utmSource' | 'utmMedium' | 'utmCampaign'>,
  clickIdParam: string
): string | null {
  const raw = String(template || '').trim();
  if (!raw) return null;
  const hasPlaceholder = /\{(click_id|sub_id)\}/i.test(raw);
  const rendered = renderCpaTemplate(raw, placeholderValues(ctx as CpaOrderContext), true);
  let url: URL;
  try {
    url = new URL(rendered);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!hasPlaceholder) {
    const param = /^[A-Za-z0-9_.-]{1,40}$/.test(clickIdParam || '') ? clickIdParam : 'click_id';
    url.searchParams.set(param, ctx.clickId);
  }
  return url.toString();
}

export function getByPath(obj: unknown, path: string): unknown {
  if (!path) return undefined;
  let cur: unknown = obj;
  for (const part of path.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** 2xx = accepted, unless the JSON body clearly says it failed (success:false / ok:false / status:"error"). */
export function interpretCpaApiResponse(
  httpStatus: number,
  text: string,
  responseIdPath = ''
): { ok: boolean; externalId: string | null; reason: string } {
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  const idValue = json && responseIdPath ? getByPath(json, responseIdPath) : undefined;
  const externalId =
    typeof idValue === 'string' || typeof idValue === 'number' ? String(idValue).slice(0, 120) : null;

  if (httpStatus < 200 || httpStatus >= 300) return { ok: false, externalId, reason: `HTTP ${httpStatus}` };
  if (json && typeof json === 'object') {
    const status = typeof json.status === 'string' ? json.status.toLowerCase() : '';
    if (json.success === false || json.ok === false || status === 'error' || status === 'fail' || status === 'failed') {
      const msg = typeof json.message === 'string' ? json.message : typeof json.error === 'string' ? json.error : '';
      return { ok: false, externalId, reason: msg ? `Tarmoq rad etdi: ${msg}`.slice(0, 300) : 'Tarmoq rad etdi' };
    }
  }
  return { ok: true, externalId, reason: '' };
}

const APPROVED_WORDS = new Set(['approved', 'approve', 'accepted', 'accept', 'confirmed', 'confirm', 'success', 'sale', 'paid', 'sold', 'delivered', 'completed', '1', 'tasdiqlandi']);
const HOLD_WORDS = new Set(['hold', 'pending', 'processing', 'new', 'wait', 'waiting', 'in_progress', '0', 'kutilmoqda']);
const CANCELLED_WORDS = new Set(['cancelled', 'canceled', 'cancel', 'rejected', 'reject', 'declined', 'decline', 'trash', 'fake', 'refused', 'returned', 'deleted', '-1', '2', 'bekor']);

export function normalizeCpaPostbackStatus(raw: unknown): CpaPostbackStatus | null {
  const v = String(raw ?? '').trim().toLowerCase();
  if (!v) return null;
  if (APPROVED_WORDS.has(v)) return 'approved';
  if (HOLD_WORDS.has(v)) return 'hold';
  if (CANCELLED_WORDS.has(v)) return 'cancelled';
  return null;
}

export function parseCpaPayout(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(String(raw).replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > 1e9) return null;
  return Math.round(n * 100) / 100;
}

/** New order status after a postback (never downgrades delivered / completed orders on "approved"). */
export function leadStatusAfterPostback(current: string, status: CpaPostbackStatus): string {
  if (status === 'approved') return current === 'Yangi' || current === 'Bog‘lanildi' ? 'Tasdiqlandi' : current;
  if (status === 'cancelled') return 'Bekor qilindi';
  return current;
}

// ------------------------------------------------------------------------------------------
// Network input validation (admin create / update)
// ------------------------------------------------------------------------------------------

export interface CpaNetworkInputResult {
  values?: Partial<typeof cpaNetworks.$inferInsert>;
  error?: string;
}

export function validateCpaNetworkInput(body: any, existing?: CpaNetworkRow | null): CpaNetworkInputResult {
  const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const name = body?.name !== undefined ? str(body.name, 80) : existing?.name || '';
  if (name.length < 2) return { error: 'Tarmoq nomini kiriting (kamida 2 belgi).' };

  // An empty slug field means "keep / derive automatically" (the form always sends the field)
  const typedSlug = body?.slug !== undefined ? normalizeCpaSlug(body.slug) : '';
  const rawSlugTyped = typeof body?.slug === 'string' && body.slug.trim() !== '';
  if (rawSlugTyped && typedSlug.length < 2) {
    return { error: 'Tarmoq kodi (slug) faqat lotin harflari, raqam va "-" dan iborat bo‘lishi kerak.' };
  }
  let slug = typedSlug || existing?.slug || normalizeCpaSlug(name);
  if (slug.length < 2) slug = `network-${Date.now().toString(36)}`; // e.g. a Cyrillic-only name

  const mode: CpaMode = (body?.mode ?? existing?.mode) === 'redirect' ? 'redirect' : 'api';
  let apiUrl = body?.apiUrl !== undefined ? str(body.apiUrl, 1000) : existing?.apiUrl || '';
  // Sotuvchi.com: orders always go to https://sotuvchi.com/api/v2/order (the field may be left empty)
  if (isSotuvchiNetwork({ slug, apiUrl }) && mode === 'api') apiUrl = SOTUVCHI_ORDER_URL;
  const redirectUrlTemplate =
    body?.redirectUrlTemplate !== undefined ? str(body.redirectUrlTemplate, 1000) : existing?.redirectUrlTemplate || '';

  if (mode === 'api') {
    if (!apiUrl) return { error: 'API rejimi uchun API URL kiriting.' };
    const probe = renderCpaTemplate(apiUrl, { api_key: 'x', token: 'x', click_id: 'x', sub_id: 'x', offer_id: 'x', utm_source: '', utm_medium: '', utm_campaign: '' }, true);
    if (!isAllowedOutboundUrl(probe)) return { error: 'API URL noto‘g‘ri yoki ruxsat etilmagan manzil (faqat ochiq http/https).' };
  }
  if (redirectUrlTemplate) {
    const probe = buildCpaRedirectUrl(redirectUrlTemplate, { clickId: 'x', offerId: 'x' }, 'click_id');
    if (!probe) return { error: 'Redirect havolasi noto‘g‘ri (http/https bo‘lishi kerak).' };
  }

  const httpMethod = (body?.httpMethod ?? existing?.httpMethod) === 'GET' ? 'GET' : 'POST';
  const bodyFormat = (body?.bodyFormat ?? existing?.bodyFormat) === 'form' ? 'form' : 'json';
  const phoneFormatRaw = String(body?.phoneFormat ?? existing?.phoneFormat ?? 'plus998');
  const phoneFormat = (PHONE_FORMATS as readonly string[]).includes(phoneFormatRaw) ? phoneFormatRaw : 'plus998';
  const authTypeRaw = body?.authType !== undefined ? String(body.authType) : existing ? resolveCpaAuthType(existing) : undefined;
  let authType: CpaAuthType;
  if (authTypeRaw === undefined) {
    // old clients without the selector: keep the former "header name ⇒ custom header" behaviour
    authType = resolveCpaAuthType({ authHeaderName: typeof body?.authHeaderName === 'string' ? body.authHeaderName : '' });
  } else if ((CPA_AUTH_TYPES as readonly string[]).includes(authTypeRaw)) {
    authType = authTypeRaw as CpaAuthType;
  } else {
    return { error: 'Autentifikatsiya turi noto‘g‘ri.' };
  }
  let authHeaderName = body?.authHeaderName !== undefined ? str(body.authHeaderName, 64) : existing?.authHeaderName || '';
  if (authType === 'none' || authType === 'bearer') authHeaderName = '';
  if (authType === 'api_key' && !authHeaderName) authHeaderName = 'X-Api-Key';
  if (authType === 'query_param' && !authHeaderName) authHeaderName = 'api_key';
  if (authType === 'custom_header' && !authHeaderName) return { error: 'Header nomini kiriting (masalan X-Api-Key).' };
  if ((authType === 'api_key' || authType === 'custom_header') && !/^[A-Za-z0-9-]{1,64}$/.test(authHeaderName)) {
    return { error: 'Header nomi faqat lotin harflari, raqam va "-" dan iborat bo‘lishi kerak (masalan Authorization yoki X-Api-Key).' };
  }
  if (authType === 'query_param' && !/^[A-Za-z0-9_.-]{1,64}$/.test(authHeaderName)) {
    return { error: 'Query parametr nomi faqat lotin harflari, raqam, "_", "." va "-" dan iborat bo‘lishi kerak.' };
  }
  const authToken = nextSecretValue(body?.authToken, existing?.authToken || '');
  let authUsername = body?.authUsername !== undefined ? str(body.authUsername, 200) : existing?.authUsername || '';
  const webhookSecret = nextSecretValue(body?.webhookSecret, existing?.webhookSecret || '').slice(0, 200);
  // 100k.uz Lead Source API: always HTTP Basic Auth (username + password), never a key in the body / URL
  const hundredk = is100kNetwork({ slug, apiUrl });
  if (hundredk && mode === 'api') {
    authType = 'basic';
    authHeaderName = '';
    if (!authUsername) return { error: '100k.uz uchun HTTP Basic Auth Username kiriting.' };
    if (!authToken) return { error: '100k.uz uchun HTTP Basic Auth Password kiriting.' };
    if (/[:\r\n]/.test(authUsername)) return { error: 'Username ichida ":" yoki qator ko‘chishi bo‘lmasligi kerak.' };
  } else if (isSotuvchiNetwork({ slug, apiUrl }) && mode === 'api') {
    // Sotuvchi.com API v2: always "Authorization: Bearer <API key>"
    authType = 'bearer';
    authHeaderName = '';
    authUsername = existing?.authUsername || '';
    if (!authToken) return { error: 'Sotuvchi.com uchun API kalit (Bearer token) kiriting.' };
  } else if (authType === 'basic') {
    if (!authUsername) return { error: 'HTTP Basic Auth uchun Username kiriting.' };
  } else {
    authUsername = existing?.authUsername || authUsername;
  }
  if (mode === 'api' && authType !== 'none' && !authToken) {
    return { error: 'Tanlangan autentifikatsiya turi uchun API kalit / token kiriting.' };
  }

  const parseObj = (raw: unknown, label: string): Record<string, string> | string => {
    if (raw === undefined) return '';
    if (typeof raw === 'string' && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return `${label}: JSON obyekt bo‘lishi kerak.`;
      } catch {
        return `${label}: JSON formati noto‘g‘ri.`;
      }
    }
    return safeJsonObject(raw);
  };

  let fieldMapping = existing?.fieldMapping || JSON.stringify(DEFAULT_FIELD_MAPPING);
  if (body?.fieldMapping !== undefined) {
    const parsed = parseObj(body.fieldMapping, 'Maydonlar mappingi');
    if (typeof parsed === 'string') return { error: parsed };
    const clean: Record<string, string> = {};
    for (const field of CPA_CANONICAL_FIELDS) {
      const target = (parsed[field] || '').trim();
      if (!target) continue;
      if (!/^[A-Za-z0-9_.\[\]-]{1,64}$/.test(target)) return { error: `"${field}" uchun parametr nomi noto‘g‘ri: ${target}` };
      clean[field] = target;
    }
    fieldMapping = JSON.stringify(clean);
  }

  let extraParams = existing?.extraParams || '{}';
  if (body?.extraParams !== undefined) {
    const parsed = parseObj(body.extraParams, 'Qo‘shimcha parametrlar');
    if (typeof parsed === 'string') return { error: parsed };
    extraParams = JSON.stringify(parsed);
  }

  const clickIdParam = body?.clickIdParam !== undefined ? str(body.clickIdParam, 40) || 'click_id' : existing?.clickIdParam || 'click_id';
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(clickIdParam)) return { error: 'click_id parametri nomi noto‘g‘ri.' };

  return {
    values: {
      name,
      slug,
      mode,
      isEnabled: body?.isEnabled !== undefined ? Boolean(body.isEnabled) : existing?.isEnabled ?? true,
      apiUrl,
      httpMethod,
      bodyFormat,
      authType,
      authHeaderName,
      authToken,
      authUsername,
      webhookSecret,
      fieldMapping,
      extraParams,
      phoneFormat,
      responseIdPath: body?.responseIdPath !== undefined ? str(body.responseIdPath, 120) : existing?.responseIdPath || '',
      redirectUrlTemplate,
      clickIdParam,
      notes: body?.notes !== undefined ? str(body.notes, 1000) : existing?.notes || '',
    },
  };
}

/** Network as sent to the admin browser: the auth token only as a "••••abcd" hint. */
export function serializeCpaNetwork(n: CpaNetworkRow, baseUrl: string | null) {
  return {
    id: n.id,
    slug: n.slug,
    name: n.name,
    isEnabled: n.isEnabled,
    mode: n.mode,
    apiUrl: n.apiUrl,
    httpMethod: n.httpMethod,
    bodyFormat: n.bodyFormat,
    authType: resolveCpaAuthType(n),
    authHeaderName: n.authHeaderName,
    authToken: '',
    authTokenHint: secretHint(n.authToken),
    authUsername: n.authUsername || '',
    webhookSecret: '',
    webhookSecretHint: secretHint(n.webhookSecret || ''),
    is100k: is100kNetwork(n),
    isSotuvchi: isSotuvchiNetwork(n),
    webhookUrl: is100kNetwork(n) || isSotuvchiNetwork(n) ? build100kWebhookUrl(baseUrl, n.slug) : '',
    alerts: parseNetworkAlerts(n.alerts),
    lastSyncedAt: n.lastSyncedAt ?? null,
    syncCursor: n.syncCursor || '',
    offersCachedAt: n.offersCachedAt ?? null,
    fieldMapping: safeJsonObject(n.fieldMapping),
    extraParams: safeJsonObject(n.extraParams),
    phoneFormat: n.phoneFormat,
    responseIdPath: n.responseIdPath,
    redirectUrlTemplate: n.redirectUrlTemplate,
    clickIdParam: n.clickIdParam,
    notes: n.notes,
    postbackUrl: buildPostbackUrl(baseUrl, n),
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  };
}

export function buildPostbackUrl(baseUrl: string | null, n: Pick<CpaNetworkRow, 'slug' | 'postbackSecret'>): string {
  const base = (baseUrl || '').replace(/\/+$/, '');
  return `${base}/api/cpa/postback?network=${encodeURIComponent(n.slug)}&secret=${encodeURIComponent(n.postbackSecret)}&click_id={click_id}&status={status}&payout={payout}`;
}

// ------------------------------------------------------------------------------------------
// DB operations
// ------------------------------------------------------------------------------------------

export async function loadExternalCpaForProduct(
  productId: number
): Promise<{ link: ExternalCpaProductRow; network: CpaNetworkRow } | null> {
  const rows = await db
    .select({ link: externalCpaProducts, network: cpaNetworks })
    .from(externalCpaProducts)
    .innerJoin(cpaNetworks, eq(externalCpaProducts.networkId, cpaNetworks.id))
    .where(eq(externalCpaProducts.productId, productId))
    .limit(1);
  return rows[0] || null;
}

/** Product ids fulfilled by external networks (hidden from partners). */
export async function getExternalCpaProductIds(): Promise<Set<number>> {
  const rows = await db.select({ productId: externalCpaProducts.productId }).from(externalCpaProducts);
  return new Set(rows.map(r => r.productId));
}

/** Variant SKU when the buyer picked a variant that has one, otherwise the product slug. */
function resolveLeadSku(lead: typeof leads.$inferSelect, product: { slug: string; variantsJson?: string | null } | null): string {
  const label = (lead.selectedVariant || '').trim().toLowerCase();
  if (label && product?.variantsJson) {
    try {
      const variants = JSON.parse(product.variantsJson);
      if (Array.isArray(variants)) {
        const match = variants.find((v: any) => String(v?.label || v?.name || '').trim().toLowerCase() === label);
        if (match && typeof match.sku === 'string' && match.sku.trim()) return match.sku.trim().slice(0, 120);
      }
    } catch {
      /* malformed variants: fall back to the slug */
    }
  }
  return product?.slug || lead.productSubdomain || '';
}

function leadToContext(
  lead: typeof leads.$inferSelect,
  link: ExternalCpaProductRow | null,
  product: { slug: string; variantsJson?: string | null } | null = null
): CpaOrderContext {
  return {
    orderId: lead.leadUuid,
    name: lead.customerName,
    phone: lead.phoneNumber,
    region: lead.region,
    address: lead.region,
    offerId: link?.offerId || '',
    externalProductId: link?.externalProductId || '',
    flowId: link?.externalFlowId || '',
    sku: resolveLeadSku(lead, product),
    stream: lead.streamCode || '',
    clickId: lead.clickId || '',
    quantity: lead.quantity || 1,
    price: lead.discountPriceSnapshot,
    total: lead.totalAmount || lead.discountPriceSnapshot,
    productTitle: lead.selectedVariant ? `${lead.productTitleSnapshot} (${lead.selectedVariant})` : lead.productTitleSnapshot,
    ip: lead.ipAddress,
    userAgent: lead.userAgent,
    utmSource: lead.utmSource,
    utmMedium: lead.utmMedium,
    utmCampaign: lead.utmCampaign,
    utmContent: lead.utmContent,
    utmTerm: lead.utmTerm,
  };
}

/** Ensures the lead has a click_id (orders saved before this module had none). */
async function ensureClickId(lead: typeof leads.$inferSelect): Promise<typeof leads.$inferSelect> {
  if (lead.clickId) return lead;
  const clickId = generateClickId();
  await db.update(leads).set({ clickId }).where(eq(leads.id, lead.id));
  return { ...lead, clickId };
}

type DeliveryPatch = Partial<typeof cpaDeliveries.$inferInsert> & { countAttempt?: boolean };

interface AttemptLogEntry {
  at: string;
  status: string;
  httpStatus: number | null;
  error: string;
}

function appendAttempt(raw: string | null | undefined, entry: AttemptLogEntry): string {
  let list: AttemptLogEntry[] = [];
  try {
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed)) list = parsed;
  } catch {
    list = [];
  }
  list.push(entry);
  return JSON.stringify(list.slice(-20));
}

/** One delivery row per (order, network): created on first use, updated on every later attempt. */
async function upsertDelivery(leadId: number, networkId: number, mode: CpaMode, patch: DeliveryPatch): Promise<number> {
  const key = cpaIdempotencyKey(leadId, networkId);
  const { countAttempt, ...values } = patch;
  const [existing] = await db
    .select({ id: cpaDeliveries.id, attemptLog: cpaDeliveries.attemptLog })
    .from(cpaDeliveries)
    .where(eq(cpaDeliveries.idempotencyKey, key))
    .limit(1);
  const now = new Date();
  const attemptLog = countAttempt
    ? appendAttempt(existing?.attemptLog, {
        at: now.toISOString(),
        status: String(values.status || ''),
        httpStatus: (values.httpStatus as number | null | undefined) ?? null,
        error: String(values.errorMessage || '').slice(0, 300),
      })
    : undefined;

  if (existing) {
    await db
      .update(cpaDeliveries)
      .set({
        ...values,
        networkId,
        mode,
        ...(countAttempt ? { attempts: sql`${cpaDeliveries.attempts} + 1` as unknown as number, attemptLog } : {}),
        updatedAt: now,
      })
      .where(eq(cpaDeliveries.id, existing.id));
    return existing.id;
  }
  const [inserted] = await db
    .insert(cpaDeliveries)
    .values({
      leadId,
      networkId,
      mode,
      ...values,
      idempotencyKey: key,
      attempts: countAttempt ? 1 : 0,
      attemptLog: attemptLog || '[]',
    })
    .onConflictDoUpdate({
      target: cpaDeliveries.idempotencyKey,
      set: { ...values, networkId, mode, updatedAt: now },
    })
    .returning({ id: cpaDeliveries.id });
  return inserted.id;
}

/**
 * Duplicate-send guard: atomically marks the (order, network) delivery as "pending" unless it was
 * already sent or another attempt started less than 60 s ago. Returns false when the caller must not send.
 */
async function claimApiDelivery(leadId: number, networkId: number, requestSummary: string): Promise<boolean> {
  const key = cpaIdempotencyKey(leadId, networkId);
  const now = new Date();
  const res: any = await db.execute(sql`
    INSERT INTO cpa_deliveries (lead_id, network_id, mode, status, attempts, request_summary, last_attempt_at, idempotency_key, attempt_log)
    VALUES (${leadId}, ${networkId}, 'api', 'pending', 0, ${requestSummary}, ${now}, ${key}, '[]')
    ON CONFLICT (idempotency_key) DO UPDATE
      SET status = 'pending', mode = 'api', network_id = EXCLUDED.network_id,
          request_summary = EXCLUDED.request_summary, last_attempt_at = EXCLUDED.last_attempt_at, updated_at = now()
      WHERE cpa_deliveries.status <> 'sent'
        AND NOT (cpa_deliveries.status = 'pending' AND cpa_deliveries.last_attempt_at > now() - interval '60 seconds')
    RETURNING id
  `);
  const rows = Array.isArray(res) ? res : res?.rows;
  return Array.isArray(rows) && rows.length > 0;
}

export interface CpaDispatchResult {
  status: CpaDeliveryStatus;
  redirectUrl?: string | null;
  error?: string;
  /** true when nothing was sent because this order was already delivered / is being delivered */
  duplicate?: boolean;
}

const LEAD_CPA_OPEN_STATUSES = ['none', 'pending', 'failed', 'sent', 'redirected', 'skipped'];

/**
 * Hands one saved order to its network. API mode performs the HTTP call (10 s timeout);
 * redirect mode only builds the link. Everything is logged in cpa_deliveries (one row per order
 * and network, every attempt counted). Never throws for network problems: the order itself,
 * Telegram and the buyer's response never depend on the external network.
 */
export async function dispatchLeadToCpaNetwork(
  leadId: number,
  fetchImpl: typeof fetch = fetch
): Promise<CpaDispatchResult> {
  const leadRows = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (leadRows.length === 0) return { status: 'failed', error: 'Buyurtma topilmadi.' };
  let lead = leadRows[0];
  const productId = lead.productId;
  if (!productId) return { status: 'failed', error: 'Buyurtmada mahsulot yo‘q.' };
  // Catalog orders (source = catalog, /k/<number>) are never sent to an external CPA network
  const [typeRow] = await db.select({ productType: products.productType }).from(products).where(eq(products.id, productId)).limit(1);
  if (lead.leadSource === 'organic_catalog' || typeRow?.productType === 'catalog') {
    console.warn(`[CPA] lead=${lead.leadUuid} katalog buyurtmasi — tashqi CPA tarmoqqa yuborilmaydi.`);
    return { status: 'skipped', error: 'Katalog buyurtmasi tashqi CPA tarmoqqa yuborilmaydi.' };
  }

  const ext = await loadExternalCpaForProduct(productId);
  const now = new Date();

  if (!ext) {
    // The binding was removed after the order arrived: keep a clear trace for the order's network
    if (lead.cpaNetworkId) {
      const [net] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, lead.cpaNetworkId)).limit(1);
      if (net) {
        const error = 'Mahsulot ↔ tarmoq bog‘lamasi o‘chirilgan — buyurtma tarmoqqa yuborilmadi. Bog‘lamani qayta qo‘shib, “Qayta yuborish”ni bosing.';
        await upsertDelivery(lead.id, net.id, net.mode === 'redirect' ? 'redirect' : 'api', {
          status: 'skipped',
          errorMessage: error,
          lastAttemptAt: now,
          countAttempt: true,
        });
        await db
          .update(leads)
          .set({ cpaStatus: 'skipped', updatedAt: now })
          .where(and(eq(leads.id, lead.id), inArray(leads.cpaStatus, ['none', 'pending', 'failed', 'skipped'])));
        return { status: 'skipped', error };
      }
    }
    return { status: 'failed', error: 'Mahsulot hech qaysi CPA tarmoqqa ulanmagan.' };
  }

  const network = ext.network;
  lead = await ensureClickId(lead);
  const mode: CpaMode = network.mode === 'redirect' ? 'redirect' : 'api';
  const key = cpaIdempotencyKey(lead.id, network.id);

  // Already delivered to this network: never send the same order twice
  const [prior] = await db
    .select({ status: cpaDeliveries.status })
    .from(cpaDeliveries)
    .where(eq(cpaDeliveries.idempotencyKey, key))
    .limit(1);
  if (prior?.status === 'sent') return { status: 'sent', duplicate: true };

  const setLeadCpa = async (cpaStatus: string, allowed: string[], extra: Partial<typeof leads.$inferInsert> = {}) => {
    await db
      .update(leads)
      .set({ cpaNetworkId: network.id, cpaStatus, updatedAt: now, ...extra })
      // a postback may already have arrived (approved / hold / cancelled): never overwrite it
      .where(and(eq(leads.id, lead.id), inArray(leads.cpaStatus, allowed)));
  };

  const skip = async (error: string) => {
    await upsertDelivery(lead.id, network.id, mode, { status: 'skipped', errorMessage: error, lastAttemptAt: now, countAttempt: true });
    await setLeadCpa('skipped', ['none', 'pending', 'failed', 'skipped']);
    console.warn(`[CPA] ${network.slug} lead=${lead.leadUuid} yuborilmadi: ${error}`);
    return { status: 'skipped' as const, error };
  };

  const fail = async (error: string, extra: Partial<typeof cpaDeliveries.$inferInsert> = {}) => {
    await upsertDelivery(lead.id, network.id, mode, {
      status: 'failed',
      errorMessage: error.slice(0, 1000),
      lastAttemptAt: now,
      ...extra,
      countAttempt: true,
    });
    await setLeadCpa('failed', LEAD_CPA_OPEN_STATUSES);
    console.warn(`[CPA] ${network.slug} lead=${lead.leadUuid} click_id=${lead.clickId} xato: ${error}`);
    return { status: 'failed' as const, error };
  };

  if (!ext.link.isActive) return skip('Mahsulot ↔ tarmoq bog‘lamasi nofaol — buyurtma tarmoqqa yuborilmadi.');
  if (!network.isEnabled) return skip(`"${network.name}" tarmog‘i o‘chirilgan (nofaol) — buyurtma tarmoqqa yuborilmadi.`);
  // Dry run (CPA_OUTBOUND_DISABLED / CPA_DRY_RUN): no API / webhook call and no redirect, the order stays saved
  if (isCpaOutboundDisabled()) return skip(logDryRunSkip(`${network.slug} lead=${lead.leadUuid}`));

  const [productRow] = await db
    .select({ slug: products.slug, variantsJson: products.variantsJson, currency: products.currency })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  // Site-owner stream A/B overrides: its own stream_id and / or its own delivery channel
  const [streamRow] = lead.ownerStreamId
    ? await db
        .select({ name: ownerStreams.name, cpaStreamId: ownerStreams.cpaStreamId, deliveryChannel: ownerStreams.deliveryChannel })
        .from(ownerStreams)
        .where(eq(ownerStreams.id, lead.ownerStreamId))
        .limit(1)
    : [];
  const link = applyStreamIdOverride(ext.link, network, streamRow?.cpaStreamId);
  const ctx = leadToContext(lead, link, productRow || null);
  const channel = resolveDeliveryChannel(ext.link.deliveryChannel, streamRow?.deliveryChannel);

  // No offer_id / stream id on THIS product's binding: never fall back to another product's id
  if ((mode === 'api' || channel !== 'site') && !String(ctx.offerId || '').trim() && !String(ctx.flowId || '').trim()) {
    console.error(`[CPA] ${network.slug} lead=${lead.leadUuid} product=${productId}: offer_id / external_product_id yo‘q — tashqi yuborish bekor qilindi.`);
    return fail('Mahsulot bog‘lamasida offer_id (yoki Oqim ID) kiritilmagan — tashqi yuborish bekor qilindi.');
  }

  // Exactly one channel: Yuboraman.uz / Targenix webhook INSTEAD of the site's own CPA call
  if (channel !== 'site') {
    const url = webhookChannelUrl(channel, ext.link);
    if (!url) return fail('Targenix webhook URL kiritilmagan: mahsulotning “Tashqi CPA” bo‘limida Targenix URL ni kiriting.');
    if (!isAllowedOutboundUrl(url)) return fail('Webhook URL ruxsat etilmagan manzilga qaratilgan.');
    const payload = buildChannelPayload(channel, lead, ctx, productRow?.currency || null, streamRow?.name || null);
    const summary = `POST ${maskWebhookUrl(url)} [${channel}]\n${JSON.stringify({ ...payload, phone: payload.phone ? '***' : '' })}`.slice(0, 4000);
    const claimed = await claimApiDelivery(lead.id, network.id, summary);
    if (!claimed) return { status: prior?.status === 'sent' ? 'sent' : 'pending', duplicate: true };
    const r = await postChannelWebhook(url, payload, fetchImpl);
    if (!r.ok) return fail(r.error, { httpStatus: r.httpStatus, responseBody: r.response, requestSummary: summary });
    await upsertDelivery(lead.id, network.id, 'api', {
      status: 'sent',
      httpStatus: r.httpStatus,
      responseBody: r.response,
      requestSummary: summary,
      errorMessage: '',
      lastAttemptAt: now,
      countAttempt: true,
    });
    await setLeadCpa('sent', ['none', 'pending', 'failed', 'sent', 'skipped']);
    console.log(`[CPA] ${channel} lead=${lead.leadUuid} yuborildi (HTTP ${r.httpStatus})`);
    return { status: 'sent' };
  }

  if (mode === 'redirect') {
    const url = buildCpaRedirectUrl(link.streamUrl || network.redirectUrlTemplate, ctx, network.clickIdParam);
    if (!url) return fail('Redirect havolasi sozlanmagan (mahsulot yoki tarmoq sozlamasida oqim havolasini kiriting).');
    await upsertDelivery(lead.id, network.id, mode, {
      status: 'redirected',
      requestSummary: `REDIRECT ${url}`,
      responseBody: '',
      errorMessage: '',
      httpStatus: null,
      lastAttemptAt: now,
      countAttempt: true,
    });
    await setLeadCpa('redirected', ['none', 'pending', 'failed', 'redirected', 'skipped']);
    return { status: 'redirected', redirectUrl: url };
  }

  // Sotuvchi.com API v2: POST /order, Bearer token, answers branched on `code`
  if (isSotuvchiNetwork(network)) {
    const built = buildSotuvchiOrderRequest(network, {
      offerId: ctx.offerId,
      phone: ctx.phone,
      name: ctx.name,
      stream: ctx.flowId,
      externalId: lead.leadUuid,
      region: lead.region,
      ip: lead.ipAddress,
      clickId: lead.clickId,
      fbclid: lead.fbclid,
      fbp: lead.fbp,
      fbc: lead.fbc,
      userAgent: lead.userAgent,
      eventSourceUrl: lead.landingPage,
      adId: lead.metaAdId,
      adSource: lead.utmSource,
      campaignId: lead.metaCampaignId,
      adsetId: lead.metaAdsetId,
    });
    if (!built.request) return fail(built.error || 'So‘rovni tayyorlab bo‘lmadi.');
    const sreq = built.request;
    const claimedS = await claimApiDelivery(lead.id, network.id, sreq.summary);
    if (!claimedS) {
      console.log(`[CPA] ${network.slug} lead=${lead.leadUuid}: dublikat yuborish to‘xtatildi (allaqachon yuborilgan yoki yuborilmoqda)`);
      return { status: prior?.status === 'sent' ? 'sent' : 'pending', duplicate: true };
    }
    try {
      const r = await sotuvchiCall(sreq, fetchImpl, { maxWaitMs: 20_000, retries: 2 });
      const verdict = interpretSotuvchiOrderResponse(r.status, r.text);
      if (verdict.message) console.log(`[CPA] ${network.slug} lead=${lead.leadUuid} HTTP ${r.status} code=${verdict.code || '-'} message=${verdict.message}`);
      if (verdict.warnings.length) console.warn(`[CPA] ${network.slug} lead=${lead.leadUuid} warnings: ${verdict.warnings.join('; ')}`);
      if (verdict.offerStopped) {
        await addNetworkAlert(network.id, {
          type: 'offer_stopped',
          level: 'warning',
          offerId: String(ctx.offerId || ''),
          message: `Offer #${ctx.offerId} to‘xtatilgan (offer_stopped) — "${lead.productTitleSnapshot}" buyurtmasi qabul qilinmadi.`,
        });
      }
      if (verdict.outcome === 'failed') {
        return fail(verdict.reason, { httpStatus: r.status, responseBody: r.text.slice(0, 4000), requestSummary: sreq.summary, externalOrderId: verdict.externalId });
      }
      const note =
        verdict.outcome === 'duplicate'
          ? verdict.reason
          : verdict.warnings.length
            ? `Ogohlantirish: ${verdict.warnings.join('; ')}`.slice(0, 1000)
            : '';
      await upsertDelivery(lead.id, network.id, mode, {
        status: 'sent',
        httpStatus: r.status,
        responseBody: r.text.slice(0, 4000),
        requestSummary: sreq.summary,
        errorMessage: note,
        ...(verdict.externalId ? { externalOrderId: verdict.externalId } : {}),
        lastAttemptAt: now,
        countAttempt: true,
      });
      await setLeadCpa('sent', ['none', 'pending', 'failed', 'sent', 'skipped'], verdict.externalId ? { cpaExternalOrderId: verdict.externalId } : {});
      console.log(`[CPA] ${network.slug} lead=${lead.leadUuid} ${verdict.outcome === 'duplicate' ? 'allaqachon qabul qilingan (409 duplicate_order)' : `yuborildi (HTTP ${r.status}, id=${verdict.externalId})`}`);
      return { status: 'sent', ...(verdict.outcome === 'duplicate' ? { duplicate: true } : {}) };
    } catch (err) {
      const e = err as Error;
      const reason = e?.name === 'TimeoutError' ? 'Sotuvchi.com 10 soniyada javob bermadi (timeout).' : `Ulanish xatosi: ${e?.message || e}`;
      return fail(reason, { requestSummary: sreq.summary, httpStatus: null, responseBody: '' });
    }
  }

  const hundredk = is100kNetwork(network);
  if (hundredk && !String(ctx.flowId || ctx.offerId || '').trim()) {
    return fail('100k.uz stream_id kiritilmagan: mahsulot bog‘lamasida "Oqim ID" (stream_id) ni kiriting.');
  }
  let request: BuiltCpaRequest;
  try {
    request = hundredk
      ? build100kRequest(network, ctx, {
          idempotencyKey: `${lead.leadUuid}:${network.slug}`,
          extra: Object.fromEntries(
            Object.entries(safeJsonObject(link.extraPayload)).map(([k, v]) => [k, renderCpaTemplate(v, richOrderValues(ctx))])
          ),
        })
      : buildCpaApiRequest(network, ctx, { extraPayload: link.extraPayload, idempotencyKey: `${lead.leadUuid}:${network.slug}` });
  } catch (err) {
    return fail(`So‘rovni tayyorlab bo‘lmadi: ${(err as Error).message}`);
  }
  if (!isAllowedOutboundUrl(request.url)) return fail('API URL ruxsat etilmagan manzilga qaratilgan.');

  const claimed = await claimApiDelivery(lead.id, network.id, request.summary);
  if (!claimed) {
    console.log(`[CPA] ${network.slug} lead=${lead.leadUuid}: dublikat yuborish to‘xtatildi (allaqachon yuborilgan yoki yuborilmoqda)`);
    return { status: prior?.status === 'sent' ? 'sent' : 'pending', duplicate: true };
  }

  try {
    const response = await fetchImpl(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.timeout(10_000),
      redirect: 'follow',
    });
    const text = (await response.text().catch(() => '')).slice(0, 4000);
    const verdict = hundredk ? interpret100kResponse(response.status, text) : interpretCpaApiResponse(response.status, text, network.responseIdPath);
    if (!verdict.ok) {
      return fail(verdict.reason || `HTTP ${response.status}`, {
        httpStatus: response.status,
        responseBody: text,
        requestSummary: request.summary,
        externalOrderId: verdict.externalId,
      });
    }
    await upsertDelivery(lead.id, network.id, mode, {
      status: 'sent',
      httpStatus: response.status,
      responseBody: text,
      requestSummary: request.summary,
      errorMessage: '',
      externalOrderId: verdict.externalId,
      lastAttemptAt: now,
      countAttempt: true,
    });
    await setLeadCpa('sent', ['none', 'pending', 'failed', 'sent', 'skipped'], { cpaExternalOrderId: verdict.externalId });
    console.log(`[CPA] ${network.slug} lead=${lead.leadUuid} click_id=${lead.clickId} yuborildi (HTTP ${response.status})`);
    return { status: 'sent' };
  } catch (err) {
    const e = err as Error;
    const reason = e?.name === 'TimeoutError' ? 'Tarmoq 10 soniyada javob bermadi (timeout).' : `Ulanish xatosi: ${e?.message || e}`;
    return fail(reason, { requestSummary: request.summary, httpStatus: null, responseBody: '' });
  }
}

// ------------------------------------------------------------------------------------------
// Delivery channels (Yuboraman.uz / Targenix webhooks) and per-stream stream_id override
// ------------------------------------------------------------------------------------------

/** stream_id of a site-owner stream replaces the product's one (100k.uz: flow id; others: offer id). */
export function applyStreamIdOverride(
  link: ExternalCpaProductRow,
  network: Pick<CpaNetworkRow, 'slug' | 'apiUrl'>,
  streamId: string | null | undefined
): ExternalCpaProductRow {
  const sid = String(streamId || '').trim();
  if (!sid) return link;
  // 100k.uz: stream_id; Sotuvchi.com: stream (oqim) code — both live in external_flow_id. Others: offer id.
  return is100kNetwork(network) || isSotuvchiNetwork(network) ? { ...link, externalFlowId: sid } : { ...link, offerId: sid };
}

/** Webhook URL of the channel ('' when Targenix has none). Yuboraman falls back to the site's default webhook. */
export function webhookChannelUrl(channel: DeliveryChannel, link: { yuboramanUrl?: string | null; targenixUrl?: string | null }): string {
  if (channel === 'yuboraman') return String(link.yuboramanUrl || '').trim() || YUBORAMAN_WEBHOOK_URL;
  if (channel === 'targenix') return String(link.targenixUrl || '').trim();
  return '';
}

export function maskWebhookUrl(url: string): string {
  return url.replace(/([A-Za-z0-9]{6})[A-Za-z0-9-]{10,}/g, '$1…');
}

/** Same JSON as the Yuboraman webhook (name / phone first) + stream_id / click_id / offer_id. */
export function buildChannelPayload(
  channel: DeliveryChannel,
  lead: typeof leads.$inferSelect,
  ctx: CpaOrderContext,
  currency: string | null,
  streamName: string | null
): Record<string, unknown> {
  const input: YuboramanLeadInput = {
    leadUuid: lead.leadUuid,
    leadId: lead.id,
    customerName: lead.customerName,
    phoneNumber: lead.phoneNumber,
    region: lead.region,
    productId: lead.productId || 0,
    productTitle: lead.productTitleSnapshot,
    productSlug: lead.productSubdomain || '',
    landingPage: lead.landingPage,
    quantity: lead.quantity || 1,
    unitPrice: lead.discountPriceSnapshot,
    totalAmount: lead.totalAmount || lead.discountPriceSnapshot,
    deliveryFee: lead.deliveryFee,
    currency,
    selectedSize: lead.selectedSize,
    selectedVariant: lead.selectedVariant,
    sourceType: lead.sourceType,
    leadSource: lead.leadSource,
    streamCode: lead.streamCode,
    streamName,
    affiliateCode: lead.affiliateCode,
    subId1: lead.subId1,
    subId2: lead.subId2,
    utmSource: lead.utmSource,
    utmMedium: lead.utmMedium,
    utmCampaign: lead.utmCampaign,
    utmContent: lead.utmContent,
    utmTerm: lead.utmTerm,
    fbclid: lead.fbclid,
    clientIp: lead.ipAddress,
    userAgent: lead.userAgent,
    referrer: lead.referrer,
    createdAt: lead.createdAt,
  };
  const body: Record<string, unknown> = buildYuboramanPayload(input);
  if (channel !== 'yuboraman') delete body.pixel_id;
  const streamId = String(ctx.flowId || ctx.offerId || '').trim();
  return { ...body, stream_id: /^\d{1,15}$/.test(streamId) ? Number(streamId) : streamId, click_id: ctx.clickId || '', offer_id: ctx.offerId || '' };
}

export interface ChannelWebhookResult {
  ok: boolean;
  httpStatus: number | null;
  error: string;
  response: string;
}

/** POST JSON with an 8 s timeout. Never throws. */
export async function postChannelWebhook(url: string, payload: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<ChannelWebhookResult> {
  if (isCpaOutboundDisabled()) {
    return { ok: false, httpStatus: null, error: logDryRunSkip(`webhook ${maskWebhookUrl(url)}`), response: '' };
  }
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8_000),
      redirect: 'follow',
    });
    const text = (await res.text().catch(() => '')).slice(0, 4000);
    if (!res.ok) return { ok: false, httpStatus: res.status, error: `Webhook HTTP ${res.status} qaytardi.`, response: text };
    return { ok: true, httpStatus: res.status, error: '', response: text };
  } catch (err) {
    const e = err as Error;
    const reason = e?.name === 'TimeoutError' ? 'Webhook 8 soniyada javob bermadi (timeout).' : `Ulanish xatosi: ${e?.message || e}`;
    return { ok: false, httpStatus: null, error: reason, response: '' };
  }
}

/** "Sinov lid yuborish" for the Yuboraman / Targenix channel: a sample order, nothing is saved. */
export async function testChannelWebhook(
  channel: DeliveryChannel,
  link: { yuboramanUrl?: string | null; targenixUrl?: string | null },
  streamId: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; httpStatus: number | null; error: string; request: string; response: string }> {
  const url = webhookChannelUrl(channel, link);
  if (!url) return { ok: false, httpStatus: null, error: 'Targenix webhook URL kiritilmagan.', request: '', response: '' };
  if (!isAllowedOutboundUrl(url)) return { ok: false, httpStatus: null, error: 'Webhook URL ruxsat etilmagan manzilga qaratilgan.', request: '', response: '' };
  const now = new Date();
  const fake = {
    id: 0,
    leadUuid: `test-${now.getTime().toString(36)}`,
    customerName: 'TEST Buyurtma',
    phoneNumber: '+998900000000',
    region: 'Toshkent shahri',
    productId: 0,
    productTitleSnapshot: 'TEST mahsulot (kanal sinovi)',
    productSubdomain: 'test',
    landingPage: null,
    quantity: 1,
    discountPriceSnapshot: 1000,
    totalAmount: 1000,
    deliveryFee: 0,
    selectedSize: null,
    selectedVariant: null,
    sourceType: 'direct',
    leadSource: '',
    streamCode: null,
    affiliateCode: null,
    subId1: null,
    subId2: null,
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    utmContent: null,
    utmTerm: null,
    fbclid: null,
    ipAddress: null,
    userAgent: null,
    referrer: null,
    createdAt: now,
  } as unknown as typeof leads.$inferSelect;
  const ctx = { ...leadToContext(fake, null), flowId: streamId, offerId: streamId, clickId: `test${now.getTime().toString(36)}` };
  const payload = buildChannelPayload(channel, fake, ctx, "so'm", 'TEST');
  const request = `POST ${maskWebhookUrl(url)} [${channel}]\n${JSON.stringify(payload)}`.slice(0, 4000);
  const r = await postChannelWebhook(url, payload, fetchImpl);
  return { ok: r.ok, httpStatus: r.httpStatus, error: r.error, request, response: r.response };
}

// ------------------------------------------------------------------------------------------
// "Test request" from the network form: a sample order is sent with the (unsaved) settings
// ------------------------------------------------------------------------------------------

export interface CpaTestResult {
  ok: boolean;
  httpStatus: number | null;
  durationMs: number;
  request: string;
  response: string;
  error: string;
  externalId: string | null;
}

export function sampleCpaOrderContext(offerId = 'TEST-OFFER'): CpaOrderContext {
  const stamp = Date.now().toString(36);
  return {
    orderId: `test-${stamp}`,
    name: 'TEST Buyurtma',
    phone: '+998900000000',
    region: 'Toshkent shahri',
    address: 'Toshkent shahri',
    offerId,
    externalProductId: '',
    flowId: '',
    sku: 'TEST-SKU',
    stream: 'test',
    clickId: `cktest${stamp}`,
    quantity: 1,
    price: 1000,
    total: 1000,
    productTitle: 'TEST mahsulot (ulanishni tekshirish)',
    utmSource: 'test',
    utmCampaign: 'connection_check',
  };
}

export async function testCpaNetworkConnection(
  network: Parameters<typeof buildCpaApiRequest>[0] &
    Pick<CpaNetworkRow, 'mode' | 'redirectUrlTemplate' | 'clickIdParam' | 'responseIdPath'> & { slug?: string; authUsername?: string | null },
  offerId: string,
  fetchImpl: typeof fetch = fetch
): Promise<CpaTestResult> {
  const started = Date.now();
  const ctx = sampleCpaOrderContext(offerId || 'TEST-OFFER');
  const done = (r: Omit<CpaTestResult, 'durationMs'>): CpaTestResult => ({ ...r, durationMs: Date.now() - started });

  if (isCpaOutboundDisabled()) {
    return done({ ok: false, httpStatus: null, request: '', response: '', error: logDryRunSkip(`test ${network.slug || 'network'}`), externalId: null });
  }

  if (network.mode !== 'redirect' && isSotuvchiNetwork(network)) {
    // Sotuvchi.com: the API key is checked with GET /me — no test order is created
    const r = await checkSotuvchiConnection(network, fetchImpl);
    return done({
      ok: r.ok,
      httpStatus: r.httpStatus,
      request: 'GET https://apiv3.sotuvchi.com/api/v2/me\n{"Authorization":"Bearer ***"}',
      response: r.account ? JSON.stringify(r.account) : '',
      error: r.error,
      externalId: null,
    });
  }

  let request: { url: string; method: 'GET' | 'POST'; headers: Record<string, string>; body?: string; summary: string };
  const hundredk = network.mode !== 'redirect' && is100kNetwork(network);
  if (hundredk && !offerId.trim()) {
    return done({ ok: false, httpStatus: null, request: '', response: '', error: '100k.uz test uchun stream_id (oqim ID) kiriting.', externalId: null });
  }
  if (network.mode === 'redirect') {
    const url = buildCpaRedirectUrl(network.redirectUrlTemplate, ctx, network.clickIdParam);
    if (!url) return done({ ok: false, httpStatus: null, request: '', response: '', error: 'Oqim havolasi kiritilmagan yoki noto‘g‘ri.', externalId: null });
    request = { url, method: 'GET', headers: { Accept: 'text/html,*/*' }, summary: `GET ${url}` };
  } else {
    try {
      request = hundredk
        ? build100kRequest(network, { ...ctx, flowId: offerId.trim() }, { idempotencyKey: ctx.orderId })
        : buildCpaApiRequest(network, ctx, { idempotencyKey: ctx.orderId });
    } catch (err) {
      return done({ ok: false, httpStatus: null, request: '', response: '', error: `So‘rovni tayyorlab bo‘lmadi: ${(err as Error).message}`, externalId: null });
    }
  }
  if (!isAllowedOutboundUrl(request.url)) {
    return done({ ok: false, httpStatus: null, request: request.summary, response: '', error: 'URL ruxsat etilmagan manzilga qaratilgan (faqat ochiq http/https).', externalId: null });
  }
  try {
    const response = await fetchImpl(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.timeout(10_000),
      redirect: network.mode === 'redirect' ? 'manual' : 'follow',
    });
    const text = (await response.text().catch(() => '')).slice(0, 3000);
    if (network.mode === 'redirect') {
      const ok = response.status < 400 || response.status === 0;
      return done({ ok, httpStatus: response.status, request: request.summary, response: text.slice(0, 600), error: ok ? '' : `HTTP ${response.status}`, externalId: null });
    }
    const verdict = hundredk ? interpret100kResponse(response.status, text) : interpretCpaApiResponse(response.status, text, network.responseIdPath);
    return done({ ok: verdict.ok, httpStatus: response.status, request: request.summary, response: text, error: verdict.reason, externalId: verdict.externalId });
  } catch (err) {
    const e = err as Error;
    const reason = e?.name === 'TimeoutError' ? 'Tarmoq 10 soniyada javob bermadi (timeout).' : `Ulanish xatosi: ${e?.message || e}`;
    return done({ ok: false, httpStatus: null, request: request.summary, response: '', error: reason, externalId: null });
  }
}

export interface CpaPostbackInput {
  network?: unknown;
  secret?: unknown;
  clickId?: unknown;
  status?: unknown;
  payout?: unknown;
}

export interface CpaPostbackResult {
  httpStatus: number;
  body: Record<string, unknown>;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export async function applyCpaPostback(input: CpaPostbackInput): Promise<CpaPostbackResult> {
  const slug = normalizeCpaSlug(input.network);
  const secret = typeof input.secret === 'string' ? input.secret.trim() : '';
  const clickId = typeof input.clickId === 'string' ? input.clickId.trim().slice(0, 80) : '';
  const status = normalizeCpaPostbackStatus(input.status);
  const payout = parseCpaPayout(input.payout);

  if (!slug || !clickId) return { httpStatus: 400, body: { ok: false, error: 'network va click_id majburiy.' } };
  if (!status) return { httpStatus: 400, body: { ok: false, error: `Noma'lum status: ${String(input.status ?? '')}` } };

  const netRows = await db.select().from(cpaNetworks).where(eq(cpaNetworks.slug, slug)).limit(1);
  const network = netRows[0];
  if (!network || !secret || !safeEqual(secret, network.postbackSecret)) {
    console.warn(`[CPA Postback] rad etildi: network=${slug} click_id=${clickId} (noto‘g‘ri tarmoq yoki secret)`);
    return { httpStatus: 403, body: { ok: false, error: 'Ruxsat yo‘q (network yoki secret noto‘g‘ri).' } };
  }

  const leadRows = await db
    .select()
    .from(leads)
    .where(and(eq(leads.clickId, clickId), eq(leads.cpaNetworkId, network.id)))
    .limit(1);
  const lead = leadRows[0];
  if (!lead) return { httpStatus: 404, body: { ok: false, error: 'click_id bo‘yicha buyurtma topilmadi.' } };

  const now = new Date();
  const newStatus = leadStatusAfterPostback(lead.status, status);
  await db
    .update(leads)
    .set({
      cpaStatus: status,
      cpaPayout: payout !== null ? payout : status === 'cancelled' ? 0 : lead.cpaPayout,
      cpaPostbackAt: now,
      status: newStatus,
      updatedAt: now,
    })
    .where(eq(leads.id, lead.id));
  console.log(`[CPA Postback] ${network.slug} click_id=${clickId} status=${status} payout=${payout ?? '-'} → buyurtma "${newStatus}"`);
  return { httpStatus: 200, body: { ok: true, click_id: clickId, status, payout, orderStatus: newStatus } };
}

// ------------------------------------------------------------------------------------------
// 100k.uz status callbacks: POST /api/cpa/webhook/:slug (JSON, optional X-Webhook-Secret header)
// ------------------------------------------------------------------------------------------

export interface HundredkWebhookUpdate {
  cpaStatus: CpaPostbackStatus;
  leadStatus: string;
  payout: number | null;
}

/** accepted → approved (Tasdiqlandi), delivered → approved (Yakunlandi), cancelled / archived → cancelled. */
export function hundredkStatusUpdate(rawStatus: string, currentLeadStatus: string, currentPayout: number, adminBonus: number | null): HundredkWebhookUpdate | null {
  const s = rawStatus.trim().toLowerCase();
  if (s === 'accepted') {
    return { cpaStatus: 'approved', leadStatus: leadStatusAfterPostback(currentLeadStatus, 'approved'), payout: adminBonus ?? currentPayout };
  }
  if (s === 'delivered') {
    return { cpaStatus: 'approved', leadStatus: 'Yakunlandi', payout: adminBonus ?? currentPayout };
  }
  if (s === 'cancelled' || s === 'canceled') {
    return { cpaStatus: 'cancelled', leadStatus: 'Bekor qilindi', payout: 0 };
  }
  if (s === 'archived') {
    // an order archived after delivery stays completed; otherwise it will not be delivered
    if (currentLeadStatus === 'Yakunlandi') return { cpaStatus: 'approved', leadStatus: currentLeadStatus, payout: currentPayout };
    return { cpaStatus: 'cancelled', leadStatus: 'Bekor qilindi', payout: 0 };
  }
  return null;
}

function webhookScalar(v: unknown, max = 200): string | number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim()) return v.trim().slice(0, max);
  return null;
}

export interface HundredkWebhookInput {
  slug: unknown;
  secretHeader: unknown;
  body: unknown;
}

export async function apply100kWebhook(input: HundredkWebhookInput): Promise<CpaPostbackResult> {
  const slug = normalizeCpaSlug(input.slug);
  const [network] = slug ? await db.select().from(cpaNetworks).where(eq(cpaNetworks.slug, slug)).limit(1) : [];
  if (!network || !is100kNetwork(network)) {
    return { httpStatus: 404, body: { ok: false, error: 'Webhook topilmadi.' } };
  }
  const expected = (network.webhookSecret || '').trim();
  if (expected) {
    const got = typeof input.secretHeader === 'string' ? input.secretHeader.trim() : '';
    if (!got || !safeEqual(got, expected)) {
      console.warn(`[100k Webhook] rad etildi: network=${slug} (X-Webhook-Secret mos kelmadi)`);
      return { httpStatus: 401, body: { ok: false, error: 'X-Webhook-Secret noto‘g‘ri.' } };
    }
  }

  const raw = input.body && typeof input.body === 'object' && !Array.isArray(input.body) ? (input.body as Record<string, any>) : {};
  const nested = raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data) ? (raw.data as Record<string, any>) : {};
  const src: Record<string, any> = { ...raw, ...nested };
  const orderIdValue = webhookScalar(nested.order_id) ?? webhookScalar(raw.order_id) ?? webhookScalar(nested.id) ?? webhookScalar(src.external_order_id) ?? webhookScalar(raw.id);
  const orderId = orderIdValue === null ? '' : String(orderIdValue).slice(0, 120);
  const rawStatus = String(webhookScalar(src.status) ?? webhookScalar(raw.event) ?? '').toLowerCase().slice(0, 40);
  if (!orderId && webhookScalar(src.click_id) === null) return { httpStatus: 400, body: { ok: false, error: 'order_id (yoki click_id) majburiy.' } };
  if (!rawStatus) return { httpStatus: 400, body: { ok: false, error: 'status majburiy.' } };

  // order_id stored on the lead (and in the delivery log, for orders sent before the lead column was filled)
  let [lead] = orderId
    ? await db
        .select()
        .from(leads)
        .where(and(eq(leads.cpaNetworkId, network.id), eq(leads.cpaExternalOrderId, orderId)))
        .limit(1)
    : [];
  if (!lead && orderId) {
    const [delivery] = await db
      .select({ leadId: cpaDeliveries.leadId })
      .from(cpaDeliveries)
      .where(and(eq(cpaDeliveries.networkId, network.id), eq(cpaDeliveries.externalOrderId, orderId)))
      .limit(1);
    if (delivery) [lead] = await db.select().from(leads).where(eq(leads.id, delivery.leadId)).limit(1);
  }
  const clickId = String(webhookScalar(src.click_id) ?? webhookScalar(src.sub_id) ?? '').slice(0, 80);
  if (!lead && clickId) {
    [lead] = await db.select().from(leads).where(and(eq(leads.cpaNetworkId, network.id), eq(leads.clickId, clickId))).limit(1);
  }
  const logIn = async (status: string, httpStatus: number, error: string, leadRow?: typeof leads.$inferSelect) => {
    try {
      await db.insert(integrationLogs).values({
        integrationKey: leadRow?.productId ? `b:${leadRow.productId}` : `n:${network.id}`,
        leadId: leadRow?.id ?? null,
        channel: 'status',
        direction: 'in',
        status,
        httpStatus,
        requestSummary: `POST /api/cpa/webhook/${slug}`,
        payload: JSON.stringify(raw).slice(0, 4000),
        errorMessage: error,
      });
    } catch (err) {
      console.warn('[100k Webhook] log yozilmadi:', (err as Error).message);
    }
  };
  if (!lead) {
    await logIn('rejected', 404, `order_id=${orderId} bo‘yicha buyurtma topilmadi`);
    console.warn(`[100k Webhook] ${slug} order_id=${orderId} status=${rawStatus}: buyurtma topilmadi`);
    return { httpStatus: 404, body: { ok: false, error: 'order_id bo‘yicha buyurtma topilmadi.', order_id: orderId } };
  }

  const adminBonus = parseCpaPayout(src.admin_bonus);
  const update = hundredkStatusUpdate(rawStatus, lead.status, lead.cpaPayout, adminBonus);
  const note: Record<string, unknown> = {};
  for (const key of ['reason', 'total_price', 'admin_bonus', 'currency', 'quantity']) {
    const v = webhookScalar(src[key], 500);
    if (v !== null) note[key] = v;
  }
  const now = new Date();
  if (!update) {
    // unknown status: keep a trace, change nothing else, still answer 2xx so 100k.uz does not retry forever
    await db
      .update(leads)
      .set({ cpaExternalStatus: rawStatus, cpaStatusNote: JSON.stringify(note), updatedAt: now })
      .where(eq(leads.id, lead.id));
    console.warn(`[100k Webhook] ${slug} order_id=${orderId}: noma'lum status "${rawStatus}" — faqat qayd etildi`);
    return { httpStatus: 200, body: { ok: true, ignored: true, order_id: orderId, status: rawStatus } };
  }
  await db
    .update(leads)
    .set({
      cpaStatus: update.cpaStatus,
      cpaPayout: update.payout ?? lead.cpaPayout,
      cpaPostbackAt: now,
      cpaExternalStatus: rawStatus,
      cpaStatusNote: JSON.stringify(note),
      status: update.leadStatus,
      updatedAt: now,
    })
    .where(eq(leads.id, lead.id));
  await logIn('received', 200, '', lead);
  console.log(`[100k Webhook] ${slug} order_id=${orderId} status=${rawStatus} → buyurtma #${lead.id} "${update.leadStatus}"${note.reason ? ` (sabab: ${note.reason})` : ''}`);
  return { httpStatus: 200, body: { ok: true, order_id: orderId, status: rawStatus, orderStatus: update.leadStatus } };
}

export interface CpaNetworkStats {
  networkId: number | null;
  name: string;
  slug: string;
  isEnabled: boolean;
  // ---- delivery log (cpa_deliveries): what was actually handed to the network
  sentTotal: number;
  delivered: number;
  failed: number;
  inProgress: number;
  skipped: number;
  successRate: number;
  failRate: number;
  // ---- network decisions (postbacks) on our orders
  totalLeads: number;
  approved: number;
  pending: number;
  cancelled: number;
  netIncome: number;
  expectedIncome: number;
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

export function summarizeCpaStats(rows: CpaNetworkStats[]) {
  const sum = (k: keyof CpaNetworkStats) => rows.reduce((a, r) => a + Number(r[k] || 0), 0);
  const sentTotal = sum('sentTotal');
  const delivered = sum('delivered');
  const failed = sum('failed');
  return {
    sentTotal,
    delivered,
    failed,
    inProgress: sum('inProgress'),
    skipped: sum('skipped'),
    successRate: pct(delivered, sentTotal),
    failRate: pct(failed, sentTotal),
    totalLeads: sum('totalLeads'),
    approved: sum('approved'),
    pending: sum('pending'),
    cancelled: sum('cancelled'),
    netIncome: Math.round(sum('netIncome') * 100) / 100,
    expectedIncome: Math.round(sum('expectedIncome') * 100) / 100,
  };
}

/** Every number comes from real rows: cpa_deliveries (sending) and leads (postback decisions / payout). */
export async function getCpaNetworkStats(): Promise<CpaNetworkStats[]> {
  const [networks, leadRows, deliveryRows] = await Promise.all([
    db.select().from(cpaNetworks).orderBy(cpaNetworks.name),
    db
      .select({
        networkId: leads.cpaNetworkId,
        cpaStatus: leads.cpaStatus,
        count: sql<number>`count(*)::int`,
        payout: sql<number>`coalesce(sum(${leads.cpaPayout}), 0)::float`,
        expected: sql<number>`coalesce(sum(${leads.cpaExpectedPayout}), 0)::float`,
      })
      .from(leads)
      .where(sql`${leads.cpaNetworkId} is not null`)
      .groupBy(leads.cpaNetworkId, leads.cpaStatus),
    db
      .select({
        networkId: cpaDeliveries.networkId,
        status: cpaDeliveries.status,
        count: sql<number>`count(*)::int`,
      })
      .from(cpaDeliveries)
      .groupBy(cpaDeliveries.networkId, cpaDeliveries.status),
  ]);

  const build = (networkId: number | null, name: string, slug: string, isEnabled: boolean): CpaNetworkStats => {
    const mine = leadRows.filter(r => r.networkId === networkId);
    const dels = deliveryRows.filter(r => r.networkId === networkId);
    const cnt = (statuses: string[]) => dels.filter(r => statuses.includes(r.status)).reduce((a, r) => a + Number(r.count), 0);
    const leadCnt = (statuses: string[]) => mine.filter(r => statuses.includes(r.cpaStatus)).reduce((a, r) => a + Number(r.count), 0);
    const delivered = cnt(['sent', 'redirected']);
    const failed = cnt(['failed']);
    const inProgress = cnt(['pending']);
    const skipped = cnt(['skipped']);
    const sentTotal = delivered + failed + inProgress;
    const approvedRows = mine.filter(r => r.cpaStatus === 'approved');
    const openRows = mine.filter(r => ['pending', 'sent', 'redirected', 'hold'].includes(r.cpaStatus));
    return {
      networkId,
      name,
      slug,
      isEnabled,
      sentTotal,
      delivered,
      failed,
      inProgress,
      skipped,
      successRate: pct(delivered, sentTotal),
      failRate: pct(failed, sentTotal),
      totalLeads: mine.reduce((a, r) => a + Number(r.count), 0),
      approved: leadCnt(['approved']),
      pending: leadCnt(['pending', 'sent', 'redirected', 'hold']),
      cancelled: leadCnt(['cancelled']),
      netIncome: Math.round(approvedRows.reduce((a, r) => a + Number(r.payout), 0) * 100) / 100,
      expectedIncome: Math.round(openRows.reduce((a, r) => a + Number(r.expected), 0) * 100) / 100,
    };
  };

  const out = networks.map(n => build(n.id, n.name, n.slug, n.isEnabled));
  // deliveries whose network was deleted afterwards still count in the totals
  if (deliveryRows.some(r => r.networkId === null)) out.push(build(null, '—', '', false));
  return out;
}

/** Product ↔ network bindings with the product's current prices (admin "Mahsulotlar" tab). */
export async function listExternalCpaProducts() {
  const rows = await db
    .select({
      productId: externalCpaProducts.productId,
      networkId: externalCpaProducts.networkId,
      networkName: cpaNetworks.name,
      networkSlug: cpaNetworks.slug,
      networkMode: cpaNetworks.mode,
      networkEnabled: cpaNetworks.isEnabled,
      offerId: externalCpaProducts.offerId,
      externalProductId: externalCpaProducts.externalProductId,
      externalFlowId: externalCpaProducts.externalFlowId,
      isActive: externalCpaProducts.isActive,
      extraPayload: externalCpaProducts.extraPayload,
      streamUrl: externalCpaProducts.streamUrl,
      expectedPayout: externalCpaProducts.expectedPayout,
      tgEnabled: externalCpaProducts.tgEnabled,
      deliveryChannel: externalCpaProducts.deliveryChannel,
      yuboramanUrl: externalCpaProducts.yuboramanUrl,
      targenixUrl: externalCpaProducts.targenixUrl,
      tgChatId: externalCpaProducts.tgChatId,
      tgForum: externalCpaProducts.tgForum,
      tgTopicId: externalCpaProducts.tgTopicId,
      updatedAt: externalCpaProducts.updatedAt,
      title: products.title,
      slug: products.slug,
      isPublished: products.isPublished,
      discountPrice: products.discountPrice,
      originalPrice: products.originalPrice,
      currency: products.currency,
    })
    .from(externalCpaProducts)
    .innerJoin(cpaNetworks, eq(externalCpaProducts.networkId, cpaNetworks.id))
    .innerJoin(products, eq(externalCpaProducts.productId, products.id))
    .orderBy(desc(externalCpaProducts.updatedAt));
  return rows.map(r => ({ ...r, extraPayload: safeJsonObject(r.extraPayload) }));
}

/** Fields of a lead row that only the site owner may see. */
export const CPA_PRIVATE_LEAD_FIELDS = [
  'clickId',
  'cpaNetworkId',
  'cpaStatus',
  'cpaExpectedPayout',
  'cpaPayout',
  'cpaExternalOrderId',
  'cpaPostbackAt',
  'cpaExternalStatus',
  'cpaStatusNote',
] as const;

export function stripCpaLeadFields<T extends Record<string, unknown>>(lead: T): T {
  const copy: Record<string, unknown> = { ...lead };
  for (const key of CPA_PRIVATE_LEAD_FIELDS) delete copy[key];
  return copy as T;
}
