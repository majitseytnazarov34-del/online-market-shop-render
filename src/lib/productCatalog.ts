import type { Product, ProductVariant, VendorFulfillmentModel } from '../types/index.ts';
import {
  calculateDiscountPercent,
  cleanPhoneString,
  isDummyUzbekPhone,
  isValidUzbekPhone,
  parseProductSizes,
  sanitizeHttpUrl,
  normalizeRegionFieldMode,
  resolveRegionFieldVisibility,
} from './leadValidation.ts';

export const VENDOR_BUSINESS_TYPES = [
  'Xitoy / Import savdo',
  'Mahalliy chakana / Ulgurji',
  'YaTT',
  'MChJ',
  'O‘zini o‘zi band qilgan',
] as const;

export type VendorBusinessType = (typeof VENDOR_BUSINESS_TYPES)[number];

export const VENDOR_STATUSES = ['Faol', 'Tekshiruvda', 'To‘xtatilgan'] as const;

export type VendorStatus = (typeof VENDOR_STATUSES)[number];

export const VENDOR_FULFILLMENT_MODELS: readonly VendorFulfillmentModel[] = ['FBS', 'FBO', 'DBS'] as const;

export const VENDOR_MAIN_CATEGORIES = [
  'Elektronika va gadjetlar',
  'Uy-ro‘zg‘or va oshxona',
  'Go‘zallik va salomatlik',
  'Kiyim-kechak va poyabzal',
  'Avto tovarlar',
  'Sport va dam olish',
  'Bolalar va o‘yinchoqlar',
  'Boshqa toifalar',
] as const;

export type ProductSortMode = 'newest' | 'top' | 'sandbox' | 'stock' | 'top_sales';

export const PRODUCT_SORT_MODES: readonly ProductSortMode[] = [
  'newest',
  'top',
  'sandbox',
  'stock',
  'top_sales',
];

export function normalizeVendorBusinessType(val: unknown): VendorBusinessType {
  const s = typeof val === 'string' ? val.trim() : '';
  if ((VENDOR_BUSINESS_TYPES as readonly string[]).includes(s)) {
    return s as VendorBusinessType;
  }
  return 'Mahalliy chakana / Ulgurji';
}

export function normalizeVendorStatus(val: unknown): VendorStatus {
  const s = typeof val === 'string' ? val.trim() : '';
  if ((VENDOR_STATUSES as readonly string[]).includes(s)) {
    return s as VendorStatus;
  }
  return 'Faol';
}

export function normalizeVendorFulfillmentModel(val: unknown): VendorFulfillmentModel {
  const s = typeof val === 'string' ? val.trim().toUpperCase() : '';
  if ((VENDOR_FULFILLMENT_MODELS as readonly string[]).includes(s)) {
    return s as VendorFulfillmentModel;
  }
  return 'FBS';
}

