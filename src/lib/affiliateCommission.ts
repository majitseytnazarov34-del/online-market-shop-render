import { analyzeLeadQuality, cleanPhoneString, isDummyUzbekPhone, isValidCustomerName, isValidUzbekPhone } from './leadValidation.ts';

export type TrafficSourceType = 'direct' | 'affiliate';
export type CpaModel = 'CPL' | 'CPS';
export type CpaTargetStatus = 'Tasdiqlandi' | 'Yakunlandi';
export type AffiliateCommissionStatus = 'NONE' | 'HOLD' | 'APPROVED' | 'FROZEN' | 'CANCELLED';

export interface ProductCpaConfig {
  cpaEnabled?: boolean | null;
  cpaModel?: string | null;
  cpaCommissionValue?: number | null;
  cpaTargetStatus?: string | null;
}

export interface AffiliateCommissionOverrideConfig {
  commissionOverrideEnabled?: boolean | null;
  customCommissionModel?: string | null;
  customCommissionValue?: number | null;
}

export interface EffectiveCpaTerms {
  enabled: boolean;
  model: CpaModel;
  rate: number;
  targetStatus: CpaTargetStatus;
  isCustomOverride: boolean;
}

export function normalizeCpaModel(raw?: string | null): CpaModel {
  return raw === 'CPS' ? 'CPS' : 'CPL';
}

export function normalizeCpaTargetStatus(raw?: string | null): CpaTargetStatus {
  return raw === 'Yakunlandi' ? 'Yakunlandi' : 'Tasdiqlandi';
}

export function normalizeTrafficSource(raw?: string | null): TrafficSourceType {
  return raw === 'affiliate' ? 'affiliate' : 'direct';
}

export function computeEffectiveCpaTerms(
  product: ProductCpaConfig,
  affiliate?: AffiliateCommissionOverrideConfig | null
): EffectiveCpaTerms {
  const enabled = Boolean(product.cpaEnabled);
  const targetStatus = normalizeCpaTargetStatus(product.cpaTargetStatus);
  const baseModel = normalizeCpaModel(product.cpaModel);
  const baseRate = Math.max(0, Number(product.cpaCommissionValue) || 0);

  if (!enabled) {
    return {
      enabled: false,
      model: baseModel,
      rate: 0,
      targetStatus,
      isCustomOverride: false,
    };
  }

  if (
    affiliate &&
    affiliate.commissionOverrideEnabled &&
    affiliate.customCommissionValue !== null &&
    affiliate.customCommissionValue !== undefined &&
    Number.isFinite(Number(affiliate.customCommissionValue)) &&
    Number(affiliate.customCommissionValue) >= 0
  ) {
    const customModel = affiliate.customCommissionModel
      ? normalizeCpaModel(affiliate.customCommissionModel)
      : baseModel;
    const rawCustomRate = Number(affiliate.customCommissionValue);
    const customRate = customModel === 'CPS' ? Math.min(100, rawCustomRate) : rawCustomRate;

    return {
      enabled: true,
      model: customModel,
      rate: customRate,
      targetStatus,
      isCustomOverride: true,
    };
  }

  return {
    enabled: true,
    model: baseModel,
    rate: baseModel === 'CPS' ? Math.min(100, baseRate) : baseRate,
    targetStatus,
    isCustomOverride: false,
  };
}

export function calculateCommissionAmount(
  model: CpaModel,
  rate: number,
  totalAmount: number
): number {
  const safeRate = Math.max(0, Number(rate) || 0);
  if (safeRate <= 0) return 0;

  if (model === 'CPS') {
    const safeOrderTotal = Math.max(0, Number(totalAmount) || 0);
    return Math.max(0, Math.round((safeOrderTotal * Math.min(100, safeRate)) / 100));
  }

  return Math.max(0, Math.round(safeRate));
}

export function isLeadStatusReachedTarget(
  leadStatus: string,
  targetStatus: CpaTargetStatus
): boolean {
  if (targetStatus === 'Yakunlandi') {
    return leadStatus === 'Yakunlandi';
  }
  return (
    leadStatus === 'Tasdiqlandi' ||
    leadStatus === 'Yetkazishga berildi' ||
    leadStatus === 'Yakunlandi'
  );
}

export interface InitialCommissionResult {
  commissionStatus: AffiliateCommissionStatus;
  commissionAmount: number;
  commissionModelSnapshot: CpaModel | null;
  commissionRateSnapshot: number | null;
  commissionTargetStatusSnapshot: CpaTargetStatus | null;
}

