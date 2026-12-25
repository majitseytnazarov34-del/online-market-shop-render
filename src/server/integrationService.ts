/**
 * "Integratsiyalar" (SUPER_ADMIN only): one place for every lead route of the site.
 *
 *  - "b:<productId>"  a product ↔ CPA network binding (external_cpa_products). The API delivery itself is the
 *                     existing CPA module (cpa_deliveries); this module adds the optional Telegram copy.
 *  - "i:<id>"         a lead_integrations row: site orders → Telegram / webhook, or leads from Facebook /
 *                     Instagram / Google Ads (inbound webhook) → 100k.uz / CPA network, Telegram, webhook.
 *
 * Every outside call runs on the server; tokens never reach the browser. A failing integration never
 * affects the order itself (it is already saved before anything here runs).
 */
import { DRY_RUN_STATUS, isCpaOutboundDisabled, logDryRunSkip } from './cpaOutbound.ts';
import crypto from 'crypto';
import { and, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { cpaDeliveries, cpaNetworks, externalCpaProducts, integrationLogs, leadIntegrations, leads, products } from '../db/schema.ts';
import {
  build100kRequest,
  buildCpaApiRequest,
  dispatchLeadToCpaNetwork,
  interpret100kResponse,
  interpretCpaApiResponse,
  isAllowedOutboundUrl,
  renderCpaTemplate,
  richOrderValues,
  safeJsonObject,
  testCpaNetworkConnection,
  type CpaNetworkRow,
  type CpaOrderContext,
} from './cpaNetworkService.ts';
import { sendTelegramToChat } from './telegramService.ts';
import { DUPLICATE_STATUS, sendLeadTelegramOnce } from './leadTelegram.ts';
import { normalizeUzbekPhone } from '../lib/phoneSecurity.ts';
import { is100kNetwork } from '../lib/cpa100k.ts';

export const INTEGRATION_SOURCES = ['site', 'facebook', 'google_ads'] as const;
export type IntegrationSource = (typeof INTEGRATION_SOURCES)[number];
export const INTEGRATION_DESTS = ['cpa_network', 'telegram', 'webhook'] as const;
export type IntegrationDest = (typeof INTEGRATION_DESTS)[number];
export const FIELD_MODES = ['form', 'manual', 'template'] as const;
export type FieldMode = (typeof FIELD_MODES)[number];

/** Lead values a "Forma" field can take. */
export const FORM_FIELDS = [
  'name', 'phone', 'region', 'address', 'quantity', 'price', 'total', 'product_title', 'order_id', 'click_id',
  'stream_id', 'offer_id', 'sku', 'stream', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
] as const;

export interface FieldRow {
  key: string;
  mode: FieldMode;
  value: string;
}

export interface TelegramSettings {
  enabled: boolean;
  chatId: string;
  forum: boolean;
  topicId: string;
}

const MAX_ATTEMPTS = 5;

// ------------------------------------------------------------------------------------------
// Validation helpers (pure, unit tested)
// ------------------------------------------------------------------------------------------

export function validateTelegramSettings(raw: any): { value?: TelegramSettings; error?: string } {
  const enabled = Boolean(raw?.enabled);
  const chatId = String(raw?.chatId ?? '').trim().slice(0, 64);
  const forum = Boolean(raw?.forum);
  const topicId = String(raw?.topicId ?? '').trim().slice(0, 20);
  if (enabled) {
    if (!chatId) return { error: 'Telegram uchun Chat ID kiriting (masalan -4606069738 yoki -100…).' };
    if (!/^-?\d{5,20}$/.test(chatId) && !/^@[A-Za-z0-9_]{4,64}$/.test(chatId)) {
      return { error: 'Chat ID noto‘g‘ri: guruh ID minus bilan boshlanadi (-4606069738 yoki -1001234567890) yoki @kanal_nomi.' };
    }
    if (forum && !/^\d{1,12}$/.test(topicId)) return { error: 'Forum mavzusi (Topic ID) raqam bo‘lishi kerak, masalan 7.' };
  }
  return { value: { enabled, chatId, forum, topicId: forum ? topicId : '' } };
}

export function normalizeFieldRows(raw: unknown): { rows?: FieldRow[]; error?: string } {
  let list: unknown = raw;
  if (typeof raw === 'string') {
    try {
      list = raw.trim() ? JSON.parse(raw) : [];
    } catch {
      return { error: 'Lid maydonlari noto‘g‘ri formatda.' };
    }
  }
  if (list === undefined || list === null) return { rows: [] };
  if (!Array.isArray(list)) return { error: 'Lid maydonlari ro‘yxat bo‘lishi kerak.' };
  const rows: FieldRow[] = [];
  const seen = new Set<string>();
  for (const item of list.slice(0, 43)) {
    const key = String((item as any)?.key ?? '').trim();
    if (!key) continue;
    if (!/^[A-Za-z0-9_.\[\]-]{1,64}$/.test(key)) return { error: `Maydon nomi noto‘g‘ri: "${key}" (lotin harf, raqam, _ . - [ ]).` };
    if (seen.has(key)) return { error: `"${key}" maydoni ikki marta kiritilgan.` };
    seen.add(key);
    const modeRaw = String((item as any)?.mode ?? 'manual');
    const mode: FieldMode = (FIELD_MODES as readonly string[]).includes(modeRaw) ? (modeRaw as FieldMode) : 'manual';
    const value = String((item as any)?.value ?? '').slice(0, 500);
    if (mode === 'form' && !(FORM_FIELDS as readonly string[]).includes(value)) return { error: `"${key}" uchun forma maydonini tanlang.` };
    rows.push({ key, mode, value });
  }
  return { rows };
}

/** Field rows → stored templates: form "phone" → "{phone}", manual → literal, template → as typed. */
export function fieldRowsToTemplates(rows: FieldRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rows) out[r.key] = r.mode === 'form' ? `{${r.value}}` : r.value;
  return out;
}

/** Stored templates → field rows (inverse of fieldRowsToTemplates). */
export function templatesToFieldRows(map: Record<string, string>): FieldRow[] {
  return Object.entries(map).map(([key, value]) => {
    const m = /^\{([a-z_]+)\}$/.exec(value);
    if (m && (FORM_FIELDS as readonly string[]).includes(m[1])) return { key, mode: 'form' as const, value: m[1] };
    if (value.includes('{')) return { key, mode: 'template' as const, value };
    return { key, mode: 'manual' as const, value };
  });
}