export function deriveVendorStoreName(ownerFullName: string, productNotes?: string): string {
  const cleanOwner = (ownerFullName || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const rawNotes = (productNotes || '').trim();
  const firstLine = rawNotes.split(/\r?\n/)[0] || '';
  const withoutUrls = firstLine
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[@#]/g, ' ')
    .replace(/[,;|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const shortProduct = withoutUrls.slice(0, 36).trim();
  if (cleanOwner && shortProduct.length >= 2) {
    return `${cleanOwner} — ${shortProduct}`.slice(0, 120);
  }
  if (cleanOwner.length >= 2) {
    return `${cleanOwner} do‘koni`.slice(0, 120);
  }
  if (shortProduct.length >= 2) {
    return shortProduct.slice(0, 120);
  }
  return 'Yangi do‘kon';
}

export interface VendorValidatedPayload {
  storeName: string;
  ownerFullName: string;
  phone: string;
  telegram: string;
  email: string;
  businessType: VendorBusinessType;
  legalEntityName: string;
  taxId: string;
  pinfl: string;
  isVatPayer: boolean;
  mainCategory: string;
  estimatedSkuCount: number;
  fulfillmentModel: VendorFulfillmentModel;
  documentNote: string;
  documentUrl: string;
  region: string;
  district: string;
  warehouseAddress: string;
  avgDispatchTime: string;
  paymentDetails: string;
  commissionAgreement: string;
  adminNote: string;
  productNotes: string;
  marketplaceExperience: string;
  startingCapital: string;
  status: VendorStatus;
  agreedToTerms: boolean;
}

export type VendorValidationResult =
  | { valid: true; data: VendorValidatedPayload }
  | { valid: false; errorCode: string; message: string };

export function validateVendorFormInput(
  body: any,
  options: { isSelfApplication?: boolean } = {}
): VendorValidationResult {
  const isSelfApplication = Boolean(options.isSelfApplication);

  const rawStoreName = typeof body?.storeName === 'string' ? body.storeName.trim().slice(0, 120) : '';
  const ownerFullName = typeof body?.ownerFullName === 'string' ? body.ownerFullName.trim().slice(0, 120) : '';
  const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
  const cleanedPhone = cleanPhoneString(rawPhone);
  const rawTelegram = typeof body?.telegram === 'string' ? body.telegram.trim().slice(0, 80) : '';
  const telegram =
    rawTelegram && !rawTelegram.startsWith('@') && !/^https?:\/\//i.test(rawTelegram)
      ? `@${rawTelegram}`
      : rawTelegram;
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase().slice(0, 140) : '';
  const businessType = normalizeVendorBusinessType(body?.businessType);
  const legalEntityName =
    typeof body?.legalEntityName === 'string' ? body.legalEntityName.trim().slice(0, 160) : '';
  const taxId = typeof body?.taxId === 'string' ? body.taxId.replace(/\s+/g, '').trim() : '';
  const pinfl = typeof body?.pinfl === 'string' ? body.pinfl.replace(/\s+/g, '').trim() : '';
  const isVatPayer = Boolean(body?.isVatPayer);
  const mainCategory =
    typeof body?.mainCategory === 'string' ? body.mainCategory.trim().slice(0, 120) : '';

  const productNotes =
    typeof body?.productNotes === 'string' ? body.productNotes.trim().slice(0, 1000) : '';
  const marketplaceExperience =
    typeof body?.marketplaceExperience === 'string'
      ? body.marketplaceExperience.trim().slice(0, 500)
      : '';
  const startingCapital =
    typeof body?.startingCapital === 'string'
      ? body.startingCapital.trim().slice(0, 120)
      : typeof body?.startingCapital === 'number' && Number.isFinite(body.startingCapital)
      ? String(body.startingCapital).slice(0, 120)
      : '';

  const rawSku = body?.estimatedSkuCount;
  let estimatedSkuCount = 0;
  if (rawSku !== undefined && rawSku !== null && String(rawSku).trim() !== '') {
    const parsedSku = Number(rawSku);
    if (!Number.isFinite(parsedSku) || parsedSku < 0 || !Number.isInteger(parsedSku)) {
      return {
        valid: false,
        errorCode: 'SKU_COUNT',
        message: 'Taxminiy mahsulotlar (SKU) soni 0 yoki musbat butun son bo‘lishi kerak.',
      };
    }
    estimatedSkuCount = Math.min(1000000, parsedSku);
  }

  const fulfillmentModel = normalizeVendorFulfillmentModel(body?.fulfillmentModel);
  const documentNote =
    typeof body?.documentNote === 'string' ? body.documentNote.trim().slice(0, 500) : '';
  const rawDocUrl = typeof body?.documentUrl === 'string' ? body.documentUrl.trim() : '';
  let documentUrl = '';
  if (rawDocUrl) {
    const safeUrl = sanitizeHttpUrl(rawDocUrl);
    if (!safeUrl) {
      return {
        valid: false,
        errorCode: 'DOCUMENT_URL',
        message: 'Hujjat/sertifikat havolasi faqat http:// yoki https:// bilan boshlanishi kerak.',
      };
    }
    documentUrl = safeUrl;
  }

  const region = typeof body?.region === 'string' ? body.region.trim().slice(0, 100) : '';
  const district = typeof body?.district === 'string' ? body.district.trim().slice(0, 120) : '';
  const warehouseAddress =
    typeof body?.warehouseAddress === 'string' ? body.warehouseAddress.trim().slice(0, 300) : '';
  const avgDispatchTime =
    typeof body?.avgDispatchTime === 'string' && body.avgDispatchTime.trim()
      ? body.avgDispatchTime.trim().slice(0, 80)
      : '14 soat';
  const paymentDetails =
    typeof body?.paymentDetails === 'string' ? body.paymentDetails.trim().slice(0, 250) : '';
  const commissionAgreement =
    typeof body?.commissionAgreement === 'string' ? body.commissionAgreement.trim().slice(0, 500) : '';
  const adminNote = isSelfApplication
    ? ''
    : typeof body?.adminNote === 'string'
    ? body.adminNote.trim().slice(0, 1000)
    : '';
  const status: VendorStatus = isSelfApplication
    ? 'Tekshiruvda'
    : normalizeVendorStatus(body?.status);
  const agreedToTerms = Boolean(body?.agreedToTerms);

  const storeName =
    rawStoreName.length >= 2
      ? rawStoreName
      : isSelfApplication
      ? deriveVendorStoreName(ownerFullName, productNotes)
      : rawStoreName;

  if (!isSelfApplication && storeName.length < 2) {
    return {
      valid: false,
      errorCode: 'STORE_NAME',
      message: 'Do‘kon nomi kamida 2 ta belgidan iborat bo‘lishi kerak.',
    };
  }
  if (ownerFullName.length < 2) {
    return {
      valid: false,
      errorCode: 'OWNER_NAME',
      message: 'Ismingizni kamida 2 ta belgidan iborat holda kiriting.',
    };
  }
  if (!isValidUzbekPhone(cleanedPhone) || isDummyUzbekPhone(cleanedPhone)) {
    return {
      valid: false,
      errorCode: 'PHONE',
      message: 'Telefon raqamini to‘g‘ri kiriting (+998 va 9 ta raqam).',
    };
  }
  if (isSelfApplication) {
    const cleanHandle = telegram
      .replace(/^https?:\/\/(t\.me|telegram\.me)\//i, '')
      .replace(/^@+/, '')
      .trim();
    if (cleanHandle.length < 3 || /\s/.test(cleanHandle)) {
      return {
        valid: false,
        errorCode: 'TELEGRAM',
        message: 'Telegram username (@username) ni to‘g‘ri kiriting.',
      };
    }
    if (productNotes.length < 2) {
      return {
        valid: false,
        errorCode: 'PRODUCT_NOTES',
        message: 'Mahsulot nomlari yoki havolalarini kiriting.',
      };
    }
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      valid: false,
      errorCode: 'EMAIL',
      message: 'Email manzili formati noto‘g‘ri.',
    };
  }
  if (taxId && !/^\d{9}$/.test(taxId)) {
    return {
      valid: false,
      errorCode: 'TAX_ID',
      message: 'STIR (INN) aniq 9 ta raqamdan iborat bo‘lishi kerak.',
    };
  }
  if (pinfl && !/^\d{14}$/.test(pinfl)) {
    return {
      valid: false,
      errorCode: 'PINFL',
      message: 'JShShIR (PINFL) aniq 14 ta raqamdan iborat bo‘lishi kerak.',
    };
  }
  if (!agreedToTerms) {
    return {
      valid: false,
      errorCode: 'TERMS',
      message: 'Arizani yuborish uchun oferta va qoidalarga rozilik belgisi majburiy.',
    };
  }

  return {
    valid: true,
    data: {
      storeName,
      ownerFullName,
      phone: cleanedPhone,
      telegram,
      email,
      businessType,
      legalEntityName,
      taxId,
      pinfl,
      isVatPayer,
      mainCategory,
      estimatedSkuCount,
      fulfillmentModel,
      documentNote,
      documentUrl,
      region,
      district,
      warehouseAddress,
      avgDispatchTime,
      paymentDetails,
      commissionAgreement,
      adminNote,
      productNotes,
      marketplaceExperience,
      startingCapital,
      status,
      agreedToTerms,
    },
  };
}

export interface CatalogSortableItem {
  id: number;
  title: string;
  slug: string;
  vendorId?: number | null;
  vendorName?: string | null;
  stockQuantity?: number | null;
  salesCount?: number;
  /** Admin list: real stock / sales (null = unknown); preferred over the stored numbers when present */
  cardStats?: { stock: number | null; sales: number | null } | null;
  conversionRate?: number;
  isTop?: boolean;
  isSandbox?: boolean;
  createdAt: string | Date;
}

export interface CatalogFilterOptions {
  search?: string;
  vendorId?: 'all' | number | string;
  sortMode?: ProductSortMode;
}

export function filterAndSortCatalogItems<T extends CatalogSortableItem>(
  items: readonly T[],
  options: CatalogFilterOptions = {}
): T[] {
  const { search = '', vendorId = 'all', sortMode = 'newest' } = options;
  const q = search.trim().toLowerCase();

  let list = items.filter(item => {
    if (vendorId !== 'all' && vendorId !== '' && vendorId !== null && vendorId !== undefined) {
      const targetVendorId = Number(vendorId);
      if (Number.isFinite(targetVendorId) && targetVendorId > 0) {
        if ((item.vendorId ?? null) !== targetVendorId) return false;
      }
    }

    if (q) {
      const titleMatch = item.title.toLowerCase().includes(q);
      const slugMatch = item.slug.toLowerCase().includes(q);
      const vendorMatch = (item.vendorName || '').toLowerCase().includes(q);
      if (!titleMatch && !slugMatch && !vendorMatch) return false;
    }

    return true;
  });

  const getTime = (d: string | Date): number => {
    const t = new Date(d).getTime();
    return Number.isFinite(t) ? t : 0;
  };

  // Admin cards: sort by the real numbers (unknown = last) instead of placeholder 50 / 0
  const stockOf = (p: (typeof list)[number]) => (p.cardStats ? p.cardStats.stock ?? -1 : p.stockQuantity ?? -1);
  const salesOf = (p: (typeof list)[number]) => (p.cardStats ? p.cardStats.sales ?? -1 : p.salesCount ?? 0);

  list = [...list].sort((a, b) => {
    switch (sortMode) {
      case 'top': {
        const topDiff = Number(Boolean(b.isTop)) - Number(Boolean(a.isTop));
        if (topDiff !== 0) return topDiff;
        const salesDiff = salesOf(b) - salesOf(a);
        if (salesDiff !== 0) return salesDiff;
        return getTime(b.createdAt) - getTime(a.createdAt) || b.id - a.id;
      }
      case 'sandbox': {
        const sbDiff = Number(Boolean(b.isSandbox)) - Number(Boolean(a.isSandbox));
        if (sbDiff !== 0) return sbDiff;
        return getTime(b.createdAt) - getTime(a.createdAt) || b.id - a.id;
      }
      case 'stock': {
        const stockDiff = stockOf(b) - stockOf(a);
        if (stockDiff !== 0) return stockDiff;
        const salesDiff = salesOf(b) - salesOf(a);
        if (salesDiff !== 0) return salesDiff;
        return getTime(b.createdAt) - getTime(a.createdAt) || b.id - a.id;
      }
      case 'top_sales': {
        const salesDiff = salesOf(b) - salesOf(a);
        if (salesDiff !== 0) return salesDiff;
        const convDiff = (b.conversionRate ?? 0) - (a.conversionRate ?? 0);
        if (convDiff !== 0) return convDiff;
        return getTime(b.createdAt) - getTime(a.createdAt) || b.id - a.id;
      }
      case 'newest':
      default: {
        const timeDiff = getTime(b.createdAt) - getTime(a.createdAt);
        if (timeDiff !== 0) return timeDiff;
        return b.id - a.id;
      }
    }
  });

  return list;
}

export interface SafeProductVariant {
  label: string;
  sku?: string;
  originalPrice: number;
  discountPrice: number;
  /** false = sold out (cannot be ordered) */
  available: boolean;
  /** Stock count, or null when not tracked */
  stock: number | null;
}

function parseVariantAvailability(rec: Record<string, unknown>): { available: boolean; stock: number | null } {
  const rawStock = rec.stock ?? rec.stockCount ?? rec.stock_count;
  const stockNum = rawStock === null || rawStock === undefined || rawStock === '' ? NaN : Number(rawStock);
  const stock = Number.isFinite(stockNum) ? Math.max(0, Math.min(1_000_000, Math.round(stockNum))) : null;
  const flag = rec.available ?? rec.isAvailable ?? rec.is_available;
  const flaggedOff = flag === false || flag === 'false' || flag === 0;
  return { available: !flaggedOff && stock !== 0, stock };
}

/** Parses a JSON array (or comma list) of sold-out size labels. */
export function parseUnavailableSizes(raw: unknown): string[] {
  let list: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      list = JSON.parse(trimmed);
    } catch {
      list = trimmed.split(',');
    }
  }
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const item of list) {
    const label = typeof item === 'string' ? item.trim().slice(0, 120) : '';
    if (label && !out.some(x => x.toLowerCase() === label.toLowerCase())) out.push(label);
  }
  return out.slice(0, 100);
}

export function isSizeUnavailable(size: string, unavailable: string[]): boolean {
  const key = size.trim().toLowerCase();
  return unavailable.some(s => s.toLowerCase() === key);
}

/**
 * Per-size settings on the catalog product page: own price (0 = use the variant / product price),
 * optional old price (discount only when it is greater than the price) and availability.
 */
export interface SafeSizeOption {
  label: string;
  /** Current price in so'm; 0 = not set (the chosen variant's or the product's price is used) */
  price: number;
  /** Old price for the discount; 0 = no discount on this size */
  oldPrice: number;
  available: boolean;
}

const toMoney = (v: unknown): number => {
  const n = Math.round(Number(typeof v === 'string' ? v.replace(/\s+/g, '') : v) || 0);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 1_000_000_000) : 0;
};

