/**
 * Manual light/dark mode of public landing pages and order forms (set in admin, never taken from
 * the visitor's device `prefers-color-scheme`).
 * Priority on a stream link: the stream's own mode → the product's mode → 'dark'.
 */
export type LandingTheme = 'dark' | 'light';

export const DEFAULT_LANDING_THEME: LandingTheme = 'dark';

export function isLandingTheme(value: unknown): value is LandingTheme {
  return value === 'dark' || value === 'light';
}

/** Product mode: anything unknown / empty → 'dark' (older products keep the dark look). */
export function normalizeLandingTheme(value: unknown): LandingTheme {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return v === 'light' ? 'light' : DEFAULT_LANDING_THEME;
}

/** Stream override: '' / null / 'default' / 'product' → null (= the product's mode). */
export function normalizeStreamLandingTheme(value: unknown): LandingTheme | null {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return isLandingTheme(v) ? v : null;
}

export function resolveLandingTheme(productTheme: unknown, streamTheme?: unknown): LandingTheme {
  return normalizeStreamLandingTheme(streamTheme) ?? normalizeLandingTheme(productTheme);
}
