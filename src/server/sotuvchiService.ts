/**
 * Sotuvchi.com server side: Bearer-authenticated calls, webhook signature check (HMAC-SHA256 over the
 * raw body), event_id dedupe, order status updates, orders back-sync, offers cache and admin alerts.
 * The API key (cpa_networks.auth_token) and webhook secret (cpa_networks.webhook_secret) live only in
 * the database and are used only here — they never reach the browser.
 */
import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { cpaDeliveries, cpaNetworks, cpaWebhookEvents, integrationLogs, leads } from '../db/schema.ts';
import {
  isFreshSotuvchiTimestamp,
  isSotuvchiNetwork,
  normalizeSotuvchiOffers,
  normalizeSotuvchiOrdersPage,
  parseJsonSafe,
  parseSotuvchiPayout,
  parseSotuvchiSignature,
  retryAfterMs,
  SOTUVCHI_ME_URL,
  SOTUVCHI_OFFERS_TTL_MIN,
  SOTUVCHI_OFFERS_URL,
  SOTUVCHI_ORDER_URL,
  SOTUVCHI_ORDERS_URL,
  sotuvchiCode,
  sotuvchiMessage,
  sotuvchiStatusUpdate,
  buildSotuvchiOrderPayload,
  type SotuvchiOffer,
  type SotuvchiOrderInput,
} from '../lib/cpaSotuvchi.ts';

type CpaNetworkRow = typeof cpaNetworks.$inferSelect;
type LeadRow = typeof leads.$inferSelect;

// ------------------------------------------------------------------------------------------
// HTTP
// ------------------------------------------------------------------------------------------

export interface SotuvchiBuiltRequest {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
  /** Log-safe description (token masked) */
  summary: string;
}

function authHeaders(token: string, json: boolean): Record<string, string> {
  return {
    Accept: 'application/json',
    ...(json ? { 'Content-Type': 'application/json' } : {}),
    // The API key travels only in the Authorization header — never in the body, URL or query string
    Authorization: `Bearer ${token}`,
  };
}

function summarize(method: string, url: string, body?: string): string {
  return `${method} ${url}\n{"Accept":"application/json","Authorization":"Bearer ***"}${body ? `\n${body}` : ''}`.slice(0, 4000);
}

/** POST https://sotuvchi.com/api/v2/order */
export function buildSotuvchiOrderRequest(
  network: Pick<CpaNetworkRow, 'authToken'>,
  input: SotuvchiOrderInput
): { request?: SotuvchiBuiltRequest; error?: string } {
  const token = String(network.authToken || '').trim();
  if (!token) return { error: 'Sotuvchi.com API kaliti (Bearer token) kiritilmagan.' };
  const built = buildSotuvchiOrderPayload(input);
  if (built.error || !built.payload) return { error: built.error || 'So‘rovni tayyorlab bo‘lmadi.' };
  const body = JSON.stringify(built.payload);
  // the phone number is masked in the stored log
  const shown = JSON.stringify({ ...built.payload, phone: String(built.payload.phone).replace(/^(\d{5})\d+(\d{2})$/, '$1*****$2') });
  return {
    request: { url: SOTUVCHI_ORDER_URL, method: 'POST', headers: authHeaders(token, true), body, summary: summarize('POST', SOTUVCHI_ORDER_URL, shown) },
  };
}

export interface SotuvchiResponse {
  status: number;
  text: string;
  json: any;
  retryAfter: string | null;
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * One call with a 10 s timeout. On 429 (rate_limited) it waits for Retry-After (at most maxWaitMs,
 * default 1 s when the header is missing) and retries, up to `retries` times.
 */
export async function sotuvchiCall(
  request: Pick<SotuvchiBuiltRequest, 'url' | 'method' | 'headers' | 'body'>,
  fetchImpl: typeof fetch = fetch,
  options: { maxWaitMs?: number; retries?: number; sleepImpl?: (ms: number) => Promise<void> } = {}
): Promise<SotuvchiResponse> {
  const maxWaitMs = options.maxWaitMs ?? 20_000;
  const retries = options.retries ?? 2;
  const wait = options.sleepImpl || sleep;
  for (let attempt = 0; ; attempt++) {
    const response = await fetchImpl(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.timeout(10_000),
      redirect: 'follow',
    });
    const text = (await response.text().catch(() => '')).slice(0, 200_000);
    const retryAfter = response.headers?.get?.('retry-after') ?? null;
    const json = parseJsonSafe(text);
    const limited = response.status === 429 || sotuvchiCode(json) === 'rate_limited';
    if (limited && attempt < retries) {
      const ms = retryAfterMs(retryAfter, Number.MAX_SAFE_INTEGER) ?? 1000;
      if (ms <= maxWaitMs) {
        console.warn(`[Sotuvchi] 429 rate_limited — Retry-After ${retryAfter ?? '(yo‘q)'}: ${ms} ms kutilmoqda`);
        await wait(ms);
        continue;
      }
    }
    return { status: response.status, text, json, retryAfter };
  }
}

