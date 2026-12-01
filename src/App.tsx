/**
 * ONLINE MARKET SHOP
 * Multi-product sales & Meta advertising management platform
 * Complete Technical Implementation with PostgreSQL & RBAC
 */

import React, { useState, useEffect, useCallback } from 'react';
import { apiRequest } from './lib/api.ts';
import { partnerApiRequest } from './lib/partnerApi.ts';
import { Product, AdminUser, AffiliatePartner } from './types/index.ts';
import { ProductLandingPage } from './components/public/ProductLandingPage.tsx';
import { AdminLayout } from './components/admin/AdminLayout.tsx';
import { AdminLogin } from './components/admin/AdminLogin.tsx';
import { PartnerLogin } from './components/partner/PartnerLogin.tsx';
import { PartnerPortal } from './components/partner/PartnerPortal.tsx';
import { VendorApplyPage } from './components/public/VendorApplyPage.tsx';
import { initMetaPixel } from './lib/metaPixel.ts';
import { uz } from './i18n/translations/uz.ts';
import { useTheme } from './theme/ThemeContext.tsx';

interface RouteState {
  isAdminMode: boolean;
  isPartnerMode: boolean;
  isVendorApplyMode: boolean;
  slug: string | null;
  streamCode: string | null;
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

  // Extract subdomain only on real custom wildcard domains (not Cloud Run / localhost / Replit hostnames)
  if (!isPlatformHostingDomain(hostname) && hostParts.length > 2) {
    const sub = hostParts[0].toLowerCase();
    if (sub === 'admin') {
      detectedIsAdmin = true;
    } else if (sub === 'partner') {
      detectedIsPartner = true;
    } else if (!['www', 'api', 'app', 'mail', 'auth', 'cdn'].includes(sub)) {
      detectedSlug = sub;
    }
  }

  // Check /p/:slug path routing
  if (pathname.startsWith('/p/')) {
    const pathSlug = pathname.slice(3).split('/')[0]?.trim();
    if (pathSlug) {
      detectedSlug = pathSlug;
    }
  }

  // Query param ?p=slug overrides default
  if (paramSlug) {
    detectedSlug = paramSlug;
  }

  const detectedStreamCode = (urlParams.get('stream') || '').trim() || null;

  return {
    isAdminMode: detectedIsAdmin,
    isPartnerMode: detectedIsPartner,
    isVendorApplyMode: detectedIsVendorApply,
    slug: detectedSlug,
    streamCode: detectedStreamCode,
  };
}

