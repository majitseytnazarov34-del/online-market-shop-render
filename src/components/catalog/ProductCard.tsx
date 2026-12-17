import React from 'react';
import { Image as ImageIcon } from 'lucide-react';
import type { CatalogProduct } from '../../lib/catalogStore.ts';
import { catalogProductPath, handleSpaLinkClick } from '../../lib/siteLinks.ts';
import { CATALOG_TEXT } from './catalogText.ts';

export function formatPrice(value: number): string {
  return Number(value || 0).toLocaleString('uz-UZ').replace(/,/g, ' ');
}

export function displayCurrency(currency: string): string {
  return !currency || currency === "so'm" ? 'so‘m' : currency;
}

export const ProductCard: React.FC<{ product: CatalogProduct }> = ({ product }) => {
  const href = catalogProductPath(product.slug);
  const hasDiscount = product.originalPrice > product.discountPrice && product.discountPercent > 0;
  return (
    <a
      href={href}
      onClick={e => handleSpaLinkClick(e, href)}
      data-testid="catalog-product-card"
      className="group flex flex-col rounded-xl sm:rounded-2xl bg-white dark:bg-[#17171C] border border-slate-200/80 dark:border-white/[0.07] overflow-hidden shadow-[0_1px_2px_rgba(15,15,18,0.04)] hover:shadow-[0_10px_30px_-12px_rgba(74,14,35,0.28)] dark:hover:shadow-[0_10px_30px_-12px_rgba(0,0,0,0.7)] hover:-translate-y-0.5 transition duration-300"
    >
      {/* Clean 1:1 image area */}
      <div className="relative aspect-square m-1.5 sm:m-2 mb-0 sm:mb-0 rounded-xl bg-[#F8F9FA] dark:bg-[#1E1E24] overflow-hidden">
        {product.mainImage ? (
          <img
            src={product.mainImage}
            alt={product.title}
            width={400}
            height={400}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover text-[0px] transition-transform duration-500 group-hover:scale-[1.07]"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-300 dark:text-zinc-600">
            <ImageIcon className="w-8 h-8" />
          </div>
        )}
        {product.inStock === false && (
          <span
            data-testid="catalog-card-soldout"
            className="absolute bottom-2 left-2 px-2 py-0.5 rounded-lg bg-slate-900/80 text-white text-[11px] sm:text-xs font-bold"
          >
            {CATALOG_TEXT.soldOut}
          </span>
        )}
        {hasDiscount && (
          <span
            data-testid="catalog-card-discount"
            className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-gradient-to-r from-rose-600 to-brand-700 text-white text-xs sm:text-sm font-black tabular-nums leading-tight shadow-md shadow-rose-900/25 ring-1 ring-white/40"
          >
            -{product.discountPercent}%
          </span>
        )}
      </div>

      <div className="p-2.5 sm:p-3 flex flex-col flex-1">
        {/* Price first, as in modern marketplaces */}
        <div className="flex items-baseline flex-wrap gap-x-1.5">
          <span data-testid="catalog-card-price" className="text-base sm:text-xl font-black text-slate-950 dark:text-white tabular-nums leading-tight">
            {formatPrice(product.discountPrice)}
            <span className="ml-1 text-[11px] sm:text-xs font-bold text-slate-500 dark:text-zinc-400">{displayCurrency(product.currency)}</span>
          </span>
        </div>
        {hasDiscount ? (
          <span className="text-xs sm:text-[13px] text-slate-400 dark:text-zinc-500 line-through decoration-slate-400/80 tabular-nums">
            {formatPrice(product.originalPrice)} {displayCurrency(product.currency)}
          </span>
        ) : (
          <span className="text-[11px] sm:text-xs invisible" aria-hidden="true">&nbsp;</span>
        )}
        <h3 className="mt-1 text-[13px] sm:text-sm font-medium text-slate-700 dark:text-zinc-300 line-clamp-2 leading-snug min-h-[2.5em] group-hover:text-brand-700 dark:group-hover:text-brand-300 transition-colors">
          {product.title}
        </h3>
        <span className="mt-auto pt-2.5">
          <span className="block w-full text-center py-2 rounded-xl bg-brand-700 group-hover:bg-brand-800 dark:group-hover:bg-brand-600 text-white text-xs sm:text-sm font-bold tracking-wide transition-colors">
            {CATALOG_TEXT.buy}
          </span>
        </span>
      </div>
    </a>
  );
};

export const ProductGrid: React.FC<{ products: CatalogProduct[] }> = ({ products }) => (
  <div data-testid="catalog-grid" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-4">
    {products.map(p => (
      <ProductCard key={p.id} product={p} />
    ))}
  </div>
);
