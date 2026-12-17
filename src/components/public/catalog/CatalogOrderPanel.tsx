/**
 * Catalog product page (/shop/product/:slug), right column: price, variants / sizes, 1-click order form
 * and the price breakdown. Only the catalog page loads this chunk; the /promo and /lp landings never do.
 */
import React from 'react';
import { ArrowRight, Ban, CheckCircle, ChevronDown, Loader2, Phone, Truck, User } from 'lucide-react';
import type { SafeProductVariant } from '../../../lib/productCatalog.ts';
import { isSizeUnavailable } from '../../../lib/productCatalog.ts';
import { CATALOG_TEXT } from '../../catalog/catalogText.ts';

export interface CatalogOrderPanelProps {
  title: string;
  currency: string;
  unitPrice: number;
  unitOriginalPrice: number;
  discountBadge: string;
  moreInfo: string;
  timer?: React.ReactNode;
  variants: SafeProductVariant[];
  selectedVariantLabel: string;
  onSelectVariant: (label: string) => void;
  sizes: string[];
  unavailableSizes: string[];
  selectedSize: string;
  sizeRequired: boolean;
  sizeError: boolean;
  onSelectSize: (size: string) => void;
  customerName: string;
  onNameChange: (value: string) => void;
  phoneNumber: string;
  phoneReady: boolean;
  phoneHint: string | null;
  onPhoneChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onPhoneFocus: (e: React.FocusEvent<HTMLInputElement>) => void;
  onPhoneKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  honeypot: string;
  onHoneypotChange: (value: string) => void;
  deliveryFee: number;
  /** Delivery time text (product override → Settings → "Odatda 1–3 kun") */
  deliveryTime: string;
  errorMessage: string | null;
  isSubmitting: boolean;
  soldOut: boolean;
  /** "Mahsulot tugagan" (admin availability toggle): variants disabled, ordering blocked */
  outOfStock?: boolean;
  /** "Batafsil ma'lumot": smooth scroll to the description section (hidden when there is none) */
  onMoreInfo?: () => void;
  onSubmit: (e: React.FormEvent) => void;
  formRef: (el: HTMLDivElement | null) => void;
}

const optionBase =
  'relative min-h-[44px] min-w-[52px] px-3.5 py-2 rounded-xl text-sm font-bold border transition select-none';
const optionActive =
  'bg-brand-700 text-white border-brand-700 dark:bg-brand-600 dark:border-brand-400 shadow-md shadow-brand-700/25 cursor-pointer';
const optionIdle =
  'bg-white dark:bg-[#1E1E24] text-slate-800 dark:text-zinc-100 border-slate-300 dark:border-white/[0.12] hover:border-brand-700 dark:hover:border-brand-400 cursor-pointer';
const optionSoldOut =
  'bg-slate-100 dark:bg-white/[0.04] text-slate-400 dark:text-zinc-600 border-slate-200 dark:border-white/[0.06] line-through cursor-not-allowed';

