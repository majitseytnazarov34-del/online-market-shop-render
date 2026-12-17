/**
 * Catalog products (/shop/product/:slug): delivery price / time, customer support contacts, stock state
 * and "Sizga ham yoqishi mumkin" recommendations. Shared by the server (order totals, validation) and
 * the buyer page, so the numbers on the page always match what is saved with the order.
 *
 * Every value has a site-wide default (Admin → Sozlamalar) and an optional per-product override.
 */

export const DEFAULT_CATALOG_DELIVERY_TIME = 'Odatda 1–3 kun';
export const MAX_CATALOG_DELIVERY_FEE = 1_000_000;
export const MAX_CATALOG_TEXT = 80;

/** Delivery fee: '' / null / undefined → null (= use the default); invalid → undefined. */
export function parseOptionalDeliveryFee(raw: unknown): number | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  const num = typeof raw === 'string' ? Number(raw.replace(/\s+/g, '')) : Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > MAX_CATALOG_DELIVERY_FEE) return undefined;
  return Math.round(num);
}

/** Short free text (delivery time, working hours, category): trimmed, one line; '' → null. */
export function cleanOptionalText(raw: unknown, max = MAX_CATALOG_TEXT): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.replace(/[\r\n\0]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return value || null;
}

/** Accepts "@username", "username", "t.me/username" or a https://t.me/... link. '' → ''; invalid → null. */
export function normalizeTelegramLink(raw: unknown): string | null {
  if (typeof raw !== 'string') return raw === undefined || raw === null ? '' : null;
  const value = raw.trim();
  if (!value) return '';
  const handle = value.replace(/^@/, '');
  if (/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(handle)) return `https://t.me/${handle}`;
  const withScheme = /^(t\.me|telegram\.me)\//i.test(value) ? `https://${value}` : value;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' || !/^(t\.me|telegram\.me)$/i.test(parsed.hostname)) return null;
    return parsed.toString().slice(0, 300);
  } catch {
    return null;
  }
}

/** Display label of a t.me link: "@username" (or the link itself). */
export function telegramLabel(url: string): string {
  const m = /^https:\/\/(?:t|telegram)\.me\/([A-Za-z][A-Za-z0-9_]{3,31})\/?$/i.exec(url || '');
  return m ? `@${m[1]}` : url;
}

