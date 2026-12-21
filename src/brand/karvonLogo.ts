/**
 * Bundled KarvonShop.uz logo files (public/brand). Used when the site brand name is "Karvon …";
 * any other brand keeps the admin-uploaded logo / default icon.
 */
export const KARVON_LOGO = {
  icon: '/brand/karvon-favicon.svg',
  headerLight: '/brand/karvon-header-light.svg',
  headerDark: '/brand/karvon-header-dark.svg',
} as const;

export const isKarvonBrand = (brandName: string | null | undefined): boolean => /karvon/i.test(String(brandName || ''));
