/**
 * Catalog product page (/shop/product/:slug), blocks under the main area:
 * "Xotirjam xarid qiling" trust cards, FAQ accordion, description and similar products.
 */
import React, { Suspense, lazy } from 'react';
import { ArrowUpRight, ChevronDown, Clock3, CreditCard, Headset, Phone, RotateCcw, Send, Truck } from 'lucide-react';
import type { CatalogSupport } from '../../../lib/catalogDelivery.ts';
import { CATALOG_TEXT } from '../../catalog/catalogText.ts';
import { renderRichText } from '../../../lib/richText.tsx';
import { handleSpaLinkClick } from '../../../lib/siteLinks.ts';

const CatalogRecommendations = lazy(() => import('../CatalogRecommendations.tsx'));

interface CatalogProductExtrasProps {
  title: string;
  description: string;
  excludeSlug: string;
  productId?: number;
  category?: string | null;
  /** Resolved contacts (product → Settings); empty values are hidden */
  support: CatalogSupport;
  /** "Bepul" or "30 000 so‘m" */
  deliveryFeeText: string;
  deliveryTime: string;
}

const linkCls = 'font-bold text-brand-700 dark:text-brand-300 hover:underline break-all';

/** Contacts as clickable links (t.me / tel:), only the filled ones. */
const SupportLinks: React.FC<{ support: CatalogSupport; testPrefix: string }> = ({ support, testPrefix }) => (
  <span className="flex flex-col gap-1">
    {support.telegramUrl && (
      <a
        href={support.telegramUrl}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={`${testPrefix}-telegram`}
        className={`inline-flex items-center gap-1.5 ${linkCls}`}
      >
        <Send className="w-4 h-4 shrink-0" />
        {support.telegramLabel}
      </a>
    )}
    {support.phone && (
      <a href={support.phoneHref} data-testid={`${testPrefix}-phone`} className={`inline-flex items-center gap-1.5 ${linkCls}`}>
        <Phone className="w-4 h-4 shrink-0" />
        {support.phone}
      </a>
    )}
    {support.hours && (
      <span data-testid={`${testPrefix}-hours`} className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-zinc-200">
        <Clock3 className="w-3.5 h-3.5 shrink-0" />
        {CATALOG_TEXT.safeSupportHours}: {support.hours}
      </span>
    )}
  </span>
);

const SectionTitle: React.FC<{ children: React.ReactNode; id?: string; action?: React.ReactNode }> = ({
  children,
  id,
  action,
}) => (
  <div className="flex items-center justify-between gap-3 mb-4">
    <h2 id={id} className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
      {children}
    </h2>
    {action}
  </div>
);

