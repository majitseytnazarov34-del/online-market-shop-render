/**
 * All public links are generated from the domain the site is currently opened on
 * (window.location.origin), so the project works on any domain without code changes.
 */

import type React from 'react';
import { isCatalogCode, isCpaCode, isReservedTopLevel } from './slugRules.ts';
export type StorefrontView = 'catalog' | 'promo';

export function getSiteOrigin(): string {
  if (typeof window === 'undefined' || !window.location?.origin || window.location.origin === 'null') return '';
  return window.location.origin.replace(/\/+$/, '');
}

function cleanSlug(slug: string): string {
  return encodeURIComponent(String(slug || '').trim());
}

/** Catalog product: /k/<number> (old non-numeric slugs keep the old path; the server 301-redirects them). */
export function catalogProductPath(slug: string): string {
  const s = String(slug || '').trim();
  return isCatalogCode(s) ? `/k/${s}` : `/shop/product/${cleanSlug(s)}`;
}

/** CPA product landing: /<letter-code> (no /promo/ segment); anything else keeps /promo/<slug>. */
export function promoPath(slug: string): string {
  const s = String(slug || '').trim();
  // A numeric code is always a catalog product (/k/<number>); CPA codes are letters only
  if (isCatalogCode(s)) return `/k/${s}`;
  return isCpaCode(s) ? `/${s}` : `/promo/${cleanSlug(s)}`;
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

/** CPA partner stream link: /oqim/<id> (old /oqim/<code> links keep working). */
export function streamPath(idOrCode: string | number): string {
  return `/oqim/${encodeURIComponent(String(idOrCode ?? '').trim())}`;
}

/** Full partner stream URL: https://domain/oqim/<id>. */
export function streamUrl(id: string | number, origin: string = getSiteOrigin()): string {
  return `${origin}${streamPath(id)}`;
}

/** Site-owner stream URL: https://domain/<letter-code>?stream=own-<id> (also for old own-* streams). */
export function ownerStreamUrl(productSlug: string, streamCode: string, origin: string = getSiteOrigin()): string {
  return promoUrlWithParams(productSlug, { stream: streamCode }, origin);
}

/** Extracts the stream id / code from /oqim/<id> or /oqim/<code> (null for any other path). */
export function parseStreamPath(pathname: string): string | null {
  const m = /^\/oqim\/([1-9][0-9]{0,11}|[A-Za-z0-9_-]{3,32})\/?$/.exec(pathname || '');
  return m ? m[1] : null;
}

export const PARTNER_APPLY_PATH = '/partner?apply=1';
export const PARTNER_LOGIN_PATH = '/partner';
export const VENDOR_APPLY_PATH = '/vendor-apply';

export interface ParsedStorefrontPath {
  view: StorefrontView | 'home' | null;
  slug: string | null;
}

/** Parses /, /k/<number>, /<letter-code>, /shop/product/:slug (alias /product/:slug), /promo/:slug, /lp/:slug, legacy /p/:slug. */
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
  // /k/<number> — catalog product
  const kCode = take('/k/');
  if (kCode) return { view: 'catalog', slug: kCode };
  if (path === '/' || path === '/shop') return { view: 'home', slug: null };
  // /<letter-code> — CPA product landing (system routes such as /admin, /partner, /oqim are reserved)
  const top = /^\/([a-z]+(?:-[a-z]+)*)$/.exec(path);
  if (top && isCpaCode(top[1]) && !isReservedTopLevel(top[1])) return { view: 'promo', slug: top[1] };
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
