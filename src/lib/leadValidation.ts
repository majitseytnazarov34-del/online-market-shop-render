import { isCpaCode } from './slugRules.ts';
export type LeadQualityReason = 'invalidPhone' | 'suspiciousName';

export interface LeadQualityAnalysis {
  isValidPhone: boolean;
  isSuspiciousName: boolean;
  isSuspicious: boolean;
  reasons: LeadQualityReason[];
}

export function cleanPhoneString(raw: string): string {
  return (raw || '').replace(/[\s\-()]/g, '');
}

/**
 * Strictly validates Uzbekistan mobile/landline format: +998 followed by 9 digits.
 */
export function isValidUzbekPhone(raw: string): boolean {
  const cleaned = cleanPhoneString(raw);
  return /^\+998[0-9]{9}$/.test(cleaned);
}

/**
 * Formats an Uzbekistan phone input smoothly as "+998 XX XXX XX XX"
 * while preventing cursor/backspace traps and handling common paste formats.
 */
export function formatUzbekPhoneInput(raw: string): string {
  const trimmed = (raw || '').trim();
  let subscriberDigits = '';

  if (/^\+998/.test(trimmed)) {
    subscriberDigits = trimmed.slice(4).replace(/\D/g, '').slice(0, 9);
  } else if (/^\+(?:99|98|9)(?:\s|$)/.test(trimmed)) {
    // Recover cleanly if user backspaced inside the "+998 " prefix
    const afterSpace = trimmed.replace(/^\+\d{1,2}\s*/, '');
    subscriberDigits = afterSpace.replace(/\D/g, '').slice(0, 9);
  } else {
    const onlyDigits = trimmed.replace(/\D/g, '');
    if (onlyDigits.startsWith('998')) {
      subscriberDigits = onlyDigits.slice(3, 12);
    } else if (onlyDigits.length === 10 && onlyDigits.startsWith('8')) {
      // Handle 10-digit local paste like "8901234567"
      subscriberDigits = onlyDigits.slice(1, 10);
    } else if (onlyDigits.startsWith('99') && onlyDigits.length <= 2) {
      // User backspaced inside the "+998" prefix
      subscriberDigits = '';
    } else {
      subscriberDigits = onlyDigits.slice(0, 9);
    }
  }

  if (!subscriberDigits) {
    return '+998 ';
  }

  const p1 = subscriberDigits.slice(0, 2);
  const p2 = subscriberDigits.slice(2, 5);
  const p3 = subscriberDigits.slice(5, 7);
  const p4 = subscriberDigits.slice(7, 9);

  let formatted = `+998 ${p1}`;
  if (p2) formatted += ` ${p2}`;
  if (p3) formatted += ` ${p3}`;
  if (p4) formatted += ` ${p4}`;
  return formatted;
}

/**
 * Catalog order form mask: "+998 (XX) XXX-XX-XX". Separators appear only once the next digit is typed,
 * so Backspace never gets stuck on a ")" or "-". Validation cleans the separators (cleanPhoneString).
 */
export function formatUzbekPhoneMasked(raw: string): string {
  const digits = formatUzbekPhoneInput(raw).slice(4).replace(/\D/g, '');
  if (!digits) return '+998 ';
  let out = `+998 (${digits.slice(0, 2)}`;
  if (digits.length > 2) out += `) ${digits.slice(2, 5)}`;
  if (digits.length > 5) out += `-${digits.slice(5, 7)}`;
  if (digits.length > 7) out += `-${digits.slice(7, 9)}`;
  return out;
}

/**
 * Validates customer name on checkout form.
 */
export function isValidCustomerName(name: string): boolean {
  const trimmed = (name || '').trim();
  if (trimmed.length < 2) return false;
  const letters = trimmed.match(/\p{L}/gu);
  if (!letters || letters.length < 2) return false;
  return true;
}

