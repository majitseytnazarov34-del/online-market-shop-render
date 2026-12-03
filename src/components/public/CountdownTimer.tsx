import React, { useState, useEffect, useCallback } from 'react';
import { uz } from '../../i18n/translations/uz.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import type { TranslationDictionary } from '../../i18n/types';

interface CountdownTimerProps {
  expiryDate: string | null;
  enabled: boolean;
  evergreenEnabled?: boolean;
  expiredMessage: string;
  productKey?: string | number;
  useContextLanguage?: boolean;
  /** Explicit texts (Karakalpak owner-stream landing); overrides the language choice */
  translations?: TranslationDictionary;
}

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isExpired: boolean;
}

// 24-hour rolling promotional urgency cycle ("qarmoq"): starts at 23:59:59 so it clearly reads within 24h
const EVERGREEN_24H_MS = 24 * 60 * 60 * 1000 - 1000;

function getOrRoll24hCycleTarget(storageKey: string): number {
  const now = Date.now();
  try {
    const raw = window.localStorage.getItem(storageKey);
    const parsed = raw ? Number(raw) : 0;
    if (Number.isFinite(parsed) && parsed > now + 1000 && parsed - now <= 24 * 60 * 60 * 1000) {
      return parsed;
    }
    const nextTarget = now + EVERGREEN_24H_MS;
    window.localStorage.setItem(storageKey, String(nextTarget));
    return nextTarget;
  } catch {
    const remainder = EVERGREEN_24H_MS - (now % EVERGREEN_24H_MS);
    return now + (remainder > 1000 ? remainder : EVERGREEN_24H_MS);
  }
}

const CountdownNumber: React.FC<{ value: number; className?: string; animateKey?: number }> = ({
  value,
  className = '',
  animateKey,
}) => {
  const padded = String(Math.max(0, Math.min(99, value))).padStart(2, '0');
  return (
    <span
      key={animateKey}
      style={{ fontVariantNumeric: 'tabular-nums' }}
      className={`inline-block font-mono text-2xl sm:text-[26px] font-black leading-none tracking-tight tabular-nums select-none ${
        animateKey !== undefined ? 'animate-seconds-cue' : ''
      } ${className}`}
    >
      {padded}
    </span>
  );
};