/**
 * One entry per size of the product (the `sizes` list stays the source of truth for which sizes exist).
 * `rawOptions` is the stored JSON ([{label, price, oldPrice, available}]; `name` / `old_price` /
 * `is_available` are accepted too); sizes listed in `unavailableSizes` are sold out as well.
 */
export function normalizeSizeOptions(rawOptions: unknown, sizes: string[], unavailableSizes: unknown = []): SafeSizeOption[] {
  let parsed: unknown = rawOptions;
  if (typeof rawOptions === 'string') {
    try {
      parsed = JSON.parse(rawOptions);
    } catch {
      parsed = [];
    }
  }
  const byLabel = new Map<string, Record<string, unknown>>();
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const label = String(rec.label ?? rec.name ?? '').trim().toLowerCase();
      if (label && !byLabel.has(label)) byLabel.set(label, rec);
    }
  }
  const soldOut = parseUnavailableSizes(unavailableSizes);
  return sizes.map(size => {
    const rec = byLabel.get(size.trim().toLowerCase());
    const price = rec ? toMoney(rec.price) : 0;
    const rawOld = rec ? toMoney(rec.oldPrice ?? rec.old_price) : 0;
    const flag = rec ? rec.available ?? rec.isAvailable ?? rec.is_available : undefined;
    const flaggedOff = flag === false || flag === 'false' || flag === 0;
    return {
      label: size,
      price,
      oldPrice: price > 0 && rawOld > price ? rawOld : 0,
      available: !flaggedOff && !isSizeUnavailable(size, soldOut),
    };
  });
}