const TEST_KEYWORD_REGEX = /\b(test|sinov|demo|qwerty|asdf|asdfg|zxcv|zxcvb|qwe|asd|zxc|fake|spam|aaa|bbb|xxx)\b/i;
const VOWEL_REGEX = /[aeiouyаеёиоуыэюяөү]/i;
const CONSONANT_CLUSTER_REGEX = /[bcdfghjklmnpqrstvwxzбвгджзйклмнпрстфхцчшщ]{5,}/i;
const REPEATED_CHAR_REGEX = /(\p{L})\1{2,}/iu;

export function isSuspiciousCustomerName(name: string): boolean {
  const trimmed = (name || '').trim();
  if (trimmed.length < 2) return true;
  if (/\d/.test(trimmed)) return true;
  if (TEST_KEYWORD_REGEX.test(trimmed)) return true;

  const words = trimmed
    .replace(/['‘’`ʻ-]/g, '')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return true;

  for (const word of words) {
    if (REPEATED_CHAR_REGEX.test(word)) return true;
    if (CONSONANT_CLUSTER_REGEX.test(word)) return true;
    if (word.length >= 4 && !VOWEL_REGEX.test(word)) return true;
    if (word.length >= 6) {
      const uniqueCount = new Set(word.toLowerCase().split('')).size;
      if (uniqueCount <= 3) return true;
    }
  }

  return false;
}

/**
 * Order-form blocking check (lenient): only a name with fewer than 2 letters, or one that is nothing but
 * a keyboard mash / test word / one repeated letter, is rejected. Extra words, a place, a quantity or digits
 * next to the name ("Majit Azatovich Nokisten 3 dana kerek") are accepted — the order must not be lost.
 * The stricter isSuspiciousCustomerName() is still used to flag leads for review, never to block them.
 */
const MEANINGLESS_WHOLE_NAME_REGEX =
  /^(test|testt?\d*|sinov|demo|qwerty|qwert|asdf|asdfg|asdfgh|zxcv|zxcvb|qwe|asd|zxc|fake|spam|abc|abcd|xyz)$/i;

export function isMeaninglessCustomerName(name: string): boolean {
  const trimmed = (name || '').trim();
  const letters = trimmed.match(/\p{L}/gu) || [];
  if (letters.length < 2) return true;
  const lettersOnly = letters.join('').toLowerCase();
  if (new Set(lettersOnly).size === 1) return true; // "aaaa", "ыыы"
  const compact = trimmed.replace(/[\s\d\p{P}\p{S}]+/gu, '').toLowerCase();
  if (MEANINGLESS_WHOLE_NAME_REGEX.test(compact)) return true;
  return false;
}

export function isDummyUzbekPhone(raw: string): boolean {
  const cleaned = cleanPhoneString(raw);
  if (!/^\+998[0-9]{9}$/.test(cleaned)) return false;
  const sub = cleaned.slice(4);
  if (/^(\d)\1{8}$/.test(sub)) return true; // e.g. +998000000000, +998111111111
  if (sub === '123456789' || sub === '987654321') return true;
  return false;
}

/**
 * Analyzes an existing lead record for suspicious/test characteristics without altering stored data.
 */
export function analyzeLeadQuality(customerName: string, phoneNumber: string): LeadQualityAnalysis {
  const reasons: LeadQualityReason[] = [];
  const validFormat = isValidUzbekPhone(phoneNumber);
  const dummyPhone = isDummyUzbekPhone(phoneNumber);
  const isValidPhone = validFormat && !dummyPhone;
  const isSuspiciousName = isSuspiciousCustomerName(customerName);

  if (!isValidPhone) {
    reasons.push('invalidPhone');
  }
  if (isSuspiciousName) {
    reasons.push('suspiciousName');
  }

  return {
    isValidPhone,
    isSuspiciousName,
    isSuspicious: reasons.length > 0,
    reasons,
  };
}

export const UZBEKISTAN_REGIONS: readonly string[] = [
  'Toshkent shahri',
  'Toshkent viloyati',
  'Andijon viloyati',
  'Buxoro viloyati',
  'Farg‘ona viloyati',
  'Jizzax viloyati',
  'Xorazm viloyati',
  'Namangan viloyati',
  'Navoiy viloyati',
  'Qashqadaryo viloyati',
  'Qoraqalpog‘iston Respublikasi',
  'Samarqand viloyati',
  'Sirdaryo viloyati',
  'Surxondaryo viloyati',
];

export interface RegionQuickOption {
  value: string;
  shortLabel: string;
}

export const UZBEKISTAN_REGION_QUICK_OPTIONS: readonly RegionQuickOption[] = [
  { value: 'Toshkent shahri', shortLabel: 'Toshkent sh.' },
  { value: 'Toshkent viloyati', shortLabel: 'Toshkent vil.' },
  { value: 'Samarqand viloyati', shortLabel: 'Samarqand' },
  { value: 'Farg‘ona viloyati', shortLabel: 'Farg‘ona' },
  { value: 'Andijon viloyati', shortLabel: 'Andijon' },
  { value: 'Namangan viloyati', shortLabel: 'Namangan' },
  { value: 'Buxoro viloyati', shortLabel: 'Buxoro' },
  { value: 'Qashqadaryo viloyati', shortLabel: 'Qashqadaryo' },
  { value: 'Surxondaryo viloyati', shortLabel: 'Surxondaryo' },
  { value: 'Xorazm viloyati', shortLabel: 'Xorazm' },
  { value: 'Navoiy viloyati', shortLabel: 'Navoiy' },
  { value: 'Jizzax viloyati', shortLabel: 'Jizzax' },
  { value: 'Sirdaryo viloyati', shortLabel: 'Sirdaryo' },
  { value: 'Qoraqalpog‘iston Respublikasi', shortLabel: 'Qoraqalpog‘iston' },
];

export type RegionFieldMode = 'inherit' | 'show' | 'hide';

/** Per-product "Viloyat / Hudud" field mode. Unknown/empty values fall back to 'inherit' (global setting). */
export function normalizeRegionFieldMode(raw: unknown): RegionFieldMode {
  return raw === 'show' || raw === 'hide' ? raw : 'inherit';
}

/** Final visibility of the region select: product override wins, otherwise the global site setting. */
export function resolveRegionFieldVisibility(mode: unknown, globalEnabled: boolean | undefined | null): boolean {
  const normalized = normalizeRegionFieldMode(mode);
  if (normalized === 'show') return true;
  if (normalized === 'hide') return false;
  return globalEnabled !== false;
}

export function normalizeOptionalOrderRegion(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 100);
  return trimmed.length > 0 ? trimmed : null;
}

/** Order quantity sent by the landing (SONI selector): whole number clamped to 1..max (max ≤ 99). */
export function normalizeOrderQuantity(raw: unknown, maxQuantity: number): number {
  const max = Math.max(1, Math.min(99, Math.floor(Number(maxQuantity) || 10)));
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(max, Math.round(n)));
}