function errorText(r: SotuvchiResponse): string {
  const code = sotuvchiCode(r.json);
  const message = sotuvchiMessage(r.json);
  if (r.status === 401) return 'API kalit (Bearer token) noto‘g‘ri yoki muddati o‘tgan (HTTP 401).';
  if (r.status === 403) return `Ruxsat yo‘q (HTTP 403${code ? `, ${code}` : ''}).`;
  if (r.status === 429) return `So‘rovlar limiti oshdi (429)${r.retryAfter ? ` — ${r.retryAfter} s dan keyin qayta urining` : ''}.`;
  return `HTTP ${r.status}${code ? ` [${code}]` : ''}${message ? `: ${message}` : ''}`;
}

function networkError(err: unknown): string {
  const e = err as Error;
  return e?.name === 'TimeoutError' ? 'Sotuvchi.com 10 soniyada javob bermadi (timeout).' : `Sotuvchi.com bilan aloqa yo‘q: ${e?.message || e}`;
}

// ------------------------------------------------------------------------------------------
// Admin alerts on the network card (offer stopped, price changed, ...)
// ------------------------------------------------------------------------------------------

export interface CpaNetworkAlert {
  at: string;
  type: string;
  level: 'warning' | 'info';
  message: string;
  offerId?: string;
}

export function parseNetworkAlerts(raw: string | null | undefined): CpaNetworkAlert[] {
  const list = parseJsonSafe(raw || '[]');
  return Array.isArray(list) ? list.filter(a => a && typeof a === 'object' && typeof a.message === 'string').slice(0, 30) : [];
}

export async function addNetworkAlert(networkId: number, alert: Omit<CpaNetworkAlert, 'at'>): Promise<void> {
  try {
    const [row] = await db.select({ alerts: cpaNetworks.alerts }).from(cpaNetworks).where(eq(cpaNetworks.id, networkId)).limit(1);
    if (!row) return;
    const list = parseNetworkAlerts(row.alerts).filter(a => !(a.type === alert.type && (a.offerId || '') === (alert.offerId || '')));
    list.unshift({ at: new Date().toISOString(), ...alert, message: alert.message.slice(0, 400) });
    await db.update(cpaNetworks).set({ alerts: JSON.stringify(list.slice(0, 30)) }).where(eq(cpaNetworks.id, networkId));
  } catch (err) {
    console.warn('[Sotuvchi] ogohlantirish yozilmadi:', (err as Error).message);
  }
}

// ------------------------------------------------------------------------------------------
// GET /me, GET /getOffers
// ------------------------------------------------------------------------------------------

export interface SotuvchiCheckResult {
  ok: boolean;
  httpStatus: number | null;
  durationMs: number;
  account: Record<string, string | number | boolean> | null;
  error: string;
}

