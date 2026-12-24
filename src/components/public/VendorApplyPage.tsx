import React, { useState } from 'react';
import {
  Store,
  User,
  Phone,
  Send,
  Package,
  Briefcase,
  Banknote,
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowLeft,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { formatUzbekPhoneInput } from '../../lib/leadValidation.ts';
import { validateVendorFormInput } from '../../lib/productCatalog.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useBrand } from '../../brand/BrandContext.tsx';
import { KARVON_LOGO, isKarvonBrand } from '../../brand/karvonLogo.ts';
import { LanguageSwitcher } from '../common/LanguageSwitcher.tsx';
import { ThemeSwitcher } from '../common/ThemeSwitcher.tsx';

interface AppliedVendorSummary {
  storeName: string;
  ownerFullName: string;
  phone: string;
  telegram: string;
  productNotes: string;
  marketplaceExperience?: string;
  startingCapital?: string;
  status: string;
}

export const VendorApplyPage: React.FC = () => {
  const { t } = useLanguage();
  const { brandName } = useBrand();

  const [ownerFullName, setOwnerFullName] = useState('');
  const [phone, setPhone] = useState('+998 ');
  const [telegram, setTelegram] = useState('');
  const [productNotes, setProductNotes] = useState('');
  const [marketplaceExperience, setMarketplaceExperience] = useState('');
  const [startingCapital, setStartingCapital] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittedVendor, setSubmittedVendor] = useState<AppliedVendorSummary | null>(null);

  const resetForm = () => {
    setOwnerFullName('');
    setPhone('+998 ');
    setTelegram('');
    setProductNotes('');
    setMarketplaceExperience('');
    setStartingCapital('');
    setAgreedToTerms(false);
    setErrorMessage(null);
    setSubmittedVendor(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!agreedToTerms) {
      setErrorMessage(t.vendors.errTermsRequired);
      return;
    }

    const validation = validateVendorFormInput(
      {
        ownerFullName,
        phone,
        telegram,
        productNotes,
        marketplaceExperience,
        startingCapital,
        agreedToTerms,
      },
      { isSelfApplication: true }
    );

    if (!validation.valid) {
      if (validation.errorCode === 'TELEGRAM') {
        setErrorMessage(t.vendors.errTelegramRequired);
      } else if (validation.errorCode === 'PRODUCT_NOTES') {
        setErrorMessage(t.vendors.errProductsRequired);
      } else {
        setErrorMessage(validation.message);
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiRequest<{
        success: boolean;
        vendor: AppliedVendorSummary;
      }>('/api/vendors/apply', {
        method: 'POST',
        body: JSON.stringify(validation.data),
      });

      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel('oms_vendors_channel');
          ch.postMessage({ type: 'VENDOR_APPLIED', storeName: res.vendor.storeName });
          ch.close();
        }
      } catch {
        // Ignore BroadcastChannel unavailability
      }

      setSubmittedVendor(res.vendor);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setErrorMessage(err.message || t.common.errorOccurred);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#0F0F12] text-slate-900 dark:text-zinc-100 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Header */}
      <header className="flex items-center justify-between gap-3 max-w-3xl w-full mx-auto">
        <div className="flex items-center gap-2.5 min-w-0">
          {isKarvonBrand(brandName) ? (
            <img src={KARVON_LOGO.icon} alt="" width={36} height={36} decoding="async" className="w-9 h-9 rounded-xl shadow-lg shadow-black/20 shrink-0" />
          ) : (
            <div className="w-9 h-9 rounded-xl bg-brand-700 flex items-center justify-center text-white font-black shadow-lg shadow-brand-700/20 shrink-0">
              <Store className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <span className="text-sm font-black tracking-tight text-slate-900 dark:text-white block leading-none truncate">
              {brandName}
            </span>
            <span className="text-[11px] text-brand-700 dark:text-brand-400 font-semibold truncate block mt-0.5">
              {t.vendors.publicApplySubtitle}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <a
            href="/"
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] text-[11px] font-bold text-slate-700 dark:text-zinc-200 hover:border-brand-700/60 inline-flex items-center gap-1 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.vendors.publicApplyBackShopBtn}</span>
          </a>
          <ThemeSwitcher compact iconOnlyOnMobile />
          <LanguageSwitcher compact />
        </div>
      </header>

      {/* Main Card */}
      <main className="w-full max-w-2xl mx-auto my-6 sm:my-8 bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl p-5 sm:p-8 shadow-xl dark:shadow-2xl">
        {submittedVendor ? (
          <div className="text-center py-6 space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-brand-50 dark:bg-brand-500/15 border border-brand-200 dark:border-brand-500/30 text-xs font-bold text-brand-700 dark:text-brand-300">
                <Clock className="w-3.5 h-3.5" />
                <span>{t.vendors.publicApplySuccessBadge}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white pt-1">
                {t.vendors.publicApplySuccessTitle}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 leading-relaxed max-w-lg mx-auto">
                {t.vendors.publicApplySuccessDesc}
              </p>
            </div>

            <div className="bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] rounded-2xl p-4 text-left text-xs space-y-2 max-w-md mx-auto">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-zinc-400">{t.vendors.applyNameLabel.replace(' *', '')}:</span>
                <span className="font-bold text-slate-900 dark:text-white">{submittedVendor.ownerFullName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-zinc-400">{t.vendors.applyPhoneLabel.replace(' *', '')}:</span>
                <span className="font-mono text-brand-700 dark:text-brand-300">{submittedVendor.phone}</span>
              </div>
              {submittedVendor.telegram && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-zinc-400">Telegram:</span>
                  <span className="font-semibold text-slate-800 dark:text-zinc-200">{submittedVendor.telegram}</span>
                </div>
              )}
              <div className="pt-1 border-t border-slate-200 dark:border-[#2e2f36]">
                <span className="text-slate-500 dark:text-zinc-400 block mb-0.5">
                  {t.vendors.applyProductsLabel.replace(' *', '')}:
                </span>
                <span className="font-medium text-slate-800 dark:text-zinc-200 whitespace-pre-wrap break-words">
                  {submittedVendor.productNotes}
                </span>
              </div>
              {submittedVendor.startingCapital && (
                <div className="flex justify-between gap-2 pt-1 border-t border-slate-200 dark:border-[#2e2f36]">
                  <span className="text-slate-500 dark:text-zinc-400">UZS:</span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {submittedVendor.startingCapital}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2 max-w-md mx-auto">
              <a
                href="/"
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-600 text-white font-black text-xs inline-flex items-center justify-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t.vendors.publicApplyBackShopBtn}</span>
              </a>
              <button
                type="button"
                onClick={resetForm}
                className="px-4 min-h-[44px] py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-700 dark:text-zinc-200 font-semibold text-xs cursor-pointer"
              >
                {t.vendors.publicApplyAnotherBtn}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-5">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
                <Store className="w-6 h-6 text-brand-700 shrink-0" />
                <span>{t.vendors.publicApplyTitle}</span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                {t.vendors.publicApplyDesc}
              </p>
            </div>

            {errorMessage && (
              <div className="mb-5 p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-xs text-red-700 dark:text-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* 1. Ism * */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-brand-700 dark:text-brand-400" />
                  <span>{t.vendors.applyNameLabel}</span>
                </label>
                <input
                  type="text"
                  required
                  value={ownerFullName}
                  onChange={e => setOwnerFullName(e.target.value)}
                  placeholder={t.vendors.applyNamePlaceholder}
                  className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-brand-700"
                />
              </div>

              {/* 2. Telefon raqam * & 3. Telegram username * */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-brand-700 dark:text-brand-400" />
                    <span>{t.vendors.applyPhoneLabel}</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={e => setPhone(formatUzbekPhoneInput(e.target.value))}
                    placeholder={t.vendors.phonePlaceholder}
                    className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-brand-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5 flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5 text-brand-700 dark:text-brand-400" />
                    <span>{t.vendors.applyTelegramLabel}</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={telegram}
                    onChange={e => setTelegram(e.target.value)}
                    placeholder={t.vendors.applyTelegramPlaceholder}
                    className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-brand-700"
                  />
                </div>
              </div>

              {/* 4. Mahsulot nomlari yoki havolalari * */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-brand-700 dark:text-brand-400" />
                  <span>{t.vendors.applyProductsLabel}</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={productNotes}
                  onChange={e => setProductNotes(e.target.value)}
                  placeholder={t.vendors.applyProductsPlaceholder}
                  className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-brand-700"
                />
              </div>

              {/* 5. Marketplace yoki CPA’da tajribangiz bormi? (ixtiyoriy) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5 flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-brand-700 dark:text-brand-400" />
                  <span>{t.vendors.applyExperienceLabel}</span>
                </label>
                <input
                  type="text"
                  value={marketplaceExperience}
                  onChange={e => setMarketplaceExperience(e.target.value)}
                  placeholder={t.vendors.applyExperiencePlaceholder}
                  className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-brand-700"
                />
              </div>

              {/* 6. Oborotingiz qancha yoki qancha pul bilan boshlamoqchisiz? (ixtiyoriy, UZS) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5 flex items-center gap-1.5">
                  <Banknote className="w-3.5 h-3.5 text-brand-700 dark:text-brand-400" />
                  <span>{t.vendors.applyCapitalLabel}</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={startingCapital}
                    onChange={e => setStartingCapital(e.target.value)}
                    placeholder={t.vendors.applyCapitalPlaceholder}
                    className="w-full min-h-[44px] bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl pl-3.5 pr-14 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-brand-700"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-black text-brand-700 dark:text-brand-400 bg-brand-700/15 px-2 py-0.5 rounded-md pointer-events-none">
                    {t.vendors.applyCapitalUnit}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed bg-slate-50 dark:bg-[#141417] border border-slate-200 dark:border-[#2e2f36] rounded-xl px-3.5 py-2.5">
                {t.vendors.applySecNote}
              </p>

              {/* Terms Checkbox */}
              <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-brand-50/70 dark:bg-brand-500/10 border border-brand-200 dark:border-brand-500/30 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={agreedToTerms}
                  onChange={e => setAgreedToTerms(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-brand-700 rounded shrink-0"
                />
                <span className="text-xs text-slate-700 dark:text-brand-100 leading-snug font-medium">
                  {t.vendors.publicApplyTermsLabel}
                </span>
              </label>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] rounded-2xl bg-brand-700 hover:bg-brand-600 text-white font-black text-xs sm:text-sm tracking-wide shadow-lg shadow-brand-700/20 transition disabled:opacity-60 cursor-pointer"
              >
                {isSubmitting ? t.common.saving : t.vendors.publicApplySubmitBtn}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-[#2e2f36] text-center text-xs text-slate-500 dark:text-zinc-400">
              <span>{t.vendors.publicApplyPartnerPrompt} </span>
              <a
                href="/partner?apply=1"
                className="font-bold text-brand-700 dark:text-brand-400 hover:underline"
              >
                {t.vendors.publicApplyPartnerCta}
              </a>
            </div>
          </>
        )}
      </main>

      <footer className="text-center text-[11px] text-slate-500 dark:text-zinc-500">
        {brandName} © {new Date().getFullYear()}
      </footer>
    </div>
  );
};