export function calculateDiscountPercent(originalPrice: number, discountPrice: number): number {
  const orig = Number(originalPrice);
  const disc = Number(discountPrice);
  if (!Number.isFinite(orig) || !Number.isFinite(disc) || orig <= 0 || orig <= disc || disc <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(99, Math.round(((orig - disc) / orig) * 100)));
}

export function parseProductSizes(raw: string | string[] | null | undefined): string[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = trimmed.split(',');
      }
    } else {
      list = trimmed.split(',');
    }
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of list) {
    const val = String(item ?? '').trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(val);
  }
  return result;
}

/**
 * Strictly validates and normalizes external HTTP/HTTPS URLs to prevent XSS (javascript:, data:, etc.).
 */
/**
 * Trims a pasted URL / path, also removing invisible characters that copy-paste often brings along
 * (zero-width spaces, LTR/RTL marks and isolates, BOM) and that `.trim()` alone does not strip.
 */
export const INVISIBLE_URL_CHARS = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad]/g;

export function cleanUrlInput(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(INVISIBLE_URL_CHARS, '').trim();
}

export function sanitizeHttpUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = cleanUrlInput(raw);
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (!parsed.hostname || parsed.hostname.length < 2) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isSafeHttpUrl(raw: string | null | undefined): boolean {
  return sanitizeHttpUrl(raw) !== null;
}

