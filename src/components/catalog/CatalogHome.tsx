import React, { useEffect, useMemo, useState } from 'react';
import { Flame, LayoutGrid, Sparkles } from 'lucide-react';
import { SiteHeader } from './SiteHeader.tsx';
import { SiteFooter } from './SiteFooter.tsx';
import { ProductGrid } from './ProductCard.tsx';
import { useCatalog, searchCatalog } from '../../lib/catalogStore.ts';
import { useBrand, useDocumentTitle } from '../../brand/BrandContext.tsx';
import { CATALOG_TEXT } from './catalogText.ts';
import { CategoryChips, CompactSlider, SplitBanner, SPLIT_BANNER_MIN_H, TrustLine } from './HomeHero.tsx';
import { catalogCategories, normalizeHomeLayout, pickHomeHeroProduct, pickHomeSlides, type HomeLayout } from '../../lib/homeLayout.ts';

// Last known layout: the first paint uses it, so a returning visitor does not see the banner jump
const LAYOUT_CACHE_KEY = 'oms_home_layout';
function cachedLayout(): HomeLayout | null {
  try {
    const v = localStorage.getItem(LAYOUT_CACHE_KEY);
    return v ? normalizeHomeLayout(v) : null;
  } catch {
    return null;
  }
}

interface CatalogHomeProps {
  onSecretAdminOpen?: () => void;
  onVendorLogin?: () => void;
}

const SectionTitle: React.FC<{ icon: React.ReactNode; title: string; id?: string }> = ({ icon, title, id }) => (
  <h2 id={id} className="flex items-center gap-2 text-lg sm:text-xl font-black text-slate-900 dark:text-white mb-4">
    {icon}
    {title}
  </h2>
);

const SkeletonGrid: React.FC = () => (
  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
    {Array.from({ length: 5 }).map((_, i) => (
      <div key={i} className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200 dark:border-white/[0.07] overflow-hidden">
        <div className="aspect-square bg-slate-100 dark:bg-[#26262c] animate-pulse" />
        <div className="p-3 space-y-2">
          <div className="h-3 rounded bg-slate-100 dark:bg-[#26262c] animate-pulse" />
          <div className="h-4 w-1/2 rounded bg-slate-100 dark:bg-[#26262c] animate-pulse" />
        </div>
      </div>
    ))}
  </div>
);

const HeroSkeleton: React.FC<{ className: string }> = ({ className }) => (
  <div aria-hidden="true" className={`${className} rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-white/[0.07] bg-white dark:bg-[#111113] animate-pulse`} />
);

export const CatalogHome: React.FC<CatalogHomeProps> = ({ onSecretAdminOpen, onVendorLogin }) => {
  const { data, loading } = useCatalog();
  const brand = useBrand();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [initialLayout] = useState(cachedLayout);
  useDocumentTitle(null);

  const results = useMemo(() => searchCatalog(data.all, query), [data.all, query]);
  const isSearching = query.trim().length > 0;

  const layout: HomeLayout | null = brand.loaded ? brand.homeLayout : initialLayout;
  useEffect(() => {
    if (!brand.loaded) return;
    try {
      localStorage.setItem(LAYOUT_CACHE_KEY, brand.homeLayout);
    } catch {
      // private mode: no cache, nothing breaks
    }
  }, [brand.loaded, brand.homeLayout]);

  const heroTexts = { title: brand.homeHeroTitle, subtitle: brand.homeHeroSubtitle, cta: brand.homeHeroCta };
  const heroProduct = useMemo(() => pickHomeHeroProduct(data.all, brand.homeHeroProductId), [data.all, brand.homeHeroProductId]);
  const slides = useMemo(() => pickHomeSlides(data.all, 3), [data.all]);
  const categories = useMemo(() => catalogCategories(data.all), [data.all]);
  const categoryItems = useMemo(
    () => (category ? data.all.filter(p => (p.category || '').trim().toLowerCase() === category.toLowerCase()) : []),
    [data.all, category]
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#0F0F12] text-slate-900 dark:text-white flex flex-col">
      <SiteHeader query={query} onQueryChange={setQuery} onVendorLogin={onVendorLogin} />

      {/* min-h-screen: the footer stays below the first screen while the catalog loads, so it never jumps (CLS) */}
      <main className="flex-1 min-h-screen w-full max-w-6xl mx-auto px-4 pt-5">
        {isSearching ? (
          <section>
            <SectionTitle icon={<Sparkles className="w-5 h-5 text-brand-700 dark:text-brand-400" />} title={`${CATALOG_TEXT.searchResultsTitle} (${results.length})`} />
            {results.length > 0 ? (
              <ProductGrid products={results} />
            ) : (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-zinc-400">{CATALOG_TEXT.searchNoResults}</p>
            )}
          </section>
        ) : (
          <>
            {/* Top block: chosen in Admin → Sozlamalar → Bosh sahifa ko‘rinishi */}
            {layout === 'split' && (loading ? <HeroSkeleton className={SPLIT_BANNER_MIN_H} /> : <SplitBanner texts={heroTexts} product={heroProduct} />)}
            {layout === 'slider' &&
              (loading ? (
                <>
                  <HeroSkeleton className="h-[130px] sm:h-[200px]" />
                  <TrustLine />
                </>
              ) : (
                <>
                  <CompactSlider texts={heroTexts} products={slides} />
                  <TrustLine />
                </>
              ))}
            {layout === 'minimal' && <h1 className="sr-only">{heroTexts.title}</h1>}
            {layout === 'minimal' && categories.length > 0 && (
              <CategoryChips categories={categories} active={category} onChange={setCategory} />
            )}

            {layout === 'minimal' && category ? (
              <section className="mt-5" data-testid="home-category-results">
                <SectionTitle
                  icon={<LayoutGrid className="w-5 h-5 text-brand-700 dark:text-brand-400" />}
                  title={`${category} (${categoryItems.length})`}
                />
                {categoryItems.length > 0 ? (
                  <ProductGrid products={categoryItems} />
                ) : (
                  <p className="py-8 text-center text-sm text-slate-500 dark:text-zinc-400">{CATALOG_TEXT.categoryEmpty}</p>
                )}
              </section>
            ) : (
              <>
            <section className={layout === 'minimal' ? 'mt-5' : 'mt-6 sm:mt-8'}>
              <SectionTitle icon={<Sparkles className="w-5 h-5 text-brand-700 dark:text-brand-400" />} title={CATALOG_TEXT.newProducts} id="new" />
              {loading ? (
                <SkeletonGrid />
              ) : data.newest.length > 0 ? (
                <ProductGrid products={data.newest} />
              ) : (
                <p className="py-8 text-center text-sm text-slate-500 dark:text-zinc-400">{CATALOG_TEXT.emptyCatalog}</p>
              )}
            </section>

            {!loading && data.popular.length > 0 && (
              <section className="mt-10">
                <SectionTitle icon={<Flame className="w-5 h-5 text-brand-700 dark:text-brand-400" />} title={CATALOG_TEXT.popularOffers} id="popular" />
                <ProductGrid products={data.popular} />
              </section>
            )}
              </>
            )}
          </>
        )}

      </main>

      <SiteFooter onSecretAdminOpen={onSecretAdminOpen} onVendorLogin={onVendorLogin} />
    </div>
  );
};