/** Validates the API key without creating a test order (GET apiv3 /me). */
export async function checkSotuvchiConnection(network: Pick<CpaNetworkRow, 'authToken'>, fetchImpl: typeof fetch = fetch): Promise<SotuvchiCheckResult> {
  const started = Date.now();
  const token = String(network.authToken || '').trim();
  if (!token) return { ok: false, httpStatus: null, durationMs: 0, account: null, error: 'API kalit (Bearer token) kiritilmagan.' };
  try {
    const r = await sotuvchiCall({ url: SOTUVCHI_ME_URL, method: 'GET', headers: authHeaders(token, false) }, fetchImpl, { maxWaitMs: 5000, retries: 1 });
    const durationMs = Date.now() - started;
    if (r.status < 200 || r.status >= 300) return { ok: false, httpStatus: r.status, durationMs, account: null, error: errorText(r) };
    const src = r.json && typeof r.json === 'object' ? (r.json.data && typeof r.json.data === 'object' ? r.json.data : r.json) : {};
    // only harmless profile fields are shown to the admin
    const account: Record<string, string | number | boolean> = {};
    for (const key of ['id', 'name', 'username', 'login', 'email', 'phone', 'balance', 'role', 'status']) {
      const v = src[key];
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') account[key] = typeof v === 'string' ? v.slice(0, 120) : v;
    }
    return { ok: true, httpStatus: r.status, durationMs, account, error: '' };
  } catch (err) {
    return { ok: false, httpStatus: null, durationMs: Date.now() - started, account: null, error: networkError(err) };
  }
}

export interface SotuvchiOffersResult {
  ok: boolean;
  offers: SotuvchiOffer[];
  cachedAt: string | null;
  fromCache: boolean;
  error: string;
}

/** getOffers with a 15-minute cache in cpa_networks.offers_cache (force = refresh now). */
export async function getSotuvchiOffers(
  network: CpaNetworkRow,
  options: { force?: boolean } = {},
  fetchImpl: typeof fetch = fetch
): Promise<SotuvchiOffersResult> {
  const cached = parseJsonSafe(network.offersCache || '');
  const cachedAt = network.offersCachedAt ? new Date(network.offersCachedAt) : null;
  const fresh = cachedAt && Date.now() - cachedAt.getTime() < SOTUVCHI_OFFERS_TTL_MIN * 60_000;
  if (!options.force && fresh && Array.isArray(cached)) {
    return { ok: true, offers: cached, cachedAt: cachedAt!.toISOString(), fromCache: true, error: '' };
  }
  const token = String(network.authToken || '').trim();
  const stale = Array.isArray(cached) ? cached : [];
  if (!token) return { ok: false, offers: stale, cachedAt: cachedAt?.toISOString() ?? null, fromCache: true, error: 'API kalit kiritilmagan.' };
  try {
    const r = await sotuvchiCall({ url: SOTUVCHI_OFFERS_URL, method: 'GET', headers: authHeaders(token, false) }, fetchImpl, { maxWaitMs: 5000, retries: 1 });
    if (r.status < 200 || r.status >= 300) {
      return { ok: false, offers: stale, cachedAt: cachedAt?.toISOString() ?? null, fromCache: true, error: errorText(r) };
    }
    const offers = normalizeSotuvchiOffers(r.json);
    const now = new Date();
    await db.update(cpaNetworks).set({ offersCache: JSON.stringify(offers), offersCachedAt: now }).where(eq(cpaNetworks.id, network.id));
    return { ok: true, offers, cachedAt: now.toISOString(), fromCache: false, error: '' };
  } catch (err) {
    return { ok: false, offers: stale, cachedAt: cachedAt?.toISOString() ?? null, fromCache: true, error: networkError(err) };
  }
}

// ------------------------------------------------------------------------------------------
// Order status updates (webhook + back-sync)
// ------------------------------------------------------------------------------------------

async function findLeadForOrder(networkId: number, orderId: string, externalId: string): Promise<LeadRow | null> {
  if (orderId) {
    const [byOrder] = await db
      .select()
      .from(leads)
      .where(and(eq(leads.cpaNetworkId, networkId), eq(leads.cpaExternalOrderId, orderId)))
      .limit(1);
    if (byOrder) return byOrder;
    const [delivery] = await db
      .select({ leadId: cpaDeliveries.leadId })
      .from(cpaDeliveries)
      .where(and(eq(cpaDeliveries.networkId, networkId), eq(cpaDeliveries.externalOrderId, orderId)))
      .limit(1);
    if (delivery) {
      const [byDelivery] = await db.select().from(leads).where(eq(leads.id, delivery.leadId)).limit(1);
      if (byDelivery) return byDelivery;
    }
  }
  if (externalId) {
    // external_id = our order id (lead UUID) sent with POST /order
    const [byExternal] = await db
      .select()
      .from(leads)
      .where(and(eq(leads.leadUuid, externalId), eq(leads.cpaNetworkId, networkId)))
      .limit(1);
    if (byExternal) return byExternal;
  }
  return null;
}

