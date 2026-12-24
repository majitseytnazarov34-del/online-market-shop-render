import { analyzeLeadQuality, cleanPhoneString } from './leadValidation.ts';
import { leadMatchesStatusFilter } from './leadStatusFilter.ts';

export type LeadExportQualityFilter = 'all' | 'valid' | 'suspicious';
/**
 * One primary source per order (the same values are stored in leads.primary_source by a DB trigger,
 * see src/db/migrations/20261224_lead_primary_source.sql):
 *   catalog     — catalog page order (/k/<number>, lead_source = 'organic_catalog')
 *   cpa_partner — CPA partner (ref / partner stream /oqim/<id>)
 *   own_stream  — site-owner stream (?stream=own-…)
 *   direct      — plain site / ad landing order
 */
export const LEAD_PRIMARY_SOURCES = ['direct', 'cpa_partner', 'catalog', 'own_stream'] as const;
export type LeadPrimarySource = (typeof LEAD_PRIMARY_SOURCES)[number];
export type LeadExportSourceFilter = 'all' | LeadPrimarySource;

type LeadSourceFields = {
  primarySource?: string | null;
  leadSource?: string | null;
  sourceType?: string | null;
  affiliateId?: number | null;
  affiliateCode?: string | null;
  ownerStreamId?: number | null;
};

const isPrimarySource = (v: unknown): v is LeadPrimarySource =>
  typeof v === 'string' && (LEAD_PRIMARY_SOURCES as readonly string[]).includes(v);

/** Same rule as the DB function leads_primary_source_of (priority: catalog → CPA partner → own stream → direct). */
export function computeLeadPrimarySource(lead: LeadSourceFields): LeadPrimarySource {
  if (lead.leadSource === 'organic_catalog') return 'catalog';
  if (lead.sourceType === 'affiliate' || lead.affiliateId || lead.affiliateCode) return 'cpa_partner';
  if (lead.ownerStreamId) return 'own_stream';
  return 'direct';
}

/** The order's primary source: the stored value when present, otherwise computed from its fields. */
export function leadPrimarySource(lead: LeadSourceFields): LeadPrimarySource {
  return isPrimarySource(lead.primarySource) ? lead.primarySource : computeLeadPrimarySource(lead);
}

/** Exactly one source filter matches each order, so the per-source counts always add up to "Barchasi". */
export function leadMatchesSourceFilter(lead: LeadSourceFields, filter: LeadExportSourceFilter): boolean {
  return filter === 'all' || leadPrimarySource(lead) === filter;
}

/** Counts per primary source (+ 'all'); the four sources always sum to 'all'. */
export function countLeadsBySource(list: LeadSourceFields[]): Record<LeadExportSourceFilter, number> {
  const counts: Record<LeadExportSourceFilter, number> = { all: list.length, direct: 0, cpa_partner: 0, catalog: 0, own_stream: 0 };
  for (const l of list) counts[leadPrimarySource(l)] += 1;
  return counts;
}

export interface ExportableLeadRecord {
  id: number;
  leadUuid?: string | null;
  customerName?: string | null;
  phoneNumber?: string | null;
  region?: string | null;
  productTitleSnapshot?: string | null;
  selectedSize?: string | null;
  quantity?: number | null;
  discountPriceSnapshot?: number | null;
  totalAmount?: number | null;
  status?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  metaCampaignId?: string | null;
  productSubdomain?: string | null;
  sourceType?: string | null;
  affiliateCode?: string | null;
  subId1?: string | null;
  subId2?: string | null;
  commissionStatus?: string | null;
  commissionAmount?: number | null;
  createdAt?: Date | string | null;
}

export interface LeadExportFilterOptions {
  status?: string;
  quality?: string;
  source?: string;
  search?: string;
}

export const MISSING_TEXT_VALUE = 'Ko‘rsatilmagan';

export const LEAD_CSV_HEADERS = [
  'Buyurtma ID',
  'Yaratilgan Vaqt',
  'Mijoz Ismi',
  'Telefon Raqam',
  'Viloyat / Hudud',
  'Mahsulot Nomi',
  'O‘lcham / Variant',
  'Miqdor',
  "Birlik Narxi (so'm)",
  "Jami Summa (so'm)",
  'Holat',
  'Tekshiruv Belgisi',
  'UTM Source',
  'UTM Medium',
  'UTM Campaign',
  'Meta Campaign ID',
  'Subdomen',
  'Lid UUID',
  'Trafik Manbasi',
  'Hamkor Kodi',
  'Sub1',
  'Sub2',
  'Komissiya Holati',
  "Komissiya (so'm)",
] as const;

export function normalizeQualityFilter(raw?: string): LeadExportQualityFilter {
  if (raw === 'valid' || raw === 'suspicious') {
    return raw;
  }
  return 'all';
}

