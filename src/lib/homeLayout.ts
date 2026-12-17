/**
 * Catalog home page (/) layout, chosen in Admin → Sozlamalar → "Bosh sahifa ko‘rinishi".
 * Shared by the server (settings validation) and the storefront.
 *  - split:   compact two-column banner (text + CTA | one showcase product card)
 *  - slider:  compact dark slider banner + a thin trust line under it
 *  - minimal: no banner — category filters and product sections right after the search bar
 */
export const HOME_LAYOUTS = ['split', 'slider', 'minimal'] as const;
export type HomeLayout = (typeof HOME_LAYOUTS)[number];
export const DEFAULT_HOME_LAYOUT: HomeLayout = 'split';

export const DEFAULT_HOME_HERO_TITLE = 'Sifatli mahsulotlar — qulay narxlarda';
export const DEFAULT_HOME_HERO_SUBTITLE = 'Buyurtmani bir daqiqada qoldiring, to‘lov mahsulotni olganda.';
export const DEFAULT_HOME_HERO_CTA = 'Buyurtma berish';
export const HOME_TEXT_LIMITS = { title: 80, subtitle: 160, cta: 30 } as const;

export function normalizeHomeLayout(raw: unknown): HomeLayout {
  return typeof raw === 'string' && (HOME_LAYOUTS as readonly string[]).includes(raw) ? (raw as HomeLayout) : DEFAULT_HOME_LAYOUT;
}

/** Banner product id: '' / null / 0 → null (= automatic); invalid → undefined. */
export function parseHeroProductId(raw: unknown): number | null | undefined {
  if (raw === null || raw === undefined || raw === '' || raw === 0 || raw === '0') return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

interface HeroCandidate {
  id: number;
  discountPercent?: number | null;
  originalPrice?: number;
  discountPrice?: number;
  inStock?: boolean | null;
}

const hasDiscount = (p: HeroCandidate) =>
  (Number(p.discountPercent) || 0) > 0 && Number(p.originalPrice) > Number(p.discountPrice);

/**
 * Split banner showcase product: the admin's choice when it is still in the catalog; otherwise the
 * newest in-stock product with a discount, otherwise the newest in-stock product (`items` = newest first).
 */
export function pickHomeHeroProduct<T extends HeroCandidate>(items: T[], chosenId: number | null | undefined): T | null {
  if (chosenId) {
    const chosen = items.find(p => p.id === chosenId);
    if (chosen) return chosen;
  }
  const available = items.filter(p => p.inStock !== false);
  return available.find(hasDiscount) ?? available[0] ?? items[0] ?? null;
}

/** Slider banner slides: discounted in-stock products first, then the newest ones (max `limit`). */
export function pickHomeSlides<T extends HeroCandidate>(items: T[], limit = 4): T[] {
  const available = items.filter(p => p.inStock !== false);
  const discounted = available.filter(hasDiscount);
  const rest = available.filter(p => !hasDiscount(p));
  return [...discounted, ...rest].slice(0, limit);
}

/** Distinct categories in catalog order (case-insensitive), for the filter chips. */
export function catalogCategories(items: Array<{ category?: string | null }>): string[] {
  const seen = new Map<string, string>();
  for (const p of items) {
    const c = (p.category || '').trim();
    if (c && !seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c);
  }
  return [...seen.values()];
}
