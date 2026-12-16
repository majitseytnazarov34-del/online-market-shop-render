import { normalizeStreamLandingTheme } from './landingTheme.ts';

/** Shared by the server landing payload and the client (reloaded /promo/:slug?stream=CODE). */
/**
 * A/B overrides of a site-owner stream on top of the product: its own landing template and its own
 * cover image (replaces the main image). Empty overrides leave the product exactly as it is.
 */
export function applyStreamOverrides<
  T extends { landingTemplate?: string | null; mainImage?: string | null; landingTheme?: string | null }
>(
  product: T,
  overrides:
    | { landingTemplate?: string | null; coverImage?: string | null; landingTheme?: string | null }
    | null
    | undefined
): T {
  if (!overrides) return product;
  const next: T = { ...product };
  if (overrides.landingTemplate) next.landingTemplate = overrides.landingTemplate;
  if (overrides.coverImage) next.mainImage = overrides.coverImage;
  // Stream's own light/dark mode wins over the product's mode (null = product's)
  const theme = normalizeStreamLandingTheme(overrides.landingTheme);
  if (theme) (next as { landingTheme?: string | null }).landingTheme = theme;
  return next;
}
