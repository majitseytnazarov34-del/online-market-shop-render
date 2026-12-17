import { useEffect, useState } from 'react';

export interface CatalogProduct {
  id: number;
  slug: string;
  title: string;
  mainImage: string | null;
  originalPrice: number;
  discountPrice: number;
  discountPercent: number;
  currency: string;
  category?: string;
  /** false = "Mahsulot tugagan" */
  inStock?: boolean;
  popularity?: number;
  createdAt?: string;
}

export interface CatalogData {
  newest: CatalogProduct[];
  popular: CatalogProduct[];
  all: CatalogProduct[];
}

const EMPTY: CatalogData = { newest: [], popular: [], all: [] };
let cached: { data: CatalogData; at: number } | null = null;
let inflight: Promise<CatalogData> | null = null;
const TTL_MS = 60_000;

export function loadCatalog(force = false): Promise<CatalogData> {
  if (!force && cached && Date.now() - cached.at < TTL_MS) return Promise.resolve(cached.data);
  if (inflight) return inflight;
  inflight = fetch('/api/products/catalog')
    .then(r => (r.ok ? r.json() : EMPTY))
    .then((d: Partial<CatalogData>) => {
      const data: CatalogData = {
        newest: Array.isArray(d.newest) ? d.newest : [],
        popular: Array.isArray(d.popular) ? d.popular : [],
        all: Array.isArray(d.all) ? d.all : [],
      };
      cached = { data, at: Date.now() };
      return data;
    })
    .catch(() => cached?.data ?? EMPTY)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function useCatalog(): { data: CatalogData; loading: boolean } {
  const [data, setData] = useState<CatalogData>(cached?.data ?? EMPTY);
  const [loading, setLoading] = useState<boolean>(!cached);
  useEffect(() => {
    let alive = true;
    loadCatalog().then(d => {
      if (!alive) return;
      setData(d);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);
  return { data, loading };
}

/** Case-insensitive, Latin/Cyrillic-tolerant title search (o‘/o'/oʻ treated the same). */
export function normalizeSearchText(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[‘’ʻʼ`']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchCatalog(items: CatalogProduct[], query: string, limit = 50): CatalogProduct[] {
  const q = normalizeSearchText(query);
  if (!q) return [];
  const words = q.split(' ').filter(Boolean);
  return items
    .filter(p => {
      const title = normalizeSearchText(p.title);
      return words.every(w => title.includes(w));
    })
    .slice(0, limit);
}
