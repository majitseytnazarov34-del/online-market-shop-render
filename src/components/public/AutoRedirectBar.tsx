import React from 'react';

interface AutoRedirectBarProps {
  totalSeconds: number;
  /** Remaining time in milliseconds */
  remainingMs: number;
  sentLabel: string;
  /** Template with {N} (seconds) and {network} placeholders */
  countdownTemplate: string;
  networkName: string;
  compact?: boolean;
}

/** "Yuborildi ··· 7s" header with a smooth progress bar and the redirect countdown line. */
export const AutoRedirectBar: React.FC<AutoRedirectBarProps> = ({
  totalSeconds,
  remainingMs,
  sentLabel,
  countdownTemplate,
  networkName,
  compact = false,
}) => {
  const totalMs = Math.max(1, totalSeconds * 1000);
  const clamped = Math.min(totalMs, Math.max(0, remainingMs));
  const seconds = Math.ceil(clamped / 1000);
  const progress = ((totalMs - clamped) / totalMs) * 100;
  const text = countdownTemplate.replace('{N}', String(seconds)).replace('{network}', networkName || 'Telegram');
  return (
    <div
      data-testid="auto-redirect-bar"
      role="status"
      aria-live="polite"
      className={`text-left ${compact ? 'mb-2.5' : 'mb-5'}`}
    >
      <div className={`flex items-center justify-between font-semibold text-slate-500 dark:text-zinc-400 ${compact ? 'text-[10px]' : 'text-xs'}`}>
        <span>{sentLabel}</span>
        <span className="tabular-nums text-brand-700 dark:text-brand-300" data-testid="auto-redirect-seconds">
          {seconds}s
        </span>
      </div>
      <div className={`mt-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10 ${compact ? 'h-1' : 'h-1.5'}`}>
        <div
          className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-700 dark:from-brand-400 dark:to-brand-600 transition-[width] duration-150 ease-linear"
          style={{ width: `${progress}%` }}
        />
      </div>
      <p className={`mt-1.5 text-slate-600 dark:text-zinc-300 ${compact ? 'text-[10px]' : 'text-xs sm:text-sm'}`}>{text}</p>
    </div>
  );
};