/** Where a site-owner stream sends the buyer after the order: a social page or our own site (catalog). */
export type OwnerRedirectTarget = 'social' | 'site';
/** Default "Sayt" link: the catalog home of the current domain */
export const DEFAULT_SITE_REDIRECT_PATH = '/shop';
export const SITE_REDIRECT_NETWORK_NAME = 'Sayt';
export const SITE_REDIRECT_DEFAULT_CTA = 'Saytga o‘tish';

export function normalizeRedirectTarget(raw: unknown): OwnerRedirectTarget {
  return raw === 'site' ? 'site' : 'social';
}

/**
 * Link stored for a stream. Social: an absolute http(s) URL. Site: an absolute URL or a path on this
 * site such as /shop or /k/1001 (kept relative so it follows the domain).
 */
export function sanitizeOwnerRedirectUrl(raw: unknown, target: OwnerRedirectTarget): string | null {
  if (typeof raw !== 'string') return target === 'site' ? DEFAULT_SITE_REDIRECT_PATH : null;
  const trimmed = cleanUrlInput(raw);
  if (target === 'site') {
    if (!trimmed) return DEFAULT_SITE_REDIRECT_PATH;
    if (/^\/(?!\/)[^\s\\]*$/.test(trimmed) && !/[\u0000-\u001f\u007f]/.test(trimmed) && trimmed.length <= 500) return trimmed;
  }
  return sanitizeHttpUrl(trimmed);
}

/** Absolute, safe link for the buyer (a relative site path is resolved against the site origin). */
export function resolveOwnerRedirectUrl(raw: string | null | undefined, origin: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = cleanUrlInput(raw);
  if (/^\/(?!\/)/.test(trimmed)) {
    const base = (origin || '').replace(/\/+$/, '');
    return base ? sanitizeHttpUrl(`${base}${trimmed}`) : null;
  }
  return sanitizeHttpUrl(trimmed);
}

export interface SuccessModalOwnerCtaInput {
  socialNetworkName: string;
  socialUrl: string;
  ctaButtonText: string;
}

export interface SuccessModalDisplayState {
  showOrderDetails: false;
  showOwnerStreamCta: boolean;
  safeSocialUrl: string | null;
  showConfirmButton: boolean;
}

/**
 * Resolves customer-facing OrderModalSuccess visibility rules:
 * - Order details stay hidden from customer modal (admin/operator/Telegram only)
 * - Owner stream social CTA shows only for non-affiliate leads with valid safe URL
 * - Bottom "TUSHUNDIM, RAHMAT" button is hidden for CPA affiliate leads and owner-stream CTA modals
 */
export function resolveSuccessModalActions(
  sourceType: 'direct' | 'affiliate' = 'direct',
  ownerStreamCta: SuccessModalOwnerCtaInput | null | undefined = null
): SuccessModalDisplayState {
  const safeSocialUrl =
    sourceType !== 'affiliate' && ownerStreamCta ? sanitizeHttpUrl(ownerStreamCta.socialUrl) : null;
  const showOwnerStreamCta = Boolean(ownerStreamCta && safeSocialUrl);
  const showConfirmButton = sourceType !== 'affiliate' && !showOwnerStreamCta;

  return {
    showOrderDetails: false,
    showOwnerStreamCta,
    safeSocialUrl,
    showConfirmButton,
  };
}

export interface BuildOwnerStreamUrlInput {
  origin?: string;
  productSlug?: string | null;
  streamCode?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
}