export interface SotuvchiOrderStatusInput {
  /** Always compared as a string: the webhook sends "123", GET /orders sends 123 */
  orderId: unknown;
  externalId?: unknown;
  status: unknown;
  previousStatus?: unknown;
  substatus?: unknown;
  payFor?: unknown;
  updatedAt?: unknown;
}

export interface SotuvchiOrderStatusResult {
  matched: boolean;
  changed: boolean;
  leadId: number | null;
  orderStatus?: string;
}

function scalar(v: unknown, max = 200): string {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v === 'string') return v.trim().slice(0, max);
  return '';
}

export async function applySotuvchiOrderStatus(
  network: Pick<CpaNetworkRow, 'id' | 'slug'>,
  input: SotuvchiOrderStatusInput,
  source: 'webhook' | 'sync'
): Promise<SotuvchiOrderStatusResult> {
  const orderId = input.orderId === null || input.orderId === undefined ? '' : String(input.orderId).trim().slice(0, 120);
  const externalId = scalar(input.externalId, 120);
  const lead = await findLeadForOrder(network.id, orderId, externalId);
  if (!lead) return { matched: false, changed: false, leadId: null };

  const rawStatus = input.status === null || input.status === undefined ? null : scalar(input.status, 40).toLowerCase();
  const payFor = parseSotuvchiPayout(input.payFor);
  const note: Record<string, string | number> = { source };
  for (const [k, v] of [
    ['previous_status', input.previousStatus],
    ['substatus', input.substatus],
    ['updated_at', input.updatedAt],
  ] as const) {
    const s = scalar(v);
    if (s) note[k] = s;
  }
  if (payFor !== null) note.pay_for = payFor;

  const now = new Date();
  const update = rawStatus ? sotuvchiStatusUpdate(rawStatus, lead.status, lead.cpaPayout, payFor) : null;
  if (!update) {
    // status null (internal review) or unknown: keep the order as it is, only record the details
    await db
      .update(leads)
      .set({
        ...(rawStatus ? { cpaExternalStatus: rawStatus } : {}),
        cpaStatusNote: JSON.stringify(note),
        ...(orderId && !lead.cpaExternalOrderId ? { cpaExternalOrderId: orderId } : {}),
        updatedAt: now,
      })
      .where(eq(leads.id, lead.id));
    return { matched: true, changed: false, leadId: lead.id, orderStatus: lead.status };
  }
  const changed = update.leadStatus !== lead.status || update.cpaStatus !== lead.cpaStatus || (lead.cpaExternalStatus || '') !== rawStatus;
  await db
    .update(leads)
    .set({
      cpaStatus: update.cpaStatus,
      cpaPayout: update.payout ?? lead.cpaPayout,
      cpaPostbackAt: now,
      cpaExternalStatus: rawStatus,
      cpaStatusNote: JSON.stringify(note),
      status: update.leadStatus,
      ...(orderId && !lead.cpaExternalOrderId ? { cpaExternalOrderId: orderId } : {}),
      updatedAt: now,
    })
    .where(eq(leads.id, lead.id));
  if (changed) {
    console.log(`[Sotuvchi ${source}] ${network.slug} order_id=${orderId} status=${rawStatus} → buyurtma #${lead.id} "${update.leadStatus}"${payFor !== null ? ` pay_for=${payFor}` : ''}`);
  }
  return { matched: true, changed, leadId: lead.id, orderStatus: update.leadStatus };
}

// ------------------------------------------------------------------------------------------
// Webhook: POST /api/cpa/webhook/sotuvchi
// ------------------------------------------------------------------------------------------

