/**
 * Shared (client + server) phone anti-spam rules and product OTP settings.
 * Pure functions only: no I/O, safe to import from React and Express.
 */
import { cleanPhoneString, isDummyUzbekPhone } from './leadValidation.ts';

/**
 * Central list of mobile operator codes accepted after +998 (Uzmobile, Beeline, Ucell, Mobiuz,
 * Humans, Perfectum and others). Client form, server order route and OTP endpoints all use it.
 */
export const UZ_MOBILE_OPERATOR_CODES = [
  '90', '91', '92', '93', '94', '95', '97', '98', '99',
  '33', '50', '77', '80', '87', '88', '20', '70',
] as const;

/** "90, 91, 92, …" for error texts (dictionaries use a {codes} placeholder). */
export const UZ_OPERATOR_CODES_TEXT = UZ_MOBILE_OPERATOR_CODES.join(', ');

export function fillOperatorCodes(template: string): string {
  return template.split('{codes}').join(UZ_OPERATOR_CODES_TEXT);
}

/** Anti-bot: an order sent sooner than this after the form opened is rejected. */
export const MIN_FORM_FILL_MS = 2000;

/** True only when the client reported a fill time and it is below the minimum (older clients send none). */
export function isTooFastFormSubmit(formFillMs: unknown): boolean {
  if (formFillMs === undefined || formFillMs === null || formFillMs === '') return false;
  const ms = Number(formFillMs);
  return !Number.isFinite(ms) || ms < MIN_FORM_FILL_MS;
}

/** Backend order limit: at most this many new orders per phone number and per IP within the window. */
export const ORDER_LIMIT_MAX = 3;
export const ORDER_LIMIT_WINDOW_MS = 15 * 60 * 1000;

/** True when the phone has 2 operator digits typed and they are not a known mobile code. */
export function hasInvalidOperatorPrefix(raw: string): boolean {
  const digits = cleanPhoneString(raw || '').replace(/^\+?998/, '').replace(/\D/g, '');
  if (digits.length < 2) return false;
  return !(UZ_MOBILE_OPERATOR_CODES as readonly string[]).includes(digits.slice(0, 2));
}

export type OtpChannel = 'none' | 'sms' | 'telegram' | 'hybrid';
export const OTP_CHANNELS: OtpChannel[] = ['none', 'sms', 'telegram', 'hybrid'];
export const DEFAULT_OTP_CHANNEL: OtpChannel = 'sms';

/** "+998 90 123-45-67" / "998901234567" / "901234567" → "+998901234567" (or null when not 9 subscriber digits). */
export function normalizeUzbekPhone(raw: string): string | null {
  const cleaned = cleanPhoneString(raw || '');
  if (/^\+998\d{9}$/.test(cleaned)) return cleaned;
  if (/^998\d{9}$/.test(cleaned)) return `+${cleaned}`;
  if (/^\d{9}$/.test(cleaned)) return `+998${cleaned}`;
  return null;
}

export function getUzbekOperatorCode(raw: string): string | null {
  const normalized = normalizeUzbekPhone(raw);
  return normalized ? normalized.slice(4, 6) : null;
}

export function hasValidUzbekOperatorCode(raw: string): boolean {
  const code = getUzbekOperatorCode(raw);
  return code !== null && (UZ_MOBILE_OPERATOR_CODES as readonly string[]).includes(code);
}

/**
 * Fake-looking numbers: all-same subscriber digits, or the 7 digits after the operator code are
 * one repeated digit or a straight ascending/descending run (90 1111111, 90 1234567, 90 7654321).
 */
export function isSequentialOrRepeatedPhone(raw: string): boolean {
  const normalized = normalizeUzbekPhone(raw);
  if (!normalized) return false;
  if (isDummyUzbekPhone(normalized)) return true;
  const local = normalized.slice(6);
  if (/^(\d)\1{6}$/.test(local)) return true;
  const digits = local.split('').map(Number);
  const steps = digits.slice(1).map((d, i) => d - digits[i]);
  if (steps.every(s => s === 1) || steps.every(s => s === -1)) return true;
  return false;
}

export type PhoneSpamReason = 'format' | 'operator' | 'pattern';

/** First failing rule for a customer phone, or null when the number passes every check. */
export function checkCustomerPhone(raw: string): PhoneSpamReason | null {
  if (!normalizeUzbekPhone(raw)) return 'format';
  if (!hasValidUzbekOperatorCode(raw)) return 'operator';
  if (isSequentialOrRepeatedPhone(raw)) return 'pattern';
  return null;
}

export function normalizeOtpChannel(value: unknown): OtpChannel {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return (OTP_CHANNELS as string[]).includes(v) ? (v as OtpChannel) : DEFAULT_OTP_CHANNEL;
}

/** True only when the product asks for a code AND a delivery channel is chosen ('none' = filters only). */
export function productRequiresOtp(product: { requirePhoneOtp?: unknown; otpChannel?: unknown } | null | undefined): boolean {
  if (!product || product.requirePhoneOtp !== true) return false;
  return normalizeOtpChannel(product.otpChannel) !== 'none';
}

export const OTP_CODE_LENGTH = 4;
export function isOtpCodeFormat(code: unknown): code is string {
  return typeof code === 'string' && /^\d{4}$/.test(code.trim());
}