/**
 * Catalog price of the buyer's choice. A size with its own price wins, then the chosen variant, then the
 * product. `oldPrice` equals `price` when that choice has no discount (no badge, no crossed-out price).
 */
export function resolveCatalogUnitPrice(
  base: { originalPrice: number; discountPrice: number },
  variant: Pick<SafeProductVariant, 'originalPrice' | 'discountPrice'> | null | undefined,
  size: SafeSizeOption | null | undefined
): { price: number; oldPrice: number } {
  if (size && size.price > 0) {
    return { price: size.price, oldPrice: size.oldPrice > size.price ? size.oldPrice : size.price };
  }
  const src = variant ?? base;
  const price = Math.max(0, Math.round(Number(src.discountPrice) || 0));
  const old = Math.max(0, Math.round(Number(src.originalPrice) || 0));
  return { price, oldPrice: old > price ? old : price };
}

/** First variant the buyer can order (catalog page default selection). */
export function firstAvailableVariant(variants: SafeProductVariant[]): SafeProductVariant | null {
  return variants.find(v => v.available) ?? null;
}

export interface SafeProductCreative {
  id: number;
  uuid: string;
  productId: number;
  title: string;
  mediaType: 'video' | 'image';
  fileUrl: string;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  createdAt: string;
}

export function normalizeProductVariants(
  rawVariants: unknown,
  fallback?: { sizes?: unknown; originalPrice?: number; discountPrice?: number }
): SafeProductVariant[] {
  let parsed: unknown = rawVariants;
  if (typeof rawVariants === 'string') {
    try {
      parsed = JSON.parse(rawVariants);
    } catch {
      parsed = [];
    }
  }

  const out: SafeProductVariant[] = [];
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const label = typeof rec.label === 'string' ? rec.label.trim() : '';
      if (!label) continue;
      // Empty / 0 price = use the product's base price
      const rawOrig = Math.max(0, Math.round(Number(rec.originalPrice) || 0));
      const rawDisc = Math.max(0, Math.round(Number(rec.discountPrice) || 0));
      const baseOrig = Math.max(0, Math.round(Number(fallback?.originalPrice) || 0));
      const baseDisc = Math.max(0, Math.round(Number(fallback?.discountPrice) || 0));
      const disc = rawDisc > 0 ? rawDisc : baseDisc > 0 ? baseDisc : rawOrig;
      const orig = rawOrig > 0 ? rawOrig : rawDisc > 0 ? rawDisc : baseOrig;
      const sku = typeof rec.sku === 'string' ? rec.sku.trim().slice(0, 64) : '';
      out.push({
        label: label.slice(0, 120),
        sku: sku || undefined,
        originalPrice: orig > 0 ? orig : disc,
        discountPrice: disc,
        ...parseVariantAvailability(rec),
      });
    }
  }

  if (out.length === 0 && fallback?.sizes) {
    let parsedSizes: unknown = fallback.sizes;
    if (typeof fallback.sizes === 'string') {
      try {
        parsedSizes = JSON.parse(fallback.sizes);
      } catch {
        parsedSizes = [];
      }
    }
    if (Array.isArray(parsedSizes)) {
      const orig = Math.max(0, Math.round(Number(fallback.originalPrice ?? 0) || 0));
      const disc = Math.max(0, Math.round(Number(fallback.discountPrice ?? orig) || 0));
      for (const s of parsedSizes) {
        const label = typeof s === 'string' ? s.trim() : '';
        if (!label) continue;
        out.push({
          label: label.slice(0, 120),
          originalPrice: orig > 0 ? orig : disc,
          discountPrice: disc,
          available: true,
          stock: null,
        });
      }
    }
  }

  return out;
}