/** Accepts the primary source values and the older aliases (affiliate → cpa_partner, owner → own_stream). */
export function normalizeSourceFilter(raw?: string): LeadExportSourceFilter {
  if (raw === 'affiliate' || raw === 'cpa') return 'cpa_partner';
  if (raw === 'owner') return 'own_stream';
  return isPrimarySource(raw) ? raw : 'all';
}

export function textOrFallback(value: unknown, fallback: string = MISSING_TEXT_VALUE): string {
  if (value === null || value === undefined) return fallback;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

/**
 * Formats timestamps consistently in Asia/Tashkent timezone (YYYY-MM-DD HH:mm:ss)
 * without commas so Excel/Sheets columns never split or shift.
 */
export function formatExportTimestamp(value: Date | string | null | undefined): string {
  if (!value) return MISSING_TEXT_VALUE;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return MISSING_TEXT_VALUE;

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const part = (type: string) => parts.find(p => p.type === type)?.value || '00';
  return `${part('year')}-${part('month')}-${part('day')} ${part('hour')}:${part('minute')}:${part('second')}`;
}

/**
 * Normalizes and formats phone numbers as clean text (+998901234567)
 * without formula prefixes or extra quotation marks.
 */
export function formatPhoneForExcelCsv(rawPhone: unknown): string {
  if (rawPhone === null || rawPhone === undefined) return MISSING_TEXT_VALUE;
  const rawStr = String(rawPhone).trim();
  if (!rawStr) return MISSING_TEXT_VALUE;

  const cleaned = cleanPhoneString(rawStr);
  const digitsOnly = rawStr.replace(/\D/g, '');
  let normalized = rawStr;

  if (/^\+998[0-9]{9}$/.test(cleaned)) {
    normalized = cleaned;
  } else if (/^998[0-9]{9}$/.test(digitsOnly)) {
    normalized = `+${digitsOnly}`;
  } else if (/^[0-9]{9}$/.test(digitsOnly)) {
    normalized = `+998${digitsOnly}`;
  }

  const safePhone = normalized.replace(/[^0-9+\-() ]/g, '').trim();
  if (!safePhone) return MISSING_TEXT_VALUE;

  return safePhone;
}

/**
 * RFC 4180 compliant text cell escaping:
 * normalizes CR/LF to LF, wraps in double quotes, and doubles any internal quotes.
 */
export function escapeCsvTextCell(value: unknown): string {
  if (value === null || value === undefined) return `"${MISSING_TEXT_VALUE}"`;
  const normalized = String(value).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return `"${normalized.replace(/"/g, '""')}"`;
}

/**
 * Clean integer/numeric CSV formatting without units, spaces, or quotes.
 */
export function formatCsvIntegerCell(value: number): string {
  const num = Number.isFinite(value) ? Math.round(value) : 0;
  return String(num);
}

/**
 * Filters leads consistently with the LeadsView UI (status tab, quality tab, and search box).
 */
export function filterLeadsForExport<T extends ExportableLeadRecord>(
  allLeads: T[],
  options: LeadExportFilterOptions = {}
): T[] {
  const statusFilter = typeof options.status === 'string' ? options.status.trim() : '';
  const qualityFilter = normalizeQualityFilter(options.quality);
  const sourceFilter = normalizeSourceFilter(options.source);
  const query = typeof options.search === 'string' ? options.search.trim().toLowerCase() : '';
  const queryDigits = query.replace(/\D/g, '');

  return allLeads.filter(lead => {
    if (!leadMatchesStatusFilter(lead.status, statusFilter)) {
      return false;
    }

    if (!leadMatchesSourceFilter(lead, sourceFilter)) return false;

    if (qualityFilter !== 'all') {
      const quality = analyzeLeadQuality(lead.customerName || '', lead.phoneNumber || '');
      if (qualityFilter === 'suspicious' && !quality.isSuspicious) return false;
      if (qualityFilter === 'valid' && quality.isSuspicious) return false;
    }

    if (!query) return true;

    const name = (lead.customerName || '').toLowerCase();
    const phone = lead.phoneNumber || '';
    const phoneDigits = phone.replace(/\D/g, '');
    const productTitle = (lead.productTitleSnapshot || '').toLowerCase();
    const subdomain = (lead.productSubdomain || '').toLowerCase();
    const campaign = (lead.utmCampaign || '').toLowerCase();
    const region = (lead.region || '').toLowerCase();
    const size = (lead.selectedSize || '').toLowerCase();
    const uuid = (lead.leadUuid || '').toLowerCase();
    const affCode = (lead.affiliateCode || '').toLowerCase();
    const sub1 = (lead.subId1 || '').toLowerCase();
    const sub2 = (lead.subId2 || '').toLowerCase();
    const idStr = String(lead.id);

    return (
      name.includes(query) ||
      phone.toLowerCase().includes(query) ||
      (queryDigits.length >= 2 && phoneDigits.includes(queryDigits)) ||
      productTitle.includes(query) ||
      subdomain.includes(query) ||
      campaign.includes(query) ||
      region.includes(query) ||
      size.includes(query) ||
      affCode.includes(query) ||
      sub1.includes(query) ||
      sub2.includes(query) ||
      idStr === query ||
      `#${idStr}` === query ||
      uuid.includes(query)
    );
  });
}

export interface BuiltLeadCsvRow {
  orderId: number;
  createdAt: string;
  customerName: string;
  phoneNumber: string;
  region: string;
  productTitle: string;
  selectedSize: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  status: string;
  qualityLabel: 'Shubhali / Test' | 'Oddiy';
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  metaCampaignId: string;
  subdomain: string;
  leadUuid: string;
  sourceTypeLabel: 'Hamkorlik (CPA)' | 'O‘z do‘kon (Direct)';
  affiliateCode: string;
  subId1: string;
  subId2: string;
  commissionStatus: string;
  commissionAmount: number;
}

export function mapLeadToExportRow(lead: ExportableLeadRecord): BuiltLeadCsvRow {
  const qty = Math.max(1, Math.round(Number(lead.quantity) || 1));
  const unitPrice = Math.max(0, Math.round(Number(lead.discountPriceSnapshot) || 0));
  const rawTotal = Number(lead.totalAmount);
  const totalAmount = Number.isFinite(rawTotal) && rawTotal > 0 ? Math.round(rawTotal) : unitPrice * qty;
  const quality = analyzeLeadQuality(lead.customerName || '', lead.phoneNumber || '');
  const isAffiliate = lead.sourceType === 'affiliate';

  return {
    orderId: Math.max(0, Math.round(Number(lead.id) || 0)),
    createdAt: formatExportTimestamp(lead.createdAt),
    customerName: textOrFallback(lead.customerName),
    phoneNumber: formatPhoneForExcelCsv(lead.phoneNumber),
    region: textOrFallback(lead.region),
    productTitle: textOrFallback(lead.productTitleSnapshot),
    selectedSize: textOrFallback(lead.selectedSize),
    quantity: qty,
    unitPrice,
    totalAmount,
    status: textOrFallback(lead.status),
    qualityLabel: quality.isSuspicious ? 'Shubhali / Test' : 'Oddiy',
    utmSource: textOrFallback(lead.utmSource),
    utmMedium: textOrFallback(lead.utmMedium),
    utmCampaign: textOrFallback(lead.utmCampaign),
    metaCampaignId: textOrFallback(lead.metaCampaignId),
    subdomain: textOrFallback(lead.productSubdomain),
    leadUuid: textOrFallback(lead.leadUuid, '—'),
    sourceTypeLabel: isAffiliate ? 'Hamkorlik (CPA)' : 'O‘z do‘kon (Direct)',
    affiliateCode: isAffiliate ? textOrFallback(lead.affiliateCode) : '—',
    subId1: isAffiliate ? textOrFallback(lead.subId1, '—') : '—',
    subId2: isAffiliate ? textOrFallback(lead.subId2, '—') : '—',
    commissionStatus: isAffiliate ? textOrFallback(lead.commissionStatus, 'HOLD') : 'NONE',
    commissionAmount: isAffiliate ? Math.max(0, Math.round(Number(lead.commissionAmount) || 0)) : 0,
  };
}

/**
 * Generates an Excel/Google Sheets compatible UTF-8 BOM CSV string with CRLF line endings.
 */
export function buildLeadsCsv(rowsData: ExportableLeadRecord[]): string {
  const headerLine = LEAD_CSV_HEADERS.map(h => escapeCsvTextCell(h)).join(',');

  const dataLines = rowsData.map(lead => {
    const r = mapLeadToExportRow(lead);
    return [
      formatCsvIntegerCell(r.orderId),
      escapeCsvTextCell(r.createdAt),
      escapeCsvTextCell(r.customerName),
      escapeCsvTextCell(r.phoneNumber),
      escapeCsvTextCell(r.region),
      escapeCsvTextCell(r.productTitle),
      escapeCsvTextCell(r.selectedSize),
      formatCsvIntegerCell(r.quantity),
      formatCsvIntegerCell(r.unitPrice),
      formatCsvIntegerCell(r.totalAmount),
      escapeCsvTextCell(r.status),
      escapeCsvTextCell(r.qualityLabel),
      escapeCsvTextCell(r.utmSource),
      escapeCsvTextCell(r.utmMedium),
      escapeCsvTextCell(r.utmCampaign),
      escapeCsvTextCell(r.metaCampaignId),
      escapeCsvTextCell(r.subdomain),
      escapeCsvTextCell(r.leadUuid),
      escapeCsvTextCell(r.sourceTypeLabel),
      escapeCsvTextCell(r.affiliateCode),
      escapeCsvTextCell(r.subId1),
      escapeCsvTextCell(r.subId2),
      escapeCsvTextCell(r.commissionStatus),
      formatCsvIntegerCell(r.commissionAmount),
    ].join(',');
  });

  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
}
