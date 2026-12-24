/**
 * Bundled KarvonShop.uz logo files (public/brand/v2, served with an immutable 1-year cache — a new
 * logo goes to a new /brand/vN/ folder). Used when the site brand name is "Karvon …"; any other brand
 * keeps the admin-uploaded logo / default icon.
 *
 * - icon: rounded bordo tile with the bag + camel mark (96×96 WebP, shown at 24–48px)
 * - headerLight / headerDark: mark + "KarvonShop.uz" wordmark, transparent (451×80 WebP, shown 40px high)
 */
export const KARVON_LOGO = {
  icon: '/brand/v2/karvon-icon-96.webp',
  mark: '/brand/v2/karvon-mark-96.webp',
  headerLight: '/brand/v2/karvon-header-light.webp',
  headerDark: '/brand/v2/karvon-header-dark.webp',
  /** Intrinsic size of the header files (aspect ratio for width/height attributes → no layout shift) */
  headerWidth: 451,
  headerHeight: 80,
} as const;

export const isKarvonBrand = (brandName: string | null | undefined): boolean => /karvon/i.test(String(brandName || ''));
