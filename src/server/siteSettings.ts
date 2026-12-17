/**
 * Global site settings stored in the `site_settings` key/value table.
 * Values are cached in memory for a short time; updates invalidate the cache.
 */
import { db } from '../db/index.ts';
import { siteSettings } from '../db/schema.ts';
import { invalidateLandingCache } from './landingCache.ts';
import {
  DEFAULT_CATALOG_DELIVERY_TIME,
  normalizeSupportPhone,
  normalizeTelegramLink,
} from '../lib/catalogDelivery.ts';
import {
  DEFAULT_HOME_HERO_CTA,
  DEFAULT_HOME_HERO_SUBTITLE,
  DEFAULT_HOME_HERO_TITLE,
  DEFAULT_HOME_LAYOUT,
  HOME_LAYOUTS,
  HOME_TEXT_LIMITS,
  normalizeHomeLayout,
  parseHeroProductId,
  type HomeLayout,
} from '../lib/homeLayout.ts';

export interface PublicSiteSettings {
  /** Show "Viloyat / Hudud" select on order forms (default: true) */
  orderFormRegionEnabled: boolean;
  /** Site / brand name shown in headers, footers and browser tab */
  brandName: string;
  /** Logo image URL (https:// or /uploads/...). Empty = default icon */
  logoUrl: string;
  /** Browser tab / SEO title of the catalog home page */
  siteTitle: string;
  /** SEO meta description of the catalog home page */
  siteDescription: string;
  /** Catalog product page: delivery fee in so'm added to "Yetkazib berish bilan jami" (0 = free) */
  catalogDeliveryFee: number;
  /** Catalog product page: support Telegram (https://t.me/... link; empty = hidden) */
  supportTelegram: string;
  /** Catalog product page: support working hours text, e.g. "09:00 – 21:00" */
  supportHours: string;
  /** Catalog product page: default delivery time text, e.g. "Odatda 1–3 kun" */
  catalogDeliveryTime: string;
  /** Catalog product page: call-center phone (shown as a tel: link; empty = hidden) */
  supportPhone: string;
  /** Catalog home page layout: split banner / compact slider / minimal (no banner) */
  homeLayout: HomeLayout;
  /** Split banner showcase product (null = automatic: discounted or newest) */
  homeHeroProductId: number | null;
  /** Home banner title / short line / button text */
  homeHeroTitle: string;
  homeHeroSubtitle: string;
  homeHeroCta: string;
}

export const DEFAULT_BRAND_NAME = 'Online Market Shop';

const DEFAULTS: PublicSiteSettings = {
  orderFormRegionEnabled: true,
  brandName: DEFAULT_BRAND_NAME,
  logoUrl: '',
  siteTitle: '',
  siteDescription: '',
  catalogDeliveryFee: 0,
  supportTelegram: '',
  supportHours: '09:00 – 21:00',
  catalogDeliveryTime: DEFAULT_CATALOG_DELIVERY_TIME,
  supportPhone: '',
  homeLayout: DEFAULT_HOME_LAYOUT,
  homeHeroProductId: null,
  homeHeroTitle: DEFAULT_HOME_HERO_TITLE,
  homeHeroSubtitle: DEFAULT_HOME_HERO_SUBTITLE,
  homeHeroCta: DEFAULT_HOME_HERO_CTA,
};

const KEYS = {
  orderFormRegionEnabled: 'order_form_region_enabled',
  brandName: 'brand_name',
  logoUrl: 'brand_logo_url',
  siteTitle: 'brand_site_title',
  siteDescription: 'brand_site_description',
  catalogDeliveryFee: 'catalog_delivery_fee',
  supportTelegram: 'support_telegram',
  supportHours: 'support_hours',
  catalogDeliveryTime: 'catalog_delivery_time',
  supportPhone: 'support_phone',
  homeLayout: 'home_layout',
  homeHeroProductId: 'home_hero_product_id',
  homeHeroTitle: 'home_hero_title',
  homeHeroSubtitle: 'home_hero_subtitle',
  homeHeroCta: 'home_hero_cta',
} as const;

