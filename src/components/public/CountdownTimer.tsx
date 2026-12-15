import React, { useState, useEffect, useCallback, useId, useRef } from 'react';
import { uz } from '../../i18n/translations/uz.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import type { TranslationDictionary } from '../../i18n/types';
import {
  normalizeTimerAccent,
  normalizeTimerMode,
  normalizeTimerStyle,
  padTimerValue,
  splitTimerUnits,
  type TimerStyle,
  type TimerUnit,
} from '../../lib/timerStyles.ts';

interface CountdownTimerProps {
  expiryDate: string | null;
  enabled: boolean;
  evergreenEnabled?: boolean;
  expiredMessage: string;
  productKey?: string | number;
  useContextLanguage?: boolean;
  /** Explicit texts (Karakalpak owner-stream landing); overrides the language choice */
  translations?: TranslationDictionary;
  /** Look id (see src/lib/timerStyles.ts); default = the site's "promo-arrow" timer */
  timerStyle?: string;
  /** Shown units: dh | dhm | dhms | hms | ms */
  timerMode?: string;
  /** 'brand' (burgundy) | 'blue' */
  timerAccent?: string;
  /**
   * Page templates draw their own look; the countdown itself (end date, 24h evergreen cycle,
   * expired message) stays exactly the same as the built-in looks.
   */
  render?: {
    running: (units: TimerUnit[], labelOf: (u: TimerUnit) => string, heading: string) => React.ReactNode;
    expired: (message: string) => React.ReactNode;
  };
}

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  /** Remaining milliseconds (drives the unit split of the chosen mode) */
  remainingMs: number;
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

type AnimKind = 'slide-down' | 'slide-up' | 'flip' | 'fade' | 'none';

/** Remembers the previous text so a change can be animated; `key` bumps on each change. */
function useChange(text: string): { prev: string | null; key: number } {
  const ref = useRef({ last: text, prev: null as string | null, key: 0 });
  if (ref.current.last !== text) {
    ref.current = { last: text, prev: ref.current.last, key: ref.current.key + 1 };
  }
  return { prev: ref.current.prev, key: ref.current.key };
}

/** Odometer number: the new value slides in (from the top for "down", from below for "up") while the old one leaves. */
const SlideNumber: React.FC<{ text: string; dir?: 'down' | 'up' }> = ({ text, dir = 'down' }) => {
  const { prev, key } = useChange(text);
  if (prev === null) return <span className="tm-slide"><span className="tm-slide-track"><span>{text}</span></span></span>;
  return (
    <span className="tm-slide" aria-label={text}>
      <span key={key} className={`tm-slide-track ${dir === 'down' ? 'tm-slide-down' : 'tm-slide-up'}`} aria-hidden="true">
        {dir === 'down' ? (
          <>
            <span>{text}</span>
            <span>{prev}</span>
          </>
        ) : (
          <>
            <span>{prev}</span>
            <span>{text}</span>
          </>
        )}
      </span>
    </span>
  );
};

const AnimatedNumber: React.FC<{ text: string; anim: AnimKind }> = ({ text, anim }) => {
  const { key } = useChange(text);
  if (anim === 'slide-down' || anim === 'slide-up') return <SlideNumber text={text} dir={anim === 'slide-down' ? 'down' : 'up'} />;
  if (anim === 'none' || key === 0) return <span>{text}</span>;
  return (
    <span key={key} className={anim === 'flip' ? 'tm-flip' : 'tm-fade'}>
      {text}
    </span>
  );
};

/** Digits with a ghost copy behind them; the ghost pops on every change ("layered" look). */
const LayeredNumber: React.FC<{ text: string }> = ({ text }) => {
  const { key } = useChange(text);
  return (
    <span className="tm-layered">
      <span key={key} className={`tm-layered-ghost ${key ? 'tm-pop' : ''}`} aria-hidden="true">
        {text}
      </span>
      <span className="relative">{text}</span>
    </span>
  );
};

const NUM = 'font-black tabular-nums leading-none select-none';
const LABEL = 'text-[10px] sm:text-[11px] font-semibold text-slate-600 dark:text-zinc-300 truncate max-w-full';

interface BodyProps {
  style: TimerStyle;
  units: TimerUnit[];
  labelOf: (u: TimerUnit) => string;
}

