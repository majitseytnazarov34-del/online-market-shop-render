import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, PhoneCall, Sparkles, X } from 'lucide-react';
import { uz } from '../../i18n/translations/uz.ts';
import { OwnerStreamCta } from '../../types/index.ts';
import type { TranslationDictionary } from '../../i18n/types';
import { normalizeAutoRedirectSeconds, resolveSuccessModalActions } from '../../lib/leadValidation.ts';
import { AutoRedirectBar } from './AutoRedirectBar.tsx';

interface OrderModalSuccessProps {
  leadUuid?: string;
  customerName: string;
  phoneNumber: string;
  productTitle: string;
  price: number;
  currency: string;
  selectedSize?: string | null;
  quantity?: number;
  region?: string | null;
  sourceType?: 'direct' | 'affiliate';
  ownerStreamCta?: OwnerStreamCta | null;
  /** Explicit texts (Karakalpak owner-stream landing); default Uzbek */
  translations?: TranslationDictionary;
  onClose: () => void;
}

export const OrderModalSuccess: React.FC<OrderModalSuccessProps> = ({
  sourceType = 'direct',
  ownerStreamCta = null,
  translations,
  onClose,
}) => {
  const t = translations ?? uz;
  // "Sayt" streams send the buyer to our catalog: own countdown / note texts
  const isSiteTarget = ownerStreamCta?.redirectTarget === 'site';
  const { showOwnerStreamCta, safeSocialUrl, showConfirmButton } = resolveSuccessModalActions(
    sourceType,
    ownerStreamCta
  );

  // Site-owner stream auto redirect (only when the stream has it enabled and the link is safe)
  const redirectSeconds =
    showOwnerStreamCta && safeSocialUrl && ownerStreamCta?.autoRedirectSeconds
      ? normalizeAutoRedirectSeconds(ownerStreamCta.autoRedirectSeconds)
      : null;
  const [remainingMs, setRemainingMs] = useState(redirectSeconds ? redirectSeconds * 1000 : 0);
  const [redirectCancelled, setRedirectCancelled] = useState(false);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (!redirectSeconds || !safeSocialUrl) return;
    const deadline = Date.now() + redirectSeconds * 1000;
    const cancel = () => {
      cancelledRef.current = true;
      setRedirectCancelled(true);
    };
    // Leaving the page (tab hidden, app switch, back navigation) stops the timer
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') cancel();
    };
    window.addEventListener('pagehide', cancel);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(() => {
      if (cancelledRef.current) {
        window.clearInterval(timer);
        return;
      }
      const left = deadline - Date.now();
      setRemainingMs(Math.max(0, left));
      if (left <= 0) {
        window.clearInterval(timer);
        cancelledRef.current = true;
        // Same-tab navigation: works in iOS Safari and in-app browsers (no popup blocking)
        window.location.assign(safeSocialUrl);
      }
    }, 100);
    return () => {
      cancelledRef.current = true;
      window.clearInterval(timer);
      window.removeEventListener('pagehide', cancel);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [redirectSeconds, safeSocialUrl]);

  useEffect(() => {
    // Confetti library is loaded only when an order succeeds (kept out of the landing bundle)
    let cancelled = false;
    import('canvas-confetti')
      .then(({ default: confetti }) => {
        if (cancelled) return;
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#6D1A36', '#8C2446', '#E896AF', '#FDF2F5'],
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/55 dark:bg-[#0F0F12]/85 backdrop-blur-md">
      <div className="relative w-full max-w-md max-h-[92vh] overflow-y-auto bg-white dark:bg-[#222227] border border-emerald-300 dark:border-emerald-500/45 rounded-3xl p-5 sm:p-7 shadow-2xl shadow-black/25 dark:shadow-black/50 text-slate-900 dark:text-[#F4F4F6] text-center">
        <button
          type="button"
          onClick={onClose}
          aria-label={t.common.close}
          className="absolute top-3.5 right-3.5 text-slate-500 hover:text-slate-900 dark:text-[#D1D5DB] dark:hover:text-white min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-[#2d2e35] dark:hover:bg-[#3a3c45] transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {redirectSeconds && !redirectCancelled && ownerStreamCta && (
          <div className="pr-11">
            <AutoRedirectBar
              totalSeconds={redirectSeconds}
              remainingMs={remainingMs}
              sentLabel={t.successModal.autoRedirectSent}
              countdownTemplate={isSiteTarget ? t.successModal.siteRedirectCountdown : t.successModal.autoRedirectCountdown}
              networkName={ownerStreamCta.socialNetworkName}
            />
          </div>
        )}

        <div className="w-16 h-16 sm:w-18 sm:h-18 bg-emerald-50 dark:bg-emerald-500/20 border-2 border-emerald-500 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="w-9 h-9 sm:w-10 sm:h-10" />
        </div>

        <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight mb-5">
          {t.successModal.title}
        </h3>

        <div
          className={`bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-700/50 rounded-xl p-3.5 text-sm sm:text-base text-emerald-800 dark:text-emerald-200 font-medium flex items-start gap-2.5 text-left leading-snug ${
            showOwnerStreamCta ? 'mb-3.5' : showConfirmButton ? 'mb-6' : 'mb-0'
          }`}
        >
          <PhoneCall className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>{t.successModal.operatorNote}</span>
        </div>

        {showOwnerStreamCta && ownerStreamCta && safeSocialUrl ? (
          <>
            <div className="bg-brand-50 dark:bg-brand-500/10 border border-brand-200 dark:border-brand-500/35 rounded-xl p-3.5 text-sm text-brand-900 dark:text-brand-200 font-medium flex items-start gap-2.5 mb-5 text-left leading-snug">
              <Sparkles className="w-5 h-5 text-brand-700 dark:text-brand-400 shrink-0 mt-0.5" />
              {isSiteTarget ? (
                <span data-testid="site-redirect-note">{t.successModal.siteRedirectNote}</span>
              ) : (
                <span>
                  {t.successModal.ownerStreamExtraPrefix}
                  <strong className="font-bold text-brand-950 dark:text-brand-100">
                    {ownerStreamCta.socialNetworkName}
                  </strong>
                  {t.successModal.ownerStreamExtraSuffix}
                </span>
              )}
            </div>

            <a
              href={safeSocialUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={e => {
                cancelledRef.current = true;
                if (redirectSeconds) {
                  // Auto-redirect streams: go right away in the same tab (reliable in in-app browsers)
                  e.preventDefault();
                  window.location.assign(safeSocialUrl);
                  return;
                }
                setTimeout(onClose, 120);
              }}
              className="w-full min-h-[52px] py-3.5 px-6 rounded-2xl bg-gradient-to-r from-brand-600 to-brand-800 hover:from-brand-500 hover:to-brand-700 text-white font-extrabold text-base tracking-wide shadow-lg shadow-brand-700/20 active:scale-[0.98] transition flex items-center justify-center gap-2"
            >
              <span>{ownerStreamCta.ctaButtonText}</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
          </>
        ) : showConfirmButton ? (
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[52px] py-3.5 px-6 rounded-2xl bg-gradient-to-r from-brand-600 to-brand-800 hover:from-brand-500 hover:to-brand-700 text-white font-extrabold text-base tracking-wide shadow-lg shadow-brand-700/20 active:scale-[0.98] transition cursor-pointer"
          >
            {t.successModal.confirmButton}
          </button>
        ) : null}
      </div>
    </div>
  );
};
