/**
 * Catalog home page (/) top block — one of three admin-selected layouts (Sozlamalar → Bosh sahifa ko‘rinishi):
 * SplitBanner, CompactSlider (+ TrustLine) or nothing (minimal). Dark-mode surfaces (#111113 / #141417),
 * thin borders and a small brand accent only — no large burgundy background. Kept compact so the
 * "Yangi mahsulotlar" cards stay visible on the first screen.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Image as ImageIcon, ShieldCheck, Truck, Wallet } from 'lucide-react';
import type { CatalogProduct } from '../../lib/catalogStore.ts';
import { catalogProductPath, handleSpaLinkClick } from '../../lib/siteLinks.ts';
import { displayCurrency, formatPrice } from './ProductCard.tsx';
import { CATALOG_TEXT } from './catalogText.ts';

interface HeroTexts {
  title: string;
  subtitle: string;
  cta: string;
}

const surface =
  'relative overflow-hidden rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-white/[0.07] bg-white dark:bg-[#111113] shadow-[0_1px_2px_rgba(15,15,18,0.04)] dark:shadow-none';
const ctaCls =
  'inline-flex items-center gap-1.5 rounded-xl bg-brand-700 hover:bg-brand-800 dark:bg-brand-600 dark:hover:bg-brand-500 text-white text-xs sm:text-sm font-bold px-3.5 sm:px-4 py-2 sm:py-2.5 transition-colors shrink-0';

const hasDiscount = (p: CatalogProduct) => p.originalPrice > p.discountPrice && p.discountPercent > 0;

const ProductImage: React.FC<{ product: CatalogProduct; className: string; eager?: boolean }> = ({ product, className, eager }) =>
  product.mainImage ? (
    <img
      src={product.mainImage}
      alt={product.title}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      className={`${className} object-cover text-[0px]`}
    />
  ) : (
    <div className={`${className} flex items-center justify-center text-slate-300 dark:text-zinc-600`}>
      <ImageIcon className="w-7 h-7" />
    </div>
  );

const PriceLine: React.FC<{ product: CatalogProduct; compact?: boolean }> = ({ product, compact }) => (
  <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5 min-w-0">
    <span
      data-testid="home-hero-price"
      className={`${compact ? 'text-sm sm:text-lg' : 'text-base sm:text-xl'} font-black text-slate-950 dark:text-white tabular-nums leading-tight`}
    >
      {formatPrice(product.discountPrice)} <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-zinc-400">{displayCurrency(product.currency)}</span>
    </span>
    {hasDiscount(product) && (
      <>
        <span data-testid="home-hero-old-price" className="text-[11px] sm:text-sm text-slate-400 dark:text-zinc-500 line-through tabular-nums">
          {formatPrice(product.originalPrice)}
        </span>
        <span className="px-1.5 py-0.5 rounded-md bg-brand-700/90 text-white text-[10px] sm:text-xs font-black tabular-nums leading-none">
          -{product.discountPercent}%
        </span>
      </>
    )}
  </div>
);

/* ---------------------------------------------------------------- 1. Split banner */

