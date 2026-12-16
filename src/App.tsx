/**
 * Storefront + admin SPA.
 * Routes: /  (catalog home) · /shop/product/:slug (catalog product page) · /promo/:slug (target ad landing)
 * Legacy ad links (/p/:slug, /?p=slug, product subdomains, /?stream=CODE) open the promo landing.
 */

import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { applyStreamOverrides } from './lib/streamOverrides.ts';
import { DEFAULT_LANDING_THEME, normalizeLandingTheme } from './lib/landingTheme.ts';
import { apiRequest } from './lib/api.ts';
import { partnerApiRequest } from './lib/partnerApi.ts';
import { Product, AdminUser, AffiliatePartner } from './types/index.ts';
import { ProductLandingPage } from './components/public/ProductLandingPage.tsx';
import { LandingSkeleton, isLandingLocation } from './components/public/LandingSkeleton.tsx';
import { normalizeLandingLanguage, type LandingLanguage } from './lib/landingLanguage.ts';
import { disableMetaPixel, initMetaPixel } from './lib/metaPixel.ts';
import { uz } from './i18n/translations/uz.ts';
import { useTheme } from './theme/ThemeContext.tsx';
import { useBrand } from './brand/BrandContext.tsx';
import { catalogProductPath, parseStorefrontPath, parseStreamPath, promoPath, type StorefrontView } from './lib/siteLinks.ts';
import { storefrontViewForType } from './lib/productType.ts';
import { readLandingCache, removeLandingCache, writeLandingCache } from './lib/landingClientCache.ts';

// Code splitting: ad-landing visitors (/promo/:slug, /lp/:slug) download only the landing page bundle.
// Admin, partner, vendor and catalog screens are separate chunks loaded on demand.
const AdminLayout = lazy(() => import('./components/admin/AdminLayout.tsx').then(m => ({ default: m.AdminLayout })));
const AdminLogin = lazy(() => import('./components/admin/AdminLogin.tsx').then(m => ({ default: m.AdminLogin })));
const PartnerLogin = lazy(() => import('./components/partner/PartnerLogin.tsx').then(m => ({ default: m.PartnerLogin })));
const PartnerPortal = lazy(() => import('./components/partner/PartnerPortal.tsx').then(m => ({ default: m.PartnerPortal })));
const VendorApplyPage = lazy(() => import('./components/public/VendorApplyPage.tsx').then(m => ({ default: m.VendorApplyPage })));
const CatalogHome = lazy(() => import('./components/catalog/CatalogHome.tsx').then(m => ({ default: m.CatalogHome })));

/** Payload inlined by the server into index.html for landing URLs (see buildLandingInline in server.ts). */
interface InlineLandingData {
  slug?: string;
  view?: string;
  bySlug?: { status: number; body: any };
  stream?: { code: string; status: number; body: any };
}

declare global {
  interface Window {
    __LANDING_DATA__?: InlineLandingData;
  }
}

/** Takes the inlined by-slug payload once (public visitors only; admins always read live data). */
function takeInlineBySlug(slug: string, view: StorefrontView, preview: boolean): BySlugResult | null {
  const data = typeof window !== 'undefined' ? window.__LANDING_DATA__ : undefined;
  if (!data?.bySlug || preview || view !== 'promo' || localStorage.getItem('admin_token')) return null;
  if (data.view !== 'promo' || data.slug !== slug.trim().toLowerCase()) return null;
  const { status, body } = data.bySlug;
  delete data.bySlug;
  if (status === 200 && body?.product) {
    writeLandingCache(slugCacheKey(slug), { product: body.product });
    return { product: body.product };
  }
  removeLandingCache(slugCacheKey(slug));
  return { error: body?.error || 'not_found', ...(body || {}), product: undefined };
}

interface ByStreamResult {
  product: Product;
  landingLanguage?: string;
  streamOverrides?: { landingTemplate?: string | null; coverImage?: string | null } | null;
}

const slugCacheKey = (slug: string) => `slug:promo:${slug.trim().toLowerCase()}`;
const streamCacheKey = (code: string) => `stream:${code}`;

/**
 * Network requests started ahead of time (in parallel) and handed over once to the code that needs
 * them, so a landing never waits for one request to finish before the next one starts.
 */
