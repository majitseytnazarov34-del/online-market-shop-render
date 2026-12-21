import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, UserCircle2, X, Handshake, Store } from 'lucide-react';
import { BrandLogo } from './BrandLogo.tsx';
import { useCatalog, searchCatalog } from '../../lib/catalogStore.ts';
import {
  catalogProductPath,
  handleSpaLinkClick,
  navigateTo,
  PARTNER_LOGIN_PATH,
} from '../../lib/siteLinks.ts';
import { CATALOG_TEXT } from './catalogText.ts';
import { displayCurrency, formatPrice } from './ProductCard.tsx';

interface SiteHeaderProps {
  /** Controlled search value (catalog home shows full results below the header) */
  query?: string;
  onQueryChange?: (q: string) => void;
  /** Opens the shop-owner (vendor staff) login modal */
  onVendorLogin?: () => void;
}

export const SiteHeader: React.FC<SiteHeaderProps> = ({ query, onQueryChange, onVendorLogin }) => {
  const { data } = useCatalog();
  const [localQuery, setLocalQuery] = useState('');
  const q = query ?? localQuery;
  const setQ = (v: string) => (onQueryChange ? onQueryChange(v) : setLocalQuery(v));
  const [searchFocused, setSearchFocused] = useState(false);
  const [cabinetOpen, setCabinetOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const cabinetRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => searchCatalog(data.all, q, 8), [data.all, q]);
  const showDropdown = searchFocused && q.trim().length > 0;

  useEffect(() => {
    const onDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (searchBoxRef.current && !searchBoxRef.current.contains(target)) setSearchFocused(false);
      if (cabinetRef.current && !cabinetRef.current.contains(target)) setCabinetOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchFocused(false);
        setCabinetOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const openProduct = (slug: string) => {
    setSearchFocused(false);
    navigateTo(catalogProductPath(slug));
  };

  return (
    <header className="sticky top-0 z-40 bg-white/90 dark:bg-[#0F0F12]/85 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/[0.07]">
      <div className="max-w-6xl mx-auto px-4 py-2.5 flex items-center gap-2 sm:gap-4">
        <a href="/" onClick={e => handleSpaLinkClick(e, '/')} className="shrink-0 min-w-0 max-w-[40%] sm:max-w-none" aria-label={CATALOG_TEXT.home}>
          <BrandLogo />
        </a>

        {/* Live search */}
        <div ref={searchBoxRef} className="relative flex-1 min-w-0">
          <form
            role="search"
            onSubmit={e => {
              e.preventDefault();
              if (results[0] && !onQueryChange) openProduct(results[0].slug);
              else setSearchFocused(false);
            }}
          >
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="search"
              value={q}
              onChange={e => {
                setQ(e.target.value);
                setSearchFocused(true);
              }}
              onFocus={() => setSearchFocused(true)}
              placeholder={CATALOG_TEXT.searchPlaceholder}
              aria-label={CATALOG_TEXT.searchPlaceholder}
              data-testid="catalog-search"
              className="w-full h-10 pl-9 pr-8 rounded-xl bg-slate-100 dark:bg-[#1A1A20] border border-transparent focus:border-brand-700 focus:bg-white dark:focus:bg-[#141418] text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 outline-none transition [&::-webkit-search-cancel-button]:hidden"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ('')}
                aria-label="Tozalash"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </form>

          {showDropdown && (
            <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-white dark:bg-[#19191F] border border-slate-200 dark:border-white/[0.08] shadow-xl overflow-hidden z-50 max-h-[60vh] overflow-y-auto">
              {results.length === 0 ? (
                <div className="px-4 py-3 text-sm text-slate-500 dark:text-zinc-400">{CATALOG_TEXT.searchNoResults}</div>
              ) : (
                results.map(p => (
                  <a
                    key={p.id}
                    href={catalogProductPath(p.slug)}
                    onClick={e => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                      e.preventDefault();
                      openProduct(p.slug);
                    }}
                    className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50 dark:hover:bg-[#2a2a31]"
                  >
                    {p.mainImage ? (
                      <img src={p.mainImage} alt="" width={40} height={40} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-10 h-10 rounded-lg object-cover shrink-0" />
                    ) : (
                      <span className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-[#2a2a31] shrink-0" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-slate-800 dark:text-zinc-100 truncate">{p.title}</span>
                      <span className="block text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatPrice(p.discountPrice)} {displayCurrency(p.currency)}
                      </span>
                    </span>
                  </a>
                ))
              )}
            </div>
          )}
        </div>

        {/* Kabinet menu: login for existing partners & shop owners (applications live in the footer) */}
        <div ref={cabinetRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setCabinetOpen(v => !v)}
            aria-expanded={cabinetOpen}
            aria-haspopup="menu"
            aria-label={CATALOG_TEXT.cabinet}
            title={CATALOG_TEXT.cabinet}
            data-testid="cabinet-button"
            className={`w-10 h-10 shrink-0 rounded-xl bg-brand-700 hover:bg-brand-800 dark:hover:bg-brand-600 text-white flex items-center justify-center transition ${
              cabinetOpen ? 'ring-2 ring-brand-400/60 ring-offset-2 ring-offset-white dark:ring-offset-[#0F0F12]' : ''
            }`}
          >
            <UserCircle2 className="w-5 h-5" aria-hidden="true" />
          </button>
          {cabinetOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white dark:bg-[#19191F] border border-slate-200 dark:border-white/[0.08] shadow-xl p-1.5 z-50"
            >
              <a role="menuitem" href={PARTNER_LOGIN_PATH} className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-[#2a2a31]">
                <Handshake className="w-4 h-4 text-brand-700" /> {CATALOG_TEXT.cpaLogin}
              </a>
              {onVendorLogin && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCabinetOpen(false);
                    onVendorLogin();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-[#2a2a31] text-left"
                >
                  <Store className="w-4 h-4 text-brand-700" /> {CATALOG_TEXT.vendorLogin}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