export const SplitBanner: React.FC<{ texts: HeroTexts; product: CatalogProduct | null }> = ({ texts, product }) => {
  const href = product ? catalogProductPath(product.slug) : '#new';
  return (
    <section data-testid="home-hero-split" aria-labelledby="home-hero-title" className={`${surface} p-3.5 sm:p-6`}>
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-24 w-64 h-64 rounded-full bg-brand-500/[0.06] dark:bg-brand-400/[0.07] blur-3xl" />
      <div className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:gap-8">
        <div className="min-w-0">
          <h1 id="home-hero-title" className="text-base sm:text-3xl font-black leading-tight tracking-tight text-slate-900 dark:text-white line-clamp-3 sm:line-clamp-2">
            {texts.title}
          </h1>
          {texts.subtitle && (
            <p className="mt-1 sm:mt-2 text-xs sm:text-base text-slate-500 dark:text-zinc-400 leading-snug line-clamp-2 sm:line-clamp-1">
              {texts.subtitle}
            </p>
          )}
          <a
            href={href}
            onClick={product ? e => handleSpaLinkClick(e, href) : undefined}
            data-testid="home-hero-cta"
            className={`${ctaCls} mt-3 sm:mt-5`}
          >
            {texts.cta}
            <ArrowRight className="w-4 h-4" />
          </a>
        </div>

        {product && (
          <a
            href={href}
            onClick={e => handleSpaLinkClick(e, href)}
            data-testid="home-hero-product"
            className="group w-[128px] sm:w-[340px] flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#141417] p-2 sm:p-3 hover:border-brand-700/60 dark:hover:border-brand-400/50 transition-colors"
          >
            <div className="relative shrink-0">
              <ProductImage
                product={product}
                eager
                className="w-full aspect-square sm:w-[112px] sm:h-[112px] rounded-xl bg-white dark:bg-[#1E1E24] transition-transform duration-500 group-hover:scale-[1.03]"
              />
              {hasDiscount(product) && (
                <span className="sm:hidden absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-brand-700 text-white text-[10px] font-black">
                  -{product.discountPercent}%
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p data-testid="home-hero-product-title" className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-zinc-200 line-clamp-2 leading-snug">
                {product.title}
              </p>
              <div className="mt-1 sm:mt-2 hidden sm:block">
                <PriceLine product={product} />
              </div>
              <div className="mt-1 sm:hidden">
                <span className="text-sm font-black text-slate-950 dark:text-white tabular-nums">
                  {formatPrice(product.discountPrice)}
                </span>
                <span className="ml-1 text-[10px] font-bold text-slate-500 dark:text-zinc-400">{displayCurrency(product.currency)}</span>
                {hasDiscount(product) && (
                  <span className="block text-[10px] text-slate-400 dark:text-zinc-500 line-through tabular-nums">
                    {formatPrice(product.originalPrice)}
                  </span>
                )}
              </div>
            </div>
          </a>
        )}
      </div>
    </section>
  );
};

/* ---------------------------------------------------------------- 2. Compact slider */

type Slide = { kind: 'brand' } | { kind: 'product'; product: CatalogProduct };

export const CompactSlider: React.FC<{ texts: HeroTexts; products: CatalogProduct[] }> = ({ texts, products }) => {
  const slides: Slide[] = [{ kind: 'brand' }, ...products.map(product => ({ kind: 'product' as const, product }))];
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef<number | null>(null);
  const count = slides.length;
  const safeIndex = index % count;
  const go = useCallback((next: number) => setIndex(((next % count) + count) % count), [count]);

  useEffect(() => {
    if (count < 2 || paused) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setIndex(i => (i + 1) % count), 5000);
    return () => window.clearInterval(id);
  }, [count, paused]);

  return (
    <section
      data-testid="home-hero-slider"
      aria-roledescription="carousel"
      aria-label={texts.title}
      className={`${surface} h-[160px] sm:h-[280px] bg-gradient-to-br from-white to-slate-50 dark:from-[#141417] dark:via-[#111113] dark:to-[#0d0d0f]`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={e => (touchX.current = e.touches[0]?.clientX ?? null)}
      onTouchEnd={e => {
        const start = touchX.current;
        touchX.current = null;
        const end = e.changedTouches[0]?.clientX;
        if (start == null || end == null || Math.abs(end - start) < 40) return;
        go(safeIndex + (end < start ? 1 : -1));
      }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 w-72 h-72 rounded-full bg-brand-500/[0.05] dark:bg-brand-400/[0.08] blur-3xl" />
      <div
        className="relative h-full flex transition-transform duration-500 ease-out motion-reduce:transition-none"
        style={{ transform: `translateX(-${safeIndex * 100}%)` }}
      >
        {slides.map((slide, i) => {
          const active = i === safeIndex;
          const product = slide.kind === 'product' ? slide.product : null;
          const href = product ? catalogProductPath(product.slug) : '#new';
          return (
            <div
              key={product ? product.id : 'brand'}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} / ${count}`}
              aria-hidden={!active}
              data-testid="home-slide"
              className="w-full h-full shrink-0 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:gap-8 px-4 sm:px-10 pb-5 sm:pb-6 pt-3 sm:pt-6"
            >
              <div className="min-w-0">
                {product ? (
                  <>
                    <p className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300 mb-1">
                      {hasDiscount(product) ? `-${product.discountPercent}%` : CATALOG_TEXT.newProducts}
                    </p>
                    <h2 className="text-sm sm:text-2xl font-black leading-tight text-slate-900 dark:text-white line-clamp-2">{product.title}</h2>
                    <div className="mt-1 sm:mt-2">
                      <PriceLine product={product} compact />
                    </div>
                  </>
                ) : (
                  <>
                    <h1 className="text-base sm:text-3xl font-black leading-tight tracking-tight text-slate-900 dark:text-white line-clamp-2">
                      {texts.title}
                    </h1>
                    {texts.subtitle && (
                      <p className="mt-1 sm:mt-2 text-[11px] sm:text-base text-slate-500 dark:text-zinc-400 leading-snug line-clamp-1 sm:line-clamp-2">
                        {texts.subtitle}
                      </p>
                    )}
                  </>
                )}
                <a
                  href={href}
                  tabIndex={active ? 0 : -1}
                  onClick={product ? e => handleSpaLinkClick(e, href) : undefined}
                  data-testid="home-slide-cta"
                  className={`${ctaCls} mt-2 sm:mt-4`}
                >
                  {texts.cta}
                  <ArrowRight className="w-4 h-4" />
                </a>
              </div>
              {product ? (
                <a href={href} tabIndex={-1} onClick={e => handleSpaLinkClick(e, href)} aria-hidden="true" className="shrink-0">
                  <ProductImage
                    product={product}
                    eager={i === 1}
                    className="w-[96px] h-[96px] sm:w-[200px] sm:h-[200px] rounded-xl sm:rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1E1E24]"
                  />
                </a>
              ) : (
                <div aria-hidden="true" className="hidden sm:grid grid-cols-2 gap-2 shrink-0">
                  {products.slice(0, 4).map(p => (
                    <ProductImage key={p.id} product={p} className="w-[96px] h-[96px] rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1E1E24]" />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {count > 1 && (
        <>
          <button
            type="button"
            aria-label="Oldingi slayd"
            onClick={() => go(safeIndex - 1)}
            className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full items-center justify-center bg-white/80 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-black/60"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Keyingi slayd"
            data-testid="home-slider-next"
            onClick={() => go(safeIndex + 1)}
            className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full items-center justify-center bg-white/80 dark:bg-black/40 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-black/60"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="absolute bottom-2 sm:bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`${i + 1}-slayd`}
                aria-current={i === safeIndex}
                data-testid="home-slider-dot"
                onClick={() => go(i)}
                className={`h-1.5 rounded-full transition-all ${
                  i === safeIndex ? 'w-5 bg-brand-700 dark:bg-brand-400' : 'w-1.5 bg-slate-300 dark:bg-white/25 hover:bg-slate-400 dark:hover:bg-white/40'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
};

/** Thin trust line under the slider: "Tez yetkazib berish • Original mahsulotlar • Yetkazilganda to‘lov". */
export const TrustLine: React.FC = () => (
  <div
    data-testid="home-trust-line"
    className="mt-2 flex items-center justify-center flex-wrap gap-x-3 gap-y-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.06] bg-white/60 dark:bg-[#111113] text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-zinc-400"
  >
    {[
      { icon: Truck, text: CATALOG_TEXT.heroBadge1 },
      { icon: ShieldCheck, text: CATALOG_TEXT.heroBadge2 },
      { icon: Wallet, text: CATALOG_TEXT.heroBadge3 },
    ].map((b, i) => (
      <React.Fragment key={b.text}>
        {i > 0 && <span aria-hidden="true" className="text-slate-300 dark:text-zinc-600">•</span>}
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <b.icon className="w-3.5 h-3.5 text-brand-700 dark:text-brand-300 shrink-0" />
          {b.text}
        </span>
      </React.Fragment>
    ))}
  </div>
);

/* ---------------------------------------------------------------- 3. Minimal: category filters */

export const CategoryChips: React.FC<{ categories: string[]; active: string; onChange: (c: string) => void }> = ({
  categories,
  active,
  onChange,
}) => (
  <div data-testid="home-category-chips" className="-mx-4 px-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
    {['', ...categories].map(c => {
      const selected = c === active;
      return (
        <button
          key={c || '__all'}
          type="button"
          aria-pressed={selected}
          data-testid="home-category-chip"
          onClick={() => onChange(c)}
          className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition-colors ${
            selected
              ? 'bg-brand-700 border-brand-700 text-white dark:bg-brand-600 dark:border-brand-500'
              : 'bg-white dark:bg-[#141417] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-300 hover:border-brand-700/60 dark:hover:border-brand-400/50'
          }`}
        >
          {c || CATALOG_TEXT.allCategories}
        </button>
      );
    })}
  </div>
);