export const CountdownTimer: React.FC<CountdownTimerProps> = ({
  expiryDate,
  enabled,
  evergreenEnabled = false,
  expiredMessage,
  productKey = 'default',
  useContextLanguage = false,
  translations,
}) => {
  const { t: contextT } = useLanguage();
  const t = translations ?? (useContextLanguage ? contextT : uz);
  const storageKey = `oms_evergreen_24h_${String(productKey)}`;

  const calculateTimeLeft = useCallback((): TimeLeft => {
    const now = Date.now();

    if (evergreenEnabled) {
      let target = getOrRoll24hCycleTarget(storageKey);
      let difference = target - now;

      if (difference <= 1000) {
        const freshTarget = now + EVERGREEN_24H_MS;
        try {
          window.localStorage.setItem(storageKey, String(freshTarget));
        } catch {
          // ignore storage restrictions
        }
        target = freshTarget;
        difference = target - now;
      }

      return {
        days: Math.floor(difference / (1000 * 60 * 60 * 24)),
        hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
        minutes: Math.floor((difference / 1000 / 60) % 60),
        seconds: Math.floor((difference / 1000) % 60),
        isExpired: false,
      };
    }

    if (!expiryDate) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: false };
    }

    const target = new Date(expiryDate).getTime();
    const difference = target - now;

    if (!Number.isFinite(target) || difference <= 0) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true };
    }

    return {
      days: Math.floor(difference / (1000 * 60 * 60 * 24)),
      hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
      minutes: Math.floor((difference / 1000 / 60) % 60),
      seconds: Math.floor((difference / 1000) % 60),
      isExpired: false,
    };
  }, [expiryDate, evergreenEnabled, storageKey]);

  const [timeLeft, setTimeLeft] = useState<TimeLeft>(calculateTimeLeft);

  useEffect(() => {
    if (!enabled) return;
    if (!evergreenEnabled && !expiryDate) return;

    setTimeLeft(calculateTimeLeft());
    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft());
    }, 1000);

    return () => clearInterval(timer);
  }, [enabled, evergreenEnabled, expiryDate, calculateTimeLeft]);

  if (!enabled) return null;
  if (!evergreenEnabled && !expiryDate) return null;

  if (!evergreenEnabled && timeLeft.isExpired) {
    const isDefaultExpired =
      !expiredMessage ||
      expiredMessage === 'Ushbu taklif muddati tugadi!' ||
      expiredMessage === 'Ushbu aksiya muddati tugadi!';
    return (
      <div className="bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-200 px-4 py-3 rounded-2xl text-center text-sm font-medium my-4 backdrop-blur-sm shadow-inner">
        {isDefaultExpired ? t.timer.expired : expiredMessage}
      </div>
    );
  }

  return (
    <div className="w-full relative overflow-hidden bg-brand-50 dark:bg-[#2A121B] border border-brand-600/90 dark:border-brand-400/50 rounded-2xl p-3.5 sm:p-4 my-4 shadow-md dark:shadow-xl">
      {/* Subtle Top Accent Highlight */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-brand-600/50 via-brand-700 to-brand-600/50 dark:from-brand-500/35 dark:via-brand-400 dark:to-brand-500/35" />

      {/* Heading with Lively Smooth Animated Curved Arrow */}
      <div className="relative z-10 flex items-center justify-center gap-2 mb-3.5">
        <svg
          viewBox="0 0 36 36"
          fill="none"
          aria-hidden="true"
          className="w-7 h-7 sm:w-8 sm:h-8 text-brand-700 dark:text-brand-300 shrink-0 -mb-1 animate-arrow-gentle opacity-100"
        >
          <path
            d="M28 5C18 4 11 12 12 27"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M6.5 22.5L12 29L18 23"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="text-sm sm:text-base font-extrabold italic text-slate-950 dark:text-white tracking-wide leading-tight text-center opacity-100">
          {t.timer.endingBadge}
        </span>
      </div>

      {/* High-Contrast Tabular Countdown Grid */}
      <div className="relative z-10 grid grid-cols-4 gap-1.5 sm:gap-2.5 text-center">
        <div className="bg-white dark:bg-[#17171C] border border-brand-200 dark:border-brand-500/25 rounded-xl py-2.5 px-1 shadow-xs min-w-0 flex flex-col items-center justify-center">
          <CountdownNumber
            value={timeLeft.days}
            className="text-brand-700 dark:text-brand-400"
          />
          <div className="text-[10px] text-slate-800 dark:text-zinc-200 uppercase font-bold tracking-wider mt-1.5 truncate w-full px-1">
            {t.timer.days}
          </div>
        </div>

        <div className="bg-white dark:bg-[#17171C] border border-brand-200 dark:border-brand-500/25 rounded-xl py-2.5 px-1 shadow-xs min-w-0 flex flex-col items-center justify-center">
          <CountdownNumber
            value={timeLeft.hours}
            className="text-brand-700 dark:text-brand-400"
          />
          <div className="text-[10px] text-slate-800 dark:text-zinc-200 uppercase font-bold tracking-wider mt-1.5 truncate w-full px-1">
            {t.timer.hours}
          </div>
        </div>

        <div className="bg-white dark:bg-[#17171C] border border-brand-200 dark:border-brand-500/25 rounded-xl py-2.5 px-1 shadow-xs min-w-0 flex flex-col items-center justify-center">
          <CountdownNumber
            value={timeLeft.minutes}
            className="text-brand-700 dark:text-brand-400"
          />
          <div className="text-[10px] text-slate-800 dark:text-zinc-200 uppercase font-bold tracking-wider mt-1.5 truncate w-full px-1">
            {t.timer.minutes}
          </div>
        </div>

        <div className="bg-brand-100/80 dark:bg-[#17171C] border-2 border-brand-700 dark:border-brand-400/80 rounded-xl py-2.5 px-1 shadow-xs dark:shadow-[0_0_14px_rgba(176,58,98,0.22)] min-w-0 flex flex-col items-center justify-center">
          <CountdownNumber
            value={timeLeft.seconds}
            animateKey={timeLeft.seconds}
            className="text-brand-900 dark:text-brand-300"
          />
          <div className="text-[10px] text-brand-900 dark:text-brand-300 uppercase font-extrabold tracking-wider mt-1.5 truncate w-full px-1">
            {t.timer.seconds}
          </div>
        </div>
      </div>
    </div>
  );
};