const FaqItem: React.FC<{ q: string; a: React.ReactNode; defaultOpen?: boolean }> = ({ q, a, defaultOpen = false }) => {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <div className="border-b last:border-b-0 border-slate-200 dark:border-white/[0.07]">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        data-testid="faq-question"
        className="w-full flex items-center justify-between gap-3 py-4 text-left text-sm sm:text-base font-bold text-slate-900 dark:text-white hover:text-brand-700 dark:hover:text-brand-300"
      >
        <span>{q}</span>
        <ChevronDown className={`w-5 h-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="pb-4 -mt-1 text-sm leading-relaxed text-slate-600 dark:text-zinc-300">{a}</div>}
    </div>
  );
};

const CatalogProductExtras: React.FC<CatalogProductExtrasProps> = ({
  title,
  description,
  excludeSlug,
  productId,
  category,
  support,
  deliveryFeeText,
  deliveryTime,
}) => {
  const deliveryAnswer = CATALOG_TEXT.faqDeliveryA.replace('{time}', deliveryTime).replace('{fee}', deliveryFeeText);
  const cards = [
    { icon: RotateCcw, title: CATALOG_TEXT.safeReturnTitle, text: CATALOG_TEXT.safeReturnText },
    { icon: CreditCard, title: CATALOG_TEXT.safePayTitle, text: CATALOG_TEXT.safePayText },
    { icon: Truck, title: CATALOG_TEXT.safeDoorTitle, text: CATALOG_TEXT.safeDoorText },
  ];
  const cardClass =
    'rounded-2xl bg-white dark:bg-[#17171C] border border-slate-200 dark:border-white/[0.08] p-4 flex flex-col gap-2 min-w-0';
  const iconWrap =
    'w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-500/15 text-brand-700 dark:text-brand-300 flex items-center justify-center shrink-0';

  return (
    <div className="mt-10 space-y-10">
      <section aria-labelledby="safe-title" data-testid="catalog-trust">
        <SectionTitle id="safe-title">{CATALOG_TEXT.safeTitle}</SectionTitle>
        <div className={`grid grid-cols-2 gap-3 ${support.hasAny ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
          {cards.map(card => (
            <div key={card.title} className={cardClass}>
              <span className={iconWrap}>
                <card.icon className="w-5 h-5" />
              </span>
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">{card.title}</h3>
              <p className="text-xs sm:text-sm leading-snug text-slate-600 dark:text-zinc-400">{card.text}</p>
            </div>
          ))}
          {support.hasAny && (
            <div className={cardClass} data-testid="catalog-support-card">
              <span className={iconWrap}>
                <Headset className="w-5 h-5" />
              </span>
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">{CATALOG_TEXT.safeSupportTitle}</h3>
              <div className="text-xs sm:text-sm leading-snug text-slate-600 dark:text-zinc-400 space-y-1.5 min-w-0">
                <p>{CATALOG_TEXT.safeSupportText}</p>
                <SupportLinks support={support} testPrefix="support" />
              </div>
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="faq-title" data-testid="catalog-faq">
        <SectionTitle id="faq-title">{CATALOG_TEXT.faqTitle}</SectionTitle>
        <div className="rounded-2xl bg-white dark:bg-[#17171C] border border-slate-200 dark:border-white/[0.08] px-4 sm:px-5">
          <FaqItem q={CATALOG_TEXT.faqPayQ} a={CATALOG_TEXT.faqPayA} />
          <FaqItem
            q={CATALOG_TEXT.faqDeliveryQ}
            a={<p data-testid="faq-delivery-answer">{deliveryAnswer}</p>}
          />
          <FaqItem
            q={CATALOG_TEXT.faqReturnQ}
            a={
              <div className="space-y-2">
                <p>{CATALOG_TEXT.faqReturnA}</p>
                {support.hasAny && (
                  <div data-testid="faq-contacts" className="space-y-1">
                    <p>{CATALOG_TEXT.faqContactsLead}</p>
                    <SupportLinks support={support} testPrefix="faq" />
                  </div>
                )}
              </div>
            }
          />
        </div>
      </section>

      {description.trim() && (
        <section id="catalog-description" aria-labelledby="desc-title" data-testid="catalog-description" className="scroll-mt-20">
          <SectionTitle id="desc-title">{CATALOG_TEXT.descriptionTab}</SectionTitle>
          <div className="rounded-2xl bg-white dark:bg-[#17171C] border border-slate-200 dark:border-white/[0.08] p-4 sm:p-6">
            <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-2 break-words">{title}</p>
            <p className="text-sm sm:text-[15px] leading-relaxed text-slate-700 dark:text-zinc-300 whitespace-pre-line break-words">
              {renderRichText(description, 'font-bold text-slate-900 dark:text-white')}
            </p>
          </div>
        </section>
      )}

      <section aria-labelledby="similar-title" data-testid="catalog-similar">
        <SectionTitle
          id="similar-title"
          action={
            <a
              href="/"
              onClick={e => handleSpaLinkClick(e, '/')}
              className="inline-flex items-center gap-1 text-sm font-bold text-brand-700 dark:text-brand-300 hover:underline shrink-0"
            >
              {CATALOG_TEXT.catalogLink}
              <ArrowUpRight className="w-4 h-4" />
            </a>
          }
        >
          {CATALOG_TEXT.similarTitle}
        </SectionTitle>
        <Suspense fallback={<div className="h-40 rounded-2xl bg-slate-100 dark:bg-[#141418] animate-pulse" />}>
          <CatalogRecommendations excludeSlug={excludeSlug} productId={productId} category={category} />
        </Suspense>
      </section>
    </div>
  );
};

export default CatalogProductExtras;
