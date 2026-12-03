import { kaaSourceKey, translateUzToKaa } from './kaaTranslator.ts';
/**
 * Landing language of a SITE OWNER stream ("Sayt egasi oqimlari").
 * Karakalpak ('kaa') is used ONLY on owner-stream target landings (/promo/:slug opened from an
 * owner stream). The catalog, CPA products, partner cabinet and admin never use it.
 */
export type LandingLanguage = 'uz' | 'kaa';

export function normalizeLandingLanguage(value: unknown): LandingLanguage {
  return value === 'kaa' ? 'kaa' : 'uz';
}

/** The 17 cities and districts of the Republic of Karakalpakstan (Karakalpak Latin). */
export const KARAKALPAKSTAN_DISTRICTS: readonly string[] = [
  'Nókis qalası',
  'Ámiwdárya rayonı',
  'Beruniy rayonı',
  'Bozataw rayonı',
  'Qanlıkól rayonı',
  'Qaraózek rayonı',
  'Kegeyli rayonı',
  'Qońırat rayonı',
  'Moynaq rayonı',
  'Nókis rayonı',
  'Taxtakópir rayonı',
  'Taqıyatas rayonı',
  'Tórtkúl rayonı',
  'Xojeli rayonı',
  'Shımbay rayonı',
  'Shomanay rayonı',
  'Ellikqala rayonı',
];

export const KARAKALPAKSTAN_REGION_PREFIX = 'Qoraqalpog‘iston';

/** Value stored on the lead (shown as-is in admin, Telegram and CSV): "Qoraqalpog‘iston — Nókis qalası". */
export function formatKarakalpakstanRegion(district: string): string {
  return `${KARAKALPAKSTAN_REGION_PREFIX} — ${district}`;
}

export function isKarakalpakstanDistrict(value: unknown): boolean {
  return typeof value === 'string' && KARAKALPAKSTAN_DISTRICTS.includes(value);
}

/**
 * Karakalpak product texts for an owner-stream landing: the stored (possibly admin-edited) translation
 * while the Uzbek product text is unchanged, otherwise a fresh automatic translation.
 */
export function resolveKaaProductTexts(
  stream: { kaaTitle?: string | null; kaaDescription?: string | null; kaaSourceKey?: string | null },
  product: { title?: string | null; description?: string | null }
): { title: string; description: string } {
  const key = kaaSourceKey(product.title, product.description);
  if (stream.kaaSourceKey === key && (stream.kaaTitle || '').trim()) {
    return { title: stream.kaaTitle!.trim(), description: (stream.kaaDescription || '').trim() };
  }
  return { title: translateUzToKaa(product.title), description: translateUzToKaa(product.description) };
}
