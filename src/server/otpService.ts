/**
 * Order phone confirmation (4-digit OTP) for products with `requirePhoneOtp`.
 *
 * - Codes are kept in memory only as salted SHA-256 hashes, 5-minute lifetime.
 * - Limits: 60s resend cooldown, 5 codes per phone+product per hour, 12 codes per IP per hour,
 *   5 wrong attempts per code.
 * - A verified code is exchanged for a single-use token (10 minutes) that the order submit consumes.
 *
 * Delivery: `sms` / `telegram` / `hybrid` go through pluggable senders. No SMS gateway or customer
 * Telegram delivery is wired yet (no credentials in this project), so every channel currently runs in
 * TEST MODE: the code is logged on the server and returned to the client as `testCode`. Once a real
 * sender is registered with `registerOtpSender` and reports `delivered: true`, the code is no longer
 * returned.
 */
import crypto from 'crypto';
import { type OtpChannel, OTP_CODE_LENGTH } from '../lib/phoneSecurity.ts';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_PER_PHONE_PER_HOUR = 5;
export const OTP_MAX_PER_IP_PER_HOUR = 12;
export const OTP_TOKEN_TTL_MS = 10 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export type DeliveryChannel = Exclude<OtpChannel, 'none' | 'hybrid'>;

export interface OtpSendResult {
  delivered: boolean;
  channel: DeliveryChannel;
  error?: string;
}

export type OtpSender = (phone: string, code: string) => Promise<OtpSendResult>;

/** Placeholder senders: they deliver nothing, so the caller falls back to test mode. */
async function sendOtpViaSms(phone: string, code: string): Promise<OtpSendResult> {
  console.info(`[OTP][TEST MODE][sms] ${maskPhone(phone)} → code ${code}`);
  return { delivered: false, channel: 'sms', error: 'SMS provider not configured' };
}

async function sendOtpViaTelegram(phone: string, code: string): Promise<OtpSendResult> {
  console.info(`[OTP][TEST MODE][telegram] ${maskPhone(phone)} → code ${code}`);
  return { delivered: false, channel: 'telegram', error: 'Telegram customer delivery not configured' };
}

const senders: Record<DeliveryChannel, OtpSender> = {
  sms: sendOtpViaSms,
  telegram: sendOtpViaTelegram,
};

/** Hook point for a real provider (e.g. an SMS gateway). */
export function registerOtpSender(channel: DeliveryChannel, sender: OtpSender): void {
  senders[channel] = sender;
}

/** Sends through the channel; `hybrid` tries Telegram first, then SMS. */
export async function deliverOtp(channel: OtpChannel, phone: string, code: string): Promise<OtpSendResult> {
  const order: DeliveryChannel[] = channel === 'telegram' ? ['telegram'] : channel === 'hybrid' ? ['telegram', 'sms'] : ['sms'];
  let last: OtpSendResult = { delivered: false, channel: order[0] };
  for (const c of order) {
    try {
      last = await senders[c](phone, code);
    } catch (err: any) {
      last = { delivered: false, channel: c, error: err?.message || 'send failed' };
    }
    if (last.delivered) return last;
  }
  return last;
}

function maskPhone(phone: string): string {
  return phone.length > 6 ? `${phone.slice(0, 6)}***${phone.slice(-2)}` : '***';
}

interface CodeEntry {
  hash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  sentAt: number;
  history: number[];
}

const codes = new Map<string, CodeEntry>();
const ipHistory = new Map<string, number[]>();
const tokens = new Map<string, { key: string; expiresAt: number }>();

const keyOf = (productId: number, phone: string) => `${productId}:${phone}`;
const hashCode = (code: string, salt: string) => crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');

function sweep(now: number) {
  if (codes.size + tokens.size + ipHistory.size < 500) return;
  for (const [k, e] of codes) if (e.expiresAt < now && e.history.every(t => now - t > HOUR_MS)) codes.delete(k);
  for (const [k, t] of tokens) if (t.expiresAt < now) tokens.delete(k);
  for (const [k, h] of ipHistory) if (h.every(t => now - t > HOUR_MS)) ipHistory.delete(k);
}

