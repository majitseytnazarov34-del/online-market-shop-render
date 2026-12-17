/**
 * Site brand (name, logo, SEO title) loaded from the admin-editable `site_settings` table.
 * Every public page reads the brand from here instead of hardcoded names.
 */
import { DEFAULT_CATALOG_DELIVERY_TIME, normalizeSupportPhone } from '../lib/catalogDelivery.ts';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export interface BrandSettings {
  brandName: string;
  logoUrl: string;
  siteTitle: string;
  siteDescription: string;
  orderFormRegionEnabled: boolean;
  /** Catalog product page delivery fee (so'm, 0 = free) */
  catalogDeliveryFee: number;
  /** https://t.me/... support link ('' = hidden) */
  supportTelegram: string;
  /** Support working hours text */
  supportHours: string;
  /** Catalog default delivery time text ("Odatda 1–3 kun") */
  catalogDeliveryTime: string;
  /** Call-operator phone ('' = hidden) */
  supportPhone: string;
}

export const DEFAULT_BRAND: BrandSettings = {
  brandName: 'Online Market Shop',
  logoUrl: '',
  siteTitle: '',
  siteDescription: '',
  orderFormRegionEnabled: true,
  catalogDeliveryFee: 0,
  supportTelegram: '',
  supportHours: '09:00 – 21:00',
  catalogDeliveryTime: DEFAULT_CATALOG_DELIVERY_TIME,
  supportPhone: '',
};

interface BrandContextValue extends BrandSettings {
  loaded: boolean;
  /** Re-fetch after the admin saves new brand settings */
  refreshBrand: () => Promise<void>;
  /** Optimistic local update (admin settings page) */
  applyBrand: (patch: Partial<BrandSettings>) => void;
}

const BrandContext = createContext<BrandContextValue>({
  ...DEFAULT_BRAND,
  loaded: false,
  refreshBrand: async () => {},
  applyBrand: () => {},
});

async function fetchBrand(): Promise<BrandSettings> {
  const res = await fetch('/api/system/public-settings', { cache: 'no-store' });
  if (!res.ok) throw new Error('settings');
  const data = await res.json();
  const s = data?.settings ?? data ?? {};
  return {
    brandName: typeof s.brandName === 'string' && s.brandName.trim() ? s.brandName.trim() : DEFAULT_BRAND.brandName,
    logoUrl: typeof s.logoUrl === 'string' ? s.logoUrl : '',
    siteTitle: typeof s.siteTitle === 'string' ? s.siteTitle : '',
    siteDescription: typeof s.siteDescription === 'string' ? s.siteDescription : '',
    orderFormRegionEnabled: s.orderFormRegionEnabled !== false,
    catalogDeliveryFee:
      Number.isFinite(Number(s.catalogDeliveryFee)) && Number(s.catalogDeliveryFee) > 0 ? Math.round(Number(s.catalogDeliveryFee)) : 0,
    supportTelegram:
      typeof s.supportTelegram === 'string' && /^https:\/\/(t\.me|telegram\.me)\//i.test(s.supportTelegram) ? s.supportTelegram : '',
    supportHours: typeof s.supportHours === 'string' ? s.supportHours : DEFAULT_BRAND.supportHours,
    catalogDeliveryTime:
      typeof s.catalogDeliveryTime === 'string' && s.catalogDeliveryTime.trim()
        ? s.catalogDeliveryTime.trim()
        : DEFAULT_CATALOG_DELIVERY_TIME,
    supportPhone: typeof s.supportPhone === 'string' ? normalizeSupportPhone(s.supportPhone) || '' : '',
  };
}

export const BrandProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [brand, setBrand] = useState<BrandSettings>(DEFAULT_BRAND);
  const [loaded, setLoaded] = useState(false);

  const refreshBrand = useCallback(async () => {
    try {
      setBrand(await fetchBrand());
    } catch {
      // keep defaults: never block public pages
    } finally {
      setLoaded(true);
    }
  }, []);

  const applyBrand = useCallback((patch: Partial<BrandSettings>) => {
    setBrand(prev => ({ ...prev, ...patch }));
  }, []);

  useEffect(() => {
    refreshBrand();
  }, [refreshBrand]);

  const value = useMemo(
    () => ({ ...brand, loaded, refreshBrand, applyBrand }),
    [brand, loaded, refreshBrand, applyBrand]
  );
  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>;
};

export function useBrand(): BrandContextValue {
  return useContext(BrandContext);
}

/** Sets the browser tab title: "<page> | <brand>" (or the custom site title on the home page). */
export function useDocumentTitle(pageTitle?: string | null, enabled = true) {
  const { brandName, siteTitle, loaded } = useBrand();
  useEffect(() => {
    if (!loaded || !enabled) return;
    const page = (pageTitle || '').trim();
    document.title = page ? `${page} | ${brandName}` : siteTitle || brandName;
  }, [pageTitle, brandName, siteTitle, loaded, enabled]);
}