const LIMITS = { brandName: 60, logoUrl: 1000, siteTitle: 120, siteDescription: 300, supportHours: 60, catalogDeliveryTime: 80 } as const;
export const MAX_DELIVERY_FEE = 1_000_000;

/** Accepts "@username", "username", "t.me/username" or a https://t.me/... link. Empty clears it. */
export function normalizeSupportTelegram(raw: unknown): string | null {
  return normalizeTelegramLink(raw);
}

function parseDeliveryFee(raw: unknown): number | null {
  const num = typeof raw === 'string' ? Number(raw.replace(/\s+/g, '')) : Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > MAX_DELIVERY_FEE) return null;
  return Math.round(num);
}

const CACHE_TTL_MS = 30_000;
let cache: { value: PublicSiteSettings; at: number } | null = null;

function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\0]+/g, ' ').trim().slice(0, max);
}

/** Accepts https/http URLs and relative /uploads/ paths only (empty clears the logo). */
export function sanitizeLogoUrl(raw: unknown): string | null {
  const value = cleanText(raw, LIMITS.logoUrl);
  if (!value) return '';
  if (value.startsWith('/uploads/')) return value;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export async function getSiteSettings(): Promise<PublicSiteSettings> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;
  try {
    const rows = await db.select().from(siteSettings);
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const value: PublicSiteSettings = {
      orderFormRegionEnabled: map.has(KEYS.orderFormRegionEnabled)
        ? map.get(KEYS.orderFormRegionEnabled) !== 'false'
        : DEFAULTS.orderFormRegionEnabled,
      brandName: (map.get(KEYS.brandName) || '').trim() || DEFAULTS.brandName,
      logoUrl: (map.get(KEYS.logoUrl) || '').trim(),
      siteTitle: (map.get(KEYS.siteTitle) || '').trim(),
      siteDescription: (map.get(KEYS.siteDescription) || '').trim(),
      catalogDeliveryFee: parseDeliveryFee(map.get(KEYS.catalogDeliveryFee) ?? '') ?? DEFAULTS.catalogDeliveryFee,
      supportTelegram: (map.get(KEYS.supportTelegram) || '').trim(),
      supportHours: map.has(KEYS.supportHours) ? (map.get(KEYS.supportHours) || '').trim() : DEFAULTS.supportHours,
      catalogDeliveryTime: map.has(KEYS.catalogDeliveryTime)
        ? (map.get(KEYS.catalogDeliveryTime) || '').trim()
        : DEFAULTS.catalogDeliveryTime,
      supportPhone: (map.get(KEYS.supportPhone) || '').trim(),
      homeLayout: normalizeHomeLayout(map.get(KEYS.homeLayout)),
      homeHeroProductId: parseHeroProductId(map.get(KEYS.homeHeroProductId)) ?? null,
      homeHeroTitle: (map.get(KEYS.homeHeroTitle) || '').trim() || DEFAULTS.homeHeroTitle,
      homeHeroSubtitle: map.has(KEYS.homeHeroSubtitle) ? (map.get(KEYS.homeHeroSubtitle) || '').trim() : DEFAULTS.homeHeroSubtitle,
      homeHeroCta: (map.get(KEYS.homeHeroCta) || '').trim() || DEFAULTS.homeHeroCta,
    };
    cache = { value, at: Date.now() };
    return value;
  } catch (err) {
    // Table missing / DB hiccup: never break product pages or order submission
    console.error('[Site Settings] read failed, using defaults:', (err as Error)?.message);
    return { ...DEFAULTS };
  }
}

async function upsert(key: string, value: string): Promise<void> {
  await db
    .insert(siteSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt: new Date() } });
}

export type SiteSettingsPatch = Partial<Record<keyof PublicSiteSettings, unknown>>;

/**
 * Validates and saves a partial update. Returns an error message for invalid input.
 */
