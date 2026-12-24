/**
 * Yuboraman.uz integration: every saved order (lead) is also POSTed as JSON to the site webhook.
 * Fire-and-forget: a slow, failing or unreachable webhook never blocks or breaks order saving,
 * the Telegram notice, Meta CAPI, CPA dispatch or the buyer's response.
 */
import { isCpaOutboundDisabled, logDryRunSkip } from './cpaOutbound.ts';

export const YUBORAMAN_WEBHOOK_URL =
  'https://yuboraman.uz/api/v1/sites/webhook/cef3b8c3-4589-4b9b-a69e-0305e23ba062-1797270450/';
/** Meta Pixel selected for this site in Yuboraman ("Online market"). */
export const YUBORAMAN_PIXEL_ID = '1807303709833982';
const TIMEOUT_MS = 8000;

export interface YuboramanLeadInput {
  leadUuid: string;
  leadId?: number | null;
  eventId?: string | null;
  customerName: string;
  phoneNumber: string;
  region?: string | null;
  productId: number;
  productTitle: string;
  productSlug: string;
  productUrl?: string | null;
  landingPage?: string | null;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  deliveryFee?: number | null;
  currency?: string | null;
  selectedSize?: string | null;
  selectedVariant?: string | null;
  sourceType?: string | null;
  leadSource?: string | null;
  streamCode?: string | null;
  streamName?: string | null;
  affiliateCode?: string | null;
  subId1?: string | null;
  subId2?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  utmTerm?: string | null;
  fbclid?: string | null;
  fbc?: string | null;
  fbp?: string | null;
  clientIp?: string | null;
  userAgent?: string | null;
  referrer?: string | null;
  createdAt?: Date;
}

const s = (v: unknown): string => (v === undefined || v === null ? '' : String(v));

/** JSON body sent to the webhook: flat, common field names first (name / phone), extras after. */
export function buildYuboramanPayload(lead: YuboramanLeadInput): Record<string, unknown> {
  return {
    name: s(lead.customerName),
    phone: s(lead.phoneNumber),
    region: s(lead.region),
    order_id: s(lead.leadUuid),
    lead_id: lead.leadId ?? null,
    event_id: s(lead.eventId),
    pixel_id: YUBORAMAN_PIXEL_ID,
    product_id: lead.productId,
    product_name: s(lead.productTitle),
    product_slug: s(lead.productSlug),
    product_url: s(lead.productUrl),
    page_url: s(lead.landingPage || lead.productUrl),
    quantity: lead.quantity,
    price: lead.unitPrice,
    total: lead.totalAmount,
    delivery_fee: lead.deliveryFee ?? 0,
    currency: s(lead.currency) || "so'm",
    size: s(lead.selectedSize),
    variant: s(lead.selectedVariant),
    source_type: s(lead.sourceType),
    lead_source: s(lead.leadSource),
    stream: s(lead.streamCode),
    stream_name: s(lead.streamName),
    affiliate_code: s(lead.affiliateCode),
    sub_id1: s(lead.subId1),
    sub_id2: s(lead.subId2),
    utm_source: s(lead.utmSource),
    utm_medium: s(lead.utmMedium),
    utm_campaign: s(lead.utmCampaign),
    utm_content: s(lead.utmContent),
    utm_term: s(lead.utmTerm),
    fbclid: s(lead.fbclid),
    fbc: s(lead.fbc),
    fbp: s(lead.fbp),
    ip: s(lead.clientIp),
    user_agent: s(lead.userAgent),
    referrer: s(lead.referrer),
    created_at: (lead.createdAt || new Date()).toISOString(),
  };
}

export interface YuboramanSendResult {
  ok: boolean;
  status: number | null;
  error?: string;
}

/** POSTs the lead to the webhook. Never throws; logs the outcome (no customer data in the log). */
export async function sendLeadToYuboraman(
  lead: YuboramanLeadInput,
  fetchImpl: typeof fetch = fetch,
  url: string = YUBORAMAN_WEBHOOK_URL
): Promise<YuboramanSendResult> {
  if (isCpaOutboundDisabled()) {
    return { ok: false, status: null, error: logDryRunSkip(`yuboraman lead=${lead.leadUuid}`) };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(buildYuboramanPayload(lead)),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.warn(`[Yuboraman] lead ${lead.leadUuid}: HTTP ${res.status} ${text.slice(0, 200)}`);
      return { ok: false, status: res.status, error: `HTTP ${res.status}` };
    }
    console.log(`[Yuboraman] lead ${lead.leadUuid} yuborildi (HTTP ${res.status})`);
    return { ok: true, status: res.status };
  } catch (err) {
    const message = controller.signal.aborted ? `timeout ${TIMEOUT_MS}ms` : err instanceof Error ? err.message : String(err);
    console.warn(`[Yuboraman] lead ${lead.leadUuid}: yuborilmadi (${message})`);
    return { ok: false, status: null, error: message };
  } finally {
    clearTimeout(timer);
  }
}