/** HMAC-SHA256(secret, t + "." + raw body) must equal v1 (timing-safe) and t must be within 5 minutes. */
export function verifySotuvchiSignature(
  rawBody: Buffer | string,
  header: unknown,
  secret: string,
  nowMs = Date.now()
): { ok: true } | { ok: false; reason: string } {
  if (!secret) return { ok: false, reason: 'Webhook Secret sozlanmagan.' };
  const parsed = parseSotuvchiSignature(header);
  if (!parsed) return { ok: false, reason: 'X-Sotuvchi-Signature yo‘q yoki formati noto‘g‘ri.' };
  if (!isFreshSotuvchiTimestamp(parsed.t, nowMs)) return { ok: false, reason: 'Imzo vaqti 5 daqiqadan eski / kelajakda.' };
  const raw = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
  const expected = crypto.createHmac('sha256', secret).update(`${parsed.t}.`).update(raw).digest();
  for (const hex of parsed.v1) {
    const got = Buffer.from(hex, 'hex');
    if (got.length === expected.length && crypto.timingSafeEqual(got, expected)) return { ok: true };
  }
  return { ok: false, reason: 'Imzo mos kelmadi.' };
}

/** Test / support helper: the header Sotuvchi would send for this body. */
export function signSotuvchiBody(rawBody: string, secret: string, t = Math.floor(Date.now() / 1000)): string {
  const v1 = crypto.createHmac('sha256', secret).update(`${t}.`).update(Buffer.from(rawBody, 'utf8')).digest('hex');
  return `t=${t},v1=${v1}`;
}

export interface SotuvchiWebhookResult {
  httpStatus: number;
  body: Record<string, unknown>;
  /** Heavy work to run after the response was sent */
  process?: () => Promise<void>;
}

async function logInbound(network: CpaNetworkRow, status: string, httpStatus: number, error: string, payload: string, leadRow?: LeadRow | null) {
  try {
    await db.insert(integrationLogs).values({
      integrationKey: leadRow?.productId ? `b:${leadRow.productId}` : `n:${network.id}`,
      leadId: leadRow?.id ?? null,
      channel: 'status',
      direction: 'in',
      status,
      httpStatus,
      requestSummary: `POST /api/cpa/webhook/${network.slug}`,
      payload: payload.slice(0, 4000),
      errorMessage: error.slice(0, 1000),
    });
  } catch (err) {
    console.warn('[Sotuvchi Webhook] log yozilmadi:', (err as Error).message);
  }
}

/**
 * Verifies the signature on the RAW body, stores event_id (a repeated event answers 200 at once and is
 * not processed again) and hands the event to `process`, which the route runs after replying 200.
 */
export async function receiveSotuvchiWebhook(input: { slug: string; rawBody: Buffer | string | undefined; signature: unknown }): Promise<SotuvchiWebhookResult> {
  const slug = String(input.slug || '').trim().toLowerCase();
  const [network] = slug ? await db.select().from(cpaNetworks).where(eq(cpaNetworks.slug, slug)).limit(1) : [];
  if (!network || !isSotuvchiNetwork(network)) return { httpStatus: 404, body: { ok: false, error: 'Webhook topilmadi.' } };

  const raw = Buffer.isBuffer(input.rawBody) ? input.rawBody : Buffer.from(typeof input.rawBody === 'string' ? input.rawBody : '', 'utf8');
  const verdict = verifySotuvchiSignature(raw, input.signature, String(network.webhookSecret || '').trim());
  if (!verdict.ok) {
    console.warn(`[Sotuvchi Webhook] ${slug}: rad etildi (401) — ${verdict.reason}`);
    return { httpStatus: 401, body: { ok: false, error: 'Invalid signature' } };
  }

  const text = raw.toString('utf8');
  const payload = parseJsonSafe(text);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { httpStatus: 400, body: { ok: false, error: 'JSON body kutilgan.' } };
  }
  const event = scalar(payload.event ?? payload.type, 80).toLowerCase();
  const eventId = scalar(payload.event_id ?? payload.id, 200) || `sha256:${crypto.createHash('sha256').update(raw).digest('hex')}`;

  const inserted = await db
    .insert(cpaWebhookEvents)
    .values({ networkId: network.id, eventId, event, status: 'received', payload: text.slice(0, 8000) })
    .onConflictDoNothing()
    .returning({ id: cpaWebhookEvents.id });
  if (inserted.length === 0) {
    return { httpStatus: 200, body: { ok: true, duplicate: true, event_id: eventId } };
  }
  const rowId = inserted[0].id;
  const finish = async (status: string, error = '') => {
    await db.update(cpaWebhookEvents).set({ status, errorMessage: error.slice(0, 1000), processedAt: new Date() }).where(eq(cpaWebhookEvents.id, rowId));
  };

  if (event === 'webhook.test') {
    await finish('processed');
    console.log(`[Sotuvchi Webhook] ${slug}: webhook.test qabul qilindi`);
    return { httpStatus: 200, body: { ok: true, event, event_id: eventId } };
  }

  return {
    httpStatus: 200,
    body: { ok: true, event, event_id: eventId },
    process: async () => {
      try {
        const result = await processSotuvchiEvent(network, event, payload, text);
        await finish(result.status, result.error);
      } catch (err) {
        console.error(`[Sotuvchi Webhook] ${slug} event=${event} xato:`, err);
        await finish('failed', (err as Error).message || String(err));
      }
    },
  };
}

