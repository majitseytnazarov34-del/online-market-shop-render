import React from 'react';
import { isCpaCode } from '../../lib/slugRules.ts';

/**
 * Instant placeholder for ad landings (/promo/:slug, /lp/:slug, /p/:slug, /oqim/:code, ?stream=…) while the
 * product data loads. Mirrors the static skeleton in index.html (shown before any JavaScript runs), so the
 * buyer sees the page shape immediately instead of a white screen.
 */
export const LandingSkeleton: React.FC = () => (
  <div
    className="min-h-[100dvh] w-full bg-[#F8F9FA] dark:bg-[#0F0F12] flex justify-center"
    aria-busy="true"
    data-testid="landing-skeleton"
  >
    <div className="w-full max-w-[480px] bg-white dark:bg-[#141418] min-h-[100dvh]">
      <div className="h-[52px] border-b border-slate-200 dark:border-white/[0.08] px-3 flex items-center">
        <div className="h-6 w-32 rounded-md bg-slate-200 dark:bg-white/10 animate-pulse" />
      </div>
      <div className="aspect-square w-full bg-slate-200 dark:bg-white/[0.06] animate-pulse" />
      <div className="px-3.5 pt-4 space-y-3">
        <div className="h-24 rounded-2xl bg-slate-100 dark:bg-white/[0.05] animate-pulse" />
        <div className="h-4 w-3/4 rounded bg-slate-100 dark:bg-white/[0.05] animate-pulse" />
        <div className="h-4 w-1/2 rounded bg-slate-100 dark:bg-white/[0.05] animate-pulse" />
      </div>
    </div>
  </div>
);

/** Same rule as the inline script in index.html: is this address an ad landing? */
export function isLandingLocation(pathname: string, search: string): boolean {
  if (/^\/(promo|lp|p|oqim)\/[^/]+/.test(pathname)) return true;
  // CPA product code at the top level: /kjv-aqz
  const top = /^\/([a-z]+(?:-[a-z]+)*)\/?$/.exec(pathname);
  if (top && isCpaCode(top[1])) return true;
  const params = new URLSearchParams(search);
  return Boolean(params.get('stream') || params.get('p'));
}