export async function updateSiteSettings(
  patch: SiteSettingsPatch
): Promise<{ settings: PublicSiteSettings } | { error: string }> {
  const writes: Array<[string, string]> = [];

  if (patch.orderFormRegionEnabled !== undefined) {
    if (typeof patch.orderFormRegionEnabled !== 'boolean') return { error: 'Noto‘g‘ri qiymat yuborildi.' };
    writes.push([KEYS.orderFormRegionEnabled, patch.orderFormRegionEnabled ? 'true' : 'false']);
  }
  if (patch.brandName !== undefined) {
    const name = cleanText(patch.brandName, LIMITS.brandName);
    if (name.length < 2) return { error: 'Sayt nomi kamida 2 ta belgidan iborat bo‘lishi kerak.' };
    writes.push([KEYS.brandName, name]);
  }
  if (patch.logoUrl !== undefined) {
    const logo = sanitizeLogoUrl(patch.logoUrl);
    if (logo === null) return { error: 'Logotip manzili https:// yoki /uploads/ bilan boshlanishi kerak.' };
    writes.push([KEYS.logoUrl, logo]);
  }
  if (patch.siteTitle !== undefined) {
    writes.push([KEYS.siteTitle, cleanText(patch.siteTitle, LIMITS.siteTitle)]);
  }
  if (patch.siteDescription !== undefined) {
    writes.push([KEYS.siteDescription, cleanText(patch.siteDescription, LIMITS.siteDescription)]);
  }

  if (patch.catalogDeliveryFee !== undefined) {
    const fee = parseDeliveryFee(patch.catalogDeliveryFee);
    if (fee === null) return { error: 'Yetkazib berish narxi 0 dan 1 000 000 so‘mgacha bo‘lishi kerak.' };
    writes.push([KEYS.catalogDeliveryFee, String(fee)]);
  }
  if (patch.supportTelegram !== undefined) {
    const tg = normalizeSupportTelegram(patch.supportTelegram);
    if (tg === null) return { error: 'Telegram: @username yoki https://t.me/... ko‘rinishida kiriting.' };
    writes.push([KEYS.supportTelegram, tg]);
  }
  if (patch.supportHours !== undefined) {
    writes.push([KEYS.supportHours, cleanText(patch.supportHours, LIMITS.supportHours)]);
  }
  if (patch.catalogDeliveryTime !== undefined) {
    writes.push([KEYS.catalogDeliveryTime, cleanText(patch.catalogDeliveryTime, LIMITS.catalogDeliveryTime)]);
  }
  if (patch.supportPhone !== undefined) {
    const phone = normalizeSupportPhone(patch.supportPhone);
    if (phone === null) return { error: 'Telefon raqami noto‘g‘ri. Masalan: +998 90 123 45 67' };
    writes.push([KEYS.supportPhone, phone]);
  }
  if (patch.homeLayout !== undefined) {
    if (typeof patch.homeLayout !== 'string' || !(HOME_LAYOUTS as readonly string[]).includes(patch.homeLayout)) {
      return { error: 'Bosh sahifa ko‘rinish rejimi noto‘g‘ri.' };
    }
    writes.push([KEYS.homeLayout, patch.homeLayout]);
  }
  if (patch.homeHeroProductId !== undefined) {
    const id = parseHeroProductId(patch.homeHeroProductId);
    if (id === undefined) return { error: 'Banner mahsuloti noto‘g‘ri tanlangan.' };
    writes.push([KEYS.homeHeroProductId, id === null ? '' : String(id)]);
  }
  if (patch.homeHeroTitle !== undefined) {
    writes.push([KEYS.homeHeroTitle, cleanText(patch.homeHeroTitle, HOME_TEXT_LIMITS.title)]);
  }
  if (patch.homeHeroSubtitle !== undefined) {
    writes.push([KEYS.homeHeroSubtitle, cleanText(patch.homeHeroSubtitle, HOME_TEXT_LIMITS.subtitle)]);
  }
  if (patch.homeHeroCta !== undefined) {
    writes.push([KEYS.homeHeroCta, cleanText(patch.homeHeroCta, HOME_TEXT_LIMITS.cta)]);
  }

  if (writes.length === 0) return { error: 'Saqlash uchun hech qanday qiymat yuborilmadi.' };

  for (const [key, value] of writes) {
    await upsert(key, value);
  }
  cache = null;
  // Region field visibility is baked into cached landing payloads
  invalidateLandingCache('site settings updated');
  return { settings: await getSiteSettings() };
}