export async function processSotuvchiEvent(
  network: CpaNetworkRow,
  event: string,
  payload: Record<string, any>,
  text: string
): Promise<{ status: 'processed' | 'ignored' | 'failed'; error: string }> {
  const data: Record<string, any> = payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data) ? { ...payload, ...payload.data } : payload;
  switch (event) {
    case 'order.status_changed': {
      const orderId = data.order_id ?? data.id;
      if (orderId === undefined || orderId === null || orderId === '') {
        await logInbound(network, 'rejected', 200, 'order_id yo‘q', text);
        return { status: 'failed', error: 'order_id yo‘q' };
      }
      const r = await applySotuvchiOrderStatus(
        network,
        {
          orderId: String(orderId),
          externalId: data.external_id,
          status: data.status,
          previousStatus: data.previous_status,
          substatus: data.substatus,
          payFor: data.pay_for,
          updatedAt: data.updated_at,
        },
        'webhook'
      );
      if (!r.matched) {
        await logInbound(network, 'rejected', 200, `order_id=${String(orderId)} bo‘yicha buyurtma topilmadi`, text);
        console.warn(`[Sotuvchi Webhook] ${network.slug} order_id=${String(orderId)}: buyurtma topilmadi`);
        return { status: 'ignored', error: 'buyurtma topilmadi' };
      }
      const [leadRow] = await db.select().from(leads).where(eq(leads.id, r.leadId!)).limit(1);
      await logInbound(network, 'received', 200, '', text, leadRow);
      return { status: 'processed', error: '' };
    }
    case 'offer.status_changed': {
      const offerId = scalar(data.offer_id ?? data.id, 40);
      const accepting = data.accepting_orders;
      const status = scalar(data.status, 40);
      console.warn(`[Sotuvchi Webhook] ${network.slug} offer=${offerId} status=${status || '-'} accepting_orders=${String(accepting)}`);
      if (accepting === false) {
        await addNetworkAlert(network.id, {
          type: 'offer_stopped',
          level: 'warning',
          offerId,
          message: `Offer #${offerId}${data.name ? ` (${scalar(data.name, 120)})` : ''} buyurtma qabul qilishni to‘xtatdi${status ? ` — holat: ${status}` : ''}.`,
        });
      } else if (accepting === true) {
        await addNetworkAlert(network.id, { type: 'offer_stopped', level: 'info', offerId, message: `Offer #${offerId} yana buyurtma qabul qilmoqda.` });
      }
      return { status: 'processed', error: '' };
    }
    case 'offer.price_changed': {
      const offerId = scalar(data.offer_id ?? data.id, 40);
      const line = `price ${scalar(data.previous_price) || '?'} → ${scalar(data.price) || '?'}, pay_for ${scalar(data.previous_pay_for) || '?'} → ${scalar(data.pay_for) || '?'}`;
      console.log(`[Sotuvchi Webhook] ${network.slug} offer=${offerId} narx o‘zgardi: ${line}`);
      await addNetworkAlert(network.id, { type: 'price_changed', level: 'info', offerId, message: `Offer #${offerId} narxi o‘zgardi: ${line}.` });
      return { status: 'processed', error: '' };
    }
    case 'ad.video_requested':
      console.log(`[Sotuvchi Webhook] ${network.slug} ad.video_requested: ${text.slice(0, 500)}`);
      return { status: 'processed', error: '' };
    default:
      console.log(`[Sotuvchi Webhook] ${network.slug}: noma'lum hodisa "${event}" — e'tiborsiz qoldirildi`);
      return { status: 'ignored', error: '' };
  }
}

