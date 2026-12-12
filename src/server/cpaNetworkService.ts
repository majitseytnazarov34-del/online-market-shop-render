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
import { cpaDeliveries, cpaNetworks, externalCpaProducts, leads, products } from '../db/schema.ts';
import { nextSecretValue, secretHint } from './metaService.ts';

export type CpaNetworkRow = typeof cpaNetworks.$inferSelect;
export type ExternalCpaProductRow = typeof externalCpaProducts.$inferSelect;
export type CpaMode = 'api' | 'redirect';
export type CpaPostbackStatus = 'approved' | 'hold' | 'cancelled';

export const CPA_NETWORKS_PERMISSION = 'cpa_networks.manage';

/** Site owner check: SUPER_ADMIN always, other admins only with the dedicated permission. */
export function canManageCpaNetworks(user: { role?: string; permissions?: string[] } | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  return Array.isArray(user.permissions) && user.permissions.includes(CPA_NETWORKS_PERMISSION);
}

/** Our order fields that can be mapped to a network's parameter names. */
export const CPA_CANONICAL_FIELDS = [
  'name',
  'phone',
  'region',
  'offer_id',
  'click_id',
  'quantity',
  'price',
  'total',
  'product_title',
  'ip',
  'user_agent',
  'utm_source',
  'utm_medium',
  'utm_campaign',
] as const;
export type CpaCanonicalField = (typeof CPA_CANONICAL_FIELDS)[number];

export const DEFAULT_FIELD_MAPPING: Record<string, string> = {
  name: 'name',
  phone: 'phone',
  region: 'region',
  offer_id: 'offer_id',
  click_id: 'click_id',
};

export const PHONE_FORMATS = ['plus998', '998', 'local9'] as const;
export type PhoneFormat = (typeof PHONE_FORMATS)[number];