export function computeInitialAffiliateCommission(params: {
  sourceType: TrafficSourceType;
  product: ProductCpaConfig;
  affiliate?: AffiliateCommissionOverrideConfig | null;
  totalAmount: number;
  customerName: string;
  phoneNumber: string;
}): InitialCommissionResult {
  if (params.sourceType !== 'affiliate') {
    return {
      commissionStatus: 'NONE',
      commissionAmount: 0,
      commissionModelSnapshot: null,
      commissionRateSnapshot: null,
      commissionTargetStatusSnapshot: null,
    };
  }

  const terms = computeEffectiveCpaTerms(params.product, params.affiliate);
  if (!terms.enabled || terms.rate <= 0) {
    return {
      commissionStatus: 'NONE',
      commissionAmount: 0,
      commissionModelSnapshot: terms.model,
      commissionRateSnapshot: 0,
      commissionTargetStatusSnapshot: terms.targetStatus,
    };
  }

  const quality = analyzeLeadQuality(params.customerName, params.phoneNumber);
  if (quality.isSuspicious) {
    return {
      commissionStatus: 'FROZEN',
      commissionAmount: 0,
      commissionModelSnapshot: terms.model,
      commissionRateSnapshot: terms.rate,
      commissionTargetStatusSnapshot: terms.targetStatus,
    };
  }

  const amount = calculateCommissionAmount(terms.model, terms.rate, params.totalAmount);

  return {
    commissionStatus: 'HOLD',
    commissionAmount: amount,
    commissionModelSnapshot: terms.model,
    commissionRateSnapshot: terms.rate,
    commissionTargetStatusSnapshot: terms.targetStatus,
  };
}

export function evaluateCommissionForStatusChange(params: {
  sourceType?: string | null;
  affiliateId?: number | null;
  leadStatus: string;
  customerName: string;
  phoneNumber: string;
  commissionModelSnapshot?: string | null;
  commissionRateSnapshot?: number | null;
  commissionTargetStatusSnapshot?: string | null;
  totalAmount: number;
  existingApprovedAt?: Date | string | null;
}): {
  commissionStatus: AffiliateCommissionStatus;
  commissionAmount: number;
  commissionApprovedAt: Date | null;
} {
  if (normalizeTrafficSource(params.sourceType) !== 'affiliate' || !params.affiliateId) {
    return {
      commissionStatus: 'NONE',
      commissionAmount: 0,
      commissionApprovedAt: null,
    };
  }

  const rate = Number(params.commissionRateSnapshot || 0);
  if (!Number.isFinite(rate) || rate <= 0) {
    return {
      commissionStatus: 'NONE',
      commissionAmount: 0,
      commissionApprovedAt: null,
    };
  }

  if (params.leadStatus === 'Bekor qilindi') {
    return {
      commissionStatus: 'CANCELLED',
      commissionAmount: 0,
      commissionApprovedAt: null,
    };
  }

  const quality = analyzeLeadQuality(params.customerName, params.phoneNumber);
  if (quality.isSuspicious) {
    return {
      commissionStatus: 'FROZEN',
      commissionAmount: 0,
      commissionApprovedAt: null,
    };
  }

  const model = normalizeCpaModel(params.commissionModelSnapshot);
  const target = normalizeCpaTargetStatus(params.commissionTargetStatusSnapshot);
  const amount = calculateCommissionAmount(model, rate, params.totalAmount);

  if (isLeadStatusReachedTarget(params.leadStatus, target)) {
    const prevApproved = params.existingApprovedAt ? new Date(params.existingApprovedAt) : null;
    return {
      commissionStatus: 'APPROVED',
      commissionAmount: amount,
      commissionApprovedAt:
        prevApproved && !Number.isNaN(prevApproved.getTime()) ? prevApproved : new Date(),
    };
  }

  return {
    commissionStatus: 'HOLD',
    commissionAmount: amount,
    commissionApprovedAt: null,
  };
}

export interface PartnerBalanceSummary {
  holdBalance: number;
  approvedTotal: number;
  paidTotal: number;
  pendingPayoutTotal: number;
  availableBalance: number;
}

export function computePartnerBalanceSummary(
  partnerLeads: Array<{
    commissionStatus?: string | null;
    commissionAmount?: number | null;
  }>,
  partnerPayouts: Array<{
    status?: string | null;
    amount?: number | null;
  }>
): PartnerBalanceSummary {
  let holdBalance = 0;
  let approvedTotal = 0;

  for (const lead of partnerLeads) {
    const amt = Math.max(0, Math.round(Number(lead.commissionAmount) || 0));
    if (lead.commissionStatus === 'HOLD') {
      holdBalance += amt;
    } else if (lead.commissionStatus === 'APPROVED') {
      approvedTotal += amt;
    }
  }

  let paidTotal = 0;
  let pendingPayoutTotal = 0;

  for (const payout of partnerPayouts) {
    const amt = Math.max(0, Math.round(Number(payout.amount) || 0));
    if (payout.status === 'APPROVED') {
      paidTotal += amt;
    } else if (payout.status === 'PENDING') {
      pendingPayoutTotal += amt;
    }
  }

  const availableBalance = Math.max(0, approvedTotal - paidTotal - pendingPayoutTotal);

  return {
    holdBalance,
    approvedTotal,
    paidTotal,
    pendingPayoutTotal,
    availableBalance,
  };
}