export type OtpRequestResult =
  | { ok: true; channel: OtpChannel; delivered: boolean; testMode: boolean; testCode?: string; expiresIn: number; resendIn: number }
  | { ok: false; code: 'OTP_COOLDOWN' | 'OTP_LIMIT'; retryAfter: number };

export async function requestOtp(params: {
  productId: number;
  phone: string;
  ip: string;
  channel: OtpChannel;
  now?: number;
}): Promise<OtpRequestResult> {
  const now = params.now ?? Date.now();
  sweep(now);
  const key = keyOf(params.productId, params.phone);
  const existing = codes.get(key);
  const history = (existing?.history || []).filter(t => now - t < HOUR_MS);

  if (existing && now - existing.sentAt < OTP_RESEND_COOLDOWN_MS) {
    return { ok: false, code: 'OTP_COOLDOWN', retryAfter: Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.sentAt)) / 1000) };
  }
  const ipHits = (ipHistory.get(params.ip) || []).filter(t => now - t < HOUR_MS);
  if (history.length >= OTP_MAX_PER_PHONE_PER_HOUR || ipHits.length >= OTP_MAX_PER_IP_PER_HOUR) {
    const oldest = Math.min(...(history.length >= OTP_MAX_PER_PHONE_PER_HOUR ? history : ipHits));
    return { ok: false, code: 'OTP_LIMIT', retryAfter: Math.ceil((HOUR_MS - (now - oldest)) / 1000) };
  }

  const code = String(crypto.randomInt(0, 10 ** OTP_CODE_LENGTH)).padStart(OTP_CODE_LENGTH, '0');
  const salt = crypto.randomBytes(8).toString('hex');
  codes.set(key, {
    hash: hashCode(code, salt),
    salt,
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
    sentAt: now,
    history: [...history, now],
  });
  ipHistory.set(params.ip, [...ipHits, now]);

  const sent = await deliverOtp(params.channel, params.phone, code);
  const testMode = !sent.delivered;
  return {
    ok: true,
    channel: params.channel,
    delivered: sent.delivered,
    testMode,
    ...(testMode ? { testCode: code } : {}),
    expiresIn: Math.round(OTP_TTL_MS / 1000),
    resendIn: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
  };
}

export type OtpVerifyResult =
  | { ok: true; token: string }
  | { ok: false; code: 'OTP_INVALID' | 'OTP_EXPIRED' | 'OTP_TOO_MANY_ATTEMPTS'; attemptsLeft?: number };

export function verifyOtp(params: { productId: number; phone: string; code: string; now?: number }): OtpVerifyResult {
  const now = params.now ?? Date.now();
  const key = keyOf(params.productId, params.phone);
  const entry = codes.get(key);
  if (!entry || entry.expiresAt < now || !entry.hash) return { ok: false, code: 'OTP_EXPIRED' };
  if (entry.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, code: 'OTP_TOO_MANY_ATTEMPTS' };

  entry.attempts += 1;
  const given = Buffer.from(hashCode(params.code.trim(), entry.salt), 'hex');
  const expected = Buffer.from(entry.hash, 'hex');
  if (!crypto.timingSafeEqual(given, expected)) {
    const attemptsLeft = OTP_MAX_ATTEMPTS - entry.attempts;
    return attemptsLeft <= 0 ? { ok: false, code: 'OTP_TOO_MANY_ATTEMPTS' } : { ok: false, code: 'OTP_INVALID', attemptsLeft };
  }

  // Code is single-use; keep the send history so hourly limits still apply.
  entry.hash = '';
  entry.expiresAt = 0;
  const token = crypto.randomBytes(24).toString('hex');
  tokens.set(token, { key, expiresAt: now + OTP_TOKEN_TTL_MS });
  return { ok: true, token };
}

/** Single-use check of a verification token for this product + phone. */
export function consumeOtpToken(params: { productId: number; phone: string; token: unknown; now?: number }): boolean {
  if (typeof params.token !== 'string' || !params.token) return false;
  const now = params.now ?? Date.now();
  const entry = tokens.get(params.token);
  if (!entry) return false;
  tokens.delete(params.token);
  return entry.expiresAt >= now && entry.key === keyOf(params.productId, params.phone);
}

/** Test helper. */
export function resetOtpStoreForTests(): void {
  codes.clear();
  ipHistory.clear();
  tokens.clear();
}
