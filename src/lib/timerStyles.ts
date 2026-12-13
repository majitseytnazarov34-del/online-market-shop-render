/**
 * Landing countdown looks, shown-unit modes and accent colours.
 * Stored per product (products.timer_style / timer_mode / timer_accent); unknown values fall back to the defaults.
 */

export const TIMER_STYLES = [
  'accent-cards', // 1) square accent cards (flip line), labels below
  'accent-digits', // 2) accent digits on a light background
  'slide-cards', // 3) accent cards, labels inside, digits slide in
  'dark-digits', // 4) dark digits with colons, odometer seconds
  'dark-digits-ruled', // 5) dark digits with colons, spaced labels over a rule
  'promo-arrow', // 6) site default: accent card with "sale ends" arrow heading
  'ring', // 7) light circle with an accent progress arc
  'pie', // 8) dark circle with an accent sector
  'bridge-solid', // 9) solid accent circles joined by bridges
  'bridge-outline', // 10) outlined light circles joined by bridges
  'bridge-layered', // 11) bridged accent circles with layered digits
] as const;
export type TimerStyle = (typeof TIMER_STYLES)[number];
export const DEFAULT_TIMER_STYLE: TimerStyle = 'promo-arrow';

export const TIMER_MODES = ['dh', 'dhm', 'dhms', 'hms', 'ms'] as const;
export type TimerMode = (typeof TIMER_MODES)[number];
export const DEFAULT_TIMER_MODE: TimerMode = 'dhms';

export const TIMER_ACCENTS = ['brand', 'blue'] as const;
export type TimerAccent = (typeof TIMER_ACCENTS)[number];
export const DEFAULT_TIMER_ACCENT: TimerAccent = 'brand';

export function normalizeTimerStyle(raw: unknown): TimerStyle {
  return (TIMER_STYLES as readonly string[]).includes(String(raw)) ? (raw as TimerStyle) : DEFAULT_TIMER_STYLE;
}
export function normalizeTimerMode(raw: unknown): TimerMode {
  return (TIMER_MODES as readonly string[]).includes(String(raw)) ? (raw as TimerMode) : DEFAULT_TIMER_MODE;
}
export function normalizeTimerAccent(raw: unknown): TimerAccent {
  return (TIMER_ACCENTS as readonly string[]).includes(String(raw)) ? (raw as TimerAccent) : DEFAULT_TIMER_ACCENT;
}

export type TimerUnitKey = 'days' | 'hours' | 'minutes' | 'seconds';
export interface TimerUnit {
  key: TimerUnitKey;
  value: number;
  /** Upper bound used by ring / pie progress */
  max: number;
}

/**
 * Splits the remaining milliseconds into the units of the chosen mode.
 * The largest shown unit absorbs the hidden larger ones (e.g. "hms" shows 50 hours, not 2 days + 2 hours).
 */
export function splitTimerUnits(remainingMs: number, mode: TimerMode): TimerUnit[] {
  const total = Math.max(0, Math.floor(remainingMs / 1000));
  const days = Math.floor(total / 86400);
  const hoursInDay = Math.floor((total % 86400) / 3600);
  const minutesInHour = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const d: TimerUnit = { key: 'days', value: days, max: 30 };
  const h: TimerUnit = { key: 'hours', value: hoursInDay, max: 24 };
  const m: TimerUnit = { key: 'minutes', value: minutesInHour, max: 60 };
  const s: TimerUnit = { key: 'seconds', value: seconds, max: 60 };
  switch (mode) {
    case 'dh':
      return [d, h];
    case 'dhm':
      return [d, h, m];
    case 'hms':
      return [{ key: 'hours', value: Math.floor(total / 3600), max: 24 }, m, s];
    case 'ms':
      return [{ key: 'minutes', value: Math.floor(total / 60), max: 60 }, s];
    default:
      return [d, h, m, s];
  }
}

export function padTimerValue(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(2, '0');
}