// ------------------------------------------------------------------------------------------
// Back-sync: GET apiv3 /orders?updated_since=...&limit=200 (next_cursor pagination)
// ------------------------------------------------------------------------------------------

export interface SotuvchiSyncResult {
  ok: boolean;
  pages: number;
  received: number;
  updated: number;
  unmatched: number;
  cursor: string;
  error: string;
}

export async function syncSotuvchiOrders(network: CpaNetworkRow, fetchImpl: typeof fetch = fetch, maxPages = 50): Promise<SotuvchiSyncResult> {
  const result: SotuvchiSyncResult = { ok: false, pages: 0, received: 0, updated: 0, unmatched: 0, cursor: network.syncCursor || '', error: '' };
  const token = String(network.authToken || '').trim();
  if (!token) return { ...result, error: 'API kalit kiritilmagan.' };
  // first run: the last 30 days
  const since = network.syncCursor || new Date(Date.now() - 30 * 86_400_000).toISOString();
  let maxUpdated = network.syncCursor || '';
  let cursor: string | null = null;
  try {
    do {
      const u = new URL(SOTUVCHI_ORDERS_URL);
      u.searchParams.set('updated_since', since);
      u.searchParams.set('limit', '200');
      if (cursor) u.searchParams.set('cursor', cursor);
      const r = await sotuvchiCall({ url: u.toString(), method: 'GET', headers: authHeaders(token, false) }, fetchImpl, { maxWaitMs: 30_000, retries: 3 });
      if (r.status < 200 || r.status >= 300) {
        result.error = errorText(r);
        break;
      }
      const page = normalizeSotuvchiOrdersPage(r.json);
      result.pages += 1;
      for (const order of page.items) {
        result.received += 1;
        const updatedAt = scalar(order.updated_at, 60);
        if (updatedAt && (!maxUpdated || Date.parse(updatedAt) > Date.parse(maxUpdated))) maxUpdated = updatedAt;
        const id = order.id ?? order.order_id;
        if (id === undefined || id === null) continue;
        // upsert by id: our order with this Sotuvchi id gets the latest status (orders we never sent are skipped)
        const applied = await applySotuvchiOrderStatus(
          network,
          {
            orderId: String(id),
            externalId: order.external_id,
            status: order.status,
            previousStatus: order.previous_status,
            substatus: order.substatus,
            payFor: order.pay_for,
            updatedAt,
          },
          'sync'
        );
        if (!applied.matched) result.unmatched += 1;
        else if (applied.changed) result.updated += 1;
      }
      cursor = page.nextCursor;
    } while (cursor && result.pages < maxPages);
    result.ok = !result.error;
  } catch (err) {
    result.error = networkError(err);
  }
  // the cursor only moves forward, and only past pages that were fully processed
  const nextCursor = maxUpdated && (!network.syncCursor || Date.parse(maxUpdated) >= Date.parse(network.syncCursor)) ? maxUpdated : network.syncCursor || '';
  result.cursor = nextCursor;
  await db.update(cpaNetworks).set({ syncCursor: nextCursor, lastSyncedAt: new Date() }).where(eq(cpaNetworks.id, network.id));
  console.log(`[Sotuvchi Sync] ${network.slug}: ${result.pages} sahifa, ${result.received} ta buyurtma, ${result.updated} ta yangilandi, ${result.unmatched} ta bizda yo‘q${result.error ? ` — xato: ${result.error}` : ''}`);
  return result;
}

/** Safety net for missed webhooks: every 15 minutes, back-sync each enabled Sotuvchi.com network that has an API key. */
export function startSotuvchiAutoSync(intervalMs = 15 * 60_000): void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const rows = await db.select().from(cpaNetworks).where(eq(cpaNetworks.isEnabled, true));
      for (const network of rows) {
        if (!isSotuvchiNetwork(network) || network.mode === 'redirect' || !String(network.authToken || '').trim()) continue;
        await syncSotuvchiOrders(network);
      }
    } catch (err) {
      console.warn('[Sotuvchi Sync] avtomatik sinxronlash xatosi:', (err as Error).message);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref?.();
}
