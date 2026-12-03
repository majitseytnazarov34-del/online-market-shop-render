import React, { useMemo, useState } from 'react';
import { Truck, ShieldCheck, Wallet, Flame, Sparkles } from 'lucide-react';
import { SiteHeader } from './SiteHeader.tsx';
import { SiteFooter } from './SiteFooter.tsx';
import { ProductGrid } from './ProductCard.tsx';
import { useCatalog, searchCatalog } from '../../lib/catalogStore.ts';
import { useBrand, useDocumentTitle } from '../../brand/BrandContext.tsx';
import { CATALOG_TEXT } from './catalogText.ts';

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
      <div key={i} className="rounded-2xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] overflow-hidden">
        <div className="aspect-square bg-slate-100 dark:bg-[#26262c] animate-pulse" />
        <div className="p-3 space-y-2">
          <div className="h-3 rounded bg-slate-100 dark:bg-[#26262c] animate-pulse" />
          <div className="h-4 w-1/2 rounded bg-slate-100 dark:bg-[#26262c] animate-pulse" />
        </div>
      </div>
    ))}
  </div>
);

export const CatalogHome: React.FC<CatalogHomeProps> = ({ onSecretAdminOpen, onVendorLogin }) => {
  const { data, loading } = useCatalog();
  const { siteDescription } = useBrand();
  const [query, setQuery] = useState('');
  useDocumentTitle(null);

  const results = useMemo(() => searchCatalog(data.all, query), [data.all, query]);
  const isSearching = query.trim().length > 0;

  return (
    <div className="min-h-screen bg-[#f8fafc] dark:bg-[#121215] text-slate-900 dark:text-white flex flex-col">
      <SiteHeader query={query} onQueryChange={setQuery} onVendorLogin={onVendorLogin} />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 pt-5">
        {isSearching ? (
          <section>
            <SectionTitle icon={<Sparkles className="w-5 h-5 text-amber-500" />} title={`${CATALOG_TEXT.searchResultsTitle} (${results.length})`} />
            {results.length > 0 ? (
              <ProductGrid products={results} />
            ) : (
              <p className="py-10 text-center text-sm text-slate-500 dark:text-zinc-400">{CATALOG_TEXT.searchNoResults}</p>
            )}
          </section>
        ) : (
          <>
            {/* Hero */}
            <section className="rounded-3xl bg-gradient-to-br from-amber-400 via-amber-500 to-orange-500 text-black p-5 sm:p-8 shadow-lg shadow-amber-500/20">
              <h1 className="text-xl sm:text-3xl font-black leading-tight max-w-xl">{CATALOG_TEXT.heroTitle}</h1>
              <p className="mt-2 text-sm sm:text-base font-medium text-black/75 max-w-xl">
                {siteDescription || CATALOG_TEXT.heroSubtitle}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {[
                  { icon: <Truck className="w-4 h-4" />, text: CATALOG_TEXT.heroBadge1 },
                  { icon: <ShieldCheck className="w-4 h-4" />, text: CATALOG_TEXT.heroBadge2 },
                  { icon: <Wallet className="w-4 h-4" />, text: CATALOG_TEXT.heroBadge3 },
                ].map(b => (
                  <span key={b.text} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/70 text-xs sm:text-sm font-bold">
                    {b.icon}
                    {b.text}
                  </span>
                ))}
              </div>
            </section>

            <section className="mt-8">
              <SectionTitle icon={<Sparkles className="w-5 h-5 text-amber-500" />} title={CATALOG_TEXT.newProducts} id="new" />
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
                <SectionTitle icon={<Flame className="w-5 h-5 text-red-500" />} title={CATALOG_TEXT.popularOffers} id="popular" />
                <ProductGrid products={data.popular} />
              </section>
            )}
          </>
        )}

      </main>

      <SiteFooter onSecretAdminOpen={onSecretAdminOpen} onVendorLogin={onVendorLogin} />
    </div>
  );
};