/** Row of unit columns sharing the width equally. */
const Columns: React.FC<{ count: number; gap?: string; children: React.ReactNode }> = ({ count, gap = 'gap-2 sm:gap-3', children }) => (
  <div className={`grid ${gap} justify-center mx-auto`} style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`, maxWidth: count * 96 }}>
    {children}
  </div>
);

/** Ring (7) / pie (8) progress circle for one unit. */
const ProgressCircle: React.FC<{ unit: TimerUnit; text: string; variant: 'ring' | 'pie' }> = ({ unit, text, variant }) => {
  const frac = Math.max(0, Math.min(1, unit.value / unit.max));
  if (variant === 'pie') {
    const deg = Math.round(frac * 360);
    return (
      <div
        className="relative w-[58px] h-[58px] sm:w-[66px] sm:h-[66px] rounded-full mx-auto flex items-center justify-center shadow-sm"
        style={{ background: `conic-gradient(var(--tm-accent) 0deg ${deg}deg, #2b2d33 ${deg}deg 360deg)`, transition: 'background 0.6s ease' }}
      >
        <span className={`${NUM} text-xl sm:text-2xl text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]`}>
          <AnimatedNumber text={text} anim="fade" />
        </span>
      </div>
    );
  }
  const r = 27;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative w-[58px] h-[58px] sm:w-[66px] sm:h-[66px] mx-auto">
      <svg viewBox="0 0 64 64" className="absolute inset-0 w-full h-full -rotate-90" aria-hidden="true">
        <circle cx="32" cy="32" r={r} fill="none" className="stroke-slate-200 dark:stroke-white/10" strokeWidth="4" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke="var(--tm-accent)"
          strokeWidth="5"
          strokeLinecap="round"
          className="tm-ring-arc"
          strokeDasharray={`${(frac * c).toFixed(2)} ${c.toFixed(2)}`}
        />
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center ${NUM} text-xl sm:text-2xl text-slate-800 dark:text-white`}>
        <AnimatedNumber text={text} anim="fade" />
      </span>
    </div>
  );
};

/** Circles joined by soft "bridges" (9, 10, 11): a gooey SVG backdrop with the numbers laid over it. */
const BridgedCircles: React.FC<BodyProps & { variant: 'solid' | 'outline' | 'layered' }> = ({ units, labelOf, variant }) => {
  const filterId = `tm-goo-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const D = 60;
  const G = 14;
  const n = units.length;
  const W = n * D + (n - 1) * G;
  const H = D + 8;
  const cy = H / 2;
  const cx = (i: number) => D / 2 + i * (D + G);
  const shapes = (r: number, neck: number) => (
    <>
      {units.map((u, i) => (
        <circle key={u.key} cx={cx(i)} cy={cy} r={r} />
      ))}
      {units.slice(1).map((u, i) => (
        <rect key={`b-${u.key}`} x={cx(i)} y={cy - neck / 2} width={D + G} height={neck} />
      ))}
    </>
  );
  return (
    <div className="mx-auto w-full" style={{ maxWidth: n * 86 }}>
      <div className="relative w-full" style={{ aspectRatio: `${W} / ${H}` }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 w-full h-full" aria-hidden="true">
          <defs>
            <filter id={filterId} x="-10%" y="-20%" width="120%" height="140%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="b" />
              <feColorMatrix in="b" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" />
            </filter>
          </defs>
          {variant === 'outline' ? (
            <>
              <g filter={`url(#${filterId})`} className="fill-slate-300 dark:fill-zinc-600">{shapes(D / 2, 16)}</g>
              <g filter={`url(#${filterId})`} className="fill-white dark:fill-[#17171C]">{shapes(D / 2 - 1.6, 12.8)}</g>
            </>
          ) : (
            <g filter={`url(#${filterId})`} style={{ fill: 'var(--tm-accent)' }}>{shapes(D / 2, 16)}</g>
          )}
        </svg>
        {units.map((u, i) => (
          <span
            key={u.key}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 ${NUM} text-xl sm:text-2xl ${
              variant === 'outline' ? 'text-slate-800 dark:text-white' : 'text-white'
            }`}
            style={{ left: `${(cx(i) / W) * 100}%` }}
          >
            {variant === 'layered' ? <LayeredNumber text={padTimerValue(u.value)} /> : <AnimatedNumber text={padTimerValue(u.value)} anim="fade" />}
          </span>
        ))}
      </div>
      <div className="relative w-full h-4 mt-1.5">
        {units.map((u, i) => (
          <span
            key={u.key}
            className={`absolute -translate-x-1/2 ${LABEL} uppercase tracking-wide text-[9px] sm:text-[10px]`}
            style={{ left: `${(cx(i) / W) * 100}%` }}
          >
            {labelOf(u)}
          </span>
        ))}
      </div>
    </div>
  );
};

/** Big digits separated by colons (4, 5). */
const ColonDigits: React.FC<BodyProps & { ruled: boolean }> = ({ units, labelOf, ruled }) => (
  <div className="flex items-start justify-center gap-0.5 sm:gap-1">
    {units.map((u, i) => (
      <React.Fragment key={u.key}>
        {i > 0 && <span className={`${NUM} text-[34px] sm:text-[40px] text-slate-900 dark:text-white pt-0.5`}>:</span>}
        <div className="flex flex-col items-center w-[58px] sm:w-[70px] shrink-0">
          <span className={`${NUM} text-[38px] sm:text-[44px] text-slate-900 dark:text-white`}>
            {ruled ? <AnimatedNumber text={padTimerValue(u.value)} anim="fade" /> : <SlideNumber text={padTimerValue(u.value)} dir="down" />}
          </span>
          <span
            className={
              ruled
                ? `${LABEL} uppercase tracking-[0.14em] text-[9px] sm:text-[10px] mt-2 pt-1.5 border-t border-slate-300 dark:border-white/15 w-full text-center`
                : `${LABEL} uppercase text-[9px] sm:text-[10px] mt-1`
            }
          >
            {labelOf(u)}
          </span>
        </div>
      </React.Fragment>
    ))}
  </div>
);

function TimerBody({ style, units, labelOf }: BodyProps) {
  const n = units.length;
  switch (style) {
    case 'accent-cards':
      return (
        <Columns count={n}>
          {units.map(u => (
            <div key={u.key} className="flex flex-col items-center min-w-0">
              <div className="relative w-full aspect-square max-w-[76px] rounded-lg tm-accent-bg flex items-center justify-center overflow-hidden shadow-sm">
                <span className={`${NUM} text-[28px] sm:text-[34px] text-white`}>
                  <AnimatedNumber text={padTimerValue(u.value)} anim="flip" />
                </span>
                <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-black/25" aria-hidden="true" />
              </div>
              <span className={`${LABEL} mt-1.5`}>{labelOf(u)}</span>
            </div>
          ))}
        </Columns>
      );
    case 'accent-digits':
      return (
        <Columns count={n}>
          {units.map(u => (
            <div key={u.key} className="flex flex-col items-center min-w-0">
              <span className={`${NUM} text-[38px] sm:text-[44px] tm-accent-text`}>{padTimerValue(u.value)}</span>
              <span className={`${LABEL} mt-1`}>{labelOf(u)}</span>
            </div>
          ))}
        </Columns>
      );
    case 'slide-cards':
      return (
        <Columns count={n}>
          {units.map(u => (
            <div key={u.key} className="w-full max-w-[84px] mx-auto rounded-lg tm-accent-bg flex flex-col items-center justify-center py-2.5 px-1 shadow-sm min-w-0">
              <span className={`${NUM} text-[26px] sm:text-[30px] text-white`}>
                <SlideNumber text={padTimerValue(u.value)} dir="up" />
              </span>
              <span className="text-[10px] sm:text-[11px] font-semibold text-white/90 mt-1 truncate max-w-full">{labelOf(u)}</span>
            </div>
          ))}
        </Columns>
      );
    case 'dark-digits':
      return <ColonDigits style={style} units={units} labelOf={labelOf} ruled={false} />;
    case 'dark-digits-ruled':
      return <ColonDigits style={style} units={units} labelOf={labelOf} ruled />;
    case 'ring':
    case 'pie':
      return (
        <Columns count={n}>
          {units.map(u => (
            <div key={u.key} className="flex flex-col items-center min-w-0">
              <ProgressCircle unit={u} text={padTimerValue(u.value)} variant={style} />
              <span className={`${LABEL} mt-1.5`}>{labelOf(u)}</span>
            </div>
          ))}
        </Columns>
      );
    case 'bridge-solid':
      return <BridgedCircles style={style} units={units} labelOf={labelOf} variant="solid" />;
    case 'bridge-outline':
      return <BridgedCircles style={style} units={units} labelOf={labelOf} variant="outline" />;
    case 'bridge-layered':
      return <BridgedCircles style={style} units={units} labelOf={labelOf} variant="layered" />;
    default:
      return null;
  }
}

export const CountdownTimer: React.FC<CountdownTimerProps> = ({
  expiryDate,
  enabled,
  evergreenEnabled = false,
  expiredMessage,
  productKey = 'default',
  useContextLanguage = false,
  translations,
  timerStyle,
  timerMode,
  timerAccent,
  render,
}) => {
  const style = normalizeTimerStyle(timerStyle);
  const mode = normalizeTimerMode(timerMode);
  const accent = normalizeTimerAccent(timerAccent);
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
        remainingMs: difference,
        isExpired: false,
      };
    }

    if (!expiryDate) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0, remainingMs: 0, isExpired: false };
    }

    const target = new Date(expiryDate).getTime();
    const difference = target - now;

    if (!Number.isFinite(target) || difference <= 0) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0, remainingMs: 0, isExpired: true };
    }

    return {
      days: Math.floor(difference / (1000 * 60 * 60 * 24)),
      hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
      minutes: Math.floor((difference / 1000 / 60) % 60),
      seconds: Math.floor((difference / 1000) % 60),
      remainingMs: difference,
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
    if (render) return <>{render.expired(isDefaultExpired ? t.timer.expired : expiredMessage)}</>;
    return (
      <div className="bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-200 px-4 py-3 rounded-2xl text-center text-sm font-medium my-4 backdrop-blur-sm shadow-inner">
        {isDefaultExpired ? t.timer.expired : expiredMessage}
      </div>
    );
  }

  const units = splitTimerUnits(timeLeft.remainingMs, mode);
  const labelOf = (u: TimerUnit) => t.timer[u.key];

  if (render) return <>{render.running(units, labelOf, t.timer.endingBadge)}</>;

  if (style === 'promo-arrow') {
    return (
      <div className={`tm-accent-${accent} w-full relative overflow-hidden bg-brand-50 dark:bg-brand-950 border border-brand-600/90 dark:border-brand-400/50 rounded-2xl p-3.5 sm:p-4 my-4 shadow-md dark:shadow-xl`} data-testid="countdown-timer" data-timer-style={style} data-timer-mode={mode}>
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
            <path d="M28 5C18 4 11 12 12 27" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M6.5 22.5L12 29L18 23" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-sm sm:text-base font-extrabold italic text-slate-950 dark:text-white tracking-wide leading-tight text-center opacity-100">
            {t.timer.endingBadge}
          </span>
        </div>

        {/* High-Contrast Tabular Countdown Grid */}
        <div className="relative z-10 grid gap-1.5 sm:gap-2.5 text-center" style={{ gridTemplateColumns: `repeat(${units.length}, minmax(0, 1fr))` }}>
          {units.map(u => {
            const isSeconds = u.key === 'seconds';
            return (
              <div
                key={u.key}
                className={
                  isSeconds
                    ? 'bg-brand-100/80 dark:bg-[#17171C] border-2 border-brand-700 dark:border-brand-400/80 rounded-xl py-2.5 px-1 shadow-xs dark:shadow-[0_0_14px_rgba(176,58,98,0.22)] min-w-0 flex flex-col items-center justify-center'
                    : 'bg-white dark:bg-[#17171C] border border-brand-200 dark:border-brand-500/25 rounded-xl py-2.5 px-1 shadow-xs min-w-0 flex flex-col items-center justify-center'
                }
              >
                <span
                  className={`font-mono text-2xl sm:text-[26px] font-black leading-none tracking-tight tabular-nums select-none ${
                    isSeconds ? 'text-brand-900 dark:text-brand-300' : 'text-brand-700 dark:text-brand-400'
                  }`}
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {/* Seconds (and any changing unit) roll like an odometer: the new value drops in from the top */}
                  <SlideNumber text={padTimerValue(u.value)} dir="down" />
                </span>
                <div
                  className={`text-[10px] uppercase tracking-wider mt-1.5 truncate w-full px-1 ${
                    isSeconds ? 'text-brand-900 dark:text-brand-300 font-extrabold' : 'text-slate-800 dark:text-zinc-200 font-bold'
                  }`}
                >
                  {labelOf(u)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`tm-accent-${accent} w-full my-4 rounded-2xl bg-white dark:bg-[#17171C] border border-slate-200 dark:border-white/[0.08] px-3 py-4 sm:px-4 sm:py-5 shadow-sm`}
      data-testid="countdown-timer"
      data-timer-style={style}
      data-timer-mode={mode}
    >
      <p className="text-center text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mb-3 sm:mb-4 leading-tight">
        {t.timer.endingBadge}
      </p>
      <TimerBody style={style} units={units} labelOf={labelOf} />
    </div>
  );
};
