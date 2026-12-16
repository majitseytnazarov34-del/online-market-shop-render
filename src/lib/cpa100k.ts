/**
 * 100k.uz "Target uchun API — Lead Source API" (only the 100k.uz network uses this; every other
 * CPA network keeps the universal field-mapping integration). Shared by the server and the admin UI.
 */

/** Main endpoint: customer_phone + stream_id (+ optional client_full_name) → data.order_id */
export const HUNDREDK_TARGET_ENDPOINT = 'https://api.100k.uz/api/shop/v1/orders/target';
/** Alternative endpoint: customer_name + customer_phone + stream_id → data.id / order_id */
export const HUNDREDK_LEADS_ENDPOINT = 'https://api.100k.uz/api/advertisers/leads';

export const HUNDREDK_WEBHOOK_STATUSES = ['accepted', 'cancelled', 'archived', 'delivered'] as const;
export type HundredkWebhookStatus = (typeof HUNDREDK_WEBHOOK_STATUSES)[number];

/** Header 100k.uz sends with every status callback when a webhook secret is set. */
export const HUNDREDK_WEBHOOK_SECRET_HEADER = 'X-Webhook-Secret';

function hostOf(raw: string): string {
  try {
    return new URL(String(raw || '').trim()).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * A network is "100k.uz" when its code is 100k (also "100k-uz", "100k-2", ...) or its API URL points
 * to 100k.uz. Nothing else (Alijahon.uz, Sotuvchi.com, ...) ever matches.
 */
export function is100kNetwork(n: { slug?: string | null; apiUrl?: string | null } | null | undefined): boolean {
  if (!n) return false;
  const slug = String(n.slug || '').trim().toLowerCase();
  if (slug === '100k' || slug.startsWith('100k-')) return true;
  const host = hostOf(n.apiUrl || '');
  return host === '100k.uz' || host.endsWith('.100k.uz');
}

/** Which body the endpoint expects: the advertisers/leads path wants customer_name. */
export function hundredkEndpointKind(apiUrl: string): 'target' | 'leads' {
  try {
    const path = new URL(String(apiUrl || '').trim()).pathname.toLowerCase();
    return /\/advertisers\/leads\/?$/.test(path) ? 'leads' : 'target';
  } catch {
    return 'target';
  }
}

export function build100kWebhookUrl(baseUrl: string | null, slug: string): string {
  const base = (baseUrl || '').replace(/\/+$/, '');
  return `${base}/api/cpa/webhook/${encodeURIComponent(slug)}`;
}
