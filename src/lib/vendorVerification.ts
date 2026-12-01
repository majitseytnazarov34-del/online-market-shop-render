import { sanitizeHttpUrl } from './leadValidation.ts';

export type StirStatus =
  | 'empty'
  | 'incomplete'
  | 'invalid_pattern'
  | 'checksum_mismatch'
  | 'valid';

export interface StirInspectionResult {
  status: StirStatus;
  digits: string;
  validFormat: boolean;
  checksumValid: boolean;
  expectedCheckDigit: number | null;
}

export type PinflStatus =
  | 'empty'
  | 'incomplete'
  | 'invalid_pattern'
  | 'invalid_structure'
  | 'checksum_mismatch'
  | 'valid';

export interface PinflInspectionResult {
  status: PinflStatus;
  digits: string;
  validFormat: boolean;
  checksumValid: boolean;
  expectedCheckDigit: number | null;
  birthYear?: number;
  gender?: 'male' | 'female';
}

export type LegalTextStatus = 'empty' | 'suspicious' | 'valid';
export type DocNoteStatus = 'empty' | 'import_recommended' | 'suspicious' | 'valid';
export type DocUrlStatus = 'empty' | 'invalid' | 'valid';

export interface VendorDocsInspectionResult {
  legalEntity: LegalTextStatus;
  documentNote: DocNoteStatus;
  documentUrl: DocUrlStatus;
  safeDocumentUrl: string | null;
}

const STIR_WEIGHTS = [37, 29, 23, 19, 17, 13, 7, 3] as const;
const PINFL_WEIGHTS = [7, 3, 1, 7, 3, 1, 7, 3, 1, 7, 3, 1, 7] as const;

