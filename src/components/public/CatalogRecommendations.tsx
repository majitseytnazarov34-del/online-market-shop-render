import React from 'react';
import { ProductGrid } from '../catalog/ProductCard.tsx';
import { CATALOG_TEXT } from '../catalog/catalogText.ts';
import { useCatalog } from '../../lib/catalogStore.ts';

/** "Tavsiya etilgan" tab on the catalog product page (other catalog products). */
const CatalogRecommendations: React.FC<{ excludeSlug: string }> = ({ excludeSlug }) => {
  const { data, loading } = useCatalog();
  const items = React.useMemo(() => {
    const others = data.popular.filter(p => p.slug !== excludeSlug);
    const rest = data.all.filter(p => p.slug !== excludeSlug && !others.some(o => o.id === p.id));
    return [...others, ...rest].slice(0, 10);
  }, [data, excludeSlug]);
  if (loading) return <div className="h-40 rounded-2xl bg-slate-100 dark:bg-[#141418] animate-pulse" />;
  if (items.length === 0) {
    return <p className="py-6 text-sm text-slate-500 dark:text-zinc-400">{CATALOG_TEXT.noRecommended}</p>;
  }
  return <ProductGrid products={items} />;
};

export default CatalogRecommendations;
