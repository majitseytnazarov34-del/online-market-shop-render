import React, { useMemo, useState } from 'react';
import { Truck, ShieldCheck, Wallet, Handshake, Store, ArrowRight, Flame, Sparkles } from 'lucide-react';
import { SiteHeader } from './SiteHeader.tsx';
import { SiteFooter } from './SiteFooter.tsx';
import { ProductGrid } from './ProductCard.tsx';
import { useCatalog, searchCatalog } from '../../lib/catalogStore.ts';
import { useBrand, useDocumentTitle } from '../../brand/BrandContext.tsx';
import { PARTNER_APPLY_PATH, PARTNER_LOGIN_PATH, VENDOR_APPLY_PATH } from '../../lib/siteLinks.ts';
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

        {/* Partnership */}
        <section className="mt-12" id="partnership">
          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">{CATALOG_TEXT.partnershipTitle}</h2>
          <p className="text-sm text-slate-500 dark:text-zinc-400 mb-4">{CATALOG_TEXT.partnershipSubtitle}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] p-5 flex flex-col">
              <span className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                <Handshake className="w-5 h-5" />
              </span>
              <h3 className="mt-3 text-base font-black">{CATALOG_TEXT.cpaTitle}</h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400 flex-1">{CATALOG_TEXT.cpaDesc}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a href={PARTNER_APPLY_PATH} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-sm font-bold">
                  {CATALOG_TEXT.cpaApply} <ArrowRight className="w-4 h-4" />
                </a>
                <a href={PARTNER_LOGIN_PATH} className="inline-flex items-center px-4 py-2 rounded-xl border border-slate-300 dark:border-[#3a3b44] text-sm font-bold hover:bg-slate-50 dark:hover:bg-[#26262c]">
                  {CATALOG_TEXT.cpaLogin}
                </a>
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] p-5 flex flex-col">
              <span className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                <Store className="w-5 h-5" />
              </span>
              <h3 className="mt-3 text-base font-black">{CATALOG_TEXT.vendorTitle}</h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400 flex-1">{CATALOG_TEXT.vendorDesc}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a href={VENDOR_APPLY_PATH} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold">
                  {CATALOG_TEXT.vendorApply} <ArrowRight className="w-4 h-4" />
                </a>
                {onVendorLogin && (
                  <button type="button" onClick={onVendorLogin} className="inline-flex items-center px-4 py-2 rounded-xl border border-slate-300 dark:border-[#3a3b44] text-sm font-bold hover:bg-slate-50 dark:hover:bg-[#26262c]">
                    {CATALOG_TEXT.vendorLogin}
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter onSecretAdminOpen={onSecretAdminOpen} onVendorLogin={onVendorLogin} />
    </div>
  );
};