const PLACEHOLDER_TEXT_REGEX =
  /^(?:test|demo|sinov|sample|example|asdf|qwer|zxcv|none|null|n\/a|yo['‘’`]?q|mavjud emas|noma['‘’`]?lum|aaa+|bbb+|xxx+|12345+|0000+)$/i;
const PLACEHOLDER_WORD_REGEX =
  /\b(?:test|demo|sinov|sample|asdf|qwerty|dummy|fake|xxx)\b/i;

function isAllSameDigits(digits: string): boolean {
  return digits.length > 0 && /^(\d)\1+$/.test(digits);
}

function isSequentialDigits(digits: string): boolean {
  if (digits.length < 6) return false;
  const asc = '01234567890123456789';
  const desc = '98765432109876543210';
  return asc.includes(digits) || desc.includes(digits);
}

/**
 * Computes the 9th control digit for a 9-digit Uzbekistan STIR (INN) prefix.
 */
export function computeUzbekStirCheckDigit(prefix8: string): number | null {
  const clean = prefix8.replace(/\D/g, '');
  if (clean.length !== 8) return null;
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    sum += Number(clean[i]) * STIR_WEIGHTS[i];
  }
  const mod = sum % 11;
  const raw = 9 - mod;
  if (raw < 0) return (raw + 11) % 10;
  return raw % 10;
}

/**
 * Inspects a 9-digit Uzbekistan STIR (INN) for length, dummy patterns, and check digit.
 */
export function inspectUzbekStir(raw?: string | null): StirInspectionResult {
  const digits = typeof raw === 'string' ? raw.replace(/\D/g, '') : '';
  if (!digits) {
    return {
      status: 'empty',
      digits: '',
      validFormat: true,
      checksumValid: true,
      expectedCheckDigit: null,
    };
  }

  if (digits.length !== 9) {
    return {
      status: 'incomplete',
      digits,
      validFormat: false,
      checksumValid: false,
      expectedCheckDigit: null,
    };
  }

  if (digits.startsWith('0') || isAllSameDigits(digits) || isSequentialDigits(digits)) {
    return {
      status: 'invalid_pattern',
      digits,
      validFormat: false,
      checksumValid: false,
      expectedCheckDigit: null,
    };
  }

  const expectedCheckDigit = computeUzbekStirCheckDigit(digits.slice(0, 8));
  const actualCheckDigit = Number(digits[8]);
  const checksumValid = expectedCheckDigit !== null && actualCheckDigit === expectedCheckDigit;

  return {
    status: checksumValid ? 'valid' : 'checksum_mismatch',
    digits,
    validFormat: true,
    checksumValid,
    expectedCheckDigit,
  };
}

/**
 * Computes the 14th checksum digit for a 14-digit Uzbekistan JShShIR (PINFL) using the 7-3-1 mod-10 algorithm.
 */
export function computeUzbekPinflCheckDigit(prefix13: string): number | null {
  const clean = prefix13.replace(/\D/g, '');
  if (clean.length !== 13) return null;
  let sum = 0;
  for (let i = 0; i < 13; i++) {
    sum += Number(clean[i]) * PINFL_WEIGHTS[i];
  }
  return sum % 10;
}

function getCenturyFromPinflIndex(indexDigit: number): number | null {
  if (indexDigit === 1 || indexDigit === 2) return 1800;
  if (indexDigit === 3 || indexDigit === 4) return 1900;
  if (indexDigit === 5 || indexDigit === 6) return 2000;
  return null;
}

function isValidCalendarDate(day: number, month: number, fullYear: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(fullYear, month - 1, day));
  return (
    date.getUTCFullYear() === fullYear &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Inspects a 14-digit Uzbekistan JShShIR (PINFL) for length, dummy patterns,
 * gender/century + DDMMYY birth date structure, and 7-3-1 mod-10 checksum.
 */
export function inspectUzbekPinfl(raw?: string | null): PinflInspectionResult {
  const digits = typeof raw === 'string' ? raw.replace(/\D/g, '') : '';
  if (!digits) {
    return {
      status: 'empty',
      digits: '',
      validFormat: true,
      checksumValid: true,
      expectedCheckDigit: null,
    };
  }

  if (digits.length !== 14) {
    return {
      status: 'incomplete',
      digits,
      validFormat: false,
      checksumValid: false,
      expectedCheckDigit: null,
    };
  }

  if (isAllSameDigits(digits) || isSequentialDigits(digits)) {
    return {
      status: 'invalid_pattern',
      digits,
      validFormat: false,
      checksumValid: false,
      expectedCheckDigit: null,
    };
  }

  const indexDigit = Number(digits[0]);
  const century = getCenturyFromPinflIndex(indexDigit);
  const day = Number(digits.slice(1, 3));
  const month = Number(digits.slice(3, 5));
  const year2 = Number(digits.slice(5, 7));

  if (century === null || !isValidCalendarDate(day, month, century + year2)) {
    return {
      status: 'invalid_structure',
      digits,
      validFormat: false,
      checksumValid: false,
      expectedCheckDigit: null,
    };
  }

  const expectedCheckDigit = computeUzbekPinflCheckDigit(digits.slice(0, 13));
  const actualCheckDigit = Number(digits[13]);
  const checksumValid = expectedCheckDigit !== null && actualCheckDigit === expectedCheckDigit;

  return {
    status: checksumValid ? 'valid' : 'checksum_mismatch',
    digits,
    validFormat: true,
    checksumValid,
    expectedCheckDigit,
    birthYear: century + year2,
    gender: indexDigit % 2 === 1 ? 'male' : 'female',
  };
}

function isSuspiciousText(value: string, minLength: number): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.length < minLength) return true;
  if (PLACEHOLDER_TEXT_REGEX.test(trimmed) || PLACEHOLDER_WORD_REGEX.test(trimmed)) return true;
  // Pure punctuation or repeating single character
  const alnum = trimmed.replace(/[^a-zA-Z0-9\u0400-\u04FF]/g, '');
  if (alnum.length < minLength) return true;
  if (/^(.)\1+$/i.test(alnum)) return true;
  return false;
}

/**
 * Evaluates legal entity name, customs/certificate note, and document URL quality.
 */
export function inspectVendorLegalAndDocs(input: {
  businessType?: string | null;
  legalEntityName?: string | null;
  documentNote?: string | null;
  documentUrl?: string | null;
}): VendorDocsInspectionResult {
  const legalRaw = (input.legalEntityName || '').trim();
  const noteRaw = (input.documentNote || '').trim();
  const urlRaw = (input.documentUrl || '').trim();
  const businessType = (input.businessType || '').trim();

  const legalEntity: LegalTextStatus = !legalRaw
    ? 'empty'
    : isSuspiciousText(legalRaw, 3) || /^\d+$/.test(legalRaw)
    ? 'suspicious'
    : 'valid';

  let documentNote: DocNoteStatus = 'empty';
  if (!noteRaw) {
    documentNote = businessType === 'Xitoy / Import savdo' ? 'import_recommended' : 'empty';
  } else if (isSuspiciousText(noteRaw, 5)) {
    documentNote = 'suspicious';
  } else {
    documentNote = 'valid';
  }

  let documentUrl: DocUrlStatus = 'empty';
  let safeDocumentUrl: string | null = null;
  if (urlRaw) {
    const safe = sanitizeHttpUrl(urlRaw);
    if (!safe) {
      documentUrl = 'invalid';
    } else {
      try {
        const parsed = new URL(safe);
        if (!parsed.hostname || !parsed.hostname.includes('.')) {
          documentUrl = 'invalid';
        } else {
          documentUrl = 'valid';
          safeDocumentUrl = safe;
        }
      } catch {
        documentUrl = 'invalid';
      }
    }
  }

  return {
    legalEntity,
    documentNote,
    documentUrl,
    safeDocumentUrl,
  };
}

/**
 * Generates safe external registry lookup URLs for admins/moderators using STIR or legal name.
 * Always passes URLs through sanitizeHttpUrl to prevent protocol injection.
 */
export function buildVendorLookupUrls(input: {
  taxId?: string | null;
  legalEntityName?: string | null;
  storeName?: string | null;
}): {
  orginfoUrl: string | null;
  registrySearchUrl: string | null;
} {
  const taxDigits = (input.taxId || '').replace(/\D/g, '');
  const legal = (input.legalEntityName || '').trim();
  const store = (input.storeName || '').trim();
  const primaryQuery = taxDigits.length === 9 ? taxDigits : legal || store;

  if (!primaryQuery) {
    return { orginfoUrl: null, registrySearchUrl: null };
  }

  const orginfoRaw = `https://orginfo.uz/search/all/?q=${encodeURIComponent(primaryQuery)}`;
  const searchTerms = [taxDigits.length === 9 ? taxDigits : '', legal || store, 'STIR']
    .filter(Boolean)
    .join(' ');
  const registryRaw = `https://www.google.com/search?q=${encodeURIComponent(searchTerms)}`;

  return {
    orginfoUrl: sanitizeHttpUrl(orginfoRaw),
    registrySearchUrl: sanitizeHttpUrl(registryRaw),
  };
}
