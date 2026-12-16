/**
 * Single delivery channel of a CPA product's orders (shared by server and admin UI).
 *  - 'site'      — the site's own CPA call (stream_id / network settings), default for existing products
 *  - 'yuboraman' — only the Yuboraman.uz webhook
 *  - 'targenix'  — only the Targenix ingest webhook
 * Exactly one channel is used for an order: never two at the same time.
 */
export const DELIVERY_CHANNELS = ['site', 'yuboraman', 'targenix'] as const;
export type DeliveryChannel = (typeof DELIVERY_CHANNELS)[number];

export function isDeliveryChannel(raw: unknown): raw is DeliveryChannel {
  return typeof raw === 'string' && (DELIVERY_CHANNELS as readonly string[]).includes(raw);
}

/** Product channel: anything unknown / empty → 'site' (the behaviour before channels existed). */
export function normalizeDeliveryChannel(raw: unknown): DeliveryChannel {
  return isDeliveryChannel(raw) ? raw : 'site';
}

/** Stream override: null / '' / 'default' / unknown → null (use the product's channel). */
export function normalizeStreamChannelOverride(raw: unknown): DeliveryChannel | null {
  return isDeliveryChannel(raw) ? raw : null;
}

/** The stream's channel wins when set, otherwise the product's. */
export function resolveDeliveryChannel(productChannel: unknown, streamOverride: unknown): DeliveryChannel {
  return normalizeStreamChannelOverride(streamOverride) ?? normalizeDeliveryChannel(productChannel);
}

/** Optional per-stream stream_id: trimmed, safe characters only; '' → null. */
export function normalizeStreamIdOverride(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const v = String(raw).trim();
  if (!v) return null;
  return /^[A-Za-z0-9_.:-]{1,120}$/.test(v) ? v : undefined;
}

/** Optional stream cover image: an uploaded file (/uploads/...) or an http(s) URL; '' → null. */
export function normalizeCoverImage(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const v = String(raw).trim();
  if (!v) return null;
  if (v.length > 2000) return undefined;
  if (/^\/uploads\/[A-Za-z0-9._\/-]+$/.test(v) && !v.includes('..')) return v;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:' ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Webhook URL for Yuboraman / Targenix: https only ('' allowed = not set). */
export function isValidWebhookUrl(raw: string): boolean {
  if (!raw) return true;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && Boolean(u.hostname);
  } catch {
    return false;
  }
}
