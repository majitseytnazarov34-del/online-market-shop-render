import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. Users table (Admins, Super Admin, Operators)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase UID or generated admin UUID
  email: text('email').notNull().unique(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('ADMIN'), // SUPER_ADMIN, ADMIN, OPERATOR
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Roles table
export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(), // SUPER_ADMIN, ADMIN, OPERATOR
  description: text('description').notNull(),
});

// 3. Granular permissions catalog
export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // e.g., 'products.create', 'leads.export'
  category: text('category').notNull(),
  description: text('description').notNull(),
});

// 4. User permissions mapping for individual overrides
export const userPermissions = pgTable('user_permissions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  permissionCode: text('permission_code').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4.5. Store Owners / Vendors table
export const vendors = pgTable('vendors', {
  id: serial('id').primaryKey(),
  uuid: text('uuid').notNull().unique(),
  storeName: text('store_name').notNull(),
  ownerFullName: text('owner_full_name').notNull(),
  phone: text('phone').notNull(),
  telegram: text('telegram').notNull().default(''),
  email: text('email').notNull().default(''),
  businessType: text('business_type').notNull().default('Mahalliy chakana / Ulgurji'),
  legalEntityName: text('legal_entity_name').notNull().default(''),
  taxId: text('tax_id').notNull().default(''),
  pinfl: text('pinfl').notNull().default(''),
  isVatPayer: boolean('is_vat_payer').notNull().default(false),
  mainCategory: text('main_category').notNull().default(''),
  estimatedSkuCount: integer('estimated_sku_count').notNull().default(0),
  fulfillmentModel: text('fulfillment_model').notNull().default('FBS'), // 'FBS' | 'FBO' | 'DBS'
  documentNote: text('document_note').notNull().default(''),
  documentUrl: text('document_url').notNull().default(''),
  region: text('region').notNull().default(''),
  district: text('district').notNull().default(''),
  warehouseAddress: text('warehouse_address').notNull().default(''),
  avgDispatchTime: text('avg_dispatch_time').notNull().default('14 soat'),
  paymentDetails: text('payment_details').notNull().default(''),
  commissionAgreement: text('commission_agreement').notNull().default(''),
  adminNote: text('admin_note').notNull().default(''),
  applicationSource: text('application_source').notNull().default('admin'), // 'admin' | 'self_apply'
  status: text('status').notNull().default('Faol'), // 'Faol' | 'Tekshiruvda' | 'To‘xtatilgan'
  agreedToTerms: boolean('agreed_to_terms').notNull().default(false),
  agreedAt: timestamp('agreed_at'),
  documentsVerified: boolean('documents_verified').notNull().default(false),
  documentsVerifiedAt: timestamp('documents_verified_at'),
  documentsVerifiedBy: text('documents_verified_by').notNull().default(''),
  productNotes: text('product_notes').notNull().default(''),
  marketplaceExperience: text('marketplace_experience').notNull().default(''),
  startingCapital: text('starting_capital').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 5. Products table (Multi-product with unique subdomain slugs)
export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  uuid: text('uuid').notNull().unique(),
  vendorId: integer('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  slug: text('slug').notNull().unique(), // Unique subdomain slug e.g. 'smart-soat'
  description: text('description').notNull().default(''),
  mainImage: text('main_image').notNull(),
  additionalImages: text('additional_images').notNull().default('[]'), // JSON array of image URLs
  videoUrl: text('video_url').notNull().default(''),
  originalPrice: doublePrecision('original_price').notNull(),
  discountPrice: doublePrecision('discount_price').notNull(),
  discountPercent: integer('discount_percent').notNull().default(0),
  currency: text('currency').notNull().default("so'm"),
  countdownExpiry: timestamp('countdown_expiry'),
  timerEnabled: boolean('timer_enabled').notNull().default(true),
  evergreenTimerEnabled: boolean('evergreen_timer_enabled').notNull().default(false),
  // Landing countdown look: style id (src/lib/timerStyles.ts), shown units and accent colour
  timerStyle: text('timer_style').notNull().default('promo-arrow'),
  timerMode: text('timer_mode').notNull().default('dhms'),
  timerAccent: text('timer_accent').notNull().default('brand'),
  // Ad landing page template (src/lib/landingTemplates.ts); 'organik' = the original landing, always available
  landingTemplate: text('landing_template').notNull().default('organik'),
  // Manual light/dark mode of the landing + order form: 'dark' | 'light' (never the visitor's OS mode)
  landingTheme: text('landing_theme').notNull().default('dark'),
  // Floating order button near the form: 'default' (template's own rule) | 'on' | 'off'
  ctaAutoHide: text('cta_auto_hide').notNull().default('default'),
  // Photo gallery: 'manual' | 'auto' (photos only; a video never autoplays) and the auto interval in seconds
  galleryMode: text('gallery_mode').notNull().default('manual'),
  galleryIntervalSec: integer('gallery_interval_sec').notNull().default(4),
  expiredMessage: text('expired_message').notNull().default("Ushbu taklif muddati tugadi!"),
  promoBadge: text('promo_badge').notNull().default("50% CHEGIRMA"),
  // Optional hand-written discount badge for the ad landing ("-30%", "30", "HIT"). Empty = no badge.
  discountBadgeText: text('discount_badge_text').notNull().default(''),
  orderButtonText: text('order_button_text').notNull().default("🛒 BUYURTMA BERISH"),
  subButtonText: text('sub_button_text').notNull().default("💰To‘lovni mahsulot qo‘lingizga yetib borgach amalga oshirasiz"),
  nameFieldRequired: boolean('name_field_required').notNull().default(true),
  phoneFieldRequired: boolean('phone_field_required').notNull().default(true),
  consentCheckbox: boolean('consent_checkbox').notNull().default(true),
  allowQuantitySelection: boolean('allow_quantity_selection').notNull().default(false),
  maxQuantity: integer('max_quantity').notNull().default(10),
  defaultQuantity: integer('default_quantity').notNull().default(1),
  allowSizeSelection: boolean('allow_size_selection').notNull().default(false),
  sizes: text('sizes').notNull().default('[]'), // JSON array of size labels
  sizeRequired: boolean('size_required').notNull().default(true),
  trustBadges: text('trust_badges').notNull().default('[]'),
  footerText: text('footer_text').notNull().default("Online Market Shop © 2026. Barcha huquqlar himoyalangan."),
  seoTitle: text('seo_title').notNull().default(''),
  seoDescription: text('seo_description').notNull().default(''),
  isPublished: boolean('is_published').notNull().default(true),
  // CPA / Affiliate settings per product
  cpaEnabled: boolean('cpa_enabled').notNull().default(false),
  cpaModel: text('cpa_model').notNull().default('CPL'), // 'CPL' (fixed UZS) | 'CPS' (% of order total)
  cpaCommissionValue: doublePrecision('cpa_commission_value').notNull().default(0),
  cpaTargetStatus: text('cpa_target_status').notNull().default('Tasdiqlandi'), // 'Tasdiqlandi' | 'Yakunlandi'
  stockQuantity: integer('stock_quantity').notNull().default(50),
  // Optional real stock entered by hand; null = unknown (admin card shows no stock)
  stockManual: integer('stock_manual'),
  // ---- Catalog products (/shop/product/:slug); all optional, empty = site-wide setting
  /** Catalog category (free text, used for "Sizga ham yoqishi mumkin") */
  category: text('category').notNull().default(''),
  /** "Sotuvda bor" (true) / "Mahsulot tugagan" (false): sold-out blocks ordering */
  inStock: boolean('in_stock').notNull().default(true),
  /** Delivery fee for this product (so'm, 0 = "Bepul"); null = Admin → Sozlamalar default */
  deliveryFeeOverride: integer('delivery_fee_override'),
  /** Delivery time text, e.g. "Odatda 1–3 kun"; null = default */
  deliveryTime: text('delivery_time'),
  /** Customer support contacts for this product; null = default */
  supportTelegram: text('support_telegram'),
  supportPhone: text('support_phone'),
  supportHours: text('support_hours'),
  salesCount: integer('sales_count').notNull().default(0),
  isTop: boolean('is_top').notNull().default(false),
  isSandbox: boolean('is_sandbox').notNull().default(false),
  leadBonus: doublePrecision('lead_bonus').notNull().default(0),
  preorderCount: integer('preorder_count').notNull().default(0),
  isContest: boolean('is_contest').notNull().default(false),
  variantsJson: text('variants_json').notNull().default('[]'),
  // Order form "Viloyat / Hudud" select: 'inherit' (global site setting) | 'show' | 'hide'
  regionFieldMode: text('region_field_mode').notNull().default('inherit'),
  // Storefront visibility: catalog (/shop/product/:slug) and target ad landing (/promo/:slug)
  showInCatalog: boolean('show_in_catalog').notNull().default(true),
  promoEnabled: boolean('promo_enabled').notNull().default(true),
  // Catalog product page extras (off by default; promo landing always uses its own settings)
  catalogTimerEnabled: boolean('catalog_timer_enabled').notNull().default(false),
  catalogPromoEnabled: boolean('catalog_promo_enabled').notNull().default(false),
  /** 'catalog' = organic storefront product (home + /shop/product/:slug, never a CPA offer);
   *  'cpa' = CPA offer (partner streams + /promo/:slug target landing, never in the catalog) */
  productType: text('product_type').notNull().default('cpa'),
  /** Optional 18+ / phone confirmation: order requires a 4-digit code sent to the customer. */
  requirePhoneOtp: boolean('require_phone_otp').notNull().default(false),
  /** 'none' | 'sms' | 'telegram' | 'hybrid' (only used when requirePhoneOtp is true). */
  otpChannel: text('otp_channel').notNull().default('sms'),
  // JSON array of size labels that are sold out (shown greyed out / disabled on the catalog page)
  unavailableSizes: text('unavailable_sizes').notNull().default('[]'),
  // JSON [{label, price, oldPrice, available}]: per-size price / old price (discount) on the catalog page
  sizeOptions: text('size_options').notNull().default('[]'),
  deactivatedAt: timestamp('deactivated_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 5.5. Product Media Creatives table (Original quality videos/images for CPA partners)
export const productCreatives = pgTable('product_creatives', {
  id: serial('id').primaryKey(),
  uuid: text('uuid').notNull().unique(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  mediaType: text('media_type').notNull().default('video'), // 'video' | 'image'
  fileUrl: text('file_url').notNull(),
  originalFilename: text('original_filename').notNull().default(''),
  mimeType: text('mime_type').notNull().default(''),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  createdByAdminId: integer('created_by_admin_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. Centralized Leads / Orders table
export const leads = pgTable('leads', {
  id: serial('id').primaryKey(),
  leadUuid: text('lead_uuid').notNull().unique(),
  customerName: text('customer_name').notNull(),
  phoneNumber: text('phone_number').notNull(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  productTitleSnapshot: text('product_title_snapshot').notNull(),
  productSubdomain: text('product_subdomain').notNull(),
  originalPriceSnapshot: doublePrecision('original_price_snapshot').notNull(),
  discountPriceSnapshot: doublePrecision('discount_price_snapshot').notNull(),
  selectedSize: text('selected_size'),
  quantity: integer('quantity').notNull().default(1),
  totalAmount: doublePrecision('total_amount').notNull().default(0),
  region: text('region'),
  /** true when the buyer confirmed the order with a 4-digit code (products with requirePhoneOtp). */
  selectedVariant: text('selected_variant'), // catalog: chosen variant label
  leadSource: text('lead_source').notNull().default(''), // 'organic_catalog' | '' (promo / ads / streams)
  deliveryFee: integer('delivery_fee').notNull().default(0), // catalog delivery fee shown to the buyer
  /** Archived order: hidden from the default list and from dashboard statistics (kept in the database) */
  archivedAt: timestamp('archived_at'),
  /** Test order ("O'chirish (Test)"): hidden from the default list and from dashboard statistics */
  isTest: boolean('is_test').notNull().default(false),
  phoneVerified: boolean('phone_verified').notNull().default(false),
  status: text('status').notNull().default('Yangi'), // Yangi, Bog‘lanildi, Tasdiqlandi, Yetkazishga berildi, Yakunlandi, Bekor qilindi
  utmSource: text('utm_source'),
  utmMedium: text('utm_medium'),
  utmCampaign: text('utm_campaign'),
  utmContent: text('utm_content'),
  utmTerm: text('utm_term'),
  metaCampaignId: text('meta_campaign_id'),
  metaAdsetId: text('meta_adset_id'),
  metaAdId: text('meta_ad_id'),
  fbclid: text('fbclid'),
  /** Meta browser ids at order time (_fbp / _fbc), forwarded to CPA networks that accept them */
  fbp: text('fbp'),
  fbc: text('fbc'),
  landingPage: text('landing_page'),
  referrer: text('referrer'),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  notes: text('notes'),
  // Hybrid traffic source & Affiliate CPA commission fields
  sourceType: text('source_type').notNull().default('direct'), // 'direct' | 'affiliate'
  affiliateId: integer('affiliate_id').references(() => affiliates.id, { onDelete: 'set null' }),
  affiliateCode: text('affiliate_code'),
  streamId: integer('stream_id').references(() => affiliateStreams.id, { onDelete: 'set null' }),
  ownerStreamId: integer('owner_stream_id').references(() => ownerStreams.id, { onDelete: 'set null' }),
  streamCode: text('stream_code'),
  subId1: text('sub_id1'),
  subId2: text('sub_id2'),
  commissionStatus: text('commission_status').notNull().default('NONE'), // 'NONE' | 'HOLD' | 'APPROVED' | 'FROZEN' | 'CANCELLED'
  commissionAmount: doublePrecision('commission_amount').notNull().default(0),
  commissionModelSnapshot: text('commission_model_snapshot'),
  commissionRateSnapshot: doublePrecision('commission_rate_snapshot'),
  commissionTargetStatusSnapshot: text('commission_target_status_snapshot'),
  commissionApprovedAt: timestamp('commission_approved_at'),
  /** Unique id of this order sent to external CPA networks and echoed back in their S2S postbacks. */
  clickId: text('click_id').unique(),
  // External CPA network (admin-only). cpaStatus: none | pending | sent | failed | redirected | hold | approved | cancelled
  cpaNetworkId: integer('cpa_network_id'),
  cpaStatus: text('cpa_status').notNull().default('none'),
  cpaExpectedPayout: doublePrecision('cpa_expected_payout').notNull().default(0),
  /** Real commission reported by the network postback (admin income when approved). */
  cpaPayout: doublePrecision('cpa_payout').notNull().default(0),
  cpaExternalOrderId: text('cpa_external_order_id'),
  cpaPostbackAt: timestamp('cpa_postback_at'),
  /** Raw status from the network webhook (100k.uz: accepted / cancelled / archived / delivered) */
  cpaExternalStatus: text('cpa_external_status'),
  /** Extra webhook details (JSON: reason, total_price, admin_bonus, currency, quantity) */
  cpaStatusNote: text('cpa_status_note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 7. Lead internal operator notes
export const leadNotes = pgTable('lead_notes', {
  id: serial('id').primaryKey(),
  leadId: integer('lead_id')
    .references(() => leads.id, { onDelete: 'cascade' })
    .notNull(),
  authorName: text('author_name').notNull(),
  note: text('note').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. Meta Advertising Integration configuration
export const adIntegrations = pgTable('ad_integrations', {
  id: serial('id').primaryKey(),
  appId: text('app_id').notNull().default(''),
  appSecret: text('app_secret').notNull().default(''),
  adAccountId: text('ad_account_id').notNull().default(''),
  pageId: text('page_id').notNull().default(''),
  instagramAccountId: text('instagram_account_id').notNull().default(''),
  pixelId: text('pixel_id').notNull().default(''),
  conversionsApiToken: text('conversions_api_token').notNull().default(''),
  /** Meta Events Manager → Test Events code; empty = META_TEST_EVENT_CODE env (if any). */
  testEventCode: text('test_event_code').notNull().default(''),
  accessToken: text('access_token').notNull().default(''),
  isLive: boolean('is_live').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 9. Advertising Campaigns table
export const adCampaigns = pgTable('ad_campaigns', {
  id: serial('id').primaryKey(),
  campaignId: text('campaign_id').notNull().unique(), // Meta campaign ID or DEMO ID
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  objective: text('objective').notNull().default('OUTCOME_LEADS'),
  status: text('status').notNull().default('PAUSED'), // PAUSED, ACTIVE, ARCHIVED
  dailyBudget: doublePrecision('daily_budget'),
  lifetimeBudget: doublePrecision('lifetime_budget'),
  currency: text('currency').notNull().default('USD'),
  headline: text('headline').notNull(),
  adText: text('ad_text').notNull(),
  imageUrl: text('image_url').notNull(),
  targetSubdomain: text('target_subdomain').notNull(),
  placements: text('placements').notNull().default('["facebook", "instagram"]'),
  targetingCountry: text('targeting_country').notNull().default('UZ'),
  targetingAgeMin: integer('targeting_age_min').notNull().default(18),
  targetingAgeMax: integer('targeting_age_max').notNull().default(65),
  targetingGender: text('targeting_gender').notNull().default('ALL'),
  targetingSpec: text('targeting_spec').notNull().default('{}'),
  impressions: integer('impressions').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  spend: doublePrecision('spend').notNull().default(0),
  leadsCount: integer('leads_count').notNull().default(0),
  cpl: doublePrecision('cpl').notNull().default(0),
  ctr: doublePrecision('ctr').notNull().default(0),
  cpc: doublePrecision('cpc').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 10. Tracking events (Meta Pixel & Conversions API deduplication)
export const trackingEvents = pgTable('tracking_events', {
  id: serial('id').primaryKey(),
  eventId: text('event_id').notNull().unique(),
  eventName: text('event_name').notNull(), // PageView, ViewContent, Lead
  productSubdomain: text('product_subdomain').notNull(),
  productId: integer('product_id'),
  source: text('source').notNull(), // BROWSER, CAPI
  fbclid: text('fbclid'),
  utmCampaign: text('utm_campaign'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10b. Organic catalog product page views (deduplicated per visitor / product / 30 min)
export const catalogProductViews = pgTable('catalog_product_views', {
  id: serial('id').primaryKey(),
  productId: integer('product_id').notNull(),
  visitorKey: text('visitor_key').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 11. Audit logs
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id'),
  actorName: text('actor_name').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  details: text('details').notNull(),
  ipAddress: text('ip_address'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 12. Sessions table
export const sessions = pgTable('sessions', {
  id: serial('id').primaryKey(),
  token: text('token').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 13. Affiliates / CPA Partners table
export const affiliates = pgTable('affiliates', {
  id: serial('id').primaryKey(),
  uuid: text('uuid').notNull().unique(),
  fullName: text('full_name').notNull(),
  username: text('username').notNull().unique(),
  email: text('email').notNull().unique(),
  phone: text('phone').notNull().default(''),
  passwordHash: text('password_hash').notNull(),
  referralCode: text('referral_code').notNull().unique(),
  status: text('status').notNull().default('ACTIVE'), // 'ACTIVE' | 'BLOCKED'
  commissionOverrideEnabled: boolean('commission_override_enabled').notNull().default(false),
  customCommissionModel: text('custom_commission_model'), // 'CPL' | 'CPS' | null
  customCommissionValue: doublePrecision('custom_commission_value'),
  paymentDetails: text('payment_details').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 14. Dedicated Affiliate Sessions table (strictly isolated from admin sessions)
export const affiliateSessions = pgTable('affiliate_sessions', {
  id: serial('id').primaryKey(),
  token: text('token').notNull().unique(),
  affiliateId: integer('affiliate_id')
    .references(() => affiliates.id, { onDelete: 'cascade' })
    .notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 15. Affiliate Payout Requests table
export const affiliatePayouts = pgTable('affiliate_payouts', {
  id: serial('id').primaryKey(),
  payoutUuid: text('payout_uuid').notNull().unique(),
  affiliateId: integer('affiliate_id')
    .references(() => affiliates.id, { onDelete: 'cascade' })
    .notNull(),
  amount: doublePrecision('amount').notNull(),
  paymentDetails: text('payment_details').notNull(),
  status: text('status').notNull().default('PENDING'), // 'PENDING' | 'APPROVED' | 'REJECTED'
  adminNote: text('admin_note'),
  processedBy: text('processed_by'),
  processedAt: timestamp('processed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 16. Partner Traffic Streams (Oqimlar) table
export const affiliateStreams = pgTable('affiliate_streams', {
  id: serial('id').primaryKey(),
  uuid: text('uuid').notNull().unique(),
  streamCode: text('stream_code').notNull().unique(),
  affiliateId: integer('affiliate_id')
    .references(() => affiliates.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  subId1: text('sub_id1'),
  subId2: text('sub_id2'),
  utmSource: text('utm_source'),
  utmMedium: text('utm_medium'),
  utmCampaign: text('utm_campaign'),
  clicksCount: integer('clicks_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 17. Site Owner (Admin) Traffic Streams table with custom Social CTA
export const ownerStreams = pgTable('owner_streams', {
  id: serial('id').primaryKey(),
  uuid: text('uuid').notNull().unique(),
  streamCode: text('stream_code').notNull().unique(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  createdByAdminId: integer('created_by_admin_id').references(() => users.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  socialNetworkName: text('social_network_name').notNull(),
  socialUrl: text('social_url').notNull(),
  ctaButtonText: text('cta_button_text').notNull(),
  /** Target landing language for this owner stream: 'uz' (default) or 'kaa' (Qaraqalpaqsha) */
  landingLanguage: text('landing_language').notNull().default('uz'),
  /** Karakalpak product title/description for 'kaa' landings (auto-translated, editable by admin) */
  kaaTitle: text('kaa_title'),
  kaaDescription: text('kaa_description'),
  /** Fingerprint of the Uzbek product text the stored translation was made from */
  kaaSourceKey: text('kaa_source_key'),
  /** Auto-redirect to socialUrl N seconds after the order (site-owner streams only) */
  autoRedirectEnabled: boolean('auto_redirect_enabled').notNull().default(false),
  autoRedirectSeconds: integer('auto_redirect_seconds').notNull().default(7),
  utmSource: text('utm_source'),
  utmMedium: text('utm_medium'),
  utmCampaign: text('utm_campaign'),
  // ---- A/B overrides of this stream (all optional; null = the product's own setting)
  /** Landing template id for this stream only */
  landingTemplate: text('landing_template'),
  /** Cover image shown instead of the product's main image on this stream's landing */
  coverImage: text('cover_image'),
  /** stream_id sent to the CPA network / webhook for orders of this stream */
  cpaStreamId: text('cpa_stream_id'),
  /** Delivery channel for orders of this stream: 'site' | 'yuboraman' | 'targenix' (null = product setting) */
  deliveryChannel: text('delivery_channel'),
  /** Light/dark mode of this stream's landing: 'dark' | 'light' (null = the product's mode) */
  landingTheme: text('landing_theme'),
  clicksCount: integer('clicks_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 18. CPA Partner Self-Registration Applications table
export const affiliateApplications = pgTable('affiliate_applications', {
  id: serial('id').primaryKey(),
  uuid: text('uuid').notNull().unique(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  username: text('username').notNull(),
  email: text('email').notNull(),
  telegram: text('telegram').notNull().default(''),
  trafficSources: text('traffic_sources').notNull(),
  agreedToTerms: boolean('agreed_to_terms').notNull().default(false),
  agreedAt: timestamp('agreed_at'),
  status: text('status').notNull().default('PENDING'), // 'PENDING' | 'APPROVED' | 'REJECTED'
  rejectionReason: text('rejection_reason'),
  adminNote: text('admin_note'),
  affiliateId: integer('affiliate_id').references(() => affiliates.id, { onDelete: 'set null' }),
  reviewedBy: text('reviewed_by'),
  reviewedAt: timestamp('reviewed_at'),
  ipAddress: text('ip_address'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Drizzle Relations
// 19. Global site settings (key/value). e.g. order_form_region_enabled = 'true' | 'false'
export const siteSettings = pgTable('site_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  userPermissions: many(userPermissions),
  sessions: many(sessions),
}));

export const userPermissionsRelations = relations(userPermissions, ({ one }) => ({
  user: one(users, {
    fields: [userPermissions.userId],
    references: [users.id],
  }),
}));

export const vendorsRelations = relations(vendors, ({ many }) => ({
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  vendor: one(vendors, {
    fields: [products.vendorId],
    references: [vendors.id],
  }),
  creatives: many(productCreatives),
  streams: many(affiliateStreams),
  ownerStreams: many(ownerStreams),
  leads: many(leads),
  adCampaigns: many(adCampaigns),
}));

export const productCreativesRelations = relations(productCreatives, ({ one }) => ({
  product: one(products, {
    fields: [productCreatives.productId],
    references: [products.id],
  }),
}));

export const leadsRelations = relations(leads, ({ one, many }) => ({
  product: one(products, {
    fields: [leads.productId],
    references: [products.id],
  }),
  affiliate: one(affiliates, {
    fields: [leads.affiliateId],
    references: [affiliates.id],
  }),
  stream: one(affiliateStreams, {
    fields: [leads.streamId],
    references: [affiliateStreams.id],
  }),
  ownerStream: one(ownerStreams, {
    fields: [leads.ownerStreamId],
    references: [ownerStreams.id],
  }),
  notes: many(leadNotes),
}));

export const leadNotesRelations = relations(leadNotes, ({ one }) => ({
  lead: one(leads, {
    fields: [leadNotes.leadId],
    references: [leads.id],
  }),
}));

export const affiliatesRelations = relations(affiliates, ({ many }) => ({
  leads: many(leads),
  sessions: many(affiliateSessions),
  payouts: many(affiliatePayouts),
  streams: many(affiliateStreams),
}));

export const affiliateStreamsRelations = relations(affiliateStreams, ({ one, many }) => ({
  affiliate: one(affiliates, {
    fields: [affiliateStreams.affiliateId],
    references: [affiliates.id],
  }),
  product: one(products, {
    fields: [affiliateStreams.productId],
    references: [products.id],
  }),
  leads: many(leads),
}));

export const affiliateSessionsRelations = relations(affiliateSessions, ({ one }) => ({
  affiliate: one(affiliates, {
    fields: [affiliateSessions.affiliateId],
    references: [affiliates.id],
  }),
}));

export const affiliatePayoutsRelations = relations(affiliatePayouts, ({ one }) => ({
  affiliate: one(affiliates, {
    fields: [affiliatePayouts.affiliateId],
    references: [affiliates.id],
  }),
}));

export const ownerStreamsRelations = relations(ownerStreams, ({ one, many }) => ({
  product: one(products, {
    fields: [ownerStreams.productId],
    references: [products.id],
  }),
  createdByAdmin: one(users, {
    fields: [ownerStreams.createdByAdminId],
    references: [users.id],
  }),
  leads: many(leads),
}));

export const affiliateApplicationsRelations = relations(affiliateApplications, ({ one }) => ({
  affiliate: one(affiliates, {
    fields: [affiliateApplications.affiliateId],
    references: [affiliates.id],
  }),
}));


// ---------------------------------------------------------------------------------------------
// External CPA networks (100k.uz, Alijahon.uz, Sotuvchi.com, ...). Admin-only: partners and
// merchants never see these tables, the products linked to them, or their commissions.
// ---------------------------------------------------------------------------------------------
export const cpaNetworks = pgTable('cpa_networks', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  isEnabled: boolean('is_enabled').notNull().default(true),
  /** 'api' = server sends the order to the network API; 'redirect' = buyer goes to the network stream link */
  mode: text('mode').notNull().default('api'),
  apiUrl: text('api_url').notNull().default(''),
  httpMethod: text('http_method').notNull().default('POST'), // POST | GET
  bodyFormat: text('body_format').notNull().default('json'), // json | form
  /** none | api_key | bearer | custom_header | query_param */
  authType: text('auth_type').notNull().default('none'),
  /** Header name (api_key / custom_header) or query parameter name (query_param) */
  authHeaderName: text('auth_header_name').notNull().default(''),
  /** Secret: never returned to the browser (only a "••••abcd" hint). Also available as {api_key}. */
  authToken: text('auth_token').notNull().default(''),
  /** HTTP Basic Auth username (100k.uz Lead Source API); the password is stored in auth_token */
  authUsername: text('auth_username').notNull().default(''),
  /** 100k.uz status callbacks: expected X-Webhook-Secret header (empty = not checked). Never sent to the browser. */
  webhookSecret: text('webhook_secret').notNull().default(''),
  /** JSON: our field → network parameter name (name, phone, region, offer_id, click_id, ...) */
  fieldMapping: text('field_mapping').notNull().default('{}'),
  /** JSON: extra static parameters, values may use {placeholders} */
  extraParams: text('extra_params').notNull().default('{}'),
  phoneFormat: text('phone_format').notNull().default('plus998'), // plus998 | 998 | local9
  /** Dot path to the network order id in the API JSON response (e.g. "data.id") */
  responseIdPath: text('response_id_path').notNull().default(''),
  /** Default stream link for redirect mode; product-level link overrides it. Supports {click_id}, {offer_id}. */
  redirectUrlTemplate: text('redirect_url_template').notNull().default(''),
  /** Query parameter used for click_id when the link has no {click_id} placeholder */
  clickIdParam: text('click_id_param').notNull().default('click_id'),
  /** Required in every S2S postback (&secret=...) so nobody else can approve orders */
  postbackSecret: text('postback_secret').notNull(),
  notes: text('notes').notNull().default(''),
  /** Sotuvchi.com: largest updated_at seen by the orders sync (GET /orders?updated_since=...) */
  syncCursor: text('sync_cursor').notNull().default(''),
  lastSyncedAt: timestamp('last_synced_at'),
  /** Sotuvchi.com: cached getOffers answer (normalized JSON list) and when it was fetched */
  offersCache: text('offers_cache').notNull().default(''),
  offersCachedAt: timestamp('offers_cached_at'),
  /** Admin warnings from the network (offer stopped, price changed, ...): JSON list, newest first, max 30 */
  alerts: text('alerts').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

/** A CPA product that is fulfilled by an external network (one network per product). */
export const externalCpaProducts = pgTable('external_cpa_products', {
  productId: integer('product_id')
    .primaryKey()
    .references(() => products.id, { onDelete: 'cascade' }),
  networkId: integer('network_id')
    .references(() => cpaNetworks.id, { onDelete: 'cascade' })
    .notNull(),
  offerId: text('offer_id').notNull().default(''),
  /** Product id in the network's catalogue (optional, some networks use it instead of / with offer_id) */
  externalProductId: text('external_product_id').notNull().default(''),
  /** Network flow / stream id (optional) */
  externalFlowId: text('external_flow_id').notNull().default(''),
  /** Inactive binding: orders are saved as usual but NOT sent to the network (logged as "skipped") */
  isActive: boolean('is_active').notNull().default(true),
  /** JSON: extra parameters added to this product's requests (override the network's extra params) */
  extraPayload: text('extra_payload').notNull().default('{}'),
  /** Stream / affiliate link for redirect mode (overrides the network default) */
  streamUrl: text('stream_url').notNull().default(''),
  /** Commission the admin expects per approved order (before the postback reports the real payout) */
  expectedPayout: doublePrecision('expected_payout').notNull().default(0),
  // ---- Integrations: optional Telegram copy of every order of this product (off for existing rows)
  tgEnabled: boolean('tg_enabled').notNull().default(false),
  /** Group / chat id, e.g. -4606069738 or -100…; the bot is TELEGRAM_BOT_TOKEN */
  tgChatId: text('tg_chat_id').notNull().default(''),
  tgForum: boolean('tg_forum').notNull().default(false),
  /** Forum topic (message_thread_id), used only when tgForum is on */
  tgTopicId: text('tg_topic_id').notNull().default(''),
  integrationName: text('integration_name').notNull().default(''),
  folder: text('folder').notNull().default(''),
  /** Failed API / Telegram deliveries are retried automatically (off for existing rows) */
  autoRetry: boolean('auto_retry').notNull().default(false),
  // ---- Single delivery channel of this product's orders (exactly one is used, never several):
  // 'site' = the site's own CPA call (default, existing rows) | 'yuboraman' | 'targenix' (webhooks)
  deliveryChannel: text('delivery_channel').notNull().default('site'),
  /** Yuboraman.uz webhook URL ('' = the site's default Yuboraman webhook) */
  yuboramanUrl: text('yuboraman_url').notNull().default(''),
  /** Targenix ingest webhook URL (required when deliveryChannel = 'targenix') */
  targenixUrl: text('targenix_url').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

/** Every attempt to hand an order to an external network: request summary, response, error. */
export const cpaDeliveries = pgTable('cpa_deliveries', {
  id: serial('id').primaryKey(),
  leadId: integer('lead_id')
    .references(() => leads.id, { onDelete: 'cascade' })
    .notNull(),
  networkId: integer('network_id').references(() => cpaNetworks.id, { onDelete: 'set null' }),
  mode: text('mode').notNull(), // api | redirect
  status: text('status').notNull().default('pending'), // pending | sent | failed | redirected | skipped
  /** "<lead id>:<network id>" — one delivery per order and network (duplicate send protection) */
  idempotencyKey: text('idempotency_key').unique(),
  /** JSON array of the last attempts: [{at, status, httpStatus, error}] */
  attemptLog: text('attempt_log').notNull().default('[]'),
  attempts: integer('attempts').notNull().default(0),
  httpStatus: integer('http_status'),
  requestSummary: text('request_summary').notNull().default(''),
  responseBody: text('response_body').notNull().default(''),
  errorMessage: text('error_message').notNull().default(''),
  externalOrderId: text('external_order_id'),
  lastAttemptAt: timestamp('last_attempt_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});


/**
 * Lead integrations that are not a product ↔ CPA network binding: site orders → Telegram / webhook,
 * and leads coming in from Facebook / Instagram or Google Ads (inbound webhook) → 100k.uz / CPA, Telegram, webhook.
 */
export const leadIntegrations = pgTable('lead_integrations', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  folder: text('folder').notNull().default(''),
  /** site | facebook | google_ads */
  source: text('source').notNull().default('site'),
  /** site source: only orders of this product (null = every site order) */
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  /** telegram | webhook | cpa_network */
  destType: text('dest_type').notNull().default('telegram'),
  networkId: integer('network_id').references(() => cpaNetworks.id, { onDelete: 'set null' }),
  webhookUrl: text('webhook_url').notNull().default(''),
  /** json | form */
  bodyFormat: text('body_format').notNull().default('json'),
  /** JSON array: [{ key, mode: form|manual|template, value }] */
  fields: text('fields').notNull().default('[]'),
  tgEnabled: boolean('tg_enabled').notNull().default(false),
  tgChatId: text('tg_chat_id').notNull().default(''),
  tgForum: boolean('tg_forum').notNull().default(false),
  tgTopicId: text('tg_topic_id').notNull().default(''),
  aiEnabled: boolean('ai_enabled').notNull().default(false),
  aiPrompt: text('ai_prompt').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  autoRetry: boolean('auto_retry').notNull().default(false),
  /** Secret part of the inbound URL /api/integrations/in/<token> (facebook / google_ads sources) */
  inboundToken: text('inbound_token').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

/** Inbound CPA network webhooks (Sotuvchi.com): event_id makes every event processed only once. */
export const cpaWebhookEvents = pgTable('cpa_webhook_events', {
  id: serial('id').primaryKey(),
  networkId: integer('network_id').references(() => cpaNetworks.id, { onDelete: 'cascade' }),
  eventId: text('event_id').notNull(),
  event: text('event').notNull().default(''),
  /** received | processed | ignored | failed */
  status: text('status').notNull().default('received'),
  payload: text('payload').notNull().default(''),
  errorMessage: text('error_message').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  processedAt: timestamp('processed_at'),
});

/** Telegram / webhook / inbound deliveries of integrations (CPA API deliveries stay in cpa_deliveries). */
export const integrationLogs = pgTable('integration_logs', {
  id: serial('id').primaryKey(),
  /** "b:<productId>" (product ↔ network binding), "i:<id>" (lead_integrations) or "n:<networkId>" */
  integrationKey: text('integration_key').notNull(),
  leadId: integer('lead_id').references(() => leads.id, { onDelete: 'set null' }),
  /** telegram | webhook | api | inbound | status */
  channel: text('channel').notNull(),
  direction: text('direction').notNull().default('out'), // out | in
  status: text('status').notNull(), // sent | failed | received | rejected
  httpStatus: integer('http_status'),
  requestSummary: text('request_summary').notNull().default(''),
  responseBody: text('response_body').notNull().default(''),
  errorMessage: text('error_message').notNull().default(''),
  /** Inbound lead data (JSON) so a failed forward can be retried without a saved order */
  payload: text('payload').notNull().default(''),
  attempts: integer('attempts').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