/** Rendered request parameters of the field rows for one lead. Empty values are skipped. */
export function renderFieldRows(rows: FieldRow[], values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rows) {
    const v = r.mode === 'form' ? values[r.value] ?? '' : r.mode === 'template' ? renderCpaTemplate(r.value, values) : r.value;
    if (v !== '') out[r.key] = v;
  }
  return out;
}

/** Lead from Facebook (field_data), Google Ads lead forms (user_column_data) or a flat JSON / form body. */
export function parseInboundLead(body: unknown): { name: string; phone: string; region: string; extra: Record<string, string> } {
  const src = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, any>) : {};
  const flat: Record<string, string> = {};
  const put = (k: unknown, v: unknown) => {
    const key = String(k ?? '').trim().toLowerCase().replace(/\s+/g, '_').slice(0, 64);
    if (!key) return;
    const val = Array.isArray(v) ? v[0] : v;
    if (typeof val === 'string' || typeof val === 'number') flat[key] = String(val).trim().slice(0, 500);
  };
  for (const [k, v] of Object.entries(src)) if (k !== 'field_data' && k !== 'user_column_data' && k !== 'data') put(k, v);
  const nested = src.data && typeof src.data === 'object' && !Array.isArray(src.data) ? src.data : null;
  if (nested) for (const [k, v] of Object.entries(nested)) put(k, v);
  if (Array.isArray(src.field_data)) for (const f of src.field_data) put(f?.name, f?.values);
  if (Array.isArray(src.user_column_data)) {
    for (const c of src.user_column_data) put(c?.column_id || c?.column_name, c?.string_value);
  }
  const pick = (...keys: string[]) => keys.map(k => flat[k]).find(v => v) || '';
  const first = pick('first_name');
  const last = pick('last_name');
  const name = pick('full_name', 'name', 'client_full_name', 'customer_name', 'fio', 'ism') || [first, last].filter(Boolean).join(' ');
  const phone = pick('phone_number', 'phone', 'customer_phone', 'tel', 'telefon', 'mobile');
  const region = pick('region', 'city', 'viloyat', 'address');
  return { name, phone, region, extra: flat };
}

export function generateInboundToken(): string {
  return crypto.randomBytes(18).toString('hex');
}