export default function App() {
  const [currentProduct, setCurrentProduct] = useState<Product | null>(null);
  const [isAdminMode, setIsAdminMode] = useState<boolean>(false);
  const [isPartnerMode, setIsPartnerMode] = useState<boolean>(false);
  const [isVendorApplyMode, setIsVendorApplyMode] = useState<boolean>(false);
  const [isSecretLoginOpen, setIsSecretLoginOpen] = useState<boolean>(false);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [partnerUser, setPartnerUser] = useState<AffiliatePartner | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [lastSlug, setLastSlug] = useState<string>('');
  const { setFollowSystemTheme } = useTheme();

  useEffect(() => {
    const shouldAutoFollowSystem =
      !isPartnerMode &&
      !isVendorApplyMode &&
      !(isAdminMode && Boolean(adminUser)) &&
      !isSecretLoginOpen;
    setFollowSystemTheme(shouldAutoFollowSystem);
  }, [isPartnerMode, isVendorApplyMode, isAdminMode, adminUser, isSecretLoginOpen, setFollowSystemTheme]);

  const loadRouteContent = useCallback(async (route: RouteState, authenticatedUser: AdminUser | null) => {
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
        setLastSlug(route.slug);
        const previewQuery = authenticatedUser ? '?preview=true' : '';
        const res = await apiRequest<{ product: Product }>(
          `/api/products/by-slug/${encodeURIComponent(route.slug)}${previewQuery}`
        );
        setCurrentProduct(res.product || null);
      } else if (route.streamCode) {
        let streamProduct: Product | null = null;
        try {
          const streamRes = await apiRequest<{ product: Product }>(
            `/api/products/by-stream/${encodeURIComponent(route.streamCode)}`
          );
          streamProduct = streamRes.product || null;
        } catch {
          streamProduct = null;
        }
        if (streamProduct) {
          setLastSlug(streamProduct.slug);
          setCurrentProduct(streamProduct);
        } else {
          const prodRes = await apiRequest<{ products: Product[] }>('/api/products?published=true');
          const publishedProds = prodRes.products || [];
          const defaultProd = publishedProds.find(p => p.slug === 'smart-soat') || publishedProds[0] || null;
          if (defaultProd) setLastSlug(defaultProd.slug);
          setCurrentProduct(defaultProd);
        }
      } else {
        const prodRes = await apiRequest<{ products: Product[] }>('/api/products?published=true');
        const publishedProds = prodRes.products || [];
        const defaultProd = publishedProds.find(p => p.slug === 'smart-soat') || publishedProds[0] || null;
        if (defaultProd) {
          setLastSlug(defaultProd.slug);
        }
        setCurrentProduct(defaultProd);
      }
    } catch {
      setCurrentProduct(null);
    }
  }, []);

  const initializeApp = useCallback(async () => {
    setIsLoading(true);
    try {
      const route = parseRouteFromLocation();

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

      // Initialize Meta Pixel from public server config (non-secret Pixel ID only)
      if (!route.isAdminMode && !route.isPartnerMode && !route.isVendorApplyMode) {
        apiRequest<{ pixelId: string | null; isLive?: boolean }>('/api/tracking/pixel-config')
          .then(cfg => {
            if (cfg?.pixelId) {
              initMetaPixel(cfg.pixelId);
            }
          })
          .catch(() => {});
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
    const targetSlug = slug || lastSlug || '';
    const url = new URL(window.location.href);
    url.pathname = '/';
    if (targetSlug) {
      url.searchParams.set('p', targetSlug);
    } else {
      url.searchParams.delete('p');
    }
    url.searchParams.delete('admin');
    window.history.pushState({}, '', url.toString());

    setIsLoading(true);
    await loadRouteContent(
      { isAdminMode: false, isPartnerMode: false, isVendorApplyMode: false, slug: targetSlug || null, streamCode: null },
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
    url.searchParams.delete('admin');
    if (lastSlug) {
      url.searchParams.set('p', lastSlug);
    } else {
      url.searchParams.delete('p');
    }
    window.history.replaceState({}, '', url.toString());

    setIsLoading(true);
    await loadRouteContent(
      { isAdminMode: false, isPartnerMode: false, isVendorApplyMode: false, slug: lastSlug || null, streamCode: null },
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
    return (
      <div className="min-h-screen bg-[#f8fafc] dark:bg-[#121215] flex items-center justify-center text-slate-900 dark:text-white px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-10 h-10 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm font-semibold tracking-wide text-slate-600 dark:text-zinc-300">
            {uz.public.loadingProduct}
          </span>
        </div>
      </div>
    );
  }

  // 0. DEDICATED ISOLATED PARTNER PORTAL (/partner)
  if (isPartnerMode) {
    if (!partnerUser) {
      return <PartnerLogin onLoginSuccess={partner => setPartnerUser(partner)} />;
    }
    return <PartnerPortal partner={partnerUser} onLogout={handlePartnerLogout} />;
  }

  // 0.5. PUBLIC VENDOR SELF-APPLICATION PORTAL (/vendor-apply)
  if (isVendorApplyMode) {
    return <VendorApplyPage />;
  }

  // 1. PRIVATE ADMIN PANEL (rendered ONLY when authenticated admin session is active)
  if (isAdminMode && adminUser) {
    return (
      <AdminLayout
        user={adminUser}
        onLogout={handleLogout}
        onOpenStore={(slug) => handleBackToStore(slug)}
      />
    );
  }

  // 2. PUBLIC PRODUCT LANDING PAGE (no public admin links/buttons; secret triggers open modal login)
  return (
    <div className="min-h-screen bg-[#f8fafc] dark:bg-[#121215] flex flex-col">
      {currentProduct ? (
        <ProductLandingPage product={currentProduct} onSecretAdminOpen={openAdminSecretly} />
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
              Online Market Shop © 2026
            </p>
          </div>
        </div>
      )}

      {/* Secret Login Modal triggered ONLY by Ctrl/Cmd+Shift+A or 5x rapid Footer click */}
      {isSecretLoginOpen && !adminUser && (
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
      )}
    </div>
  );
}
