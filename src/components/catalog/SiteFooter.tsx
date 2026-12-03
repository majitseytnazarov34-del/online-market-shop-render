import React, { useRef } from 'react';
import { BrandLogo } from './BrandLogo.tsx';
import { useBrand } from '../../brand/BrandContext.tsx';
import { PARTNER_APPLY_PATH, PARTNER_LOGIN_PATH, VENDOR_APPLY_PATH } from '../../lib/siteLinks.ts';
import { CATALOG_TEXT } from './catalogText.ts';

interface SiteFooterProps {
  /** 5 quick taps on the copyright line open the hidden admin login */
  onSecretAdminOpen?: () => void;
  onVendorLogin?: () => void;
}

export const SiteFooter: React.FC<SiteFooterProps> = ({ onSecretAdminOpen, onVendorLogin }) => {
  const { brandName } = useBrand();
  const countRef = useRef(0);
  const lastRef = useRef(0);
  const year = new Date().getFullYear();

  const handleSecretClick = () => {
    if (!onSecretAdminOpen) return;
    const now = Date.now();
    countRef.current = now - lastRef.current > 1500 ? 1 : countRef.current + 1;
    lastRef.current = now;
    if (countRef.current >= 5) {
      countRef.current = 0;
      onSecretAdminOpen();
    }
  };

  const linkCls = 'text-sm text-slate-600 dark:text-zinc-400 hover:text-brand-700 dark:hover:text-brand-400';

  return (
    <footer className="mt-12 bg-white dark:bg-[#141418] border-t border-slate-200/80 dark:border-white/[0.07]">
      <div className="max-w-6xl mx-auto px-4 py-8 grid gap-8 sm:grid-cols-3">
        <div>
          <BrandLogo />
          <p className="mt-3 text-sm text-slate-500 dark:text-zinc-400 leading-relaxed">{CATALOG_TEXT.heroSubtitle}</p>
        </div>
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">{CATALOG_TEXT.forPartners}</h4>
          <ul className="space-y-2">
            <li><a href={PARTNER_APPLY_PATH} className={linkCls}>{CATALOG_TEXT.cpaApply}</a></li>
            <li><a href={PARTNER_LOGIN_PATH} className={linkCls}>{CATALOG_TEXT.cpaLogin}</a></li>
          </ul>
        </div>
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">{CATALOG_TEXT.forVendors}</h4>
          <ul className="space-y-2">
            <li><a href={VENDOR_APPLY_PATH} className={linkCls}>{CATALOG_TEXT.vendorApply}</a></li>
            {onVendorLogin && (
              <li>
                <button type="button" onClick={onVendorLogin} className={`${linkCls} text-left`}>
                  {CATALOG_TEXT.vendorLogin}
                </button>
              </li>
            )}
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-100 dark:border-[#2e2f36]">
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400 dark:text-zinc-500">
          <p onClick={handleSecretClick} className="select-none cursor-default py-1" data-testid="footer-copyright">
            {brandName} © {year}. {CATALOG_TEXT.rights}
          </p>
          <div className="flex items-center gap-3">
            <span>{CATALOG_TEXT.privacy}</span>
            <span aria-hidden="true">•</span>
            <span>{CATALOG_TEXT.terms}</span>
            <span aria-hidden="true">•</span>
            <span>{CATALOG_TEXT.guarantee}</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