export interface CpaOrderContext {
  name: string;
  phone: string; // normalized +998XXXXXXXXX
  region?: string | null;
  offerId: string;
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
    case 'name':
      return ctx.name;
    case 'phone':
      return formatPhoneForNetwork(ctx.phone, phoneFormat);
    case 'region':
      return ctx.region || '';
    case 'offer_id':
      return ctx.offerId;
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
  >,
  ctx: CpaOrderContext
): BuiltCpaRequest {
  const token = network.authToken || '';
  const values = placeholderValues(ctx, { api_key: token, token });
  const params: Record<string, string> = {};

  const mapping = safeJsonObject(network.fieldMapping);
  for (const field of CPA_CANONICAL_FIELDS) {
    const target = (mapping[field] || '').trim();
    if (!target) continue;
    params[target] = canonicalFieldValue(field, ctx, network.phoneFormat);
  }
  for (const [key, template] of Object.entries(safeJsonObject(network.extraParams))) {
    params[key] = renderCpaTemplate(template, values);
  }

  const method: 'GET' | 'POST' = network.httpMethod === 'GET' ? 'GET' : 'POST';
  const headers: Record<string, string> = { Accept: 'application/json, text/plain, */*' };
  const headerName = (network.authHeaderName || '').trim();
  if (headerName && token && /^[A-Za-z0-9-]{1,64}$/.test(headerName)) {
    headers[headerName] = token;
  }

  let url = renderCpaTemplate(network.apiUrl, values, true);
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

  const mask = (s: string) => (token && token.length >= 4 ? s.split(token).join('***') : s);
  const shownHeaders = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, k === headerName ? '***' : v]));
  const summary = mask(`${method} ${url}\n${JSON.stringify(shownHeaders)}${body ? `\n${body}` : ''}`).slice(0, 4000);

  return { url, method, headers, body, summary };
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

  const slug = body?.slug !== undefined ? normalizeCpaSlug(body.slug) : existing?.slug || normalizeCpaSlug(name);
  if (slug.length < 2) return { error: 'Tarmoq kodi (slug) faqat lotin harflari, raqam va "-" dan iborat bo‘lishi kerak.' };

  const mode: CpaMode = (body?.mode ?? existing?.mode) === 'redirect' ? 'redirect' : 'api';
  const apiUrl = body?.apiUrl !== undefined ? str(body.apiUrl, 1000) : existing?.apiUrl || '';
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
  const authHeaderName = body?.authHeaderName !== undefined ? str(body.authHeaderName, 64) : existing?.authHeaderName || '';
  if (authHeaderName && !/^[A-Za-z0-9-]{1,64}$/.test(authHeaderName)) {
    return { error: 'Auth header nomi faqat lotin harflari, raqam va "-" dan iborat bo‘lishi kerak (masalan Authorization yoki X-Api-Key).' };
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
      authHeaderName,
      authToken: nextSecretValue(body?.authToken, existing?.authToken || ''),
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
    authHeaderName: n.authHeaderName,
    authToken: '',
    authTokenHint: secretHint(n.authToken),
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

function leadToContext(
  lead: typeof leads.$inferSelect,
  link: ExternalCpaProductRow | null
): CpaOrderContext {
  return {
    name: lead.customerName,
    phone: lead.phoneNumber,
    region: lead.region,
    offerId: link?.offerId || '',
    clickId: lead.clickId || '',
    quantity: lead.quantity || 1,
    price: lead.discountPriceSnapshot,
    total: lead.totalAmount || lead.discountPriceSnapshot,
    productTitle: lead.productTitleSnapshot,
    ip: lead.ipAddress,
    userAgent: lead.userAgent,
    utmSource: lead.utmSource,
    utmMedium: lead.utmMedium,
    utmCampaign: lead.utmCampaign,
  };
}

/** Ensures the lead has a click_id (orders saved before this module had none). */
async function ensureClickId(lead: typeof leads.$inferSelect): Promise<typeof leads.$inferSelect> {
  if (lead.clickId) return lead;
  const clickId = generateClickId();
  await db.update(leads).set({ clickId }).where(eq(leads.id, lead.id));
  return { ...lead, clickId };
}

async function upsertDelivery(
  leadId: number,
  networkId: number,
  mode: CpaMode,
  patch: Partial<typeof cpaDeliveries.$inferInsert>
): Promise<number> {
  const existing = await db
    .select({ id: cpaDeliveries.id })
    .from(cpaDeliveries)
    .where(eq(cpaDeliveries.leadId, leadId))
    .orderBy(desc(cpaDeliveries.id))
    .limit(1);
  if (existing.length > 0) {
    await db
      .update(cpaDeliveries)
      .set({ ...patch, networkId, mode, updatedAt: new Date() })
      .where(eq(cpaDeliveries.id, existing[0].id));
    return existing[0].id;
  }
  const inserted = await db
    .insert(cpaDeliveries)
    // "attempts + 1" can only be evaluated in UPDATE; a fresh row starts at 1 (or 0 for a pending log)
    .values({ leadId, networkId, mode, ...patch, attempts: patch.attempts === undefined ? 0 : 1 })
    .returning({ id: cpaDeliveries.id });
  return inserted[0].id;
}

export interface CpaDispatchResult {
  status: 'sent' | 'failed' | 'redirected';
  redirectUrl?: string | null;
  error?: string;
}

/**
 * Hands one saved order to its network. API mode performs the HTTP call (10 s timeout);
 * redirect mode only builds the link. Everything is logged in cpa_deliveries.
 */
export async function dispatchLeadToCpaNetwork(
  leadId: number,
  fetchImpl: typeof fetch = fetch
): Promise<CpaDispatchResult> {
  const leadRows = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (leadRows.length === 0) return { status: 'failed', error: 'Buyurtma topilmadi.' };
  let lead = leadRows[0];
  if (!lead.productId) return { status: 'failed', error: 'Buyurtmada mahsulot yo‘q.' };

  const ext = await loadExternalCpaForProduct(lead.productId);
  const network = ext?.network || null;
  if (!ext || !network) return { status: 'failed', error: 'Mahsulot hech qaysi CPA tarmoqqa ulanmagan.' };
  lead = await ensureClickId(lead);
  const mode: CpaMode = network.mode === 'redirect' ? 'redirect' : 'api';
  const now = new Date();

  const fail = async (error: string, extra: Partial<typeof cpaDeliveries.$inferInsert> = {}) => {
    await upsertDelivery(lead.id, network.id, mode, {
      status: 'failed',
      attempts: sql`${cpaDeliveries.attempts} + 1` as unknown as number,
      errorMessage: error.slice(0, 1000),
      lastAttemptAt: now,
      ...extra,
    });
    await db
      .update(leads)
      .set({ cpaNetworkId: network.id, cpaStatus: 'failed', updatedAt: now })
      .where(and(eq(leads.id, lead.id), inArray(leads.cpaStatus, ['none', 'pending', 'failed', 'sent', 'redirected'])));
    console.warn(`[CPA] ${network.slug} lead=${lead.leadUuid} click_id=${lead.clickId} xato: ${error}`);
    return { status: 'failed' as const, error };
  };

  if (!network.isEnabled) return fail(`"${network.name}" tarmog‘i o‘chirilgan.`);

  const ctx = leadToContext(lead, ext.link);

  if (mode === 'redirect') {
    const url = buildCpaRedirectUrl(ext.link.streamUrl || network.redirectUrlTemplate, ctx, network.clickIdParam);
    if (!url) return fail('Redirect havolasi sozlanmagan (mahsulot yoki tarmoq sozlamasida oqim havolasini kiriting).');
    await upsertDelivery(lead.id, network.id, mode, {
      status: 'redirected',
      attempts: sql`${cpaDeliveries.attempts} + 1` as unknown as number,
      requestSummary: `REDIRECT ${url}`,
      responseBody: '',
      errorMessage: '',
      httpStatus: null,
      lastAttemptAt: now,
    });
    await db
      .update(leads)
      .set({ cpaNetworkId: network.id, cpaStatus: 'redirected', updatedAt: now })
      .where(and(eq(leads.id, lead.id), inArray(leads.cpaStatus, ['none', 'pending', 'failed', 'redirected'])));
    return { status: 'redirected', redirectUrl: url };
  }

  let request: BuiltCpaRequest;
  try {
    request = buildCpaApiRequest(network, ctx);
  } catch (err) {
    return fail(`So‘rovni tayyorlab bo‘lmadi: ${(err as Error).message}`);
  }
  if (!isAllowedOutboundUrl(request.url)) return fail('API URL ruxsat etilmagan manzilga qaratilgan.');

  await upsertDelivery(lead.id, network.id, mode, { status: 'pending', requestSummary: request.summary, lastAttemptAt: now });

  try {
    const response = await fetchImpl(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.timeout(10_000),
      redirect: 'follow',
    });
    const text = (await response.text().catch(() => '')).slice(0, 4000);
    const verdict = interpretCpaApiResponse(response.status, text, network.responseIdPath);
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
      attempts: sql`${cpaDeliveries.attempts} + 1` as unknown as number,
      httpStatus: response.status,
      responseBody: text,
      requestSummary: request.summary,
      errorMessage: '',
      externalOrderId: verdict.externalId,
      lastAttemptAt: now,
    });
    await db
      .update(leads)
      .set({
        cpaNetworkId: network.id,
        cpaStatus: 'sent',
        cpaExternalOrderId: verdict.externalId,
        updatedAt: now,
      })
      // a postback may already have arrived (approved / hold / cancelled): never overwrite it
      .where(and(eq(leads.id, lead.id), inArray(leads.cpaStatus, ['none', 'pending', 'failed', 'sent'])));
    console.log(`[CPA] ${network.slug} lead=${lead.leadUuid} click_id=${lead.clickId} yuborildi (HTTP ${response.status})`);
    return { status: 'sent' };
  } catch (err) {
    const e = err as Error;
    const reason = e?.name === 'TimeoutError' ? 'Tarmoq 10 soniyada javob bermadi (timeout).' : `Ulanish xatosi: ${e?.message || e}`;
    return fail(reason, { requestSummary: request.summary });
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

export interface CpaNetworkStats {
  networkId: number;
  name: string;
  slug: string;
  isEnabled: boolean;
  totalLeads: number;
  approved: number;
  pending: number;
  cancelled: number;
  failed: number;
  netIncome: number;
  expectedIncome: number;
}

export async function getCpaNetworkStats(): Promise<CpaNetworkStats[]> {
  const [networks, rows] = await Promise.all([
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
  ]);

  return networks.map(n => {
    const mine = rows.filter(r => r.networkId === n.id);
    const sum = (statuses: string[]) => mine.filter(r => statuses.includes(r.cpaStatus)).reduce((a, r) => a + Number(r.count), 0);
    const approvedRows = mine.filter(r => r.cpaStatus === 'approved');
    const openRows = mine.filter(r => ['pending', 'sent', 'redirected', 'hold'].includes(r.cpaStatus));
    return {
      networkId: n.id,
      name: n.name,
      slug: n.slug,
      isEnabled: n.isEnabled,
      totalLeads: mine.reduce((a, r) => a + Number(r.count), 0),
      approved: sum(['approved']),
      pending: sum(['pending', 'sent', 'redirected', 'hold']),
      cancelled: sum(['cancelled']),
      failed: sum(['failed']),
      netIncome: Math.round(approvedRows.reduce((a, r) => a + Number(r.payout), 0) * 100) / 100,
      expectedIncome: Math.round(openRows.reduce((a, r) => a + Number(r.expected), 0) * 100) / 100,
    };
  });
}

/** Admin products table: external CPA settings per product with the product's current prices. */
export async function listExternalCpaProducts() {
  return db
    .select({
      productId: externalCpaProducts.productId,
      networkId: externalCpaProducts.networkId,
      networkName: cpaNetworks.name,
      networkSlug: cpaNetworks.slug,
      networkMode: cpaNetworks.mode,
      networkEnabled: cpaNetworks.isEnabled,
      offerId: externalCpaProducts.offerId,
      streamUrl: externalCpaProducts.streamUrl,
      expectedPayout: externalCpaProducts.expectedPayout,
      updatedAt: externalCpaProducts.updatedAt,
      title: products.title,
      slug: products.slug,
      discountPrice: products.discountPrice,
      originalPrice: products.originalPrice,
      currency: products.currency,
    })
    .from(externalCpaProducts)
    .innerJoin(cpaNetworks, eq(externalCpaProducts.networkId, cpaNetworks.id))
    .innerJoin(products, eq(externalCpaProducts.productId, products.id));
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
] as const;

export function stripCpaLeadFields<T extends Record<string, unknown>>(lead: T): T {
  const copy: Record<string, unknown> = { ...lead };
  for (const key of CPA_PRIVATE_LEAD_FIELDS) delete copy[key];
  return copy as T;
}
