export type ProductType = 'catalog' | 'cpa';

export interface Product {
  id: number;
  uuid: string;
  title: string;
  slug: string;
  description: string;
  mainImage: string;
  additionalImages: string; // JSON string array
  videoUrl?: string;
  originalPrice: number;
  discountPrice: number;
  discountPercent?: number;
  currency: string;
  countdownExpiry: string | null;
  timerEnabled: boolean;
  evergreenTimerEnabled?: boolean;
  /** Countdown look on the landing (see src/lib/timerStyles.ts) */
  timerStyle?: string;
  /** Which units the countdown shows: dh | dhm | dhms | hms | ms */
  timerMode?: string;
  /** Countdown accent: 'brand' (site burgundy) or 'blue' */
  timerAccent?: string;
  /** Ad landing template id (src/lib/landingTemplates.ts); 'organik' = original landing */
  landingTemplate?: string;
  /** Manual landing + order form mode: 'dark' (default) | 'light' */
  landingTheme?: 'dark' | 'light';
  /** Floating order button auto-hide near the form: 'default' | 'on' | 'off' */
  ctaAutoHide?: string;
  /** 'manual' | 'auto' photo gallery */
  galleryMode?: string;
  galleryIntervalSec?: number;
  expiredMessage: string;
  promoBadge: string;
  /** Optional manual discount badge on the ad landing (empty = no badge). */
  discountBadgeText?: string;
  orderButtonText: string;
  subButtonText: string;
  nameFieldRequired: boolean;
  phoneFieldRequired: boolean;
  consentCheckbox: boolean;
  allowQuantitySelection?: boolean;
  maxQuantity?: number;
  defaultQuantity?: number;
  allowSizeSelection?: boolean;
  sizes?: string | string[];
  sizeRequired?: boolean;
  trustBadges: string; // JSON string array
  footerText: string;
  seoTitle: string;
  seoDescription: string;
  isPublished: boolean;
  cpaEnabled?: boolean;
  cpaModel?: 'CPL' | 'CPS';
  cpaCommissionValue?: number;
  cpaTargetStatus?: 'Tasdiqlandi' | 'Yakunlandi';
  vendorId?: number | null;
  vendorName?: string | null;
  vendorDispatchTime?: string | null;
  stockQuantity?: number;
  /** Optional manual stock (admin); null = unknown → the admin card shows no stock */
  stockManual?: number | null;
  /** Catalog: free-text category (recommendations use it) */
  category?: string;
  /** Catalog: "Sotuvda bor" (true) / "Mahsulot tugagan" (false) */
  inStock?: boolean;
  /** Catalog: own delivery fee (null = Settings default, 0 = "Bepul") */
  deliveryFeeOverride?: number | null;
  /** Catalog: own delivery time text (null = Settings default) */
  deliveryTime?: string | null;
  /** Catalog: own support contacts (null = Settings default) */
  supportTelegram?: string | null;
  supportPhone?: string | null;
  supportHours?: string | null;
  salesCount?: number;
  /** Admin list only: real "Zaxira / Sotuv" numbers for the product card (no placeholders) */
  cardStats?: import('../lib/productCardStats.ts').ProductCardStats;
  conversionRate?: number;
  isTop?: boolean;
  isSandbox?: boolean;
  leadBonus?: number;
  preorderCount?: number;
  isContest?: boolean;
  variantsJson?: string;
  variants?: ProductVariant[];
  /** Order form "Viloyat / Hudud" select: 'inherit' (global setting) | 'show' | 'hide' */
  regionFieldMode?: 'inherit' | 'show' | 'hide';
  /** Resolved by the server (product override or global setting) */
  showRegionField?: boolean;
  /** Listed in the catalog home and reachable at /shop/product/:slug */
  showInCatalog?: boolean;
  /** Target ad landing reachable at /promo/:slug (and legacy /?p=, /p/, ?stream=) */
  promoEnabled?: boolean;
  /** Catalog product page: show countdown timer (default off) */
  catalogTimerEnabled?: boolean;
  /** Catalog product page: show promo extras (badge, trust badges, sticky CTA) (default off) */
  catalogPromoEnabled?: boolean;
  requirePhoneOtp?: boolean;
  otpChannel?: 'none' | 'sms' | 'telegram' | 'hybrid' | string;
  /** JSON array of sold-out size labels */
  unavailableSizes?: string;
  /** JSON [{label, price, oldPrice, available}] per size */
  sizeOptions?: string;
  /** 'catalog' (storefront only) or 'cpa' (partner offers + target landing only). Missing = 'cpa' */
  productType?: ProductType;
  creatives?: ProductCreative[];
  deactivatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductVariant {
  label: string;
  sku?: string;
  originalPrice: number;
  discountPrice: number;
  /** false = sold out ("Tugagan"): shown greyed out, cannot be ordered. Missing = available. */
  available?: boolean;
  /** Optional stock count (null / missing = not tracked). 0 means sold out. */
  stock?: number | null;
}

export interface ProductCreative {
  id: number;
  uuid: string;
  productId: number;
  title: string;
  mediaType: 'video' | 'image';
  fileUrl: string;
  originalFilename?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  createdAt: string;
}

export type VendorStatus = 'Faol' | 'Tekshiruvda' | 'To‘xtatilgan';
export type VendorFulfillmentModel = 'FBS' | 'FBO' | 'DBS';
export type VendorBusinessType =
  | 'Xitoy / Import savdo'
  | 'Mahalliy chakana / Ulgurji'
  | 'YaTT'
  | 'MChJ'
  | 'O‘zini o‘zi band qilgan';

export interface Vendor {
  id: number;
  uuid: string;
  storeName: string;
  ownerFullName: string;
  phone: string;
  telegram: string;
  email: string;
  businessType: VendorBusinessType | string;
  legalEntityName: string;
  taxId: string;
  pinfl: string;
  isVatPayer: boolean;
  mainCategory: string;
  estimatedSkuCount: number;
  fulfillmentModel: VendorFulfillmentModel | string;
  documentNote: string;
  documentUrl: string;
  region: string;
  district: string;
  warehouseAddress: string;
  avgDispatchTime: string;
  paymentDetails: string;
  commissionAgreement: string;
  adminNote: string;
  applicationSource: 'admin' | 'self_apply' | string;
  status: VendorStatus | string;
  agreedToTerms: boolean;
  agreedAt: string | null;
  documentsVerified?: boolean;
  documentsVerifiedAt?: string | null;
  documentsVerifiedBy?: string;
  productNotes?: string;
  marketplaceExperience?: string;
  startingCapital?: string;
  productsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface VendorOption {
  id: number;
  storeName: string;
  status?: string;
  avgDispatchTime?: string;
}

export type ProductSortMode = 'newest' | 'top' | 'sandbox' | 'stock' | 'top_sales';

export type LeadStatus = 'Yangi' | 'Bog‘lanildi' | 'Tasdiqlandi' | 'Yetkazishga berildi' | 'Yakunlandi' | 'Bekor qilindi';
export type TrafficSourceType = 'direct' | 'affiliate';
export type AffiliateCommissionStatus = 'NONE' | 'HOLD' | 'APPROVED' | 'FROZEN' | 'CANCELLED';

export interface Lead {
  id: number;
  leadUuid: string;
  customerName: string;
  phoneNumber: string;
  /** Confirmed with the 4-digit code (OTP products) */
  phoneVerified?: boolean;
  productId: number | null;
  productTitleSnapshot: string;
  productSubdomain: string;
  productMainImage?: string | null;
  originalPriceSnapshot: number;
  discountPriceSnapshot: number;
  selectedSize?: string | null;
  selectedVariant?: string | null;
  leadSource?: string;
  /** One primary source: 'catalog' | 'cpa_partner' | 'own_stream' | 'direct' */
  primarySource?: string | null;
  ownerStreamId?: number | null;
  deliveryFee?: number;
  /** Archived order (excluded from dashboard statistics) */
  archivedAt?: string | null;
  /** Test order ("O'chirish (Test)"), excluded from dashboard statistics */
  isTest?: boolean;
  quantity?: number;
  totalAmount?: number;
  region?: string | null;
  status: LeadStatus;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  metaCampaignId: string | null;
  metaAdsetId: string | null;
  metaAdId: string | null;
  fbclid: string | null;
  landingPage: string | null;
  referrer: string | null;
  notes: string | null;
  sourceType?: TrafficSourceType;
  affiliateId?: number | null;
  affiliateCode?: string | null;
  streamId?: number | null;
  streamCode?: string | null;
  subId1?: string | null;
  subId2?: string | null;
  commissionStatus?: AffiliateCommissionStatus;
  commissionAmount?: number;
  commissionModelSnapshot?: 'CPL' | 'CPS' | null;
  commissionRateSnapshot?: number | null;
  commissionTargetStatusSnapshot?: 'Tasdiqlandi' | 'Yakunlandi' | null;
  commissionApprovedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliatePartner {
  id: number;
  uuid: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  referralCode: string;
  status: 'ACTIVE' | 'BLOCKED';
  commissionOverrideEnabled: boolean;
  customCommissionModel: 'CPL' | 'CPS' | null;
  customCommissionValue: number | null;
  paymentDetails: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  stats?: {
    totalLeads: number;
    holdLeads: number;
    approvedLeads: number;
    cancelledLeads: number;
    frozenLeads: number;
    holdBalance: number;
    approvedTotal: number;
    paidTotal: number;
    pendingPayoutTotal: number;
    availableBalance: number;
    streamsCount?: number;
    pendingPayoutsCount?: number;
  };
}

export interface AffiliatePayout {
  id: number;
  payoutUuid: string;
  affiliateId: number;
  affiliateName?: string;
  affiliateUsername?: string;
  affiliateCode?: string;
  amount: number;
  paymentDetails: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNote: string | null;
  processedBy: string | null;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AffiliateApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AffiliateApplication {
  id: number;
  uuid: string;
  fullName: string;
  phone: string;
  username: string;
  email: string;
  telegram: string;
  trafficSources: string;
  agreedToTerms: boolean;
  agreedAt: string | null;
  status: AffiliateApplicationStatus;
  rejectionReason: string | null;
  adminNote: string | null;
  affiliateId: number | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  affiliateReferralCode?: string | null;
}

export interface PartnerOffer {
  id: number;
  title: string;
  slug: string;
  description?: string;
  mainImage: string;
  discountPrice: number;
  originalPrice: number;
  currency: string;
  cpaModel: 'CPL' | 'CPS';
  effectiveCommissionValue: number;
  estimatedCommissionAmount: number;
  cpaTargetStatus: 'Tasdiqlandi' | 'Yakunlandi';
  isCustomRate: boolean;
  vendorId: number | null;
  vendorName: string | null;
  vendorDispatchTime: string | null;
  /** Real stock entered by the admin; null = unknown (hidden) */
  stockQuantity: number | null;
  salesCount: number;
  conversionRate: number;
  acceptRate: number;
  soldCount: number;
  rejectedCount: number;
  acceptedCount: number;
  declinedCount: number;
  leadBonus: number;
  preorderCount: number;
  isContest: boolean;
  isTop: boolean;
  isSandbox: boolean;
  isPublished: boolean;
  variants: ProductVariant[];
  creatives: ProductCreative[];
  activatedAt: string;
  deactivatedAt: string | null;
  createdAt: string;
}

export interface AffiliateStream {
  id: number;
  uuid: string;
  streamCode: string;
  affiliateId: number;
  productId: number;
  name: string;
  subId1: string | null;
  subId2: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  clicksCount: number;
  leadsCount: number;
  approvedLeadsCount: number;
  approvedEarnings: number;
  holdEarnings: number;
  productTitle: string;
  productSlug: string;
  productMainImage: string;
  productDiscountPrice: number;
  productCurrency: string;
  /** Real stock entered by the admin; null = unknown (hidden) */
  productStockQuantity: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface OwnerStreamCta {
  socialNetworkName: string;
  socialUrl: string;
  ctaButtonText: string;
  /** Seconds before the success modal redirects to socialUrl (null/undefined = no auto redirect) */
  autoRedirectSeconds?: number | null;
  /** 'site' = the link is our catalog (different texts in the success modal); default 'social' */
  redirectTarget?: 'social' | 'site';
}

export interface OwnerStream {
  id: number;
  uuid: string;
  streamCode: string;
  productId: number;
  createdByAdminId: number | null;
  name: string;
  socialNetworkName: string;
  socialUrl: string;
  ctaButtonText: string;
  /** Buyer-facing landing language: 'uz' (default) or 'kaa' (Qaraqalpaqsha) */
  landingLanguage?: 'uz' | 'kaa';
  kaaTitle?: string | null;
  kaaDescription?: string | null;
  kaaSourceKey?: string | null;
  autoRedirectEnabled?: boolean;
  autoRedirectSeconds?: number;
  /** 'social' (default) | 'site' (catalog); redirectUrl mirrors socialUrl */
  redirectTarget?: 'social' | 'site';
  redirectUrl?: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  /** A/B overrides (optional; null = the product's own setting) */
  landingTemplate?: string | null;
  coverImage?: string | null;
  cpaStreamId?: string | null;
  deliveryChannel?: 'site' | 'yuboraman' | 'targenix' | null;
  /** Landing mode of this stream: 'dark' | 'light' (null = the product's mode) */
  landingTheme?: 'dark' | 'light' | null;
  clicksCount: number;
  leadsCount: number;
  productTitle: string;
  productSlug: string;
  productMainImage: string;
  productDiscountPrice: number;
  productCurrency: string;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerLead {
  id: number;
  leadUuid: string;
  productTitle: string;
  productSubdomain: string;
  maskedPhone: string;
  region: string | null;
  quantity: number;
  totalAmount: number;
  status: LeadStatus;
  subId1: string | null;
  subId2: string | null;
  commissionStatus: AffiliateCommissionStatus;
  commissionAmount: number;
  commissionModel: 'CPL' | 'CPS' | null;
  commissionRate: number | null;
  createdAt: string;
}

export interface PartnerDashboardStats {
  totalLeads: number;
  holdLeads: number;
  approvedLeads: number;
  cancelledLeads: number;
  frozenLeads: number;
  holdBalance: number;
  approvedTotal: number;
  paidTotal: number;
  pendingPayoutTotal: number;
  availableBalance: number;
}

export interface LeadNote {
  id: number;
  leadId: number;
  authorName: string;
  note: string;
  createdAt: string;
}

export interface AdCampaign {
  id: number;
  campaignId: string;
  productId: number | null;
  name: string;
  objective: string;
  status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
  dailyBudget: number | null;
  lifetimeBudget: number | null;
  currency: string;
  headline: string;
  adText: string;
  imageUrl: string;
  targetSubdomain: string;
  placements: string;
  targetingCountry: string;
  targetingAgeMin: number;
  targetingAgeMax: number;
  targetingGender: string;
  targetingSpec?: string;
  impressions: number;
  clicks: number;
  spend: number;
  leadsCount: number;
  cpl: number;
  ctr: number;
  cpc: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUser {
  id: number;
  uid: string;
  email: string;
  username: string;
  fullName: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'OPERATOR';
  isActive: boolean;
  permissions: string[];
  createdAt?: string;
}

export interface AuditLog {
  id: number;
  actorId: number | null;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  ipAddress: string | null;
  createdAt: string;
}

export interface MetaSettings {
  id?: number;
  appId: string;
  appSecret: string;
  adAccountId: string;
  pageId: string;
  instagramAccountId: string;
  pixelId: string;
  conversionsApiToken: string;
  accessToken: string;
  testEventCode?: string;
  isLive: boolean;
  updatedAt?: string;
}

export type MetaValueSource = 'db' | 'env' | 'none';

/** Values actually used by Pixel / CAPI after the DB → Render ENV fallback (no secrets). */
export interface MetaEffectiveTracking {
  pixelId: string;
  pixelSource: MetaValueSource;
  tokenSource: MetaValueSource;
  testEventSource: MetaValueSource;
  capiStatus: 'live' | 'demo_mode' | 'no_pixel' | 'no_token';
  envPresent: { pixelId: boolean; capiToken: boolean; testEventCode: boolean };
}

// ---------------------------------------------------------------- External CPA networks (admin only)
export type CpaNetworkMode = 'api' | 'redirect';
export type CpaAuthType = 'none' | 'api_key' | 'bearer' | 'custom_header' | 'query_param' | 'basic';
export type CpaDeliveryStatus = 'pending' | 'sent' | 'failed' | 'redirected' | 'skipped';

export interface CpaNetwork {
  id: number;
  slug: string;
  name: string;
  isEnabled: boolean;
  mode: CpaNetworkMode;
  apiUrl: string;
  httpMethod: 'POST' | 'GET';
  bodyFormat: 'json' | 'form';
  authType: CpaAuthType;
  /** Header name (api_key / custom_header) or query parameter name (query_param) */
  authHeaderName: string;
  /** Always empty from the server; authTokenHint shows "••••abcd" when a token is stored. */
  authToken: string;
  authTokenHint: string;
  /** HTTP Basic Auth username (100k.uz); the password is the auth token */
  authUsername?: string;
  /** Always empty from the server; webhookSecretHint shows "••••abcd" when set */
  webhookSecret?: string;
  webhookSecretHint?: string;
  /** 100k.uz Lead Source API network (slug 100k… or api.100k.uz URL) */
  is100k?: boolean;
  /** Sotuvchi.com API v2 network (slug sotuvchi… or a sotuvchi.com URL) */
  isSotuvchi?: boolean;
  /** Our webhook URL for 100k.uz / Sotuvchi.com (empty for other networks) */
  webhookUrl?: string;
  /** Network warnings for the admin (offer stopped, price changed, ...) */
  alerts?: { at: string; type: string; level: 'warning' | 'info'; message: string; offerId?: string }[];
  /** Sotuvchi.com orders back-sync */
  lastSyncedAt?: string | null;
  syncCursor?: string;
  offersCachedAt?: string | null;
  fieldMapping: Record<string, string>;
  extraParams: Record<string, string>;
  phoneFormat: 'plus998' | '998' | 'local9';
  responseIdPath: string;
  redirectUrlTemplate: string;
  clickIdParam: string;
  notes: string;
  postbackUrl: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExternalCpaProduct {
  productId: number;
  networkId: number;
  networkName: string;
  networkSlug: string;
  networkMode: CpaNetworkMode;
  networkEnabled: boolean;
  offerId: string;
  externalProductId: string;
  externalFlowId: string;
  isActive: boolean;
  extraPayload: Record<string, string>;
  streamUrl: string;
  expectedPayout: number;
  tgEnabled?: boolean;
  tgChatId?: string;
  tgForum?: boolean;
  tgTopicId?: string;
  /** Single delivery channel: 'site' (default) | 'yuboraman' | 'targenix' */
  deliveryChannel?: 'site' | 'yuboraman' | 'targenix';
  yuboramanUrl?: string;
  targenixUrl?: string;
  title: string;
  slug: string;
  isPublished?: boolean;
  discountPrice: number;
  originalPrice: number;
  currency: string;
}

export interface CpaDelivery {
  id: number;
  leadId: number;
  networkId: number | null;
  networkName: string | null;
  mode: CpaNetworkMode;
  status: CpaDeliveryStatus;
  attempts: number;
  attemptLog: { at: string; status: string; httpStatus: number | null; error: string }[];
  idempotencyKey: string | null;
  httpStatus: number | null;
  requestSummary: string;
  responseBody: string;
  errorMessage: string;
  externalOrderId: string | null;
  lastAttemptAt: string | null;
  createdAt: string;
  leadUuid: string;
  clickId: string | null;
  customerName: string;
  phoneNumber: string;
  productTitle: string;
  leadStatus: string;
  cpaStatus: string;
  cpaPayout: number;
  cpaExpectedPayout: number;
  cpaExternalStatus?: string | null;
  cpaStatusNote?: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
}

export interface CpaNetworkStatsRow {
  networkId: number | null;
  name: string;
  slug: string;
  isEnabled: boolean;
  /** delivery log: leads handed to the network (successful + failed + in progress) */
  sentTotal: number;
  delivered: number;
  failed: number;
  inProgress: number;
  skipped: number;
  successRate: number;
  failRate: number;
  /** postback decisions */
  totalLeads: number;
  approved: number;
  pending: number;
  cancelled: number;
  netIncome: number;
  expectedIncome: number;
}

export type CpaStatsTotals = Omit<CpaNetworkStatsRow, 'networkId' | 'name' | 'slug' | 'isEnabled'>;

export interface CpaTestResult {
  ok: boolean;
  httpStatus: number | null;
  durationMs: number;
  request: string;
  response: string;
  error: string;
  externalId: string | null;
}