export function maskPhoneForPartner(rawPhone?: string | null): string {
  const value = String(rawPhone || '').trim();
  if (!value) return '—';
  const digits = value.replace(/\D/g, '');
  if (digits.length >= 9) {
    const prefix = digits.startsWith('998') ? `+998 ${digits.slice(3, 5)}` : `+${digits.slice(0, 3)}`;
    const suffix = digits.slice(-2);
    return `${prefix} *** ** ${suffix}`;
  }
  if (value.length <= 4) return '****';
  return `${value.slice(0, 3)}***${value.slice(-2)}`;
}

export function sanitizeReferralCode(raw: string): string {
  return (raw || '')
    .toUpperCase()
    .trim()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function suggestReferralCodeFromApplicant(username: string, fullName?: string): string {
  const baseFromUser = sanitizeReferralCode((username || '').replace(/[._]/g, ''));
  if (baseFromUser.length >= 3) {
    return baseFromUser.slice(0, 16);
  }
  const baseFromName = sanitizeReferralCode((fullName || '').replace(/\s+/g, ''));
  if (baseFromName.length >= 3) {
    return baseFromName.slice(0, 16);
  }
  return 'PARTNER01';
}

export interface AffiliateApplicationValidationInput {
  fullName?: unknown;
  phone?: unknown;
  username?: unknown;
  email?: unknown;
  telegram?: unknown;
  trafficSources?: unknown;
  agreedToTerms?: unknown;
}

export type AffiliateApplicationValidationErrorCode =
  | 'FULL_NAME'
  | 'PHONE'
  | 'USERNAME'
  | 'EMAIL'
  | 'TRAFFIC_SOURCES'
  | 'TERMS';

export type AffiliateApplicationValidationResult =
  | {
      valid: true;
      sanitized: {
        fullName: string;
        phone: string;
        username: string;
        email: string;
        telegram: string;
        trafficSources: string;
        agreedToTerms: true;
      };
    }
  | {
      valid: false;
      errorCode: AffiliateApplicationValidationErrorCode;
      message: string;
    };

export function validateAffiliateApplicationInput(
  input: AffiliateApplicationValidationInput
): AffiliateApplicationValidationResult {
  const fullName = typeof input.fullName === 'string' ? input.fullName.trim().slice(0, 120) : '';
  const rawPhone = typeof input.phone === 'string' ? input.phone.trim() : '';
  const cleanedPhone = cleanPhoneString(rawPhone);
  const username = typeof input.username === 'string' ? input.username.trim().toLowerCase() : '';
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const rawTelegram = typeof input.telegram === 'string' ? input.telegram.trim().slice(0, 64) : '';
  const telegram = rawTelegram ? (rawTelegram.startsWith('@') ? rawTelegram : `@${rawTelegram}`) : '';
  const trafficSources =
    typeof input.trafficSources === 'string' ? input.trafficSources.trim().slice(0, 1000) : '';
  const agreedToTerms = input.agreedToTerms === true;

  if (!isValidCustomerName(fullName)) {
    return {
      valid: false,
      errorCode: 'FULL_NAME',
      message: 'To‘liq ism-familiyangizni kiriting (kamida 2 ta harf).',
    };
  }

  if (!isValidUzbekPhone(cleanedPhone) || isDummyUzbekPhone(cleanedPhone)) {
    return {
      valid: false,
      errorCode: 'PHONE',
      message: 'Telefon raqamini +998 formatida to‘g‘ri kiriting (masalan: +998 90 123 45 67).',
    };
  }

  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return {
      valid: false,
      errorCode: 'USERNAME',
      message: 'Login 3–32 ta kichik lotin harfi, raqam yoki . _ - belgisidan iborat bo‘lishi kerak.',
    };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 160) {
    return {
      valid: false,
      errorCode: 'EMAIL',
      message: 'To‘g‘ri email manzilini kiriting.',
    };
  }

  if (trafficSources.length < 10) {
    return {
      valid: false,
      errorCode: 'TRAFFIC_SOURCES',
      message: 'Trafik manbalari va tajribangiz haqida kamida 10 ta belgi yozing.',
    };
  }

  if (!agreedToTerms) {
    return {
      valid: false,
      errorCode: 'TERMS',
      message: 'Ariza yuborish uchun hamkorlik shartlariga rozilik belgilang.',
    };
  }

  return {
    valid: true,
    sanitized: {
      fullName,
      phone: cleanedPhone,
      username,
      email,
      telegram,
      trafficSources,
      agreedToTerms: true,
    },
  };
}