function escapeHtml(value: string): string {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function formatIntegrationTelegram(title: string, v: Record<string, string>, test = false): string {
  const lines = [
    `${test ? '🧪 <b>SINOV LID</b>' : '🆕 <b>Yangi lid</b>'} — ${escapeHtml(title)}`,
    '',
    v.name ? `👤 <b>Ism:</b> ${escapeHtml(v.name)}` : '',
    v.phone ? `📞 <b>Telefon:</b> ${escapeHtml(v.phone)}` : '',
    v.product_title ? `📦 <b>Mahsulot:</b> ${escapeHtml(v.product_title)}` : '',
    v.quantity ? `🔢 <b>Soni:</b> ${escapeHtml(v.quantity)} dona` : '',
    v.total ? `💰 <b>Summa:</b> ${escapeHtml(Number(v.total).toLocaleString('ru-RU'))} so'm` : '',
    v.region ? `📍 <b>Viloyat:</b> ${escapeHtml(v.region)}` : '',
    v.stream_id ? `🔗 <b>Oqim ID:</b> ${escapeHtml(v.stream_id)}` : '',
    v.utm_source ? `📣 <b>Manba:</b> ${escapeHtml([v.utm_source, v.utm_campaign].filter(Boolean).join(' / '))}` : '',
    v.order_id ? `🆔 <code>${escapeHtml(v.order_id)}</code>` : '',
  ];
  return lines.filter((l, i) => l !== '' || i === 1).join('\n').slice(0, 3900);
}

// ------------------------------------------------------------------------------------------
// Logs
// ------------------------------------------------------------------------------------------

interface LogInput {
  key: string;
  leadId?: number | null;
  channel: string;
  direction?: 'in' | 'out';
  status: string;
  httpStatus?: number | null;
  requestSummary?: string;
  responseBody?: string;
  errorMessage?: string;
  payload?: string;
}

async function writeLog(input: LogInput, existingId?: number | null): Promise<number | null> {
  try {
    const values = {
      integrationKey: input.key,
      leadId: input.leadId ?? null,
      channel: input.channel,
      direction: input.direction || 'out',
      status: input.status,
      httpStatus: input.httpStatus ?? null,
      requestSummary: (input.requestSummary || '').slice(0, 4000),
      responseBody: (input.responseBody || '').slice(0, 4000),
      errorMessage: (input.errorMessage || '').slice(0, 1000),
      payload: (input.payload || '').slice(0, 8000),
    };
    if (existingId) {
      await db
        .update(integrationLogs)
        .set({ ...values, attempts: sql`${integrationLogs.attempts} + 1` as unknown as number, updatedAt: new Date() })
        .where(eq(integrationLogs.id, existingId));
      return existingId;
    }
    const [row] = await db.insert(integrationLogs).values(values).returning({ id: integrationLogs.id });
    return row?.id ?? null;
  } catch (err) {
    console.warn('[Integrations] log yozilmadi:', (err as Error).message);
    return null;
  }
}

// ------------------------------------------------------------------------------------------
// Senders (each returns a uniform result, used by real leads, tests and retries)
// ------------------------------------------------------------------------------------------

export interface ChannelResult {
  channel: 'api' | 'telegram' | 'webhook';
  ok: boolean;
  httpStatus: number | null;
  error: string;
  request: string;
  response: string;
  externalId?: string | null;
  /** Not sent because CPA_OUTBOUND_DISABLED / CPA_DRY_RUN is on (logged as "skipped_dry_run", never retried) */
  skipped?: boolean;
  /** Telegram: this chat already got the alert of this lead (logged as "skipped_duplicate") */
  duplicate?: boolean;
}

const channelLogStatus = (r: ChannelResult) => (r.duplicate ? DUPLICATE_STATUS : r.skipped ? DRY_RUN_STATUS : r.ok ? 'sent' : 'failed');

/** Real order → the unified alert, once per (lead, chat): a chat that already has it is skipped. */
async function sendLeadTelegramChannel(tg: TelegramSettings, leadId: number, fetchImpl?: typeof fetch): Promise<ChannelResult> {
  const r = await sendLeadTelegramOnce(leadId, tg.chatId, tg.forum ? tg.topicId : '', fetchImpl);
  return {
    channel: 'telegram',
    ok: r.ok,
    duplicate: r.duplicate,
    httpStatus: r.httpStatus,
    error: r.error,
    request: `sendMessage chat_id=${tg.chatId}${tg.forum && tg.topicId ? ` message_thread_id=${tg.topicId}` : ''}`,
    response: r.response,
  };
}
const dryRunChannel = (channel: ChannelResult['channel'], target: string): ChannelResult => ({
  channel,
  ok: false,
  skipped: true,
  httpStatus: null,
  error: logDryRunSkip(target),
  request: '',
  response: '',
});

async function sendTelegramChannel(tg: TelegramSettings, text: string, fetchImpl?: typeof fetch): Promise<ChannelResult> {
  const r = await sendTelegramToChat(tg.chatId, tg.forum ? tg.topicId : '', text, fetchImpl);
  return {
    channel: 'telegram',
    ok: r.ok,
    httpStatus: r.httpStatus,
    error: r.error,
    request: `sendMessage chat_id=${tg.chatId}${tg.forum && tg.topicId ? ` message_thread_id=${tg.topicId}` : ''}`,
    response: r.response,
  };
}

async function sendWebhookChannel(
  url: string,
  bodyFormat: string,
  params: Record<string, string>,
  fetchImpl: typeof fetch = fetch
): Promise<ChannelResult> {
  if (isCpaOutboundDisabled()) return dryRunChannel('webhook', 'integration webhook');
  if (!isAllowedOutboundUrl(url)) {
    return { channel: 'webhook', ok: false, httpStatus: null, error: 'Webhook URL noto‘g‘ri yoki ruxsat etilmagan manzil.', request: url, response: '' };
  }
  const form = bodyFormat === 'form';
  const body = form ? new URLSearchParams(params).toString() : JSON.stringify(params);
  const request = `POST ${url}\n${body}`.slice(0, 4000);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json', Accept: 'application/json, text/plain, */*' },
      body,
      signal: AbortSignal.timeout(10_000),
      redirect: 'follow',
    });
    const text = (await res.text().catch(() => '')).slice(0, 3000);
    const verdict = interpretCpaApiResponse(res.status, text, '');
    return { channel: 'webhook', ok: verdict.ok, httpStatus: res.status, error: verdict.reason, request, response: text };
  } catch (err: any) {
    const reason = err?.name === 'TimeoutError' ? 'Webhook 10 soniyada javob bermadi (timeout).' : `Ulanish xatosi: ${err?.message || err}`;
    return { channel: 'webhook', ok: false, httpStatus: null, error: reason, request, response: '' };
  }
}

/** Lead (from a form or Facebook / Google Ads) → a CPA network API; 100k.uz uses its Lead Source API. */
async function sendNetworkChannel(
  network: CpaNetworkRow,
  ctx: CpaOrderContext,
  extra: Record<string, string>,
  fetchImpl: typeof fetch = fetch
): Promise<ChannelResult> {
  if (isCpaOutboundDisabled()) return dryRunChannel('api', `integration → ${network.slug}`);
  if (!network.isEnabled) return { channel: 'api', ok: false, httpStatus: null, error: `"${network.name}" tarmog‘i o‘chirilgan (nofaol).`, request: '', response: '' };
  if (network.mode === 'redirect') return { channel: 'api', ok: false, httpStatus: null, error: 'Redirect rejimidagi tarmoqqa lidni server orqali yuborib bo‘lmaydi.', request: '', response: '' };
  const hundredk = is100kNetwork(network);
  if (hundredk && !String(ctx.flowId || ctx.offerId || '').trim()) {
    return { channel: 'api', ok: false, httpStatus: null, error: '100k.uz uchun stream_id (Oqim ID) kiritilmagan.', request: '', response: '' };
  }
  const request = hundredk
    ? build100kRequest(network, ctx, { idempotencyKey: ctx.orderId, extra })
    : buildCpaApiRequest(network, ctx, { extraPayload: extra, idempotencyKey: ctx.orderId });
  if (!isAllowedOutboundUrl(request.url)) return { channel: 'api', ok: false, httpStatus: null, error: 'API URL ruxsat etilmagan manzilga qaratilgan.', request: request.summary, response: '' };
  try {
    const res = await fetchImpl(request.url, { method: request.method, headers: request.headers, body: request.body, signal: AbortSignal.timeout(10_000), redirect: 'follow' });
    const text = (await res.text().catch(() => '')).slice(0, 3000);
    const verdict = hundredk ? interpret100kResponse(res.status, text) : interpretCpaApiResponse(res.status, text, network.responseIdPath);
    return { channel: 'api', ok: verdict.ok, httpStatus: res.status, error: verdict.reason, request: request.summary, response: text, externalId: verdict.externalId };
  } catch (err: any) {
    const reason = err?.name === 'TimeoutError' ? 'Tarmoq 10 soniyada javob bermadi (timeout).' : `Ulanish xatosi: ${err?.message || err}`;
    return { channel: 'api', ok: false, httpStatus: null, error: reason, request: request.summary, response: '' };
  }
}

// ------------------------------------------------------------------------------------------
// Rows → runtime config
// ------------------------------------------------------------------------------------------

type BindingRow = typeof externalCpaProducts.$inferSelect;
type IntegrationRow = typeof leadIntegrations.$inferSelect;

function bindingTelegram(b: Pick<BindingRow, 'tgEnabled' | 'tgChatId' | 'tgForum' | 'tgTopicId'>): TelegramSettings {
  return { enabled: b.tgEnabled, chatId: b.tgChatId, forum: b.tgForum, topicId: b.tgTopicId };
}

function integrationTelegram(i: Pick<IntegrationRow, 'tgEnabled' | 'tgChatId' | 'tgForum' | 'tgTopicId'>): TelegramSettings {
  return { enabled: i.tgEnabled, chatId: i.tgChatId, forum: i.tgForum, topicId: i.tgTopicId };
}

function integrationRows(i: Pick<IntegrationRow, 'fields'>): FieldRow[] {
  return normalizeFieldRows(i.fields).rows || [];
}

function leadContext(lead: typeof leads.$inferSelect, streamId = ''): CpaOrderContext {
  return {
    orderId: lead.leadUuid,
    name: lead.customerName,
    phone: lead.phoneNumber,
    region: lead.region,
    address: lead.region,
    offerId: streamId,
    flowId: streamId,
    stream: lead.streamCode || '',
    clickId: lead.clickId || '',
    quantity: lead.quantity || 1,
    price: lead.discountPriceSnapshot,
    total: lead.totalAmount || lead.discountPriceSnapshot,
    productTitle: lead.selectedVariant ? `${lead.productTitleSnapshot} (${lead.selectedVariant})` : lead.productTitleSnapshot,
    utmSource: lead.utmSource,
    utmMedium: lead.utmMedium,
    utmCampaign: lead.utmCampaign,
    utmContent: lead.utmContent,
    utmTerm: lead.utmTerm,
  };
}

function inboundContext(parsed: ReturnType<typeof parseInboundLead>, streamId: string, orderId: string): CpaOrderContext {
  const phone = normalizeUzbekPhone(parsed.phone) || parsed.phone;
  return {
    orderId,
    name: parsed.name || 'Mijoz',
    phone,
    region: parsed.region,
    address: parsed.region,
    offerId: streamId,
    flowId: streamId,
    clickId: orderId,
    quantity: Number(parsed.extra.quantity) || 1,
    price: 0,
    total: 0,
    productTitle: parsed.extra.product || parsed.extra.ad_name || parsed.extra.form_name || '',
    utmSource: parsed.extra.utm_source || null,
    utmCampaign: parsed.extra.utm_campaign || parsed.extra.campaign_name || null,
  };
}

function streamIdOf(rows: FieldRow[], values: Record<string, string> = {}): string {
  const row = rows.find(r => r.key === 'stream_id');
  if (!row) return '';
  return renderFieldRows([row], values).stream_id || '';
}

// ------------------------------------------------------------------------------------------
// Real leads
// ------------------------------------------------------------------------------------------

/** Site order → Telegram copy of its CPA binding + every active "site" integration. Never throws. */
export async function runSiteLeadIntegrations(
  leadId: number,
  fetchImpl?: typeof fetch,
  options: { telegramOnly?: boolean } = {}
): Promise<void> {
  try {
    const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
    if (!lead) return;
    // Catalog orders (source = catalog) never leave the site through a webhook / CPA binding
    const catalogLead = options.telegramOnly === true || lead.leadSource === 'organic_catalog';
    if (catalogLead) {
      const rows = await db
        .select()
        .from(leadIntegrations)
        .where(and(eq(leadIntegrations.source, 'site'), eq(leadIntegrations.isActive, true)));
      for (const integ of rows) {
        if (integ.productId && integ.productId !== lead.productId) continue;
        if (integ.destType === 'telegram' || integrationTelegram(integ).enabled) {
          await deliverSiteIntegration(integ, lead, null, fetchImpl, 'telegram');
        }
      }
      return;
    }
    if (lead.productId) {
      const [binding] = await db.select().from(externalCpaProducts).where(eq(externalCpaProducts.productId, lead.productId)).limit(1);
      if (binding?.tgEnabled && binding.isActive) {
        await deliverBindingTelegram(binding, lead, null, fetchImpl);
      }
    }
    const rows = await db
      .select()
      .from(leadIntegrations)
      .where(and(eq(leadIntegrations.source, 'site'), eq(leadIntegrations.isActive, true)));
    for (const integ of rows) {
      if (integ.productId && integ.productId !== lead.productId) continue;
      await deliverSiteIntegration(integ, lead, null, fetchImpl);
    }
  } catch (err) {
    console.error('[Integrations] site lead error:', err);
  }
}

async function deliverBindingTelegram(binding: BindingRow, lead: typeof leads.$inferSelect, logId: number | null, fetchImpl?: typeof fetch) {
  const r = await sendLeadTelegramChannel(bindingTelegram(binding), lead.id, fetchImpl);
  await writeLog(
    { key: `b:${binding.productId}`, leadId: lead.id, channel: 'telegram', status: channelLogStatus(r), httpStatus: r.httpStatus, requestSummary: r.request, responseBody: r.response, errorMessage: r.error },
    logId
  );
  if (!r.ok) console.warn(`[Integrations] b:${binding.productId} lead=${lead.leadUuid} Telegram xato: ${r.error}`);
  return r;
}

async function deliverSiteIntegration(integ: IntegrationRow, lead: typeof leads.$inferSelect, logId: number | null, fetchImpl?: typeof fetch, only?: string) {
  const rows = integrationRows(integ);
  const values = richOrderValues(leadContext(lead));
  const ctx = leadContext(lead, streamIdOf(rows, values));
  const full = richOrderValues(ctx);
  const results: ChannelResult[] = [];
  const tg = integrationTelegram(integ);
  if ((integ.destType === 'webhook') && (!only || only === 'webhook')) {
    results.push(await sendWebhookChannel(integ.webhookUrl, integ.bodyFormat, renderFieldRows(rows, full), fetchImpl));
  }
  if ((integ.destType === 'telegram' || tg.enabled) && (!only || only === 'telegram')) {
    results.push(await sendLeadTelegramChannel({ ...tg, enabled: true }, lead.id, fetchImpl));
  }
  for (const r of results) {
    await writeLog(
      { key: `i:${integ.id}`, leadId: lead.id, channel: r.channel, status: channelLogStatus(r), httpStatus: r.httpStatus, requestSummary: r.request, responseBody: r.response, errorMessage: r.error },
      only ? logId : null
    );
  }
  return results;
}

/** Leads posted by Facebook / Google Ads (or Zapier / Make) to /api/integrations/in/<token>. */
export async function handleInboundLead(
  token: string,
  body: unknown,
  fetchImpl?: typeof fetch
): Promise<{ httpStatus: number; body: Record<string, unknown> }> {
  const clean = String(token || '').trim();
  if (!/^[a-f0-9]{20,64}$/.test(clean)) return { httpStatus: 404, body: { ok: false, error: 'Integratsiya topilmadi.' } };
  const [integ] = await db.select().from(leadIntegrations).where(eq(leadIntegrations.inboundToken, clean)).limit(1);
  if (!integ || integ.source === 'site') return { httpStatus: 404, body: { ok: false, error: 'Integratsiya topilmadi.' } };
  const parsed = parseInboundLead(body);
  const payload = JSON.stringify(body ?? {}).slice(0, 8000);
  if (!integ.isActive) {
    await writeLog({ key: `i:${integ.id}`, channel: 'inbound', direction: 'in', status: 'rejected', errorMessage: 'Integratsiya to‘xtatilgan', payload });
    return { httpStatus: 200, body: { ok: true, ignored: true, reason: 'paused' } };
  }
  if (!parsed.phone) {
    await writeLog({ key: `i:${integ.id}`, channel: 'inbound', direction: 'in', status: 'rejected', errorMessage: 'Telefon raqami topilmadi', payload });
    return { httpStatus: 400, body: { ok: false, error: 'phone (yoki phone_number) majburiy.' } };
  }
  await writeLog({ key: `i:${integ.id}`, channel: 'inbound', direction: 'in', status: 'received', payload });
  const results = await forwardInbound(integ, parsed, payload, null, fetchImpl);
  return { httpStatus: 200, body: { ok: true, delivered: results.every(r => r.ok), results: results.map(r => ({ channel: r.channel, ok: r.ok, error: r.error || undefined })) } };
}

async function forwardInbound(
  integ: IntegrationRow,
  parsed: ReturnType<typeof parseInboundLead>,
  payload: string,
  logId: number | null,
  fetchImpl?: typeof fetch,
  only?: string,
  test = false
): Promise<ChannelResult[]> {
  const rows = integrationRows(integ);
  const orderId = `in-${integ.id}-${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
  const base = { ...parsed.extra, ...richOrderValues(inboundContext(parsed, '', orderId)) };
  const ctx = inboundContext(parsed, streamIdOf(rows, base), orderId);
  const values = { ...parsed.extra, ...richOrderValues(ctx) };
  const results: ChannelResult[] = [];
  if (integ.destType === 'cpa_network' && (!only || only === 'api')) {
    const [network] = integ.networkId ? await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, integ.networkId)).limit(1) : [];
    if (!network) results.push({ channel: 'api', ok: false, httpStatus: null, error: 'CPA tarmoq tanlanmagan yoki o‘chirilgan.', request: '', response: '' });
    else {
      const extra = renderFieldRows(rows.filter(r => !['stream_id', 'customer_phone', 'client_full_name', 'customer_name'].includes(r.key) || r.mode !== 'form'), values);
      delete extra.stream_id;
      results.push(await sendNetworkChannel(network, ctx, extra, fetchImpl));
    }
  }
  if (integ.destType === 'webhook' && (!only || only === 'webhook')) {
    results.push(await sendWebhookChannel(integ.webhookUrl, integ.bodyFormat, renderFieldRows(rows, values), fetchImpl));
  }
  const tg = integrationTelegram(integ);
  if ((integ.destType === 'telegram' || tg.enabled) && (!only || only === 'telegram')) {
    results.push(await sendTelegramChannel({ ...tg, enabled: true }, formatIntegrationTelegram(integ.name, values, test), fetchImpl));
  }
  if (!test) {
    for (const r of results) {
      await writeLog(
        { key: `i:${integ.id}`, channel: r.channel, status: channelLogStatus(r), httpStatus: r.httpStatus, requestSummary: r.request, responseBody: r.response, errorMessage: r.error, payload },
        only ? logId : null
      );
    }
  }
  return results;
}

// ------------------------------------------------------------------------------------------
// "Sinov lid yuborish" (nothing is saved as an order; the network may create a TEST order)
// ------------------------------------------------------------------------------------------

export interface TestDraft {
  source?: string;
  destType?: string;
  networkId?: number | null;
  webhookUrl?: string;
  bodyFormat?: string;
  fields?: FieldRow[];
  telegram?: TelegramSettings;
  name?: string;
  streamId?: string;
}

export const SAMPLE_LEAD = { name: 'TEST Buyurtma', phone: '+998900000000', region: 'Toshkent shahri' };

export async function testIntegrationDraft(draft: TestDraft, fetchImpl?: typeof fetch): Promise<ChannelResult[]> {
  const rows = draft.fields || [];
  const results: ChannelResult[] = [];
  const parsed = { ...SAMPLE_LEAD, extra: { quantity: '1', product: 'TEST mahsulot' } as Record<string, string> };
  const orderId = `test-${Date.now().toString(36)}`;
  const base = richOrderValues(inboundContext(parsed, '', orderId));
  const streamId = draft.streamId || streamIdOf(rows, base);
  const ctx: CpaOrderContext = { ...inboundContext(parsed, streamId, orderId), total: 1000, price: 1000, productTitle: 'TEST mahsulot (integratsiya sinovi)' };
  const values = richOrderValues(ctx);
  if (draft.destType === 'cpa_network') {
    const [network] = draft.networkId ? await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, Number(draft.networkId))).limit(1) : [];
    if (!network) results.push({ channel: 'api', ok: false, httpStatus: null, error: 'CPA tarmoqni tanlang.', request: '', response: '' });
    else if (network.mode === 'redirect') {
      const r = await testCpaNetworkConnection(network, streamId, fetchImpl);
      results.push({ channel: 'api', ok: r.ok, httpStatus: r.httpStatus, error: r.error, request: r.request, response: r.response });
    } else {
      const extra = renderFieldRows(rows.filter(r => r.key !== 'stream_id' && !(['customer_phone', 'client_full_name', 'customer_name'].includes(r.key) && r.mode === 'form')), values);
      results.push(await sendNetworkChannel(network, ctx, extra, fetchImpl));
    }
  }
  if (draft.destType === 'webhook') results.push(await sendWebhookChannel(String(draft.webhookUrl || ''), draft.bodyFormat || 'json', renderFieldRows(rows, values), fetchImpl));
  const tg = draft.telegram;
  if (draft.destType === 'telegram' || tg?.enabled) {
    if (!tg?.chatId) results.push({ channel: 'telegram', ok: false, httpStatus: null, error: 'Telegram Chat ID kiritilmagan.', request: '', response: '' });
    else results.push(await sendTelegramChannel({ ...tg, enabled: true }, formatIntegrationTelegram(draft.name || 'Integratsiya', values, true), fetchImpl));
  }
  if (results.length === 0) results.push({ channel: 'webhook', ok: false, httpStatus: null, error: 'Yo‘nalish (qayerga) tanlanmagan.', request: '', response: '' });
  return results;
}

// ------------------------------------------------------------------------------------------
// Retry (button, bulk action and automatic mode)
// ------------------------------------------------------------------------------------------

export async function retryFailed(options: { keys?: string[] | null; sinceDays?: number; maxAttempts?: number; onlyAuto?: boolean } = {}, fetchImpl?: typeof fetch) {
  const since = new Date(Date.now() - (options.sinceDays ?? 7) * 86_400_000);
  const keyFilter = options.keys && options.keys.length ? new Set(options.keys) : null;
  let retried = 0;
  let ok = 0;

  // 1) CPA API deliveries of product bindings (existing CPA module does the work)
  const bindings = await db.select().from(externalCpaProducts);
  const bindingByProduct = new Map(bindings.map(b => [b.productId, b]));
  const failedDeliveries = await db
    .select({ id: cpaDeliveries.id, leadId: cpaDeliveries.leadId, attempts: cpaDeliveries.attempts, productId: leads.productId })
    .from(cpaDeliveries)
    .innerJoin(leads, eq(cpaDeliveries.leadId, leads.id))
    .where(and(eq(cpaDeliveries.status, 'failed'), gte(cpaDeliveries.createdAt, since)))
    .limit(200);
  for (const d of failedDeliveries) {
    const b = d.productId ? bindingByProduct.get(d.productId) : undefined;
    if (!b) continue;
    if (keyFilter && !keyFilter.has(`b:${b.productId}`)) continue;
    if (options.onlyAuto && !b.autoRetry) continue;
    if (options.maxAttempts && d.attempts >= options.maxAttempts) continue;
    retried += 1;
    const r = await dispatchLeadToCpaNetwork(d.leadId, fetchImpl).catch(() => null);
    if (r?.status === 'sent') ok += 1;
  }

  // 2) Telegram / webhook / inbound forwards
  const logs = await db
    .select()
    .from(integrationLogs)
    .where(and(eq(integrationLogs.status, 'failed'), eq(integrationLogs.direction, 'out'), gte(integrationLogs.createdAt, since)))
    .orderBy(desc(integrationLogs.id))
    .limit(200);
  const integIds = Array.from(new Set(logs.filter(l => l.integrationKey.startsWith('i:')).map(l => Number(l.integrationKey.slice(2)))));
  const integs = integIds.length ? await db.select().from(leadIntegrations).where(inArray(leadIntegrations.id, integIds)) : [];
  const integById = new Map(integs.map(i => [i.id, i]));
  for (const log of logs) {
    if (keyFilter && !keyFilter.has(log.integrationKey)) continue;
    if (options.maxAttempts && log.attempts >= options.maxAttempts) continue;
    if (log.integrationKey.startsWith('b:')) {
      const b = bindingByProduct.get(Number(log.integrationKey.slice(2)));
      if (!b || !log.leadId || log.channel !== 'telegram' || !b.tgEnabled) continue;
      if (options.onlyAuto && !b.autoRetry) continue;
      const [lead] = await db.select().from(leads).where(eq(leads.id, log.leadId)).limit(1);
      if (!lead) continue;
      retried += 1;
      if ((await deliverBindingTelegram(b, lead, log.id, fetchImpl)).ok) ok += 1;
      continue;
    }
    const integ = integById.get(Number(log.integrationKey.slice(2)));
    if (!integ || (options.onlyAuto && !integ.autoRetry)) continue;
    retried += 1;
    let results: ChannelResult[] = [];
    if (log.leadId) {
      const [lead] = await db.select().from(leads).where(eq(leads.id, log.leadId)).limit(1);
      if (lead) results = await deliverSiteIntegration(integ, lead, log.id, fetchImpl, log.channel);
    } else if (log.payload) {
      let body: unknown = {};
      try {
        body = JSON.parse(log.payload);
      } catch {
        body = {};
      }
      results = await forwardInbound(integ, parseInboundLead(body), log.payload, log.id, fetchImpl, log.channel);
    }
    if (results.length && results.every(r => r.ok)) ok += 1;
  }
  return { retried, ok, failed: retried - ok };
}

let autoTimer: NodeJS.Timeout | null = null;
/** Automatic mode: every 10 minutes, failures of the last 24 h are retried (max 5 attempts). */
export function startIntegrationAutoRetry(): void {
  if (autoTimer || process.env.NODE_ENV === 'test') return;
  autoTimer = setInterval(() => {
    void retryFailed({ sinceDays: 1, maxAttempts: MAX_ATTEMPTS, onlyAuto: true })
      .then(r => r.retried && console.log(`[Integrations] avto qayta yuborish: ${r.ok}/${r.retried} muvaffaqiyatli`))
      .catch(err => console.warn('[Integrations] avto qayta yuborish xatosi:', err?.message || err));
  }, 10 * 60_000);
  autoTimer.unref?.();
}

// ------------------------------------------------------------------------------------------
// Listing for the admin page
// ------------------------------------------------------------------------------------------

export interface IntegrationLastError {
  at: string;
  channel: string;
  message: string;
  httpStatus: number | null;
  request: string;
  response: string;
}

export interface IntegrationItem {
  key: string;
  kind: 'binding' | 'custom';
  name: string;
  folder: string;
  source: IntegrationSource;
  destType: IntegrationDest;
  destLabel: string;
  networkId: number | null;
  networkName: string;
  networkSlug: string;
  is100k: boolean;
  productId: number | null;
  productTitle: string;
  isActive: boolean;
  autoRetry: boolean;
  telegram: TelegramSettings;
  fields: FieldRow[];
  streamId: string;
  webhookUrl: string;
  bodyFormat: string;
  aiEnabled: boolean;
  aiPrompt: string;
  inboundPath: string;
  stats: { today: number; week: number; failed7: number; lastLeadAt: string | null };
  lastError: IntegrationLastError | null;
  warnings: string[];
  updatedAt: string;
}

const DAY = 86_400_000;

export async function listIntegrations(): Promise<IntegrationItem[]> {
  const now = Date.now();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const weekAgo = new Date(now - 7 * DAY);
  const botConfigured = Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim());

  const [bindings, customs, networks, logs] = await Promise.all([
    db
      .select({ b: externalCpaProducts, title: products.title })
      .from(externalCpaProducts)
      .innerJoin(products, eq(externalCpaProducts.productId, products.id)),
    db.select().from(leadIntegrations).orderBy(desc(leadIntegrations.updatedAt)),
    db.select().from(cpaNetworks),
    db
      .select()
      .from(integrationLogs)
      .where(gte(integrationLogs.createdAt, weekAgo))
      .orderBy(desc(integrationLogs.id))
      .limit(5000),
  ]);
  const netById = new Map(networks.map(n => [n.id, n]));
  const productIds = bindings.map(r => r.b.productId);
  const customProductIds = customs.map(c => c.productId).filter((v): v is number => Boolean(v));
  const allProductIds = Array.from(new Set([...productIds, ...customProductIds]));

  // site orders per product (today / 7 days / last)
  const leadStats = allProductIds.length
    ? await db
        .select({
          productId: leads.productId,
          today: sql<number>`count(*) filter (where ${leads.createdAt} >= ${startOfDay})::int`,
          week: sql<number>`count(*) filter (where ${leads.createdAt} >= ${weekAgo})::int`,
          last: sql<string | null>`max(${leads.createdAt})`,
        })
        .from(leads)
        .where(inArray(leads.productId, allProductIds))
        .groupBy(leads.productId)
    : [];
  const allLeadStats = await db
    .select({
      today: sql<number>`count(*) filter (where ${leads.createdAt} >= ${startOfDay})::int`,
      week: sql<number>`count(*) filter (where ${leads.createdAt} >= ${weekAgo})::int`,
      last: sql<string | null>`max(${leads.createdAt})`,
    })
    .from(leads);
  const statByProduct = new Map(leadStats.map(s => [s.productId, s]));

  // failed CPA API deliveries per product (7 days) + the latest one
  const failedApi = productIds.length
    ? await db
        .select({
          productId: leads.productId,
          at: cpaDeliveries.updatedAt,
          error: cpaDeliveries.errorMessage,
          httpStatus: cpaDeliveries.httpStatus,
          request: cpaDeliveries.requestSummary,
          response: cpaDeliveries.responseBody,
        })
        .from(cpaDeliveries)
        .innerJoin(leads, eq(cpaDeliveries.leadId, leads.id))
        .where(and(eq(cpaDeliveries.status, 'failed'), gte(cpaDeliveries.updatedAt, weekAgo), inArray(leads.productId, productIds)))
        .orderBy(desc(cpaDeliveries.updatedAt))
        .limit(2000)
    : [];

  const logsByKey = new Map<string, typeof logs>();
  for (const l of logs) {
    const list = logsByKey.get(l.integrationKey) || [];
    list.push(l);
    logsByKey.set(l.integrationKey, list);
  }

  const lastErr = (candidates: IntegrationLastError[]): IntegrationLastError | null =>
    candidates.sort((a, b) => (a.at < b.at ? 1 : -1))[0] || null;
  const logErrors = (key: string): IntegrationLastError[] =>
    (logsByKey.get(key) || [])
      .filter(l => l.status === 'failed' || l.status === 'rejected')
      .map(l => ({ at: l.updatedAt.toISOString(), channel: l.channel, message: l.errorMessage, httpStatus: l.httpStatus, request: l.requestSummary, response: l.responseBody }));
  const failedLogCount = (key: string) => (logsByKey.get(key) || []).filter(l => l.status === 'failed').length;

  const items: IntegrationItem[] = [];

  for (const { b, title } of bindings) {
    const network = netById.get(b.networkId);
    const key = `b:${b.productId}`;
    const st = statByProduct.get(b.productId);
    const apiFails = failedApi.filter(f => f.productId === b.productId);
    const errors = [
      ...apiFails.slice(0, 1).map(f => ({ at: new Date(f.at).toISOString(), channel: 'api', message: f.error, httpStatus: f.httpStatus, request: f.request, response: f.response })),
      ...logErrors(key),
    ];
    const hk = Boolean(network && is100kNetwork(network));
    const streamId = b.externalFlowId || (hk ? b.offerId : '');
    const warnings: string[] = [];
    if (!b.isActive) warnings.push('Integratsiya to‘xtatilgan — lidlar yuborilmaydi.');
    if (network && !network.isEnabled) warnings.push(`"${network.name}" tarmog‘i o‘chirilgan.`);
    if (hk && !streamId) warnings.push('100k.uz uchun Oqim ID (stream_id) kiritilmagan.');
    if (hk && network && network.mode === 'api' && (!network.authUsername || !network.authToken)) warnings.push('100k.uz Basic Auth login/paroli kiritilmagan.');
    if (b.tgEnabled && !botConfigured) warnings.push('TELEGRAM_BOT_TOKEN serverda sozlanmagan.');
    if (b.deliveryChannel === 'targenix' && !b.targenixUrl) warnings.push('Targenix webhook URL kiritilmagan — lidlar yuborilmaydi.');
    const extras = templatesToFieldRows(safeJsonObject(b.extraPayload));
    const fields: FieldRow[] = hk
      ? [
          { key: 'stream_id', mode: 'manual', value: streamId },
          ...(extras.some(r => r.key === 'customer_phone') ? [] : [{ key: 'customer_phone', mode: 'form' as const, value: 'phone' }]),
          ...(extras.some(r => r.key === 'client_full_name') ? [] : [{ key: 'client_full_name', mode: 'form' as const, value: 'name' }]),
          ...extras,
        ]
      : [{ key: 'stream_id', mode: 'manual', value: b.externalFlowId || b.offerId }, ...extras];
    items.push({
      key,
      kind: 'binding',
      name: b.integrationName || `Sayt → ${network?.name || 'CPA'} (Oqim ${streamId || b.offerId || '—'}) ${title}`,
      folder: b.folder,
      source: 'site',
      destType: 'cpa_network',
      destLabel:
        b.deliveryChannel === 'yuboraman'
          ? `Yuboraman.uz${network ? ` → ${network.name}` : ''}`
          : b.deliveryChannel === 'targenix'
            ? `Targenix${network ? ` → ${network.name}` : ''}`
            : network
              ? network.name
              : '—',
      networkId: b.networkId,
      networkName: network?.name || '',
      networkSlug: network?.slug || '',
      is100k: hk,
      productId: b.productId,
      productTitle: title,
      isActive: b.isActive,
      autoRetry: b.autoRetry,
      telegram: bindingTelegram(b),
      fields,
      streamId,
      webhookUrl: '',
      bodyFormat: 'json',
      aiEnabled: false,
      aiPrompt: '',
      inboundPath: '',
      stats: { today: st?.today || 0, week: st?.week || 0, failed7: apiFails.length + failedLogCount(key), lastLeadAt: st?.last ? new Date(st.last).toISOString() : null },
      lastError: lastErr(errors),
      warnings,
      updatedAt: b.updatedAt.toISOString(),
    });
  }

  for (const c of customs) {
    const key = `i:${c.id}`;
    const network = c.networkId ? netById.get(c.networkId) : undefined;
    const rows = integrationRows(c);
    const keyLogs = logsByKey.get(key) || [];
    let stats: IntegrationItem['stats'];
    if (c.source === 'site') {
      const st = c.productId ? statByProduct.get(c.productId) : allLeadStats[0];
      stats = { today: st?.today || 0, week: st?.week || 0, failed7: failedLogCount(key), lastLeadAt: st?.last ? new Date(st.last).toISOString() : null };
    } else {
      const inbound = keyLogs.filter(l => l.channel === 'inbound' && l.status === 'received');
      stats = {
        today: inbound.filter(l => l.createdAt >= startOfDay).length,
        week: inbound.length,
        failed7: failedLogCount(key),
        lastLeadAt: inbound[0] ? inbound[0].createdAt.toISOString() : null,
      };
    }
    const hk = Boolean(network && is100kNetwork(network));
    const warnings: string[] = [];
    if (!c.isActive) warnings.push('Integratsiya to‘xtatilgan.');
    if (c.destType === 'cpa_network' && !network) warnings.push('CPA tarmoq tanlanmagan.');
    if (network && !network.isEnabled) warnings.push(`"${network.name}" tarmog‘i o‘chirilgan.`);
    if (hk && !streamIdOf(rows)) warnings.push('100k.uz uchun stream_id kiritilmagan.');
    if ((c.destType === 'telegram' || c.tgEnabled) && !botConfigured) warnings.push('TELEGRAM_BOT_TOKEN serverda sozlanmagan.');
    if (c.destType === 'webhook' && !c.webhookUrl) warnings.push('Webhook URL kiritilmagan.');
    if (c.source !== 'site' && !stats.lastLeadAt) warnings.push('Hali birorta lid kelmadi — kiruvchi URL manbada sozlanganini tekshiring.');
    let destLabel = c.destType === 'telegram' ? 'Telegram' : network?.name || '—';
    if (c.destType === 'webhook') {
      try {
        destLabel = new URL(c.webhookUrl).hostname;
      } catch {
        destLabel = 'Webhook';
      }
    }
    items.push({
      key,
      kind: 'custom',
      name: c.name,
      folder: c.folder,
      source: (INTEGRATION_SOURCES as readonly string[]).includes(c.source) ? (c.source as IntegrationSource) : 'site',
      destType: (INTEGRATION_DESTS as readonly string[]).includes(c.destType) ? (c.destType as IntegrationDest) : 'telegram',
      destLabel,
      networkId: c.networkId,
      networkName: network?.name || '',
      networkSlug: network?.slug || '',
      is100k: hk,
      productId: c.productId,
      productTitle: '',
      isActive: c.isActive,
      autoRetry: c.autoRetry,
      telegram: integrationTelegram(c),
      fields: rows,
      streamId: streamIdOf(rows),
      webhookUrl: c.webhookUrl,
      bodyFormat: c.bodyFormat,
      aiEnabled: c.aiEnabled,
      aiPrompt: c.aiPrompt,
      inboundPath: c.source === 'site' ? '' : `/api/integrations/in/${c.inboundToken}`,
      stats,
      lastError: lastErr(logErrors(key)),
      warnings,
      updatedAt: c.updatedAt.toISOString(),
    });
  }
  return items;
}

/** "Oxirgi 7 kunda N ta lid manziliga yetmadi" banner. */
export function summarizeProblems(items: IntegrationItem[]) {
  const withErrors = items.filter(i => i.stats.failed7 > 0);
  return { failedLeads: withErrors.reduce((a, i) => a + i.stats.failed7, 0), integrations: withErrors.length };
}

/** Recent log of one integration (CPA API deliveries + Telegram / webhook / inbound). */
export async function integrationLog(key: string, limit = 50) {
  const rows = await db
    .select()
    .from(integrationLogs)
    .where(eq(integrationLogs.integrationKey, key))
    .orderBy(desc(integrationLogs.id))
    .limit(limit);
  let api: any[] = [];
  if (key.startsWith('b:')) {
    const productId = Number(key.slice(2));
    api = await db
      .select({
        id: cpaDeliveries.id,
        status: cpaDeliveries.status,
        httpStatus: cpaDeliveries.httpStatus,
        errorMessage: cpaDeliveries.errorMessage,
        requestSummary: cpaDeliveries.requestSummary,
        responseBody: cpaDeliveries.responseBody,
        attempts: cpaDeliveries.attempts,
        updatedAt: cpaDeliveries.updatedAt,
        externalOrderId: cpaDeliveries.externalOrderId,
        customerName: leads.customerName,
        phoneNumber: leads.phoneNumber,
      })
      .from(cpaDeliveries)
      .innerJoin(leads, eq(cpaDeliveries.leadId, leads.id))
      .where(eq(leads.productId, productId))
      .orderBy(desc(cpaDeliveries.updatedAt))
      .limit(limit);
  }
  return {
    logs: rows.map(r => ({ ...r, payload: r.direction === 'in' ? r.payload : '' })),
    api,
  };
}

/** Removes logs older than 60 days (called from the admin list, cheap). */
export async function pruneIntegrationLogs(): Promise<void> {
  await db.delete(integrationLogs).where(lt(integrationLogs.createdAt, new Date(Date.now() - 60 * DAY))).catch(() => undefined);
}