const pendingRequests = new Map<string, Promise<unknown>>();
function startRequest<T>(key: string, run: () => Promise<T>): Promise<T> {
  let p = pendingRequests.get(key) as Promise<T> | undefined;
  if (!p) {
    p = run();
    p.catch(() => {});
    pendingRequests.set(key, p);
  }
  return p;
}
function takeRequest<T>(key: string, run: () => Promise<T>): Promise<T> {
  const p = pendingRequests.get(key) as Promise<T> | undefined;
  if (p) {
    pendingRequests.delete(key);
    return p;
  }
  return run();
}

async function networkByStream(code: string): Promise<ByStreamResult> {
  const token = localStorage.getItem('admin_token');
  const res = await fetch(`/api/products/by-stream/${encodeURIComponent(code)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Unknown / paused stream: forget the saved copy (network errors keep it)
    if (res.status === 404) removeLandingCache(streamCacheKey(code));
    throw new Error(data?.error || 'Serverda xatolik yuz berdi.');
  }
  if (data?.product && !token) writeLandingCache(streamCacheKey(code), data);
  return data as ByStreamResult;
}

/**
 * By-stream payload: inlined by the server when it matches, otherwise (cacheFirst) the copy saved on an
 * earlier visit, otherwise fetched (throws when not found).
 */
async function fetchProductByStream(
  code: string,
  opts: { cacheFirst?: boolean; onCache?: () => void } = {}
): Promise<ByStreamResult> {
  const data = typeof window !== 'undefined' ? window.__LANDING_DATA__ : undefined;
  const isAdmin = Boolean(localStorage.getItem('admin_token'));
  if (data?.stream && data.stream.code === code && !isAdmin) {
    const { status, body } = data.stream;
    delete data.stream;
    if (status === 200 && body?.product) {
      writeLandingCache(streamCacheKey(code), body);
      return body as ByStreamResult;
    }
    removeLandingCache(streamCacheKey(code));
    throw new Error(body?.error || 'not_found');
  }
  if (opts.cacheFirst && !isAdmin) {
    const cached = readLandingCache<ByStreamResult>(streamCacheKey(code));
    if (cached?.product) {
      opts.onCache?.();
      return cached;
    }
  }
  return takeRequest(`stream:${code}`, () => networkByStream(code));
}

function ScreenSpinner() {
  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#0F0F12] flex items-center justify-center">
      <div className="w-10 h-10 border-2 border-brand-700 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

type PublicView = 'home' | StorefrontView;

interface RouteState {
  isAdminMode: boolean;
  isPartnerMode: boolean;
  isVendorApplyMode: boolean;
  slug: string | null;
  streamCode: string | null;
  view: PublicView;
}

interface BySlugResult {
  product?: Product;
  error?: string;
  promoAvailable?: boolean;
  catalogAvailable?: boolean;
}

async function networkBySlug(slug: string, view: StorefrontView, preview: boolean): Promise<BySlugResult> {
  const params = new URLSearchParams({ view });
  if (preview) params.set('preview', 'true');
  const token = localStorage.getItem('admin_token');
  const res = await fetch(`/api/products/by-slug/${encodeURIComponent(slug)}?${params.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await res.json().catch(() => ({}));
  const publicPromo = view === 'promo' && !preview && !token;
  if (!res.ok) {
    if (publicPromo && res.status === 404) removeLandingCache(slugCacheKey(slug));
    return { error: data?.error || 'not_found', ...data, product: undefined };
  }
  if (publicPromo && data?.product) writeLandingCache(slugCacheKey(slug), { product: data.product });
  return { product: data?.product };
}

const slugRequestKey = (slug: string, view: StorefrontView, preview: boolean) => `slug:${slug}:${view}:${preview ? 1 : 0}`;

async function fetchProductBySlug(
  slug: string,
  view: StorefrontView,
  preview: boolean,
  opts: { cacheFirst?: boolean; onCache?: () => void } = {}
): Promise<BySlugResult> {
  const inline = takeInlineBySlug(slug, view, preview);
  if (inline) return inline;
  // Returning buyer, no inlined data: draw the saved copy now, the caller refreshes it in the background
  if (opts.cacheFirst && view === 'promo' && !preview && !localStorage.getItem('admin_token')) {
    const cached = readLandingCache<BySlugResult>(slugCacheKey(slug));
    if (cached?.product) {
      opts.onCache?.();
      return { product: cached.product };
    }
  }
  return takeRequest(slugRequestKey(slug, view, preview), () => networkBySlug(slug, view, preview));
}

/** Rewrites the address bar (keeps utm / stream / fbclid query params) without reloading. */
function replacePathKeepingQuery(pathname: string, dropParams: string[] = []) {
  const url = new URL(window.location.href);
  url.pathname = pathname;
  dropParams.forEach(k => url.searchParams.delete(k));
  window.history.replaceState({}, '', url.toString());
}

function isPlatformHostingDomain(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower.endsWith('.run.app') ||
    lower.endsWith('.onrender.com') ||
    lower.endsWith('.railway.app') ||
    lower.endsWith('.fly.dev') ||
    lower.endsWith('.koyeb.app') ||
    lower.endsWith('.netlify.app') ||
    lower.endsWith('.replit.app') ||
    lower.endsWith('.replit.dev') ||
    lower.endsWith('.vercel.app') ||
    /^\d+\.\d+\.\d+\.\d+$/.test(lower)
  );
}

function parseRouteFromLocation(): RouteState {
  const urlParams = new URLSearchParams(window.location.search);
  const paramSlug = urlParams.get('p');
  const paramAdmin = urlParams.get('admin');
  const pathname = window.location.pathname;

  const hostname = window.location.hostname;
  const hostParts = hostname.split('.');

  let detectedIsAdmin = paramAdmin === 'true' || pathname === '/admin' || pathname.startsWith('/admin/');
  let detectedIsPartner = pathname === '/partner' || pathname.startsWith('/partner/');
  const detectedIsVendorApply = pathname === '/vendor-apply' || pathname.startsWith('/vendor-apply/');
  let detectedSlug: string | null = null;
  let detectedView: PublicView = 'home';

  // Extract subdomain only on real custom wildcard domains (not Cloud Run / localhost / Replit hostnames)
  if (!isPlatformHostingDomain(hostname) && hostParts.length > 2) {
    const sub = hostParts[0].toLowerCase();
    if (sub === 'admin') {
      detectedIsAdmin = true;
    } else if (sub === 'partner') {
      detectedIsPartner = true;
    } else if (!['www', 'api', 'app', 'mail', 'auth', 'cdn'].includes(sub)) {
      detectedSlug = sub;
      detectedView = 'promo';
    }
  }

  // /shop/product/:slug (catalog), /promo/:slug and legacy /p/:slug (target landing)
  const storefront = parseStorefrontPath(pathname);
  if (storefront.slug && (storefront.view === 'catalog' || storefront.view === 'promo')) {
    detectedSlug = storefront.slug;
    detectedView = storefront.view;
  }

  // Legacy query param ?p=slug (old ad links) opens the target landing
  if (paramSlug) {
    detectedSlug = paramSlug.trim();
    detectedView = 'promo';
  }

  // CPA partner stream: /oqim/:code (new links) or ?stream=CODE (older links)
  const detectedStreamCode = parseStreamPath(pathname) || (urlParams.get('stream') || '').trim() || null;
  if (!detectedSlug && detectedStreamCode) {
    detectedView = 'promo';
  }

  return {
    isAdminMode: detectedIsAdmin,
    isPartnerMode: detectedIsPartner,
    isVendorApplyMode: detectedIsVendorApply,
    slug: detectedSlug,
    streamCode: detectedStreamCode,
    view: detectedSlug || detectedStreamCode ? detectedView : 'home',
  };
}

export default function App() {
  const [currentProduct, setCurrentProduct] = useState<Product | null>(null);
  const [publicView, setPublicView] = useState<PublicView>('home');
  // Buyer-facing language of a site-owner stream landing (Qaraqalpaqsha only via owner streams)
  const [landingLanguage, setLandingLanguage] = useState<LandingLanguage>('uz');
  const { brandName } = useBrand();
  const [isAdminMode, setIsAdminMode] = useState<boolean>(false);
  const [isPartnerMode, setIsPartnerMode] = useState<boolean>(false);
  const [isVendorApplyMode, setIsVendorApplyMode] = useState<boolean>(false);
  const [isSecretLoginOpen, setIsSecretLoginOpen] = useState<boolean>(false);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [partnerUser, setPartnerUser] = useState<AffiliatePartner | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const { setFollowSystemTheme, setPublicTheme } = useTheme();

  useEffect(() => {
    const shouldAutoFollowSystem =
      !isPartnerMode &&
      !isVendorApplyMode &&
      !(isAdminMode && Boolean(adminUser)) &&
      !isSecretLoginOpen;
    setFollowSystemTheme(shouldAutoFollowSystem);
  }, [isPartnerMode, isVendorApplyMode, isAdminMode, adminUser, isSecretLoginOpen, setFollowSystemTheme]);

  // Public pages never follow the device's OS mode: a product / stream landing (and its order form) uses
  // the manual mode set in admin (stream's mode is already applied to currentProduct), everything else 'dark'.
  useEffect(() => {
    if (isLoading) return;
    setPublicTheme(
      publicView !== 'home' && currentProduct ? normalizeLandingTheme(currentProduct.landingTheme) : DEFAULT_LANDING_THEME
    );
  }, [isLoading, publicView, currentProduct, setPublicTheme]);

  const loadRouteContent = useCallback(async (
    route: RouteState,
    authenticatedUser: AdminUser | null,
    opts: { allowCache?: boolean } = { allowCache: true }
  ): Promise<void> => {
    // Saved copies are used only for public visitors; a page drawn from one is refreshed right after
    let usedCache = false;
    const cacheOpts = {
      cacheFirst: Boolean(opts.allowCache) && !authenticatedUser,
      onCache: () => {
        usedCache = true;
      },
    };
    if (route.isPartnerMode) {
      setIsPartnerMode(true);
      setIsVendorApplyMode(false);
      setIsAdminMode(false);
      return;
    }
    setIsPartnerMode(false);

    if (route.isVendorApplyMode) {
      setIsVendorApplyMode(true);
      setIsAdminMode(false);
      return;
    }
    setIsVendorApplyMode(false);

    // Strictly block direct unauthenticated /admin or ?admin=true navigation:
    // Admin panel is only openable after logout via the two secret triggers.
    if (route.isAdminMode && authenticatedUser) {
      setIsAdminMode(true);
      return;
    }

    if (route.isAdminMode && !authenticatedUser) {
      const cleanUrl = new URL(window.location.href);
      if (cleanUrl.pathname === '/admin' || cleanUrl.pathname.startsWith('/admin/')) {
        cleanUrl.pathname = '/';
      }
      cleanUrl.searchParams.delete('admin');
      window.history.replaceState({}, '', cleanUrl.toString());
    }

    setIsAdminMode(false);

    try {
      if (route.slug) {
        const wanted: StorefrontView = route.view === 'catalog' ? 'catalog' : 'promo';
        const preview = Boolean(authenticatedUser);
        // Owner-stream landing (/promo/:slug?stream=CODE): the stream payload is requested in parallel
        if (route.streamCode && wanted === 'promo' && !window.__LANDING_DATA__?.stream && !(cacheOpts.cacheFirst && readLandingCache(streamCacheKey(route.streamCode)))) {
          startRequest(`stream:${route.streamCode}`, () => networkByStream(route.streamCode!));
        }
        let result = await fetchProductBySlug(route.slug, wanted, preview, cacheOpts);
        let finalView: StorefrontView = wanted;

        // Page type disabled for this product in admin → open the other page type if it is enabled
        if (!result.product) {
          const alt: StorefrontView | null =
            wanted === 'catalog' && result.promoAvailable ? 'promo' : wanted === 'promo' && result.catalogAvailable ? 'catalog' : null;
          if (alt) {
            const altResult = await fetchProductBySlug(route.slug, alt, preview);
            if (altResult.product) {
              result = altResult;
              finalView = alt;
            }
          }
        }

        let product = result.product || null;
        // Admin preview skips the server-side page checks: still open the page that matches the product type
        if (product && preview) finalView = storefrontViewForType(product.productType);
        if (product) {
          // Canonical address: /shop/product/:slug or /promo/:slug (query params such as utm/stream are kept)
          const isSubdomainRoute = !parseStorefrontPath(window.location.pathname).slug && !new URLSearchParams(window.location.search).get('p');
          if (!isSubdomainRoute) {
            const onLpPath = /^\/lp\//.test(window.location.pathname);
            const canonical =
              finalView === 'catalog'
                ? catalogProductPath(product.slug)
                : onLpPath
                ? `/lp/${encodeURIComponent(product.slug)}`
                : promoPath(product.slug);
            if (window.location.pathname !== canonical || new URLSearchParams(window.location.search).has('p')) {
              replacePathKeepingQuery(canonical, ['p']);
            }
          }
        }
        // Reloaded owner-stream landing (/promo/:slug?stream=CODE): restore the stream's landing language
        let slugLanguage: LandingLanguage = 'uz';
        if (product && finalView === 'promo' && route.streamCode) {
          try {
            const streamRes = await fetchProductByStream(route.streamCode, cacheOpts);
            if (streamRes.product?.id === product.id) {
              // Site-owner stream A/B: its own landing template / cover image (none = product as is)
              product = applyStreamOverrides(product, streamRes.streamOverrides);
              slugLanguage = normalizeLandingLanguage(streamRes.landingLanguage);
              if (slugLanguage === 'kaa') {
                // Karakalpak landing: translated product name and description from the stream
                product = { ...product, title: streamRes.product.title, description: streamRes.product.description };
              }
            }
          } catch {
            slugLanguage = 'uz';
          }
        }
        setLandingLanguage(slugLanguage);
        setPublicView(finalView);
        setCurrentProduct(product);
      } else if (route.streamCode) {
        let streamProduct: Product | null = null;
        let streamLanguage: LandingLanguage = 'uz';
        try {
          const streamRes = await fetchProductByStream(route.streamCode, cacheOpts);
          streamProduct = streamRes.product || null;
          streamLanguage = normalizeLandingLanguage(streamRes.landingLanguage);
        } catch {
          streamProduct = null;
        }
        if (streamProduct) {
          // Open the offer's own page and keep ?stream=CODE in the address so attribution
          // (partner, sub ids, utm) is read by the order form exactly as before
          const view = storefrontViewForType(streamProduct.productType);
          const url = new URL(window.location.href);
          url.pathname = view === 'catalog' ? catalogProductPath(streamProduct.slug) : promoPath(streamProduct.slug);
          url.searchParams.delete('p');
          url.searchParams.set('stream', route.streamCode);
          window.history.replaceState({}, '', url.toString());
          setLandingLanguage(view === 'promo' ? streamLanguage : 'uz');
          setPublicView(view);
          setCurrentProduct(streamProduct);
        } else {
          // Unknown / paused stream: show the catalog instead of an empty page
          setPublicView('home');
          setCurrentProduct(null);
        }
      } else {
        setPublicView('home');
        setCurrentProduct(null);
      }
    } catch {
      setCurrentProduct(null);
    }

    // Stale-while-revalidate: the page was drawn from the browser cache; fetch the live data and redraw
    // only when something changed (same product id → no remount, ViewContent is not repeated).
    if (usedCache) {
      const slugKey =
        route.slug && route.view !== 'catalog' ? slugRequestKey(route.slug, 'promo', false) : null;
      const before = {
        slug: route.slug ? readLandingCache(slugCacheKey(route.slug)) : null,
        stream: route.streamCode ? readLandingCache(streamCacheKey(route.streamCode)) : null,
      };
      const jobs: Array<Promise<unknown>> = [];
      if (slugKey && route.slug) jobs.push(startRequest(slugKey, () => networkBySlug(route.slug!, 'promo', false)));
      if (route.streamCode) jobs.push(startRequest(`stream:${route.streamCode}`, () => networkByStream(route.streamCode!)));
      Promise.allSettled(jobs).then(() => {
        const after = {
          slug: route.slug ? readLandingCache(slugCacheKey(route.slug)) : null,
          stream: route.streamCode ? readLandingCache(streamCacheKey(route.streamCode)) : null,
        };
        const changed =
          JSON.stringify(before.slug) !== JSON.stringify(after.slug) ||
          JSON.stringify(before.stream) !== JSON.stringify(after.stream);
        if (changed) {
          // The started requests are handed over (no second download)
          loadRouteContent(route, authenticatedUser, { allowCache: false });
        } else {
          if (slugKey) pendingRequests.delete(slugKey);
          if (route.streamCode) pendingRequests.delete(`stream:${route.streamCode}`);
        }
      });
    }
  }, []);

  const initializeApp = useCallback(async () => {
    setIsLoading(true);
    try {
      const route = parseRouteFromLocation();
      // Public pages: fetch the (non-secret) Pixel ID in parallel with the product data
      const pixelConfigPromise =
        !route.isAdminMode && !route.isPartnerMode && !route.isVendorApplyMode
          ? apiRequest<{ pixelId: string | null; isLive?: boolean }>('/api/tracking/pixel-config')
          : null;
      pixelConfigPromise?.catch(() => {});

      if (route.isPartnerMode) {
        const partnerToken = localStorage.getItem('partner_token');
        if (partnerToken) {
          try {
            const pData = await partnerApiRequest<{ partner: AffiliatePartner }>('/api/partner/me');
            if (pData.partner) {
              setPartnerUser(pData.partner);
            }
          } catch {
            localStorage.removeItem('partner_token');
          }
        }
        await loadRouteContent(route, null);
        return;
      }

      if (route.isVendorApplyMode) {
        await loadRouteContent(route, null);
        return;
      }

      let authenticatedUser: AdminUser | null = null;
      const token = localStorage.getItem('admin_token');
      if (token && !route.isAdminMode && (route.slug || route.streamCode)) {
        // Signed-in admin opening a landing: request the (preview) product together with the session check
        // instead of after it. The server decides from the session whether preview data is allowed.
        if (route.slug) {
          const wanted: StorefrontView = route.view === 'catalog' ? 'catalog' : 'promo';
          startRequest(slugRequestKey(route.slug, wanted, true), () => networkBySlug(route.slug!, wanted, true));
        }
        if (route.streamCode) startRequest(`stream:${route.streamCode}`, () => networkByStream(route.streamCode!));
      }
      if (token) {
        try {
          const authData = await apiRequest<{ user: AdminUser }>('/api/auth/me');
          if (authData.user) {
            authenticatedUser = authData.user;
            setAdminUser(authData.user);
          }
        } catch {
          localStorage.removeItem('admin_token');
        }
      }

      await loadRouteContent(route, authenticatedUser);

      // Meta Pixel: config was requested in parallel above; fbevents.js itself loads after first paint
      if (pixelConfigPromise) {
        pixelConfigPromise
          .then(cfg => {
            if (cfg?.pixelId) initMetaPixel(cfg.pixelId);
            else disableMetaPixel();
          })
          .catch(() => disableMetaPixel());
      }
    } catch (err) {
      console.error('App initialization error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [loadRouteContent]);

  useEffect(() => {
    initializeApp();
  }, [initializeApp]);

  const openAdminSecretly = useCallback(() => {
    if (adminUser) {
      setIsAdminMode(true);
      const url = new URL(window.location.href);
      url.pathname = '/admin';
      url.searchParams.delete('admin');
      url.searchParams.delete('p');
      window.history.pushState({}, '', url.toString());
    } else {
      setIsSecretLoginOpen(true);
    }
  }, [adminUser]);

  // Global keyboard shortcut: Ctrl + Shift + A (or Cmd + Shift + A on Mac)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key.toLowerCase() === 'a' || e.code === 'KeyA')) {
        if (!isAdminMode && !isPartnerMode) {
          e.preventDefault();
          openAdminSecretly();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAdminMode, isPartnerMode, openAdminSecretly]);

  // Handle browser back/forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const route = parseRouteFromLocation();
      loadRouteContent(route, adminUser);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [adminUser, loadRouteContent]);

  const handleBackToStore = async (slug?: string) => {
    // From the admin panel "open store" goes to the product's target landing (or the catalog home)
    const targetSlug = slug || '';
    const url = new URL(window.location.href);
    url.pathname = targetSlug ? promoPath(targetSlug) : '/';
    url.search = '';
    window.history.pushState({}, '', url.toString());

    setIsLoading(true);
    await loadRouteContent(
      {
        isAdminMode: false,
        isPartnerMode: false,
        isVendorApplyMode: false,
        slug: targetSlug || null,
        streamCode: null,
        view: targetSlug ? 'promo' : 'home',
      },
      adminUser
    );
    setIsLoading(false);
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors during logout cleanup
    }
    localStorage.removeItem('admin_token');
    setAdminUser(null);
    setIsAdminMode(false);
    setIsSecretLoginOpen(false);

    // Immediately redirect to clean public home URL
    const url = new URL(window.location.href);
    url.pathname = '/';
    url.search = '';
    window.history.replaceState({}, '', url.toString());

    setIsLoading(true);
    await loadRouteContent(
      { isAdminMode: false, isPartnerMode: false, isVendorApplyMode: false, slug: null, streamCode: null, view: 'home' },
      null
    );
    setIsLoading(false);
  };

  const handlePartnerLogout = async () => {
    try {
      await partnerApiRequest('/api/partner/logout', { method: 'POST' });
    } catch {
      // Ignore logout cleanup errors
    }
    localStorage.removeItem('partner_token');
    setPartnerUser(null);
  };

  const emptyClickCountRef = React.useRef(0);
  const emptyClickTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleEmptySecretClick = () => {
    emptyClickCountRef.current += 1;
    if (emptyClickTimerRef.current) clearTimeout(emptyClickTimerRef.current);
    if (emptyClickCountRef.current >= 5) {
      emptyClickCountRef.current = 0;
      openAdminSecretly();
      return;
    }
    emptyClickTimerRef.current = setTimeout(() => {
      emptyClickCountRef.current = 0;
    }, 1500);
  };

  if (isLoading) {
    if (typeof window !== 'undefined' && isLandingLocation(window.location.pathname, window.location.search)) {
      return <LandingSkeleton />;
    }
    return (
      <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#0F0F12] flex items-center justify-center text-slate-900 dark:text-white px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-10 h-10 border-2 border-brand-700 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm font-semibold tracking-wide text-slate-600 dark:text-zinc-300">
            {uz.public.loadingProduct}
          </span>
        </div>
      </div>
    );
  }

  // 0. DEDICATED ISOLATED PARTNER PORTAL (/partner)
  if (isPartnerMode) {
    return (
      <Suspense fallback={<ScreenSpinner />}>
        {!partnerUser ? (
          <PartnerLogin onLoginSuccess={partner => setPartnerUser(partner)} />
        ) : (
          <PartnerPortal partner={partnerUser} onLogout={handlePartnerLogout} />
        )}
      </Suspense>
    );
  }

  // 0.5. PUBLIC VENDOR SELF-APPLICATION PORTAL (/vendor-apply)
  if (isVendorApplyMode) {
    return (
      <Suspense fallback={<ScreenSpinner />}>
        <VendorApplyPage />
      </Suspense>
    );
  }

  // 1. PRIVATE ADMIN PANEL (rendered ONLY when authenticated admin session is active)
  if (isAdminMode && adminUser) {
    return (
      <Suspense fallback={<ScreenSpinner />}>
        <AdminLayout
          user={adminUser}
          onLogout={handleLogout}
          onOpenStore={(slug) => handleBackToStore(slug)}
        />
      </Suspense>
    );
  }

  // 2. PUBLIC PRODUCT LANDING PAGE (no public admin links/buttons; secret triggers open modal login)
  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#0F0F12] flex flex-col">
      {publicView === 'home' ? (
        <Suspense fallback={<ScreenSpinner />}>
          <CatalogHome onSecretAdminOpen={openAdminSecretly} onVendorLogin={openAdminSecretly} />
        </Suspense>
      ) : currentProduct ? (
        <ProductLandingPage
          key={`${publicView}:${currentProduct.id}`}
          product={currentProduct}
          variant={publicView === 'catalog' ? 'catalog' : 'promo'}
          landingLanguage={publicView === 'promo' ? landingLanguage : 'uz'}
          onSecretAdminOpen={openAdminSecretly}
          onVendorLogin={openAdminSecretly}
        />
      ) : (
        <div className="flex-1 flex items-center justify-center p-6 text-slate-500 dark:text-zinc-400 text-center relative">
          <div className="max-w-sm">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">{uz.public.notFoundTitle}</h2>
            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
              {uz.public.notFoundDesc}
            </p>
            <p
              onClick={handleEmptySecretClick}
              className="mt-8 py-2 px-3 inline-block text-[11px] text-slate-400 dark:text-zinc-600 select-none"
            >
              {brandName} © {new Date().getFullYear()}
            </p>
            <a href="/" className="block mt-2 text-xs font-bold text-brand-700 dark:text-brand-400 hover:underline">
              {uz.public.notFoundBackToCatalog}
            </a>
          </div>
        </div>
      )}

      {/* Secret Login Modal triggered ONLY by Ctrl/Cmd+Shift+A or 5x rapid Footer click */}
      {isSecretLoginOpen && !adminUser && (
        <Suspense fallback={null}>
        <AdminLogin
          onLoginSuccess={(user) => {
            setAdminUser(user);
            setIsSecretLoginOpen(false);
            setIsAdminMode(true);
            const url = new URL(window.location.href);
            url.pathname = '/admin';
            url.searchParams.delete('admin');
            url.searchParams.delete('p');
            window.history.pushState({}, '', url.toString());
          }}
          onClose={() => setIsSecretLoginOpen(false)}
        />
        </Suspense>
      )}
    </div>
  );
}
