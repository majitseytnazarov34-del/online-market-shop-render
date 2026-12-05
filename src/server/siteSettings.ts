/**
 * Global site settings stored in the `site_settings` key/value table.
 * Values are cached in memory for a short time; updates invalidate the cache.
 */
import { db } from '../db/index.ts';
import { siteSettings } from '../db/schema.ts';
import { invalidateLandingCache } from './landingCache.ts';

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
}

export const DEFAULT_BRAND_NAME = 'Online Market Shop';

const DEFAULTS: PublicSiteSettings = {
  orderFormRegionEnabled: true,
  brandName: DEFAULT_BRAND_NAME,
  logoUrl: '',
  siteTitle: '',
  siteDescription: '',
};

const KEYS = {
  orderFormRegionEnabled: 'order_form_region_enabled',
  brandName: 'brand_name',
  logoUrl: 'brand_logo_url',
  siteTitle: 'brand_site_title',
  siteDescription: 'brand_site_description',
} as const;

const LIMITS = { brandName: 60, logoUrl: 1000, siteTitle: 120, siteDescription: 300 } as const;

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

  if (writes.length === 0) return { error: 'Saqlash uchun hech qanday qiymat yuborilmadi.' };

  for (const [key, value] of writes) {
    await upsert(key, value);
  }
  cache = null;
  // Region field visibility is baked into cached landing payloads
  invalidateLandingCache('site settings updated');
  return { settings: await getSiteSettings() };
}
