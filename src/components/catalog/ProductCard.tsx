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
      className="group flex flex-col rounded-2xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] overflow-hidden hover:shadow-lg hover:-translate-y-0.5 transition"
    >
      <div className="relative aspect-square bg-slate-100 dark:bg-[#222227] overflow-hidden">
        {product.mainImage ? (
          <img
            src={product.mainImage}
            alt={product.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover text-[0px] transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-400">
            <ImageIcon className="w-8 h-8" />
          </div>
        )}
        {hasDiscount && (
          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-red-600 text-white text-xs font-black tabular-nums shadow">
            -{product.discountPercent}%
          </span>
        )}
      </div>
      <div className="p-2.5 sm:p-3 flex flex-col gap-1 flex-1">
        <h3 className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-zinc-100 line-clamp-2 leading-snug min-h-[2.5em]">
          {product.title}
        </h3>
        <div className="mt-auto pt-1">
          {hasDiscount && (
            <div className="text-[11px] sm:text-xs text-slate-400 dark:text-zinc-500 line-through tabular-nums">
              {formatPrice(product.originalPrice)} {displayCurrency(product.currency)}
            </div>
          )}
          <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white tabular-nums">
            {formatPrice(product.discountPrice)}{' '}
            <span className="text-xs font-bold text-slate-500 dark:text-zinc-400">{displayCurrency(product.currency)}</span>
          </div>
        </div>
        <span className="mt-1.5 w-full text-center py-1.5 rounded-xl bg-amber-500 group-hover:bg-amber-400 text-black text-xs font-bold transition">
          {CATALOG_TEXT.buy}
        </span>
      </div>
    </a>
  );
};

export const ProductGrid: React.FC<{ products: CatalogProduct[] }> = ({ products }) => (
  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
    {products.map(p => (
      <ProductCard key={p.id} product={p} />
    ))}
  </div>
);
