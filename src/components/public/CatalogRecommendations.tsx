import React from 'react';
import { ProductGrid } from '../catalog/ProductCard.tsx';
import { CATALOG_TEXT } from '../catalog/catalogText.ts';
import { useCatalog } from '../../lib/catalogStore.ts';
import { pickCatalogRecommendations } from '../../lib/catalogDelivery.ts';

/**
 * "Sizga ham yoqishi mumkin" on the catalog product page: never the current product; same category
 * in stock first (discounted, then newest), the rest filled with popular / discounted products (max 8).
 */
const CatalogRecommendations: React.FC<{ excludeSlug: string; productId?: number; category?: string | null }> = ({
  excludeSlug,
  productId,
  category,
}) => {
  const { data, loading } = useCatalog();
  const items = React.useMemo(() => {
    const current = data.all.find(p => p.slug === excludeSlug || (productId != null && p.id === productId));
    const candidates = data.all.filter(p => p.slug !== excludeSlug);
    return pickCatalogRecommendations(
      { id: current?.id ?? productId ?? -1, category: category ?? current?.category ?? '' },
      candidates,
      8
    );
  }, [data, excludeSlug, productId, category]);
  if (loading) return <div className="h-40 rounded-2xl bg-slate-100 dark:bg-[#141418] animate-pulse" />;
  if (items.length === 0) {
    return <p className="py-6 text-sm text-slate-500 dark:text-zinc-400">{CATALOG_TEXT.noRecommended}</p>;
  }
  return <ProductGrid products={items} />;
};

export default CatalogRecommendations;
