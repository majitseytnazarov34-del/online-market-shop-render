import type { ProductType } from '../types/index.ts';

/**
 * Two separate product kinds:
 * - 'catalog': organic storefront product. Shown on the home catalog and /shop/product/:slug only.
 *   Never offered to CPA partners and has no /promo/ target landing.
 * - 'cpa': CPA offer. Works through partner streams (/oqim/:code) and the /promo/:slug target
 *   landing only. Never listed in the public catalog.
 * Missing / unknown values are treated as 'cpa' (all products created before the split).
 */
export function normalizeProductType(value: unknown): ProductType {
  return value === 'catalog' ? 'catalog' : 'cpa';
}

export function isCatalogProduct(p: { productType?: unknown } | null | undefined): boolean {
  return normalizeProductType(p?.productType) === 'catalog';
}

/** Which public page a product of this type opens on. */
export function storefrontViewForType(type: unknown): 'catalog' | 'promo' {
  return normalizeProductType(type) === 'catalog' ? 'catalog' : 'promo';
}