export function formatOfferPriceRange(
  variants: Array<{ discountPrice: number; available?: boolean }>,
  baseDiscountPrice: number,
  currency = "so'm",
  locale = 'uz-UZ'
): string {
  const prices =
    variants.length > 0
      ? variants.filter(v => v.available !== false).map(v => v.discountPrice).filter(p => Number.isFinite(p) && p > 0)
      : [baseDiscountPrice];
  if (prices.length === 0) return `${baseDiscountPrice.toLocaleString(locale)} ${currency}`;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  if (min === max) {
    return `${min.toLocaleString(locale)} ${currency}`;
  }
  return `${min.toLocaleString(locale)} – ${max.toLocaleString(locale)} ${currency}`;
}

export function buildOfferPromoPostText(params: {
  title: string;
  discountPrice: number;
  originalPrice: number;
  currency: string;
  link: string;
  description?: string;
}): string {
  const shortDesc = (params.description || '').replace(/\*\*([\s\S]+?)\*\*/g, '$1')
    .trim()
    .split('\n')[0]
    .slice(0, 180);
  const priceLine =
    params.originalPrice > params.discountPrice
      ? `🔥 Aksiya narxi: ${params.discountPrice.toLocaleString('uz-UZ')} ${params.currency} (eski narx: ${params.originalPrice.toLocaleString('uz-UZ')} ${params.currency})`
      : `💰 Narxi: ${params.discountPrice.toLocaleString('uz-UZ')} ${params.currency}`;
  return [
    `✨ ${params.title}`,
    shortDesc ? `\n${shortDesc}` : '',
    `\n${priceLine}`,
    `🚚 O‘zbekiston bo‘ylab tezkor yetkazib berish!`,
    `👉 Buyurtma berish: ${params.link}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export interface PartnerSafeOfferInput {
  product: {
    id: number;
    title: string;
    slug: string;
    description?: string;
    mainImage: string;
    discountPrice: number;
    originalPrice: number;
    currency: string;
    vendorId?: number | null;
    stockQuantity?: number;
    /** Real (manually entered) stock; null / missing = unknown → partners see no stock number */
    stockManual?: number | null;
    salesCount?: number;
    leadBonus?: number;
    preorderCount?: number;
    isContest?: boolean;
    isTop?: boolean;
    isSandbox?: boolean;
    isPublished?: boolean;
    sizes?: string | string[];
    variantsJson?: string;
    deactivatedAt?: string | Date | null;
    createdAt: string | Date;
  };
  vendor?: {
    id: number;
    storeName: string;
    avgDispatchTime: string;
  } | null;
  creatives?: Array<{
    id: number;
    uuid: string;
    productId: number;
    title: string;
    mediaType: string;
    fileUrl: string;
    originalFilename?: string | null;
    mimeType?: string | null;
    fileSizeBytes?: number | null;
    createdAt: string | Date;
  }>;
  cpaModel: 'CPL' | 'CPS';
  effectiveCommissionValue: number;
  estimatedCommissionAmount: number;
  cpaTargetStatus: 'Tasdiqlandi' | 'Yakunlandi';
  isCustomRate: boolean;
  totalSalesCount: number;
  conversionRate: number;
  acceptRate?: number;
  soldCount?: number;
  rejectedCount?: number;
  acceptedCount?: number;
  declinedCount?: number;
}

/**
 * Strictly constructs a partner-safe offer object.
 * Guarantees vendor PII (ownerFullName, phone, telegram, email, taxId, documentNote,
 * warehouseAddress, paymentDetails, commissionAgreement) and internal admin fields
 * are NEVER included in the Partner Portal payload.
 */
/** Stock shown to CPA partners: the admin's manual stock only; null = hidden. */
export function partnerVisibleStock(stockManual: unknown): number | null {
  const n = typeof stockManual === 'number' ? stockManual : stockManual === null || stockManual === undefined || stockManual === '' ? NaN : Number(stockManual);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export function buildPartnerSafeOffer(input: PartnerSafeOfferInput) {
  const { product, vendor } = input;
  const variants = normalizeProductVariants(product.variantsJson, {
    sizes: product.sizes,
    originalPrice: product.originalPrice,
    discountPrice: product.discountPrice,
  });

  const safeCreatives: SafeProductCreative[] = (input.creatives || []).map(c => ({
    id: c.id,
    uuid: c.uuid,
    productId: c.productId,
    title: c.title,
    mediaType: c.mediaType === 'image' ? 'image' : 'video',
    fileUrl: c.fileUrl,
    originalFilename: c.originalFilename || '',
    mimeType: c.mimeType || '',
    fileSizeBytes: Math.max(0, Number(c.fileSizeBytes ?? 0)),
    createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : String(c.createdAt),
  }));

  return {
    id: product.id,
    title: product.title,
    slug: product.slug,
    description: product.description || '',
    mainImage: product.mainImage,
    discountPrice: product.discountPrice,
    originalPrice: product.originalPrice,
    currency: product.currency,
    cpaModel: input.cpaModel,
    effectiveCommissionValue: input.effectiveCommissionValue,
    estimatedCommissionAmount: input.estimatedCommissionAmount,
    cpaTargetStatus: input.cpaTargetStatus,
    isCustomRate: input.isCustomRate,
    vendorId: vendor?.id ?? product.vendorId ?? null,
    vendorName: vendor?.storeName ?? null,
    vendorDispatchTime: vendor?.avgDispatchTime ?? null,
    // Only the real stock entered by the admin; never the old placeholder default 50
    stockQuantity: partnerVisibleStock(product.stockManual),
    salesCount: Math.max(0, Number(input.totalSalesCount ?? product.salesCount ?? 0)),
    conversionRate: Math.max(0, Number(input.conversionRate ?? 0)),
    acceptRate: Math.max(0, Number(input.acceptRate ?? input.conversionRate ?? 0)),
    soldCount: Math.max(0, Number(input.soldCount ?? input.totalSalesCount ?? product.salesCount ?? 0)),
    rejectedCount: Math.max(0, Number(input.rejectedCount ?? 0)),
    acceptedCount: Math.max(0, Number(input.acceptedCount ?? input.totalSalesCount ?? 0)),
    declinedCount: Math.max(0, Number(input.declinedCount ?? 0)),
    leadBonus: Math.max(0, Number(product.leadBonus ?? 0)),
    preorderCount: Math.max(0, Number(product.preorderCount ?? 0)),
    isContest: Boolean(product.isContest),
    isTop: Boolean(product.isTop),
    isSandbox: Boolean(product.isSandbox),
    isPublished: product.isPublished !== false,
    variants,
    creatives: safeCreatives,
    activatedAt:
      product.createdAt instanceof Date
        ? product.createdAt.toISOString()
        : String(product.createdAt),
    deactivatedAt: product.deactivatedAt
      ? product.deactivatedAt instanceof Date
        ? product.deactivatedAt.toISOString()
        : String(product.deactivatedAt)
      : null,
    createdAt:
      product.createdAt instanceof Date
        ? product.createdAt.toISOString()
        : String(product.createdAt),
  };
}

export type GallerySlide =
  | { type: 'image'; src: string; imageIndex: number }
  | { type: 'video' };

export function buildGallerySlides(images: string[], hasVideo: boolean): GallerySlide[] {
  const cleanImages = images.filter(Boolean);
  const slides: GallerySlide[] = cleanImages.map((src, imageIndex) => ({
    type: 'image',
    src,
    imageIndex,
  }));
  if (hasVideo) {
    slides.push({ type: 'video' });
  }
  return slides;
}

export function getNextGallerySlideIndex(currentIndex: number, totalSlides: number): number {
  if (totalSlides <= 1) return 0;
  const safeCurrent = Number.isFinite(currentIndex) && currentIndex >= 0 ? Math.floor(currentIndex) : 0;
  return (safeCurrent + 1) % totalSlides;
}

export function shouldUseGallerySlideTimer(params: {
  totalSlides: number;
  activeMedia: 'image' | 'video';
  isPaused: boolean;
  isVideoAutoplayBlocked: boolean;
}): boolean {
  if (params.totalSlides <= 1 || params.isPaused) return false;
  if (params.activeMedia === 'video') {
    return params.isVideoAutoplayBlocked;
  }
  return true;
}

export type ParsedVideo =
  | { type: 'youtube'; videoId: string; isShorts: boolean }
  | { type: 'direct'; src: string };

export function buildYoutubeEmbedUrl(videoId: string, origin?: string): string {
  const resolvedOrigin =
    typeof origin === 'string'
      ? origin.trim()
      : typeof window !== 'undefined' && typeof window.location?.origin === 'string'
      ? window.location.origin
      : '';
  const safeOrigin =
    resolvedOrigin && /^https?:\/\/[^&#?\s]+$/i.test(resolvedOrigin)
      ? resolvedOrigin
      : resolvedOrigin
      ? encodeURIComponent(resolvedOrigin)
      : '';
  return `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&playsinline=1&enablejsapi=1&rel=0${
    safeOrigin ? `&origin=${safeOrigin}` : ''
  }`;
}

export function parseProductVideoUrl(rawUrl?: string | null): ParsedVideo | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const ytMatch = trimmed.match(
    /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i
  );
  if (ytMatch && ytMatch[1]) {
    return {
      type: 'youtube',
      videoId: ytMatch[1],
      isShorts: /youtube(?:-nocookie)?\.com\/shorts\//i.test(trimmed),
    };
  }

  // Allow http(s) URLs or relative uploaded paths (/uploads/...)
  if (/^(https?:\/\/|\/)/i.test(trimmed)) {
    return { type: 'direct', src: trimmed };
  }

  return null;
}

export function getVideoThumbnailUrl(rawUrl?: string | null, fallbackPoster?: string): string | undefined {
  const parsed = parseProductVideoUrl(rawUrl);
  if (!parsed) return fallbackPoster;
  if (parsed.type === 'youtube') {
    return `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`;
  }
  return fallbackPoster;
}

const LEGACY_DEFAULT_TRUST_BADGES = new Set([
  "o'zbekiston bo'ylab yetkazib berish",
  "o'zbekiston bo'ylab tezkor yetkazib berish.",
  "100% sifat kafolati",
  "100% sifat va original mahsulot kafolati.",
  "qo'lda tekshirib to'lash",
  "mahsulot yetib borgach to'lov qilish.",
]);

export function normalizeProductTrustBadges(rawTrustBadges: unknown): string[] {
  if (Array.isArray(rawTrustBadges)) {
    return rawTrustBadges.map(item => String(item ?? '').trim()).filter(Boolean);
  }
  if (typeof rawTrustBadges === 'string') {
    const trimmed = rawTrustBadges.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map(item => String(item ?? '').trim()).filter(Boolean);
      }
    } catch {
      // Fallback to newline-separated list
    }
    return trimmed
      .split(/\r?\n/)
      .map(item => item.trim())
      .filter(Boolean);
  }
  return [];
}

export function resolveProductTrustBadges(
  rawTrustBadges: string | string[] | null | undefined,
  localizedDefaults?: readonly string[]
): string[] {
  const items = normalizeProductTrustBadges(rawTrustBadges);
  if (items.length === 0) {
    return [];
  }

  if (localizedDefaults && localizedDefaults.length > 0) {
    const allAreLegacyDefaults =
      items.length === 3 &&
      items.every(item => LEGACY_DEFAULT_TRUST_BADGES.has(item.toLowerCase()));
    if (allAreLegacyDefaults) {
      return [...localizedDefaults];
    }
  }

  return items;
}

export interface ProductEditorPreviewInput {
  id?: number;
  uuid?: string;
  title: string;
  slug: string;
  description: string;
  mainImage: string;
  additionalImages: string;
  videoUrl: string;
  originalPrice: string | number;
  discountPrice: string | number;
  currency: string;
  countdownExpiry: string;
  timerEnabled: boolean;
  evergreenTimerEnabled: boolean;
  timerStyle?: string;
  timerMode?: string;
  timerAccent?: string;
  landingTemplate?: string;
  landingTheme?: 'dark' | 'light';
  ctaAutoHide?: string;
  galleryMode?: string;
  galleryIntervalSec?: number;
  expiredMessage: string;
  promoBadge: string;
  discountBadgeText?: string;
  orderButtonText: string;
  subButtonText: string;
  nameFieldRequired: boolean;
  phoneFieldRequired: boolean;
  consentCheckbox: boolean;
  allowQuantitySelection: boolean;
  maxQuantity: string | number;
  defaultQuantity: string | number;
  allowSizeSelection: boolean;
  sizes: string[];
  sizeInput?: string;
  sizeRequired: boolean;
  trustBadges: string;
  footerText: string;
  seoTitle?: string;
  seoDescription?: string;
  isPublished: boolean;
  variants?: ProductVariant[];
  regionFieldMode?: string;
  requirePhoneOtp?: boolean;
  otpChannel?: string;
  /** Global "show region on order form" site setting (for 'inherit' mode preview) */
  globalRegionFieldEnabled?: boolean;
}

/** Stored form of the manual discount badge: trimmed, single line, max 16 characters. */
export function normalizeDiscountBadgeText(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 16) : '';
}

/**
 * Text shown in the landing's discount badge. A number ("30", "30%", "-30%", "−30 %") is shown as "-30%";
 * any other text ("HIT", "-50% AKSIYA") as typed. Empty = no badge.
 */
export function formatDiscountBadge(raw: unknown): string {
  const text = normalizeDiscountBadgeText(raw);
  if (!text) return '';
  const m = /^[-−–]?\s*(\d{1,3}(?:[.,]\d{1,2})?)\s*%?$/.exec(text);
  if (m) {
    const n = Number(m[1].replace(',', '.'));
    return n > 0 ? `-${n}%` : '';
  }
  return text;
}

export function buildPreviewProductFromEditorState(input: ProductEditorPreviewInput): Product {
  const parsedOriginal = Math.max(0, Math.round(Number(input.originalPrice) || 0));
  const parsedDiscount = Math.max(0, Math.round(Number(input.discountPrice) || 0));
  const parsedMaxQty = Math.max(1, Math.min(99, Math.round(Number(input.maxQuantity) || 10)));
  const parsedDefQty = Math.max(1, Math.min(parsedMaxQty, Math.round(Number(input.defaultQuantity) || 1)));
  const additionalImagesArray = (input.additionalImages || '')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean);
  const trustBadgesArray = normalizeProductTrustBadges(input.trustBadges);
  const mergedSizes = parseProductSizes([
    ...(Array.isArray(input.sizes) ? input.sizes : []),
    ...(input.sizeInput ? input.sizeInput.split(',') : []),
  ]);

  let isoCountdownExpiry: string | null = null;
  if (input.countdownExpiry && input.countdownExpiry.trim()) {
    const parsedDate = new Date(input.countdownExpiry);
    if (!Number.isNaN(parsedDate.getTime())) {
      isoCountdownExpiry = parsedDate.toISOString();
    }
  }

  const nowIso = new Date().toISOString();

  return {
    id: input.id ?? 0,
    uuid: input.uuid || 'preview-product',
    title: input.title || '',
    slug: (input.slug || '').trim() || 'yangi-mahsulot',
    description: input.description || '',
    mainImage: (input.mainImage || '').trim(),
    additionalImages: JSON.stringify(additionalImagesArray),
    videoUrl: (input.videoUrl || '').trim() || undefined,
    originalPrice: parsedOriginal,
    discountPrice: parsedDiscount,
    discountPercent: calculateDiscountPercent(parsedOriginal, parsedDiscount),
    currency: (input.currency || "so'm").trim() || "so'm",
    countdownExpiry: isoCountdownExpiry,
    timerEnabled: Boolean(input.timerEnabled),
    evergreenTimerEnabled: Boolean(input.evergreenTimerEnabled),
    timerStyle: input.timerStyle,
    timerMode: input.timerMode,
    timerAccent: input.timerAccent,
    landingTemplate: input.landingTemplate,
    landingTheme: input.landingTheme,
    ctaAutoHide: input.ctaAutoHide,
    galleryMode: input.galleryMode,
    galleryIntervalSec: input.galleryIntervalSec,
    expiredMessage: input.expiredMessage || '',
    promoBadge: input.promoBadge || '',
    discountBadgeText: normalizeDiscountBadgeText(input.discountBadgeText),
    orderButtonText: input.orderButtonText || '',
    subButtonText: input.subButtonText || '',
    nameFieldRequired: Boolean(input.nameFieldRequired),
    phoneFieldRequired: Boolean(input.phoneFieldRequired),
    consentCheckbox: Boolean(input.consentCheckbox),
    allowQuantitySelection: Boolean(input.allowQuantitySelection),
    requirePhoneOtp: input.requirePhoneOtp === true,
    otpChannel: input.otpChannel || 'sms',
    maxQuantity: parsedMaxQty,
    defaultQuantity: parsedDefQty,
    allowSizeSelection: Boolean(input.allowSizeSelection),
    sizes: JSON.stringify(mergedSizes),
    sizeRequired: Boolean(input.sizeRequired),
    trustBadges: JSON.stringify(trustBadgesArray),
    footerText: input.footerText || '',
    seoTitle: (input.seoTitle || '').trim() || (input.title || '').trim(),
    seoDescription: (input.seoDescription || '').trim() || (input.description || '').replace(/\*\*([\s\S]+?)\*\*/g, '$1').slice(0, 160),
    isPublished: Boolean(input.isPublished),
    variants: Array.isArray(input.variants) ? input.variants : [],
    regionFieldMode: normalizeRegionFieldMode(input.regionFieldMode),
    showRegionField: resolveRegionFieldVisibility(input.regionFieldMode, input.globalRegionFieldEnabled),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

