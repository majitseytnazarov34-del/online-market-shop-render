/**
 * Global site settings stored in the `site_settings` key/value table.
 * Values are cached in memory for a short time; updates invalidate the cache.
 */
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { siteSettings } from '../db/schema.ts';

export interface PublicSiteSettings {
  /** Show "Viloyat / Hudud" select on order forms (default: true) */
  orderFormRegionEnabled: boolean;
}

const KEY_REGION_ENABLED = 'order_form_region_enabled';
const CACHE_TTL_MS = 30_000;

let cache: { value: PublicSiteSettings; at: number } | null = null;

const DEFAULTS: PublicSiteSettings = { orderFormRegionEnabled: true };

export async function getSiteSettings(): Promise<PublicSiteSettings> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;
  try {
    const rows = await db.select().from(siteSettings);
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const value: PublicSiteSettings = {
      orderFormRegionEnabled: map.has(KEY_REGION_ENABLED)
        ? map.get(KEY_REGION_ENABLED) !== 'false'
        : DEFAULTS.orderFormRegionEnabled,
    };
    cache = { value, at: Date.now() };
    return value;
  } catch (err) {
    // Table missing / DB hiccup: never break product pages or order submission
    console.error('[Site Settings] read failed, using defaults:', (err as Error)?.message);
    return { ...DEFAULTS };
  }
}

export async function updateSiteSettings(patch: Partial<PublicSiteSettings>): Promise<PublicSiteSettings> {
  if (typeof patch.orderFormRegionEnabled === 'boolean') {
    const value = patch.orderFormRegionEnabled ? 'true' : 'false';
    await db
      .insert(siteSettings)
      .values({ key: KEY_REGION_ENABLED, value, updatedAt: new Date() })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt: new Date() } });
  }
  cache = null;
  return getSiteSettings();
}