const CatalogOrderPanel: React.FC<CatalogOrderPanelProps> = props => {
  const {
    title,
    currency,
    unitPrice,
    unitOriginalPrice,
    discountBadge,
    moreInfo,
    timer,
    variants,
    selectedVariantLabel,
    onSelectVariant,
    sizes,
    unavailableSizes,
    selectedSize,
    sizeRequired,
    sizeError,
    onSelectSize,
    deliveryFee,
    deliveryTime,
    outOfStock = false,
    onMoreInfo,
  } = props;
  const soldOut = props.soldOut || outOfStock;
  // Same format as the catalog cards: "409 000 so‘m"
  const money = (value: number) => `${Math.round(value).toLocaleString('en-US').replace(/,/g, ' ')} ${currency}`;
  const hasOldPrice = unitOriginalPrice > unitPrice;
  const grandTotal = unitPrice + deliveryFee;
  const selectedVariant = variants.find(v => v.label === selectedVariantLabel);

  return (
    <div className="min-w-0">
      <h1 className="text-xl sm:text-2xl lg:text-[28px] font-black leading-snug text-slate-900 dark:text-white break-words">
        {title}
      </h1>

      {/* Price card */}
      <div className="mt-4 rounded-2xl bg-white dark:bg-[#17171C] border border-slate-200 dark:border-white/[0.08] p-4 sm:p-5 shadow-sm">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
          {CATALOG_TEXT.productPrice}
        </span>
        <div className="mt-1 flex items-end flex-wrap gap-x-3 gap-y-1">
          <span
            data-testid="catalog-price"
            className="text-[30px] sm:text-[36px] leading-none font-black text-brand-700 dark:text-brand-300 tabular-nums"
          >
            {money(unitPrice)}
          </span>
          {hasOldPrice && (
            <span data-testid="catalog-old-price" className="text-base sm:text-lg text-slate-400 dark:text-zinc-500 line-through tabular-nums">
              {money(unitOriginalPrice)}
            </span>
          )}
          {discountBadge && (
            <span className="px-2 py-0.5 rounded-lg bg-brand-700 text-white text-sm font-black tabular-nums">
              {discountBadge}
            </span>
          )}
        </div>

        {moreInfo && onMoreInfo && (
          <div className="mt-3 border-t border-slate-100 dark:border-white/[0.06] pt-2">
            <button
              type="button"
              data-testid="catalog-more-info"
              onClick={onMoreInfo}
              className="w-full flex items-center justify-between gap-2 py-1.5 text-sm font-bold text-slate-700 dark:text-zinc-200 hover:text-brand-700 dark:hover:text-brand-300"
            >
              <span>{CATALOG_TEXT.moreInfo}</span>
              <ChevronDown className="w-4 h-4 shrink-0" />
            </button>
          </div>
        )}
        {outOfStock && (
          <p
            data-testid="catalog-out-of-stock-note"
            className="mt-3 rounded-xl bg-slate-100 dark:bg-white/[0.06] px-3 py-2 text-sm font-semibold text-slate-700 dark:text-zinc-200"
          >
            {CATALOG_TEXT.outOfStockNote}
          </p>
        )}
      </div>

      {timer}

      <div
        ref={props.formRef}
        className="mt-4 scroll-mt-20 rounded-2xl bg-white dark:bg-[#17171C] border border-slate-200 dark:border-white/[0.08] p-4 sm:p-5 shadow-sm space-y-4"
      >
        {/* Variants ("Turlar") */}
        {variants.length > 0 && (
          <div data-testid="catalog-variants">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                {CATALOG_TEXT.variantLabel}
              </span>
              {selectedVariant && !outOfStock && (
                <span className="text-xs font-bold text-brand-700 dark:text-brand-300 truncate">{selectedVariant.label}</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {variants.map(v => {
                const active = !outOfStock && v.label === selectedVariantLabel;
                const selectable = v.available && !outOfStock;
                return (
                  <button
                    key={v.label}
                    type="button"
                    disabled={!selectable}
                    aria-pressed={active}
                    title={v.available ? undefined : CATALOG_TEXT.soldOut}
                    data-testid="catalog-variant-option"
                    data-available={v.available ? 'true' : 'false'}
                    onClick={() => selectable && onSelectVariant(v.label)}
                    className={`${optionBase} ${!selectable ? optionSoldOut : active ? optionActive : optionIdle}`}
                  >
                    {!v.available && <Ban className="inline w-3.5 h-3.5 mr-1 -mt-0.5 no-underline" aria-hidden="true" />}
                    <span>{v.label}</span>
                    {!v.available && <span className="sr-only"> — {CATALOG_TEXT.soldOut}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Sizes */}
        {sizes.length > 0 && (
          <div data-testid="catalog-sizes">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span
                className={`text-xs font-bold uppercase tracking-wider ${
                  sizeError ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                {CATALOG_TEXT.sizeLabel}
                {sizeRequired ? ' *' : ''}
              </span>
              {selectedSize && <span className="text-xs font-bold text-brand-700 dark:text-brand-300">{selectedSize}</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              {sizes.map(size => {
                const unavailable = outOfStock || isSizeUnavailable(size, unavailableSizes);
                const active = size === selectedSize;
                return (
                  <button
                    key={size}
                    type="button"
                    disabled={unavailable}
                    aria-pressed={active}
                    title={unavailable ? CATALOG_TEXT.soldOut : undefined}
                    data-testid="catalog-size-option"
                    data-available={unavailable ? 'false' : 'true'}
                    onClick={() => !unavailable && onSelectSize(size)}
                    className={`${optionBase} ${unavailable ? optionSoldOut : active ? optionActive : optionIdle}`}
                  >
                    {unavailable && <Ban className="inline w-3.5 h-3.5 mr-1 -mt-0.5" aria-hidden="true" />}
                    <span>{size}</span>
                    {unavailable && <span className="sr-only"> — {CATALOG_TEXT.soldOut}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {props.errorMessage && (
          <div
            role="alert"
            data-testid="order-error"
            className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-200 text-sm font-medium"
          >
            {props.errorMessage}
          </div>
        )}

        <form onSubmit={props.onSubmit} className="space-y-3" data-testid="catalog-order-form">
          <input
            type="text"
            name="website_url"
            value={props.honeypot}
            onChange={e => props.onHoneypotChange(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            className="hidden"
          />
          <label className="block">
            <span className="sr-only">{CATALOG_TEXT.namePlaceholder}</span>
            <span className="relative block">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-zinc-500" />
              <input
                type="text"
                required
                autoComplete="name"
                value={props.customerName}
                onChange={e => props.onNameChange(e.target.value)}
                placeholder={CATALOG_TEXT.namePlaceholder}
                className="w-full min-h-[48px] rounded-xl bg-slate-50 dark:bg-[#1E1E24] border border-slate-300 dark:border-white/[0.12] pl-10 pr-4 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-brand-700 focus:ring-1 focus:ring-brand-700"
              />
            </span>
          </label>
          <label className="block">
            <span className="sr-only">{CATALOG_TEXT.phonePlaceholder}</span>
            <span className="relative block">
              <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-zinc-500" />
              <input
                id="order-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                maxLength={19}
                value={props.phoneNumber}
                onChange={props.onPhoneChange}
                onFocus={props.onPhoneFocus}
                onKeyDown={props.onPhoneKeyDown}
                placeholder={CATALOG_TEXT.phoneMaskHint}
                aria-label={CATALOG_TEXT.phonePlaceholder}
                className={`w-full min-h-[48px] rounded-xl bg-slate-50 dark:bg-[#1E1E24] border pl-10 pr-10 text-base sm:text-sm text-slate-900 dark:text-white font-mono tracking-wide placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-1 ${
                  props.phoneReady
                    ? 'border-emerald-500/70 focus:border-emerald-500 focus:ring-emerald-500/40'
                    : 'border-slate-300 dark:border-white/[0.12] focus:border-brand-700 focus:ring-brand-700'
                }`}
              />
              {props.phoneReady && (
                <CheckCircle className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              )}
            </span>
            {props.phoneHint && (
              <span data-testid="phone-operator-hint" className="block mt-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                {props.phoneHint}
              </span>
            )}
          </label>

          {/* Price breakdown */}
          <dl data-testid="catalog-breakdown" className="rounded-xl bg-slate-50 dark:bg-[#1E1E24] border border-slate-200 dark:border-white/[0.08] p-3.5 text-sm space-y-2">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-600 dark:text-zinc-400">{CATALOG_TEXT.productPrice}</dt>
              <dd data-testid="breakdown-product" className="font-bold text-slate-900 dark:text-white tabular-nums">
                {money(unitPrice)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-600 dark:text-zinc-400 flex items-start gap-1.5 min-w-0">
                <Truck className="w-4 h-4 mt-0.5 shrink-0 text-brand-700 dark:text-brand-300" />
                <span className="min-w-0">
                  {CATALOG_TEXT.delivery}
                  <span className="block text-xs text-slate-500 dark:text-zinc-500">{deliveryTime}</span>
                </span>
              </dt>
              <dd data-testid="breakdown-delivery" className="font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                {deliveryFee > 0 ? money(deliveryFee) : CATALOG_TEXT.deliveryFree}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
              <dt className="font-bold text-slate-900 dark:text-white">{CATALOG_TEXT.totalWithDelivery}</dt>
              <dd data-testid="breakdown-total" className="text-lg font-black text-brand-700 dark:text-brand-300 tabular-nums whitespace-nowrap">
                {money(grandTotal)}
              </dd>
            </div>
          </dl>

          {outOfStock ? (
            <div
              role="status"
              data-testid="catalog-out-of-stock"
              className="w-full min-h-[52px] rounded-xl bg-slate-200 dark:bg-white/[0.08] text-slate-600 dark:text-zinc-300 font-black text-base flex items-center justify-center gap-2 select-none"
            >
              <Ban className="w-5 h-5 shrink-0" />
              <span>{CATALOG_TEXT.outOfStock}</span>
            </div>
          ) : (
          <button
            type="submit"
            data-testid="catalog-order-submit"
            disabled={props.isSubmitting || soldOut}
            className="w-full min-h-[52px] rounded-xl bg-brand-700 hover:bg-brand-800 dark:bg-brand-600 dark:hover:bg-brand-500 text-white font-black text-base flex items-center justify-center gap-2 shadow-lg shadow-brand-700/25 transition disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {props.isSubmitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>{CATALOG_TEXT.sending}</span>
              </>
            ) : soldOut ? (
              <span>{CATALOG_TEXT.soldOut}</span>
            ) : (
              <>
                <span>{CATALOG_TEXT.orderCta}</span>
                <ArrowRight className="w-5 h-5" />
              </>
            )}
          </button>
          )}
          <p className="text-xs sm:text-[13px] leading-relaxed text-slate-500 dark:text-zinc-400">{CATALOG_TEXT.orderNote}</p>
        </form>
      </div>
    </div>
  );
};

export default CatalogOrderPanel;
