/**
 * All public links are generated from the domain the site is currently opened on
 * (window.location.origin), so the project works on any domain without code changes.
 */

import type React from 'react';
export type StorefrontView = 'catalog' | 'promo';

export function getSiteOrigin(): string {
  if (typeof window === 'undefined' || !window.location?.origin || window.location.origin === 'null') return '';
  return window.location.origin.replace(/\/+$/, '');
}

function cleanSlug(slug: string): string {
  return encodeURIComponent(String(slug || '').trim());
}

export function catalogProductPath(slug: string): string {
  return `/shop/product/${cleanSlug(slug)}`;
}

export function promoPath(slug: string): string {
  return `/promo/${cleanSlug(slug)}`;
}

export function catalogProductUrl(slug: string, origin: string = getSiteOrigin()): string {
  return `${origin}${catalogProductPath(slug)}`;
}

export function promoUrl(slug: string, origin: string = getSiteOrigin()): string {
  return `${origin}${promoPath(slug)}`;
}

/** Promo landing link with an extra query param (stream / ref codes for partners & ads). */
export function promoUrlWithParams(
  slug: string,
  params: Record<string, string | null | undefined>,
  origin: string = getSiteOrigin()
): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) search.set(k, v);
  }
  const qs = search.toString();
  return `${promoUrl(slug, origin)}${qs ? `?${qs}` : ''}`;
}

/** Host label for compact display in admin tables, e.g. "shop.uz/promo/smart-soat". */
export function displayPromoLabel(slug: string, origin: string = getSiteOrigin()): string {
  return `${origin.replace(/^https?:\/\//, '')}${promoPath(slug)}`;
}

export function displayCatalogLabel(slug: string, origin: string = getSiteOrigin()): string {
  return `${origin.replace(/^https?:\/\//, '')}${catalogProductPath(slug)}`;
}

/** CPA partner stream link: /oqim/:code (resolves to the offer's /promo/:slug landing). */
export function streamPath(code: string): string {
  return `/oqim/${encodeURIComponent(String(code || '').trim())}`;
}

/** Extracts the stream code from /oqim/:code (null for any other path). */
export function parseStreamPath(pathname: string): string | null {
  const m = /^\/oqim\/([A-Za-z0-9_-]{3,32})\/?$/.exec(pathname || '');
  return m ? m[1] : null;
}

export const PARTNER_APPLY_PATH = '/partner?apply=1';
export const PARTNER_LOGIN_PATH = '/partner';
export const VENDOR_APPLY_PATH = '/vendor-apply';

export interface ParsedStorefrontPath {
  view: StorefrontView | 'home' | null;
  slug: string | null;
}

/** Parses /, /shop/product/:slug (alias /product/:slug), /promo/:slug, /lp/:slug, legacy /p/:slug. */
export function parseStorefrontPath(pathname: string): ParsedStorefrontPath {
  const path = pathname.replace(/\/+$/, '') || '/';
  const take = (prefix: string): string | null => {
    if (!path.startsWith(prefix)) return null;
    const raw = path.slice(prefix.length).split('/')[0] || '';
    try {
      return decodeURIComponent(raw).trim() || null;
    } catch {
      return raw.trim() || null;
    }
  };
  const catalogSlug = take('/shop/product/') || take('/product/');
  if (catalogSlug) return { view: 'catalog', slug: catalogSlug };
  const promoSlug = take('/promo/');
  if (promoSlug) return { view: 'promo', slug: promoSlug };
  // /lp/:slug — alternative direct-response landing path (same page as /promo/:slug)
  const lpSlug = take('/lp/');
  if (lpSlug) return { view: 'promo', slug: lpSlug };
  const legacySlug = take('/p/');
  if (legacySlug) return { view: 'promo', slug: legacySlug };
  if (path === '/' || path === '/shop') return { view: 'home', slug: null };
  return { view: null, slug: null };
}

/** Client-side navigation (App listens to popstate and loads the new route). */
export function navigateTo(path: string, opts: { replace?: boolean } = {}): void {
  if (opts.replace) window.history.replaceState({}, '', path);
  else window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/** onClick handler for <a href> that keeps Ctrl/Cmd-click (new tab) working. */
export function handleSpaLinkClick(e: React.MouseEvent<HTMLAnchorElement>, path: string): void {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigateTo(path);
}