/** Call-center phone: digits, spaces, +, -, ( ) only, 7–15 digits. '' → ''; invalid → null. */
export function normalizeSupportPhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return raw === undefined || raw === null ? '' : null;
  const value = raw.replace(/\s+/g, ' ').trim();
  if (!value) return '';
  if (!/^\+?[\d\s()-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return value.slice(0, 30);
}

/** tel: link of a normalized phone ("+998 90 123 45 67" → "tel:+998901234567"). */
export function phoneHref(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return `tel:${(phone || '').trim().startsWith('+') ? '+' : ''}${digits}`;
}

export interface CatalogDefaults {
  catalogDeliveryFee?: number | null;
  catalogDeliveryTime?: string | null;
  supportTelegram?: string | null;
  supportPhone?: string | null;
  supportHours?: string | null;
}

export interface CatalogProductOverrides {
  deliveryFeeOverride?: number | null;
  deliveryTime?: string | null;
  supportTelegram?: string | null;
  supportPhone?: string | null;
  supportHours?: string | null;
}

/** Product override → site setting → built-in default (fee 0 = "Bepul"). */
export function resolveCatalogDelivery(
  product: CatalogProductOverrides | null | undefined,
  defaults: CatalogDefaults | null | undefined
): { fee: number; time: string } {
  const own = product?.deliveryFeeOverride;
  const fee =
    typeof own === 'number' && Number.isFinite(own) && own >= 0
      ? Math.round(own)
      : Math.max(0, Math.round(Number(defaults?.catalogDeliveryFee) || 0));
  const time =
    (product?.deliveryTime || '').trim() ||
    (typeof defaults?.catalogDeliveryTime === 'string' ? defaults.catalogDeliveryTime.trim() : '') ||
    DEFAULT_CATALOG_DELIVERY_TIME;
  return { fee, time };
}

export interface CatalogSupport {
  telegramUrl: string;
  telegramLabel: string;
  phone: string;
  phoneHref: string;
  hours: string;
  /** at least one contact / hours value is set */
  hasAny: boolean;
}

/** Each field separately: the product's own value wins, empty = site setting, empty there = hidden. */
export function resolveCatalogSupport(
  product: CatalogProductOverrides | null | undefined,
  defaults: CatalogDefaults | null | undefined
): CatalogSupport {
  const pick = (own: unknown, def: unknown) =>
    (typeof own === 'string' && own.trim()) || (typeof def === 'string' && def.trim()) || '';
  const tgRaw = pick(product?.supportTelegram, defaults?.supportTelegram);
  const tg = normalizeTelegramLink(tgRaw) || '';
  const phoneRaw = pick(product?.supportPhone, defaults?.supportPhone);
  const phone = normalizeSupportPhone(phoneRaw) || '';
  const hours = pick(product?.supportHours, defaults?.supportHours);
  return {
    telegramUrl: tg,
    telegramLabel: tg ? telegramLabel(tg) : '',
    phone,
    phoneHref: phone ? phoneHref(phone) : '',
    hours,
    hasAny: Boolean(tg || phone || hours),
  };
}

/** Catalog product availability ("Sotuvda bor" / "Mahsulot tugagan"); missing = in stock. */
export function isCatalogInStock(product: { inStock?: boolean | null } | null | undefined): boolean {
  return product?.inStock !== false;
}

export interface RecommendationCandidate {
  id: number;
  category?: string | null;
  inStock?: boolean | null;
  discountPercent?: number | null;
  /** popularity score (orders + TOP flag); higher = more popular */
  popularity?: number | null;
  /** creation time (ms or ISO); newer first among equals */
  createdAt?: string | number | Date | null;
}

const normCategory = (c: unknown) => (typeof c === 'string' ? c.trim().toLowerCase() : '');
const timeOf = (d: RecommendationCandidate['createdAt']) => {
  const t = d instanceof Date ? d.getTime() : typeof d === 'number' ? d : d ? new Date(d).getTime() : 0;
  return Number.isFinite(t) ? t : 0;
};

/**
 * "Sizga ham yoqishi mumkin": never the current product; first the same category and in stock
 * (discounted first, then newest), then — up to `limit` — popular / discounted products of other
 * categories (in stock first).
 */
export function pickCatalogRecommendations<T extends RecommendationCandidate>(
  current: { id: number; category?: string | null },
  items: T[],
  limit = 8
): T[] {
  const cat = normCategory(current.category);
  const others = items.filter(p => p.id !== current.id);
  const hasDiscount = (p: T) => (Number(p.discountPercent) || 0) > 0;
  const same = cat
    ? others
        .filter(p => normCategory(p.category) === cat && isCatalogInStock(p))
        .sort(
          (a, b) =>
            Number(hasDiscount(b)) - Number(hasDiscount(a)) ||
            (Number(b.discountPercent) || 0) - (Number(a.discountPercent) || 0) ||
            timeOf(b.createdAt) - timeOf(a.createdAt) ||
            b.id - a.id
        )
    : [];
  const picked = same.slice(0, limit);
  if (picked.length >= limit) return picked;
  const taken = new Set(picked.map(p => p.id));
  const fill = others
    .filter(p => !taken.has(p.id) && !(cat && normCategory(p.category) === cat && isCatalogInStock(p)))
    .sort(
      (a, b) =>
        Number(isCatalogInStock(b)) - Number(isCatalogInStock(a)) ||
        (Number(b.popularity) || 0) - (Number(a.popularity) || 0) ||
        Number(hasDiscount(b)) - Number(hasDiscount(a)) ||
        (Number(b.discountPercent) || 0) - (Number(a.discountPercent) || 0) ||
        timeOf(b.createdAt) - timeOf(a.createdAt) ||
        b.id - a.id
    );
  return [...picked, ...fill.slice(0, limit - picked.length)];
}