export function buildOwnerStreamUrl(input: BuildOwnerStreamUrlInput): string {
  const base = (input.origin || '').replace(/\/+$/, '');
  const params = new URLSearchParams();
  const slug = (input.productSlug || '').trim();
  const code = (input.streamCode || '').trim() || 'yangi-oqim';
  const utmSource = (input.utmSource || '').trim();
  const utmMedium = (input.utmMedium || '').trim();
  const utmCampaign = (input.utmCampaign || '').trim();

  // New format: /<letter-code>?stream=own-<id> (old /?p=<slug>&stream= links still work via 301)
  const codePath = isCpaCode(slug);
  if (slug && !codePath) params.set('p', slug);
  params.set('stream', code);
  if (utmSource) params.set('utm_source', utmSource);
  if (utmMedium) params.set('utm_medium', utmMedium);
  if (utmCampaign) params.set('utm_campaign', utmCampaign);

  return codePath ? `${base}/${slug}?${params.toString()}` : `${base}/?${params.toString()}`;
}

export type OwnerStreamUrlStatus = 'empty' | 'invalid' | 'incomplete' | 'valid';

export interface OwnerStreamUrlEvaluation {
  status: OwnerStreamUrlStatus;
  safeUrl: string | null;
}

const BARE_SOCIAL_HOSTS = new Set([
  't.me',
  'telegram.me',
  'instagram.com',
  'www.instagram.com',
  'youtube.com',
  'www.youtube.com',
  'youtu.be',
  'tiktok.com',
  'www.tiktok.com',
  'facebook.com',
  'www.facebook.com',
  'vk.com',
]);

export function evaluateOwnerStreamUrlStatus(rawUrl: string | null | undefined): OwnerStreamUrlEvaluation {
  const trimmed = cleanUrlInput(rawUrl);
  if (!trimmed) {
    return { status: 'empty', safeUrl: null };
  }

  const safeUrl = sanitizeHttpUrl(trimmed);
  if (!safeUrl) {
    return { status: 'invalid', safeUrl: null };
  }

  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase();
    const hasPath = parsed.pathname.replace(/\//g, '').length > 0;
    const hasQuery = Array.from(parsed.searchParams.keys()).length > 0;
    if (BARE_SOCIAL_HOSTS.has(host) && !hasPath && !hasQuery) {
      return { status: 'incomplete', safeUrl };
    }
  } catch {
    return { status: 'invalid', safeUrl: null };
  }

  return { status: 'valid', safeUrl };
}


/** Owner-stream auto redirect after an order: 3–30 seconds, default 7. */
export const AUTO_REDIRECT_MIN_SECONDS = 3;
export const AUTO_REDIRECT_MAX_SECONDS = 30;
export const AUTO_REDIRECT_DEFAULT_SECONDS = 7;
export function normalizeAutoRedirectSeconds(value: unknown, fallback = AUTO_REDIRECT_DEFAULT_SECONDS): number {
  const n = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(AUTO_REDIRECT_MAX_SECONDS, Math.max(AUTO_REDIRECT_MIN_SECONDS, Math.round(n)));
}
/** Seconds to show in the success modal, or null when the stream has auto redirect turned off. */
export function resolveAutoRedirectSeconds(stream: { autoRedirectEnabled?: boolean | null; autoRedirectSeconds?: number | null } | null | undefined): number | null {
  if (!stream || !stream.autoRedirectEnabled) return null;
  return normalizeAutoRedirectSeconds(stream.autoRedirectSeconds);
}

/** Site-owner stream codes are generated as `own-…`; CPA partner stream codes are numeric. */
export function isOwnerStreamCode(code: string | null | undefined): boolean {
  return /^own-/i.test(String(code || '').trim());
}

/**
 * True only for CPA partner traffic (?ref / ?aff / a partner ?stream code). A site-owner stream
 * (`?stream=own-…`) is not partner traffic: its landing shows the product's own form settings,
 * exactly like the plain CPA product landing.
 */
export function hasPartnerStreamAttribution(attr: { ref?: string | null; aff?: string | null; stream?: string | null }): boolean {
  const stream = String(attr.stream || '').trim();
  return Boolean(attr.ref || attr.aff || (stream && !isOwnerStreamCode(stream)));
}
