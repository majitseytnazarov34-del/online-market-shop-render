/**
 * Automated Test Suite for ONLINE MARKET SHOP
 * Validates: Auth, RBAC permissions, products, leads, UTM attribution, Meta campaign safety, rate limiting
 */

import {
  LANDING_TEMPLATES,
  nextAutoGalleryIndex,
  normalizeGalleryInterval,
  normalizeGalleryMode,
  normalizeLandingTemplate,
  resolveCtaAutoHide,
} from '../../lib/landingTemplates.ts';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { db, createPool } from '../../db/index.ts';
import { readFileSync } from 'node:fs';
import express from 'express';
import cookieParser from 'cookie-parser';
import partnerRoutesForTest from '../routes/partnerRoutes.ts';
import ownerStreamRoutesForTest from '../routes/ownerStreamRoutes.ts';
import leadRoutesForTest from '../routes/leadRoutes.ts';
import { legacyLinkRedirect } from '../productLinks.ts';
import { leadPrimarySource, leadMatchesSourceFilter, countLeadsBySource } from '../../lib/leadExport.ts';
import { isCatalogCode, isCpaCode, RESERVED_TOP_LEVEL_SLUGS } from '../../lib/slugRules.ts';
import { requireRole, PRODUCT_MANAGER_ROLES } from '../auth.ts';
import {
  adIntegrations,
  users,
  products,
  productCreatives,
  leads,
  adCampaigns,
  sessions,
  affiliates,
  affiliateApplications,
  affiliateSessions,
  affiliateStreams,
  affiliatePayouts,
  ownerStreams,
  vendors,
  permissions,
  cpaNetworks,
  externalCpaProducts,
  cpaDeliveries,
  integrationLogs,
  leadIntegrations,
  productSlugAliases,
  auditLogs,
  telegramLeadNotifications,
} from '../../db/schema.ts';
import { ensureCatalogPermissions, ensureSchemaExtensions } from '../../db/seed.ts';
import {
  KARAKALPAKSTAN_DISTRICTS,
  formatKarakalpakstanRegion,
  normalizeLandingLanguage,
} from '../../lib/landingLanguage.ts';
import { kaaSourceKey, resolveKaaProductTexts, translateUzToKaa } from '../../lib/kaaTranslator.ts';
import {
  buildConversionsApiRequestBody,
  describeMetaTracking,
  nextSecretValue,
  resolveMetaTracking,
  secretHint,
} from '../metaService.ts';
import {
  apply100kWebhook,
  build100kRequest,
  interpret100kResponse,
  applyCpaPostback,
  buildCpaApiRequest,
  buildCpaRedirectUrl,
  canManageCpaNetworks,
  dispatchLeadToCpaNetwork,
  generateClickId,
  generatePostbackSecret,
  getCpaNetworkStats,
  getExternalCpaProductIds,
  interpretCpaApiResponse,
  isAllowedOutboundUrl,
  leadStatusAfterPostback,
  normalizeCpaPostbackStatus,
  parseCpaPayout,
  serializeCpaNetwork,
  stripCpaLeadFields,
  summarizeCpaStats,
  testCpaNetworkConnection,
  validateCpaNetworkInput,
} from '../cpaNetworkService.ts';
import { is100kNetwork, HUNDREDK_LEADS_ENDPOINT, HUNDREDK_TARGET_ENDPOINT } from '../../lib/cpa100k.ts';
import {
  fieldRowsToTemplates,
  handleInboundLead,
  listIntegrations,
  normalizeFieldRows,
  parseInboundLead,
  retryFailed,
  runSiteLeadIntegrations,
  templatesToFieldRows,
  testIntegrationDraft,
  validateTelegramSettings,
} from '../integrationService.ts';
import { isLandingLocation } from '../../components/public/LandingSkeleton.tsx';
import {
  firstAvailableVariant,
  formatDiscountBadge,
  normalizeSizeOptions,
  resolveCatalogUnitPrice,
  isSizeUnavailable,
  normalizeDiscountBadgeText,
  parseUnavailableSizes,
} from '../../lib/productCatalog.ts';
import {
  aggregateOrganicStats,
  loadOrganicStats,
  recordCatalogProductView,
  resetCatalogViewDedupe,
  resolveOrganicRange,
} from '../organicStats.ts';
import { normalizeSupportTelegram } from '../siteSettings.ts';
import { formatUzbekPhoneMasked } from '../../lib/leadValidation.ts';
import { catalogProductViews } from '../../db/schema.ts';
import { kaaLanding, translateServerErrorToKaa, translateStandardLineToKaa } from '../../i18n/landing/kaa.ts';
import { eq, desc, and, sql, inArray } from 'drizzle-orm';
import {
  createSession,
  getUserWithPermissions,
  hashPassword,
  verifyPassword,
  getSuperAdminEnvConfig,
  syncSuperAdminFromEnv,
  verifySuperAdminEnvCredentials,
} from '../auth.ts';
import { MetaMarketingService, buildConversionsApiPayload } from '../metaService.ts';
import { formatNewLeadTelegramMessage } from '../telegramService.ts';
import { getSiteSettings, updateSiteSettings, sanitizeLogoUrl } from '../siteSettings.ts';
import { formatNewLeadTelegramMessage as formatTgForBrandTest } from '../telegramService.ts';
import {
  parseStorefrontPath,
  catalogProductUrl,
  promoUrl,
  promoUrlWithParams,
  displayPromoLabel,
  parseStreamPath,
  streamPath,
} from '../../lib/siteLinks.ts';
import { normalizeProductType, storefrontViewForType, isCatalogProduct } from '../../lib/productType.ts';
import { searchCatalog } from '../../lib/catalogStore.ts';
import {
  calculateDiscountPercent,
  parseProductSizes,
  isSuspiciousCustomerName,
  isMeaninglessCustomerName,
  isOwnerStreamCode,
  hasPartnerStreamAttribution,
  analyzeLeadQuality,
  UZBEKISTAN_REGIONS,
  UZBEKISTAN_REGION_QUICK_OPTIONS,
  formatUzbekPhoneInput,
  isValidCustomerName,
  isValidUzbekPhone,
  normalizeOptionalOrderRegion,
  normalizeAutoRedirectSeconds,
  resolveAutoRedirectSeconds,
  normalizeRegionFieldMode,
  resolveRegionFieldVisibility,
  sanitizeHttpUrl,
  sanitizeOwnerRedirectUrl,
  resolveOwnerRedirectUrl,
  normalizeRedirectTarget,
  isSafeHttpUrl,
  resolveSuccessModalActions,
  buildOwnerStreamUrl,
  evaluateOwnerStreamUrlStatus,
  normalizeOrderQuantity,
} from '../../lib/leadValidation.ts';
import {
  isSpecialPortalPath,
  shouldFollowDeviceSystemTheme,
  resolveEffectiveTheme,
} from '../../lib/themeResolution.ts';
import { uz } from '../../i18n/translations/uz.ts';
import { ru } from '../../i18n/translations/ru.ts';
import { en } from '../../i18n/translations/en.ts';
import {
  LEAD_CSV_HEADERS,
  MISSING_TEXT_VALUE,
  buildLeadsCsv,
  filterLeadsForExport,
  formatPhoneForExcelCsv,
  ExportableLeadRecord,
} from '../../lib/leadExport.ts';
import {
  calculateCommissionAmount,
  computeEffectiveCpaTerms,
  computeInitialAffiliateCommission,
  computePartnerBalanceSummary,
  evaluateCommissionForStatusChange,
  maskPhoneForPartner,
  sanitizeReferralCode,
  suggestReferralCodeFromApplicant,
  validateAffiliateApplicationInput,
} from '../../lib/affiliateCommission.ts';
import { createPartnerSession, invalidateAllPartnerSessions } from '../partnerAuth.ts';
import {
  isOrderLimitReached,
  ORDER_LIMIT_ERROR,
  recordOrderForLimit,
  resetOrderLimitsForTests,
  TOO_FAST_ERROR,
} from '../routes/leadRoutes.ts';
import { sendLeadToYuboraman, YUBORAMAN_WEBHOOK_URL } from '../yuboramanService.ts';
import {
  getOrLoadLanding,
  invalidateLandingCache,
  invalidateLandingCacheOnWrite,
  landingCacheStats,
  ageLandingCacheEntryForTests,
  LANDING_CACHE_TTL_MS,
  LANDING_CACHE_STALE_MS,
  PUBLIC_LANDING_CACHE_CONTROL,
} from '../landingCache.ts';
import { loadPublicLandingBySlug, loadPublicLandingByStream, publicProductColumns } from '../landingData.ts';
import { normalizeLandingTheme, normalizeStreamLandingTheme, resolveLandingTheme } from '../../lib/landingTheme.ts';
import { applyStreamOverrides } from '../../lib/streamOverrides.ts';
import { computeProductCardStats, parseOptionalStock } from '../../lib/productCardStats.ts';
import {
  isCatalogInStock,
  normalizeSupportPhone,
  normalizeTelegramLink,
  parseOptionalDeliveryFee,
  phoneHref,
  pickCatalogRecommendations,
  resolveCatalogDelivery,
  resolveCatalogSupport,
} from '../../lib/catalogDelivery.ts';
import { isStatisticsLead, leadBucketOf, normalizeLeadBucket } from '../../lib/leadBuckets.ts';
import { CONFIRMED_STATUS_GROUP, leadMatchesStatusFilter } from '../../lib/leadStatusFilter.ts';
import {
  buildSotuvchiOrderPayload,
  interpretSotuvchiOrderResponse,
  isSotuvchiNetwork,
  retryAfterMs,
  SOTUVCHI_ORDER_URL,
  sotuvchiPhone,
  sotuvchiRegionId,
  sotuvchiStatusUpdate,
} from '../../lib/cpaSotuvchi.ts';
import {
  receiveSotuvchiWebhook,
  signSotuvchiBody,
  syncSotuvchiOrders,
  verifySotuvchiSignature,
} from '../sotuvchiService.ts';
import { cpaWebhookEvents } from '../../db/schema.ts';
import {
  catalogCategories,
  normalizeHomeLayout,
  parseHeroProductId,
  pickHomeHeroProduct,
  pickHomeSlides,
} from '../../lib/homeLayout.ts';
import { partnerVisibleStock } from '../../lib/productCatalog.ts';
import { normalizeCoverImage, normalizeStreamIdOverride, resolveDeliveryChannel } from '../../lib/deliveryChannel.ts';
import { parseStorefrontPath as parseStorefrontPathForLp } from '../../lib/siteLinks.ts';
import {
  checkCustomerPhone,
  fillOperatorCodes,
  hasInvalidOperatorPrefix,
  isTooFastFormSubmit,
  ORDER_LIMIT_MAX,
  hasValidUzbekOperatorCode,
  isSequentialOrRepeatedPhone,
  normalizeOtpChannel,
  productRequiresOtp,
} from '../../lib/phoneSecurity.ts';
import {
  OTP_MAX_ATTEMPTS,
  consumeOtpToken,
  requestOtp,
  resetOtpStoreForTests,
  verifyOtp,
} from '../otpService.ts';
import {
  filterAndSortCatalogItems,
  buildPartnerSafeOffer,
  normalizeVendorBusinessType,
  normalizeVendorStatus,
  normalizeVendorFulfillmentModel,
  VENDOR_FULFILLMENT_MODELS,
  validateVendorFormInput,
  normalizeProductVariants,
  formatOfferPriceRange,
  buildGallerySlides,
  getNextGallerySlideIndex,
  shouldUseGallerySlideTimer,
  parseProductVideoUrl,
  buildYoutubeEmbedUrl,
  normalizeProductTrustBadges,
  resolveProductTrustBadges,
  buildPreviewProductFromEditorState,
  deriveVendorStoreName,
} from '../../lib/productCatalog.ts';
import {
  computeUzbekStirCheckDigit,
  inspectUzbekStir,
  computeUzbekPinflCheckDigit,
  inspectUzbekPinfl,
  inspectVendorLegalAndDocs,
  buildVendorLookupUrls,
} from '../../lib/vendorVerification.ts';

async function runTests() {
  console.log('--- STARTING ONLINE MARKET SHOP AUTOMATED TESTS ---');
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}`);
      failed++;
    }
  }

  try {
    await ensureSchemaExtensions();
    await ensureCatalogPermissions();

    // 1. Super Admin Authentication & Strict Environment Variable Enforcement
    const envCfg = getSuperAdminEnvConfig();
    if (envCfg.hasAny) {
      await syncSuperAdminFromEnv();
    }

    const adminRows = await db.select().from(users).where(eq(users.role, 'SUPER_ADMIN')).limit(1);
    assert(adminRows.length > 0, 'Test 1: Super admin user exists in PostgreSQL');

    if (adminRows.length > 0 && envCfg.isComplete && envCfg.password && envCfg.username) {
      const match = await verifyPassword(envCfg.password, adminRows[0].passwordHash || '');
      assert(match, 'Test 2: Super Admin DB password hash matches active SUPER_ADMIN_PASSWORD env');
      assert(
        verifySuperAdminEnvCredentials(envCfg.username, envCfg.password) === true,
        'Test 2b: Active SUPER_ADMIN_* env credentials pass verification'
      );
    } else {
      // Standalone CLI environment check: temporarily simulate overridden SUPER_ADMIN_* env vars
      const prevUser = process.env.SUPER_ADMIN_USERNAME;
      const prevEmail = process.env.SUPER_ADMIN_EMAIL;
      const prevPass = process.env.SUPER_ADMIN_PASSWORD;
      try {
        process.env.SUPER_ADMIN_USERNAME = 'custom_env_admin';
        process.env.SUPER_ADMIN_EMAIL = 'custom_env@example.uz';
        process.env.SUPER_ADMIN_PASSWORD = 'CustomStrongEnv#2026';

        assert(
          verifySuperAdminEnvCredentials('custom_env_admin', 'CustomStrongEnv#2026') === true &&
            verifySuperAdminEnvCredentials('custom_env@example.uz', 'CustomStrongEnv#2026') === true,
          'Test 2: Active SUPER_ADMIN_* env credentials pass verification'
        );
        assert(
          verifySuperAdminEnvCredentials('superadmin', 'Admin2026!Pass') === false &&
            verifySuperAdminEnvCredentials('admin@onlinemarket.uz', 'Admin2026!Pass') === false &&
            verifySuperAdminEnvCredentials('custom_env_admin', 'Admin2026!Pass') === false,
          'Test 2b: Legacy hardcoded credentials strictly rejected when env vars differ'
        );
      } finally {
        if (prevUser === undefined) delete process.env.SUPER_ADMIN_USERNAME;
        else process.env.SUPER_ADMIN_USERNAME = prevUser;
        if (prevEmail === undefined) delete process.env.SUPER_ADMIN_EMAIL;
        else process.env.SUPER_ADMIN_EMAIL = prevEmail;
        if (prevPass === undefined) delete process.env.SUPER_ADMIN_PASSWORD;
        else process.env.SUPER_ADMIN_PASSWORD = prevPass;
      }
    }

    // 2. RBAC Permissions Check
    const superAdminWithPerms = adminRows.length > 0 ? await getUserWithPermissions(adminRows[0].id) : null;
    assert(
      Boolean(superAdminWithPerms && superAdminWithPerms.permissions.includes('products.create') && superAdminWithPerms.permissions.includes('leads.export')),
      'Test 3: Super Admin has full granular RBAC permissions'
    );

    // 3. Operator Permissions Check
    const operatorRows = await db.select().from(users).where(eq(users.username, 'operator1')).limit(1);
    if (operatorRows.length > 0) {
      const opWithPerms = await getUserWithPermissions(operatorRows[0].id);
      assert(
        Boolean(opWithPerms && opWithPerms.permissions.includes('leads.view') && !opWithPerms.permissions.includes('admins.delete')),
        'Test 4: Operator has restricted permissions (cannot delete admins)'
      );
    }

    // 4. Products & Unique Subdomains
    const prods = await db.select().from(products);
    assert(prods.length >= 3, `Test 5: Seeded products exist in PostgreSQL (found: ${prods.length})`);

    const slugs = prods.map(p => p.slug);
    const uniqueSlugs = new Set(slugs);
    assert(slugs.length === uniqueSlugs.size, 'Test 6: All product subdomains are completely unique');

    // 5. Public Product Landing Page Fetch
    const smartWatch = prods.find(p => p.slug === 'smart-soat');
    assert(Boolean(smartWatch && smartWatch.isPublished), 'Test 7: Public product "smart-soat" is published and accessible');
    assert(smartWatch!.originalPrice > smartWatch!.discountPrice, 'Test 8: Discount price is lower than original price');

    // 6. Lead Submission & Snapshot Preservation
    const testLeadUuid = `test-lead-${Date.now()}`;
    const newLead = await db.insert(leads).values({
      leadUuid: testLeadUuid,
      customerName: 'Test Hamdamov',
      phoneNumber: '+998901112233',
      productId: smartWatch!.id,
      productTitleSnapshot: smartWatch!.title,
      productSubdomain: smartWatch!.slug,
      originalPriceSnapshot: smartWatch!.originalPrice,
      discountPriceSnapshot: smartWatch!.discountPrice,
      status: 'Yangi',
      utmSource: 'facebook_test',
      utmCampaign: 'test_campaign_auto',
      fbclid: 'test_fbclid_999',
    }).returning();

    assert(Boolean(newLead[0] && newLead[0].id), 'Test 9: Lead successfully stored in PostgreSQL');
    assert(newLead[0].utmSource === 'facebook_test', 'Test 10: UTM attribution parameters preserved in database');
    assert(newLead[0].productTitleSnapshot === smartWatch!.title, 'Test 11: Product title snapshot correctly frozen in order record');

    // Clean up test lead
    await db.delete(leads).where(eq(leads.id, newLead[0].id));

    // 7. Meta Campaign Safety Guard Check
    let caughtSafetyError = false;
    try {
      await MetaMarketingService.createCampaign({
        productId: smartWatch!.id,
        name: 'Unconfirmed Campaign',
        objective: 'OUTCOME_LEADS',
        headline: 'Test Headline',
        adText: 'Test Ad Text',
        imageUrl: smartWatch!.mainImage,
        targetSubdomain: smartWatch!.slug,
        placements: ['facebook', 'instagram'],
        targetingCountry: 'UZ',
        targetingAgeMin: 18,
        targetingAgeMax: 65,
        targetingGender: 'ALL',
        dailyBudget: 50,
        currency: 'USD',
        isConfirmed: false, // Must throw safety error!
      });
    } catch (err: any) {
      caughtSafetyError = true;
    }
    assert(caughtSafetyError, 'Test 12: Safety Guard: Unconfirmed campaign throws error and prevents budget spend');

    // 8. Meta Campaign Creation in PAUSED state
    const validCamp = await MetaMarketingService.createCampaign({
      productId: smartWatch!.id,
      name: 'Automated Test Campaign',
      objective: 'OUTCOME_LEADS',
      headline: 'Test Headline',
      adText: 'Test Ad Text',
      imageUrl: smartWatch!.mainImage,
      targetSubdomain: smartWatch!.slug,
      placements: ['facebook', 'instagram'],
      targetingCountry: 'UZ',
      targetingAgeMin: 18,
      targetingAgeMax: 65,
      targetingGender: 'ALL',
      dailyBudget: 20,
      currency: 'USD',
      isConfirmed: true,
    });

    assert(validCamp.campaign.status === 'PAUSED', 'Test 13: Safety Guard: New campaign defaults to PAUSED status');

    // Clean up test campaign
    await db.delete(adCampaigns).where(eq(adCampaigns.id, validCamp.campaign.id));

    // 9. Discount Percentage Calculator & Size Parsing
    assert(calculateDiscountPercent(380000, 190000) === 50, 'Test 14: Discount percentage calculates accurately (50%)');
    assert(calculateDiscountPercent(100000, 120000) === 0, 'Test 15: Invalid/non-positive discount clamps to 0%');
    const parsedSizes = parseProductSizes('["S", "M", "L", "M", " XL "]');
    assert(
      parsedSizes.length === 4 && parsedSizes[0] === 'S' && parsedSizes[3] === 'XL',
      'Test 16: Product sizes JSON parses, trims, and deduplicates cleanly'
    );

    // 10. Anti-Spam & Lead Quality Detection
    assert(isSuspiciousCustomerName('gfhfghgxv') === true, 'Test 17: Gibberish name "gfhfghgxv" flagged as suspicious');
    assert(isSuspiciousCustomerName('Sardorbek Alimov') === false, 'Test 18: Valid Uzbek customer name passes anti-spam');
    const qualityCheck = analyzeLeadQuality('gfhfghgxv', '+998901234567');
    assert(qualityCheck.isSuspicious === true && qualityCheck.isSuspiciousName === true, 'Test 19: analyzeLeadQuality flags suspicious lead accurately');

    // 11. Multi-Quantity, Size, TotalAmount & Uzbekistan Region Lead Persistence
    const multiLeadUuid = `test-multi-${Date.now()}`;
    const qty = 3;
    const expectedTotal = smartWatch!.discountPrice * qty;
    const multiLead = await db.insert(leads).values({
      leadUuid: multiLeadUuid,
      customerName: 'Sardorbek Alimov',
      phoneNumber: '+998909876543',
      productId: smartWatch!.id,
      productTitleSnapshot: smartWatch!.title,
      productSubdomain: smartWatch!.slug,
      originalPriceSnapshot: smartWatch!.originalPrice,
      discountPriceSnapshot: smartWatch!.discountPrice,
      selectedSize: 'XL',
      quantity: qty,
      totalAmount: expectedTotal,
      region: UZBEKISTAN_REGIONS[0],
      status: 'Yangi',
    }).returning();

    assert(
      Boolean(
        multiLead[0] &&
        multiLead[0].selectedSize === 'XL' &&
        multiLead[0].quantity === 3 &&
        multiLead[0].totalAmount === expectedTotal &&
        multiLead[0].region === UZBEKISTAN_REGIONS[0]
      ),
      'Test 20: Lead with size, quantity, totalAmount, and Uzbekistan region persists accurately'
    );

    await db.delete(leads).where(eq(leads.id, multiLead[0].id));

    // 12. Excel / CSV Export Schema, Escaping, Phone Safety & Filter Tests
    const parseRfc4180Csv = (csvInput: string): string[][] => {
      const content = csvInput.startsWith('\uFEFF') ? csvInput.slice(1) : csvInput;
      const rows: string[][] = [];
      let currentRow: string[] = [];
      let currentField = '';
      let inQuotes = false;

      for (let i = 0; i < content.length; i++) {
        const ch = content[i];
        const next = content[i + 1];

        if (inQuotes) {
          if (ch === '"' && next === '"') {
            currentField += '"';
            i++;
          } else if (ch === '"') {
            inQuotes = false;
          } else {
            currentField += ch;
          }
        } else if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          currentRow.push(currentField);
          currentField = '';
        } else if (ch === '\r' && next === '\n') {
          currentRow.push(currentField);
          rows.push(currentRow);
          currentRow = [];
          currentField = '';
          i++;
        } else if (ch === '\n') {
          currentRow.push(currentField);
          rows.push(currentRow);
          currentRow = [];
          currentField = '';
        } else {
          currentField += ch;
        }
      }
      if (currentField.length > 0 || currentRow.length > 0) {
        currentRow.push(currentField);
        rows.push(currentRow);
      }
      return rows;
    };

    const sampleExportLeads: ExportableLeadRecord[] = [
      {
        id: 101,
        leadUuid: 'uuid-valid-101',
        customerName: 'Dilshod, "O‘zbek" Karvonov',
        phoneNumber: '+998901234567',
        region: 'Toshkent shahri',
        productTitleSnapshot: 'Smart Watch "Ultra", Pro\nYangi Avlod',
        selectedSize: '44mm',
        quantity: 2,
        discountPriceSnapshot: 295000,
        totalAmount: 590000,
        status: 'Tasdiqlandi',
        utmSource: 'facebook',
        utmMedium: 'cpc',
        utmCampaign: 'uz_promo_2026',
        metaCampaignId: 'meta_123456',
        productSubdomain: 'smart-soat',
        createdAt: new Date('2026-11-19T10:15:30.000Z'),
      },
      {
        id: 102,
        leadUuid: '',
        customerName: 'gfhfghgxv',
        phoneNumber: '+998911112233',
        region: null,
        productTitleSnapshot: 'AirSound Pro',
        selectedSize: null,
        quantity: 1,
        discountPriceSnapshot: 225000,
        totalAmount: 0,
        status: 'Yangi',
        utmSource: null,
        utmMedium: '',
        utmCampaign: null,
        metaCampaignId: null,
        productSubdomain: 'simsiz-quloqchin',
        createdAt: new Date('2026-11-19T12:00:00.000Z'),
      },
    ];

    const generatedCsv = buildLeadsCsv(sampleExportLeads);
    assert(generatedCsv.startsWith('\uFEFF'), 'Test 21: CSV export starts with UTF-8 BOM');

    const parsedCsv = parseRfc4180Csv(generatedCsv);
    const expectedHeaders = [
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
    ];
    assert(
      parsedCsv.length === 3 &&
        parsedCsv[0].length === 24 &&
        expectedHeaders.every((h, idx) => parsedCsv[0][idx] === h),
      'Test 22: CSV headers match exact 24-column specification and order'
    );

    const row1 = parsedCsv[1];
    assert(
      row1[0] === '101' &&
        row1[1] === '2026-11-19 15:15:30' &&
        row1[2] === 'Dilshod, "O‘zbek" Karvonov' &&
        row1[3] === '+998901234567' &&
        row1[4] === 'Toshkent shahri' &&
        row1[5] === 'Smart Watch "Ultra", Pro\nYangi Avlod' &&
        row1[6] === '44mm' &&
        row1[7] === '2' &&
        row1[8] === '295000' &&
        row1[9] === '590000' &&
        row1[10] === 'Tasdiqlandi' &&
        row1[11] === 'Oddiy' &&
        row1[12] === 'facebook' &&
        row1[13] === 'cpc' &&
        row1[14] === 'uz_promo_2026' &&
        row1[15] === 'meta_123456' &&
        row1[16] === 'smart-soat' &&
        row1[17] === 'uuid-valid-101' &&
        row1[18] === 'O‘z do‘kon (Direct)' &&
        row1[19] === '—' &&
        row1[22] === 'NONE' &&
        row1[23] === '0',
      'Test 23: Valid lead CSV row preserves quotes/commas/newlines, clean +998 phone, clean integers, and quality label'
    );

    const row2 = parsedCsv[2];
    assert(
      row2[0] === '102' &&
        row2[3] === '+998911112233' &&
        row2[4] === MISSING_TEXT_VALUE &&
        row2[6] === MISSING_TEXT_VALUE &&
        row2[7] === '1' &&
        row2[8] === '225000' &&
        row2[9] === '225000' &&
        row2[11] === 'Shubhali / Test' &&
        row2[12] === MISSING_TEXT_VALUE &&
        row2[13] === MISSING_TEXT_VALUE &&
        row2[14] === MISSING_TEXT_VALUE &&
        row2[15] === MISSING_TEXT_VALUE &&
        row2[17] === '—' &&
        row2[18] === 'O‘z do‘kon (Direct)' &&
        row2[22] === 'NONE' &&
        row2[23] === '0',
      'Test 24: Empty fields render as "Ko‘rsatilmagan" ("—" for empty UUID) and suspicious row renders "Shubhali / Test"'
    );

    const onlyValid = filterLeadsForExport(sampleExportLeads, { quality: 'valid' });
    const onlySuspicious = filterLeadsForExport(sampleExportLeads, { quality: 'suspicious' });
    const onlyConfirmedSearch = filterLeadsForExport(sampleExportLeads, { status: 'Tasdiqlandi', search: 'Toshkent' });
    assert(
      onlyValid.length === 1 &&
        onlyValid[0].id === 101 &&
        onlySuspicious.length === 1 &&
        onlySuspicious[0].id === 102 &&
        onlyConfirmedSearch.length === 1 &&
        onlyConfirmedSearch[0].id === 101 &&
        LEAD_CSV_HEADERS.length === 24 &&
        formatPhoneForExcelCsv('Tel: +998 (90) 123-45-67') === '+998901234567' &&
        formatPhoneForExcelCsv('901234567') === '+998901234567',
      'Test 25: Export filtering and messy phone digit extraction work accurately'
    );

    // 13. Hybrid CPA Commission Calculation & Lifecycle Tests
    const cplProduct = {
      cpaEnabled: true,
      cpaModel: 'CPL' as const,
      cpaCommissionValue: 30000,
      cpaTargetStatus: 'Tasdiqlandi' as const,
    };
    const standardPartner = {
      commissionOverrideEnabled: false,
      customCommissionModel: null,
      customCommissionValue: null,
    };
    const overridePartner = {
      commissionOverrideEnabled: true,
      customCommissionModel: 'CPS' as const,
      customCommissionValue: 15,
    };

    const stdTerms = computeEffectiveCpaTerms(cplProduct, standardPartner);
    const ovrTerms = computeEffectiveCpaTerms(cplProduct, overridePartner);
    assert(
      stdTerms.model === 'CPL' &&
        stdTerms.rate === 30000 &&
        calculateCommissionAmount(stdTerms.model, stdTerms.rate, 400000) === 30000 &&
        ovrTerms.model === 'CPS' &&
        ovrTerms.rate === 15 &&
        calculateCommissionAmount(ovrTerms.model, ovrTerms.rate, 400000) === 60000,
      'Test 26: CPA commission supports CPL, CPS, and individual partner override rates'
    );

    const initValid = computeInitialAffiliateCommission({
      sourceType: 'affiliate',
      product: cplProduct,
      affiliate: standardPartner,
      totalAmount: 400000,
      customerName: 'Javohir Karimov',
      phoneNumber: '+998901234567',
    });
    const initSus = computeInitialAffiliateCommission({
      sourceType: 'affiliate',
      product: cplProduct,
      affiliate: standardPartner,
      totalAmount: 400000,
      customerName: 'gfhfghgxv',
      phoneNumber: '+998901234567',
    });
    assert(
      initValid.commissionStatus === 'HOLD' &&
        initValid.commissionAmount === 30000 &&
        initSus.commissionStatus === 'FROZEN' &&
        initSus.commissionAmount === 0,
      'Test 27: Valid affiliate lead starts in HOLD; suspicious lead starts FROZEN with 0 commission'
    );

    const approvedEval = evaluateCommissionForStatusChange({
      sourceType: 'affiliate',
      affiliateId: 1,
      leadStatus: 'Tasdiqlandi',
      customerName: 'Javohir Karimov',
      phoneNumber: '+998901234567',
      commissionModelSnapshot: 'CPL',
      commissionRateSnapshot: 30000,
      commissionTargetStatusSnapshot: 'Tasdiqlandi',
      totalAmount: 400000,
      existingApprovedAt: null,
    });
    const cancelledEval = evaluateCommissionForStatusChange({
      sourceType: 'affiliate',
      affiliateId: 1,
      leadStatus: 'Bekor qilindi',
      customerName: 'Javohir Karimov',
      phoneNumber: '+998901234567',
      commissionModelSnapshot: 'CPL',
      commissionRateSnapshot: 30000,
      commissionTargetStatusSnapshot: 'Tasdiqlandi',
      totalAmount: 400000,
      existingApprovedAt: new Date(),
    });
    assert(
      approvedEval.commissionStatus === 'APPROVED' &&
        approvedEval.commissionAmount === 30000 &&
        approvedEval.commissionApprovedAt !== null &&
        cancelledEval.commissionStatus === 'CANCELLED' &&
        cancelledEval.commissionAmount === 0,
      'Test 28: Commission transitions HOLD -> APPROVED on target milestone and CANCELLED -> 0 on cancellation'
    );

    // 14. Partner Balance Calculation, Phone Masking & Export Source Filter
    const bal = computePartnerBalanceSummary(
      [
        { commissionStatus: 'HOLD', commissionAmount: 30000 },
        { commissionStatus: 'APPROVED', commissionAmount: 90000 },
        { commissionStatus: 'APPROVED', commissionAmount: 60000 },
        { commissionStatus: 'CANCELLED', commissionAmount: 0 },
      ],
      [
        { status: 'APPROVED', amount: 50000 },
        { status: 'PENDING', amount: 40000 },
        { status: 'REJECTED', amount: 25000 },
      ]
    );
    assert(
      bal.holdBalance === 30000 &&
        bal.approvedTotal === 150000 &&
        bal.paidTotal === 50000 &&
        bal.pendingPayoutTotal === 40000 &&
        bal.availableBalance === 60000 &&
        maskPhoneForPartner('+998901234567') === '+998 90 *** ** 67',
      'Test 29: Partner Hold/Approved/Paid/Available balances and PII phone masking compute accurately'
    );

    const mixedSourceLeads: ExportableLeadRecord[] = [
      ...sampleExportLeads,
      {
        id: 103,
        leadUuid: 'uuid-aff-103',
        customerName: 'Javohir Karimov',
        phoneNumber: '+998935554433',
        region: 'Samarqand viloyati',
        productTitleSnapshot: 'Smart Watch Ultra',
        selectedSize: null,
        quantity: 1,
        discountPriceSnapshot: 300000,
        totalAmount: 300000,
        status: 'Tasdiqlandi',
        utmSource: null,
        utmMedium: null,
        utmCampaign: null,
        metaCampaignId: null,
        productSubdomain: 'smart-soat',
        sourceType: 'affiliate',
        affiliateCode: 'TESTREF1',
        subId1: 'tiktok',
        subId2: 'cr1',
        commissionStatus: 'APPROVED',
        commissionAmount: 30000,
        createdAt: new Date('2026-11-19T14:00:00.000Z'),
      },
    ];
    const onlyDirectExport = filterLeadsForExport(mixedSourceLeads, { source: 'direct' });
    const onlyAffExport = filterLeadsForExport(mixedSourceLeads, { source: 'affiliate' });
    const affCsvRows = parseRfc4180Csv(buildLeadsCsv(onlyAffExport));
    assert(
      onlyDirectExport.length === 2 &&
        onlyAffExport.length === 1 &&
        onlyAffExport[0].id === 103 &&
        affCsvRows.length === 2 &&
        affCsvRows[1][18] === 'Hamkorlik (CPA)' &&
        affCsvRows[1][19] === 'TESTREF1' &&
        affCsvRows[1][20] === 'tiktok' &&
        affCsvRows[1][21] === 'cr1' &&
        affCsvRows[1][22] === 'APPROVED' &&
        affCsvRows[1][23] === '30000',
      'Test 30: Export source filter strictly separates direct vs affiliate leads and renders CPA CSV columns accurately'
    );

    // 15. DB Partner Session Isolation Check (affiliate_sessions vs admin sessions)
    const testAffUuid = `aff-test-${Date.now()}`;
    const testRefCode = `TST${Date.now().toString().slice(-6)}`;
    const passHash = await bcrypt.hash('PartnerPass123!', 10);
    const [createdAff] = await db
      .insert(affiliates)
      .values({
        uuid: testAffUuid,
        fullName: 'Test Partner Isolation',
        username: `testpartner_${Date.now()}`,
        email: `testpartner_${Date.now()}@example.uz`,
        phone: '+998901230000',
        passwordHash: passHash,
        referralCode: testRefCode,
        status: 'ACTIVE',
      })
      .returning();

    const pToken = await createPartnerSession(createdAff.id);
    const adminSessionMatch = await db.select().from(sessions).where(eq(sessions.token, pToken));
    const partnerSessionMatch = await db.select().from(affiliateSessions).where(eq(affiliateSessions.token, pToken));
    await invalidateAllPartnerSessions(createdAff.id);
    const afterBlockSessions = await db.select().from(affiliateSessions).where(eq(affiliateSessions.affiliateId, createdAff.id));
    await db.delete(affiliates).where(eq(affiliates.id, createdAff.id));

    assert(
      adminSessionMatch.length === 0 &&
        partnerSessionMatch.length === 1 &&
        afterBlockSessions.length === 0,
      'Test 31: Partner sessions are strictly isolated from admin sessions and revoked on block'
    );

    // 16. Vendor DB CRUD + Product onDelete: 'set null' integrity check
    const [createdVendor] = await db
      .insert(vendors)
      .values({
        uuid: crypto.randomUUID(),
        storeName: 'Test Store Market',
        ownerFullName: 'Test Owner Full Name',
        phone: '+998901112233',
        telegram: '@test_owner_tg',
        email: 'owner@teststore.uz',
        businessType: 'MChJ',
        taxId: '309876543',
        documentNote: 'Guvohnoma #777',
        region: 'Toshkent shahri',
        district: 'Chilonzor',
        warehouseAddress: 'Maxfiy Ombor 12',
        avgDispatchTime: '12 soat',
        paymentDetails: '8600 0000 1111 2222',
        commissionAgreement: '35000 CPL kelishuv',
        status: 'Faol',
        agreedToTerms: true,
      })
      .returning();

    const testProdSlug = `test-vendor-prod-${Date.now()}`;
    const [createdVendorProd] = await db
      .insert(products)
      .values({
        uuid: crypto.randomUUID(),
        title: 'Test Vendor Product',
        slug: testProdSlug,
        description: 'Vendor integration test item',
        mainImage: '/uploads/test.jpg',
        originalPrice: 300000,
        discountPrice: 200000,
        discountPercent: 33,
        vendorId: createdVendor.id,
        stockQuantity: 120,
        salesCount: 45,
        isTop: true,
        isSandbox: false,
      })
      .returning();

    await db.delete(vendors).where(eq(vendors.id, createdVendor.id));
    const [reloadedVendorProd] = await db
      .select()
      .from(products)
      .where(eq(products.id, createdVendorProd.id));
    await db.delete(products).where(eq(products.id, createdVendorProd.id));

    assert(
      Boolean(createdVendor.id) &&
        createdVendorProd.vendorId === createdVendor.id &&
        reloadedVendorProd?.vendorId === null,
      'Test 32: Vendor linking persists to DB and deleting vendor safely nullifies product.vendorId'
    );

    // 17. Store filtering & 5 catalog sort modes (Yangi, TOP, Sandbox, Zaxira, Yuqori Sotuv)
    const sampleCatalog = [
      {
        id: 1,
        title: 'Alpha Classic',
        slug: 'alpha-classic',
        vendorId: 10,
        vendorName: 'Jonik Market',
        stockQuantity: 25,
        salesCount: 15,
        conversionRate: 4,
        isTop: false,
        isSandbox: true,
        createdAt: '2026-05-01T10:00:00Z',
      },
      {
        id: 2,
        title: 'Beta Top Seller',
        slug: 'beta-top',
        vendorId: 20,
        vendorName: 'Baraka Market',
        stockQuantity: 60,
        salesCount: 240,
        conversionRate: 18,
        isTop: true,
        isSandbox: false,
        createdAt: '2026-05-02T10:00:00Z',
      },
      {
        id: 3,
        title: 'Gamma Fresh High Stock',
        slug: 'gamma-fresh',
        vendorId: 10,
        vendorName: 'Jonik Market',
        stockQuantity: 350,
        salesCount: 40,
        conversionRate: 9,
        isTop: false,
        isSandbox: false,
        createdAt: '2026-05-05T10:00:00Z',
      },
    ];

    const byStore10 = filterAndSortCatalogItems(sampleCatalog, { vendorId: '10', sortMode: 'newest' });
    const sortNewest = filterAndSortCatalogItems(sampleCatalog, { sortMode: 'newest' });
    const sortTop = filterAndSortCatalogItems(sampleCatalog, { sortMode: 'top' });
    const sortSandbox = filterAndSortCatalogItems(sampleCatalog, { sortMode: 'sandbox' });
    const sortStock = filterAndSortCatalogItems(sampleCatalog, { sortMode: 'stock' });
    const sortTopSales = filterAndSortCatalogItems(sampleCatalog, { sortMode: 'top_sales' });

    assert(
      byStore10.length === 2 &&
        byStore10.every(i => i.vendorId === 10) &&
        sortNewest[0].id === 3 &&
        sortTop[0].id === 2 &&
        sortSandbox[0].id === 1 &&
        sortStock[0].id === 3 &&
        sortTopSales[0].id === 2,
      'Test 33: Catalog store filter and all 5 sort modes (newest, top, sandbox, stock, top_sales) work accurately'
    );

    // 18. Strict Partner Privacy Isolation in buildPartnerSafeOffer
    const safeOffer = buildPartnerSafeOffer({
      product: {
        id: 99,
        title: 'Privacy Checked Offer',
        slug: 'privacy-offer',
        mainImage: '/img.jpg',
        discountPrice: 199000,
        originalPrice: 399000,
        currency: "so'm",
        vendorId: 7,
        stockQuantity: 85,
        stockManual: 85,
        salesCount: 30,
        isTop: true,
        isSandbox: false,
        createdAt: new Date('2026-05-04T12:00:00Z'),
      },
      vendor: {
        id: 7,
        storeName: 'Jonik Market',
        avgDispatchTime: '14 soat',
        // Simulate accidental extra PII fields passed at runtime
        ownerFullName: 'SECRET_OWNER_NAME',
        phone: '+998909998877',
        telegram: '@secret_tg',
        email: 'secret@jonik.uz',
        legalEntityName: 'SECRET_LEGAL_LLC',
        taxId: '301112223',
        pinfl: '31201901234567',
        documentNote: 'SECRET_DOC',
        documentUrl: 'https://docs.example.uz/secret-cert',
        warehouseAddress: 'SECRET_WAREHOUSE',
        paymentDetails: '8600999988887777',
        commissionAgreement: 'SECRET_INTERNAL_COMMISSION',
        adminNote: 'SECRET_ADMIN_MODERATION_NOTE',
      } as any,
      cpaModel: 'CPL',
      effectiveCommissionValue: 35000,
      estimatedCommissionAmount: 35000,
      cpaTargetStatus: 'Tasdiqlandi',
      isCustomRate: false,
      totalSalesCount: 32,
      conversionRate: 14.5,
    });

    const serializedOffer = JSON.stringify(safeOffer);
    const forbiddenFields = [
      'ownerFullName',
      'phone',
      'telegram',
      'email',
      'legalEntityName',
      'taxId',
      'pinfl',
      'documentNote',
      'documentUrl',
      'warehouseAddress',
      'paymentDetails',
      'commissionAgreement',
      'adminNote',
      'SECRET_OWNER_NAME',
      'SECRET_LEGAL_LLC',
      '+998909998877',
      '@secret_tg',
      'secret@jonik.uz',
      '301112223',
      '31201901234567',
      'SECRET_DOC',
      'https://docs.example.uz/secret-cert',
      'SECRET_WAREHOUSE',
      '8600999988887777',
      'SECRET_INTERNAL_COMMISSION',
      'SECRET_ADMIN_MODERATION_NOTE',
    ];
    const hasNoLeakedPii = forbiddenFields.every(token => !serializedOffer.includes(token));

    assert(
      hasNoLeakedPii &&
        safeOffer.vendorName === 'Jonik Market' &&
        safeOffer.vendorDispatchTime === '14 soat' &&
        safeOffer.stockQuantity === 85 &&
        safeOffer.salesCount === 32 &&
        safeOffer.conversionRate === 14.5 &&
        safeOffer.isTop === true,
      'Test 34: buildPartnerSafeOffer exposes safe store metrics and strictly strips all vendor PII'
    );

    // 19. Vendor Business Type & Status Normalizers
    assert(
      normalizeVendorBusinessType('Xitoy / Import savdo') === 'Xitoy / Import savdo' &&
        normalizeVendorBusinessType('UnknownType') === 'Mahalliy chakana / Ulgurji' &&
        normalizeVendorStatus('Tekshiruvda') === 'Tekshiruvda' &&
        normalizeVendorStatus('InvalidStatus') === 'Faol',
      'Test 35: Vendor business type and status normalizers handle valid and fallback inputs'
    );

    // 20. Extended Partner Safe Offer (variants, creatives, leadBonus, preorderCount, isContest, acceptRate) + Zero PII
    const extendedOffer = buildPartnerSafeOffer({
      product: {
        id: 105,
        title: 'Mini Car Washer Cordless',
        slug: 'mini-car-washer',
        description: 'Portable high pressure car washer',
        mainImage: '/washer.jpg',
        discountPrice: 199000,
        originalPrice: 386000,
        currency: "so'm",
        vendorId: 7,
        stockQuantity: 537,
        salesCount: 2237,
        leadBonus: 2000,
        preorderCount: 5000,
        isContest: true,
        isTop: true,
        isSandbox: false,
        variantsJson: JSON.stringify([
          { label: '1 batareka', sku: '7595020', originalPrice: 386000, discountPrice: 199000 },
          { label: '2 batareka', sku: '7595952', originalPrice: 399000, discountPrice: 237000 },
        ]),
        createdAt: new Date('2026-07-24T07:55:14Z'),
      },
      vendor: {
        id: 7,
        storeName: 'Jonik Market',
        avgDispatchTime: '13 soat 44 daq',
        ownerFullName: 'HIDDEN_OWNER_XYZ',
        phone: '+998991234567',
        telegram: '@hidden_vendor_tg',
        email: 'hidden@vendor.uz',
        legalEntityName: 'HIDDEN_LEGAL_ENTITY',
        taxId: '998877665',
        pinfl: '30101900001122',
        documentUrl: 'https://hidden-docs.uz/cert.pdf',
        warehouseAddress: 'HIDDEN_WAREHOUSE_ADDR',
        paymentDetails: '9860111122223333',
        commissionAgreement: 'HIDDEN_AGREEMENT',
        adminNote: 'HIDDEN_ADMIN_NOTE',
        commissionOverrideEnabled: true,
      } as any,
      creatives: [
        {
          id: 501,
          uuid: 'cr-uuid-501',
          productId: 105,
          title: 'Kreativ 1',
          mediaType: 'video',
          fileUrl: '/uploads/creatives/demo.mp4',
          originalFilename: 'demo.mp4',
          mimeType: 'video/mp4',
          fileSizeBytes: 1048576,
          createdAt: new Date('2026-07-24T08:00:00Z'),
        },
      ],
      cpaModel: 'CPL',
      effectiveCommissionValue: 50000,
      estimatedCommissionAmount: 50000,
      cpaTargetStatus: 'Tasdiqlandi',
      isCustomRate: false,
      totalSalesCount: 2237,
      conversionRate: 56,
      acceptRate: 42,
      soldCount: 2237,
      rejectedCount: 1751,
      acceptedCount: 5353,
      declinedCount: 7370,
    });

    const extSerialized = JSON.stringify(extendedOffer);
    const forbiddenExtended = [
      'ownerFullName',
      'phone',
      'telegram',
      'email',
      'legalEntityName',
      'taxId',
      'pinfl',
      'documentUrl',
      'warehouseAddress',
      'paymentDetails',
      'commissionAgreement',
      'adminNote',
      'commissionOverrideEnabled',
      'HIDDEN_OWNER_XYZ',
      'HIDDEN_LEGAL_ENTITY',
      '+998991234567',
      '@hidden_vendor_tg',
      'hidden@vendor.uz',
      '998877665',
      '30101900001122',
      'https://hidden-docs.uz/cert.pdf',
      'HIDDEN_WAREHOUSE_ADDR',
      '9860111122223333',
      'HIDDEN_AGREEMENT',
      'HIDDEN_ADMIN_NOTE',
    ];
    assert(
      forbiddenExtended.every(t => !extSerialized.includes(t)) &&
        extendedOffer.variants.length === 2 &&
        extendedOffer.variants[0].sku === '7595020' &&
        extendedOffer.creatives.length === 1 &&
        extendedOffer.creatives[0].fileUrl === '/uploads/creatives/demo.mp4' &&
        extendedOffer.leadBonus === 2000 &&
        extendedOffer.preorderCount === 5000 &&
        extendedOffer.isContest === true &&
        extendedOffer.acceptRate === 42 &&
        extendedOffer.soldCount === 2237 &&
        extendedOffer.rejectedCount === 1751,
      'Test 36: buildPartnerSafeOffer returns variants, creatives, leadBonus, preorderCount, isContest, acceptRate with zero vendor PII'
    );

    // 21. product_creatives DB insert / select / cleanup lifecycle
    const creativeTestUuid = `test-creative-${Date.now()}`;
    const [insertedCreative] = await db
      .insert(productCreatives)
      .values({
        uuid: creativeTestUuid,
        productId: smartWatch!.id,
        title: 'Test Original Video Creative',
        mediaType: 'video',
        fileUrl: '/uploads/creatives/test_original_video.mp4',
        originalFilename: 'test_original_video.mp4',
        mimeType: 'video/mp4',
        fileSizeBytes: 5242880,
      })
      .returning();

    const selectedCreatives = await db
      .select()
      .from(productCreatives)
      .where(eq(productCreatives.uuid, creativeTestUuid));

    await db.delete(productCreatives).where(eq(productCreatives.id, insertedCreative.id));
    const afterCreativeDelete = await db
      .select()
      .from(productCreatives)
      .where(eq(productCreatives.id, insertedCreative.id));

    assert(
      Boolean(insertedCreative?.id) &&
        selectedCreatives.length === 1 &&
        selectedCreatives[0].originalFilename === 'test_original_video.mp4' &&
        selectedCreatives[0].fileSizeBytes === 5242880 &&
        afterCreativeDelete.length === 0,
      'Test 37: product_creatives DB insert, select, and cleanup lifecycle succeeds'
    );

    // 22. affiliate_streams creation, strict partner isolation, lead attribution & cleanup
    const tsNow = Date.now();
    const passHashStreams = await bcrypt.hash('StreamPartner123!', 10);
    const [partnerA] = await db
      .insert(affiliates)
      .values({
        uuid: `aff-stream-a-${tsNow}`,
        fullName: 'Stream Partner A',
        username: `stream_a_${tsNow}`,
        email: `stream_a_${tsNow}@example.uz`,
        phone: '+998901000001',
        passwordHash: passHashStreams,
        referralCode: `STRA${tsNow.toString().slice(-5)}`,
        status: 'ACTIVE',
      })
      .returning();

    const [partnerB] = await db
      .insert(affiliates)
      .values({
        uuid: `aff-stream-b-${tsNow}`,
        fullName: 'Stream Partner B',
        username: `stream_b_${tsNow}`,
        email: `stream_b_${tsNow}@example.uz`,
        phone: '+998901000002',
        passwordHash: passHashStreams,
        referralCode: `STRB${tsNow.toString().slice(-5)}`,
        status: 'ACTIVE',
      })
      .returning();

    const streamCodeA = `${tsNow.toString().slice(-6)}`;
    const [streamA] = await db
      .insert(affiliateStreams)
      .values({
        uuid: crypto.randomUUID(),
        streamCode: streamCodeA,
        affiliateId: partnerA.id,
        productId: smartWatch!.id,
        name: 'TikTok Smart Watch Oqimi',
        subId1: 'tiktok_uz',
        subId2: 'cr_video_1',
        utmSource: 'tiktok',
        utmMedium: 'cpc',
        utmCampaign: 'watch_july',
        clicksCount: 12,
      })
      .returning();

    // Partner B must NOT be able to query or claim ownership of Partner A's stream
    const partnerAOwnedStreams = await db
      .select()
      .from(affiliateStreams)
      .where(and(eq(affiliateStreams.id, streamA.id), eq(affiliateStreams.affiliateId, partnerA.id)));
    const partnerBCrossCheck = await db
      .select()
      .from(affiliateStreams)
      .where(and(eq(affiliateStreams.id, streamA.id), eq(affiliateStreams.affiliateId, partnerB.id)));

    const [streamAttributedLead] = await db
      .insert(leads)
      .values({
        leadUuid: `test-stream-lead-${tsNow}`,
        customerName: 'Azizbek Toshmatov',
        phoneNumber: '+998907778899',
        productId: smartWatch!.id,
        productTitleSnapshot: smartWatch!.title,
        productSubdomain: smartWatch!.slug,
        originalPriceSnapshot: smartWatch!.originalPrice,
        discountPriceSnapshot: smartWatch!.discountPrice,
        status: 'Yangi',
        sourceType: 'affiliate',
        affiliateId: partnerA.id,
        affiliateCode: partnerA.referralCode,
        streamId: streamA.id,
        streamCode: streamA.streamCode,
        subId1: streamA.subId1,
        subId2: streamA.subId2,
      })
      .returning();

    await db.delete(leads).where(eq(leads.id, streamAttributedLead.id));
    await db.delete(affiliateStreams).where(eq(affiliateStreams.id, streamA.id));
    await db.delete(affiliates).where(eq(affiliates.id, partnerA.id));
    await db.delete(affiliates).where(eq(affiliates.id, partnerB.id));

    assert(
      partnerAOwnedStreams.length === 1 &&
        partnerBCrossCheck.length === 0 &&
        streamAttributedLead.streamId === streamA.id &&
        streamAttributedLead.streamCode === streamCodeA &&
        streamAttributedLead.affiliateId === partnerA.id,
      'Test 38: affiliate_streams enforces strict partnerId ownership isolation and persists lead stream attribution'
    );

    // 23. normalizeProductVariants & formatOfferPriceRange
    const parsedVariants = normalizeProductVariants(
      JSON.stringify([
        { label: '1 batareka', sku: '7595020', originalPrice: 386000, discountPrice: 199000 },
        { label: '2 batareka', sku: '7595952', originalPrice: 399000, discountPrice: 237000 },
        { label: '', originalPrice: 100, discountPrice: 100 },
      ])
    );
    const fallbackVariants = normalizeProductVariants('invalid-json', {
      sizes: '["M", "L"]',
      originalPrice: 300000,
      discountPrice: 150000,
    });
    const rangeStr = formatOfferPriceRange(parsedVariants, 199000, "so'm", 'en-US');
    const singleStr = formatOfferPriceRange([], 250000, "so'm", 'en-US');

    assert(
      parsedVariants.length === 2 &&
        parsedVariants[0].label === '1 batareka' &&
        parsedVariants[1].discountPrice === 237000 &&
        fallbackVariants.length === 2 &&
        fallbackVariants[0].label === 'M' &&
        rangeStr === "199,000 – 237,000 so'm" &&
        singleStr === "250,000 so'm",
      'Test 39: normalizeProductVariants parses variants/fallback sizes and formatOfferPriceRange formats price ranges accurately'
    );

    // 24. sanitizeHttpUrl & isSafeHttpUrl URL safety checks
    assert(
      sanitizeHttpUrl('https://t.me/onlinemarketuz') === 'https://t.me/onlinemarketuz' &&
        isSafeHttpUrl('http://instagram.com/shop') === true &&
        sanitizeHttpUrl('javascript:alert(1)') === null &&
        sanitizeHttpUrl('data:text/html,<script>alert(1)</script>') === null &&
        sanitizeHttpUrl('/relative/path') === null &&
        isSafeHttpUrl('') === false,
      'Test 40: sanitizeHttpUrl and isSafeHttpUrl accept http/https and reject unsafe schemes or relative URLs'
    );

    // 25. ownerStreams DB CRUD + direct lead attribution isolation + onDelete: 'set null'
    const ownTs = Date.now();
    const ownStreamCode = `own-${ownTs.toString(36).slice(-6)}`;
    const [createdOwnerStream] = await db
      .insert(ownerStreams)
      .values({
        uuid: `own-${crypto.randomUUID()}`,
        streamCode: ownStreamCode,
        productId: smartWatch!.id,
        createdByAdminId: adminRows[0]?.id ?? null,
        name: 'Admin Telegram Kanali',
        socialNetworkName: 'Telegram',
        socialUrl: 'https://t.me/onlinemarket_channel',
        ctaButtonText: 'Telegram kanalga o‘tish',
        utmSource: 'telegram',
        utmMedium: 'channel',
        utmCampaign: 'admin_promo',
        clicksCount: 5,
      })
      .returning();

    const [ownerAttributedLead] = await db
      .insert(leads)
      .values({
        leadUuid: `test-own-lead-${ownTs}`,
        customerName: 'Dilshodbek Rahimov',
        phoneNumber: '+998905556677',
        productId: smartWatch!.id,
        productTitleSnapshot: smartWatch!.title,
        productSubdomain: smartWatch!.slug,
        originalPriceSnapshot: smartWatch!.originalPrice,
        discountPriceSnapshot: smartWatch!.discountPrice,
        status: 'Yangi',
        sourceType: 'direct',
        affiliateId: null,
        affiliateCode: null,
        streamId: null,
        ownerStreamId: createdOwnerStream.id,
        streamCode: createdOwnerStream.streamCode,
        commissionStatus: 'NONE',
        commissionAmount: 0,
      })
      .returning();

    await db.delete(ownerStreams).where(eq(ownerStreams.id, createdOwnerStream.id));
    const [reloadedOwnerLead] = await db
      .select()
      .from(leads)
      .where(eq(leads.id, ownerAttributedLead.id));
    await db.delete(leads).where(eq(leads.id, ownerAttributedLead.id));

    assert(
      Boolean(createdOwnerStream?.id) &&
        ownerAttributedLead.sourceType === 'direct' &&
        ownerAttributedLead.commissionStatus === 'NONE' &&
        ownerAttributedLead.commissionAmount === 0 &&
        ownerAttributedLead.affiliateId === null &&
        ownerAttributedLead.ownerStreamId === createdOwnerStream.id &&
        reloadedOwnerLead?.ownerStreamId === null,
      'Test 41: owner_streams persists direct-only attribution with zero CPA commission and deleting stream nullifies leads.ownerStreamId'
    );

    // 26. CPA Partner Application validation & approval/rejection lifecycle
    const badTermsApp = validateAffiliateApplicationInput({
      fullName: 'Sardorbek Karimov',
      phone: '+998 90 123 45 67',
      username: 'sardor_cpa',
      email: 'sardor@example.uz',
      telegram: 'sardor_tg',
      trafficSources: 'TikTok va Telegram kanallar orqali trafik yuritaman',
      agreedToTerms: false,
    });
    const badPhoneApp = validateAffiliateApplicationInput({
      fullName: 'Sardorbek Karimov',
      phone: '+998000000000',
      username: 'sardor_cpa',
      email: 'sardor@example.uz',
      trafficSources: 'TikTok va Telegram kanallar orqali trafik yuritaman',
      agreedToTerms: true,
    });
    const validAppCheck = validateAffiliateApplicationInput({
      fullName: 'Sardorbek Karimov',
      phone: '+998 90 456 78 90',
      username: 'Sardor_CPA',
      email: 'SARDOR@Example.UZ',
      telegram: 'sardor_tg',
      trafficSources: 'Instagram Reels va Telegram kanallar orqali sifatli trafik',
      agreedToTerms: true,
    });

    assert(
      !badTermsApp.valid &&
        badTermsApp.errorCode === 'TERMS' &&
        !badPhoneApp.valid &&
        badPhoneApp.errorCode === 'PHONE' &&
        validAppCheck.valid &&
        validAppCheck.sanitized.username === 'sardor_cpa' &&
        validAppCheck.sanitized.email === 'sardor@example.uz' &&
        validAppCheck.sanitized.phone === '+998904567890' &&
        validAppCheck.sanitized.telegram === '@sardor_tg' &&
        suggestReferralCodeFromApplicant('sardor_cpa', 'Sardorbek') === 'SARDORCPA' &&
        sanitizeReferralCode('ref@code!01') === 'REFCODE01',
      'Test 42: validateAffiliateApplicationInput enforces terms/phone/fields and normalizes CPA applicant payloads'
    );

    const appTs = Date.now();
    const [pendingAppApprove] = await db
      .insert(affiliateApplications)
      .values({
        uuid: `test-app-appr-${appTs}`,
        fullName: 'Test Nomzod Tasdiq',
        phone: '+998901122334',
        username: `appuser_${appTs}`,
        email: `appuser_${appTs}@example.uz`,
        telegram: '@test_nomzod',
        trafficSources: 'TikTok va Telegram kanallar orqali 2 yillik CPA tajriba',
        agreedToTerms: true,
        agreedAt: new Date(),
        status: 'PENDING',
      })
      .returning();

    const [pendingAppReject] = await db
      .insert(affiliateApplications)
      .values({
        uuid: `test-app-rej-${appTs}`,
        fullName: 'Test Nomzod Rad',
        phone: '+998909988776',
        username: `rejuser_${appTs}`,
        email: `rejuser_${appTs}@example.uz`,
        telegram: '',
        trafficSources: 'Sinov trafik kanali haqida maʼlumot',
        agreedToTerms: true,
        agreedAt: new Date(),
        status: 'PENDING',
      })
      .returning();

    const tempTestPass = 'PartnerTemp#2026';
    const tempPassHash = await hashPassword(tempTestPass);
    const refCodeTest = sanitizeReferralCode(`APP${appTs.toString().slice(-6)}`);

    const [createdFromApp] = await db
      .insert(affiliates)
      .values({
        uuid: `aff-app-${appTs}`,
        fullName: pendingAppApprove.fullName,
        username: pendingAppApprove.username,
        email: pendingAppApprove.email,
        phone: pendingAppApprove.phone,
        passwordHash: tempPassHash,
        referralCode: refCodeTest,
        status: 'ACTIVE',
      })
      .returning();

    const [approvedAppRow] = await db
      .update(affiliateApplications)
      .set({
        status: 'APPROVED',
        affiliateId: createdFromApp.id,
        reviewedBy: 'Test Admin',
        reviewedAt: new Date(),
      })
      .where(eq(affiliateApplications.id, pendingAppApprove.id))
      .returning();

    const [rejectedAppRow] = await db
      .update(affiliateApplications)
      .set({
        status: 'REJECTED',
        rejectionReason: 'Trafik manbasi tasdiqlanmadi',
        reviewedBy: 'Test Admin',
        reviewedAt: new Date(),
      })
      .where(eq(affiliateApplications.id, pendingAppReject.id))
      .returning();

    const passwordValidForNewPartner = await verifyPassword(tempTestPass, createdFromApp.passwordHash);
    const newPartnerSessionToken = await createPartnerSession(createdFromApp.id);

    await invalidateAllPartnerSessions(createdFromApp.id);
    await db.delete(affiliateApplications).where(eq(affiliateApplications.id, pendingAppApprove.id));
    await db.delete(affiliateApplications).where(eq(affiliateApplications.id, pendingAppReject.id));
    await db.delete(affiliates).where(eq(affiliates.id, createdFromApp.id));

    assert(
      pendingAppApprove.status === 'PENDING' &&
        approvedAppRow.status === 'APPROVED' &&
        approvedAppRow.affiliateId === createdFromApp.id &&
        createdFromApp.status === 'ACTIVE' &&
        passwordValidForNewPartner &&
        newPartnerSessionToken.length > 20 &&
        rejectedAppRow.status === 'REJECTED' &&
        rejectedAppRow.affiliateId === null &&
        rejectedAppRow.rejectionReason === 'Trafik manbasi tasdiqlanmadi',
      'Test 43: Affiliate application PENDING -> APPROVED creates active login-ready partner & REJECTED denies without account'
    );

    // 27. Uzbek phone formatting UX & Region quick-select parity
    assert(
      formatUzbekPhoneInput('901234567') === '+998 90 123 45 67' &&
        formatUzbekPhoneInput('998901234567') === '+998 90 123 45 67' &&
        formatUzbekPhoneInput('8901234567') === '+998 90 123 45 67' &&
        formatUzbekPhoneInput('+99 90 123 45 67') === '+998 90 123 45 67' &&
        formatUzbekPhoneInput('+998 99 812 34 56') === '+998 99 812 34 56' &&
        formatUzbekPhoneInput('+99') === '+998 ' &&
        isValidUzbekPhone('+998 90 123 45 67'),
      'Test 44: formatUzbekPhoneInput handles 9-digit, 998, 8-prefix, broken +998 prefix recovery, and +998 99 numbers'
    );

    const quickValues = new Set(UZBEKISTAN_REGION_QUICK_OPTIONS.map(o => o.value));
    assert(
      UZBEKISTAN_REGION_QUICK_OPTIONS.length === UZBEKISTAN_REGIONS.length &&
        UZBEKISTAN_REGIONS.every(r => quickValues.has(r)),
      'Test 45: UZBEKISTAN_REGION_QUICK_OPTIONS covers every region in UZBEKISTAN_REGIONS cleanly'
    );

    // 28. Telegram Lead notification formatting with stream (oqim) & UTM parameters
    const tgAffMsg = formatNewLeadTelegramMessage({
      leadUuid: 'lead-tg-test-1',
      customerName: 'Azizbek <Test>',
      phoneNumber: '+998901234567',
      productTitle: 'Smart Soat Pro',
      discountPrice: 295000,
      quantity: 2,
      totalAmount: 590000,
      region: 'Samarqand viloyati',
      currency: "so'm",
      subdomain: 'smart-soat',
      sourceType: 'affiliate',
      affiliateCode: 'PARTNER77',
      streamCode: 'STR99',
      streamName: 'TikTok Oqimi',
      subId1: 'tt_video1',
      subId2: 'uz_25',
      utmSource: 'tiktok',
      utmMedium: 'cpc',
      utmCampaign: 'spring_sale',
      fbclid: 'fb_click_1',
    });

    const tgOwnerMsg = formatNewLeadTelegramMessage({
      leadUuid: 'lead-tg-test-2',
      customerName: 'Dilnoza',
      phoneNumber: '+998911234567',
      productTitle: 'AirSound Pro',
      discountPrice: 225000,
      currency: "so'm",
      subdomain: 'airsound',
      sourceType: 'direct',
      streamCode: 'OWN12',
      streamName: 'Telegram Kanal',
      utmSource: 'telegram',
      utmCampaign: 'own_promo',
    });

    assert(
      tgAffMsg.includes('Hamkorlik (CPA)') &&
        tgAffMsg.includes('PARTNER77') &&
        tgAffMsg.includes('TikTok Oqimi (STR99)') &&
        tgAffMsg.includes('tt_video1 / uz_25') &&
        tgAffMsg.includes('tiktok / cpc / spring_sale') &&
        tgAffMsg.includes('Azizbek &lt;Test&gt;') &&
        tgOwnerMsg.includes('Sayt egasi oqimi') &&
        tgOwnerMsg.includes('Telegram Kanal (OWN12)') &&
        tgOwnerMsg.includes('telegram / own_promo'),
      'Test 46: formatNewLeadTelegramMessage renders CPA/Owner stream attribution, UTM tags, and escapes HTML'
    );

    // 29. Meta CAPI Lead payload builder with fbp, fbc, event_source_url, stream, and UTM
    const capiPayload = buildConversionsApiPayload({
      eventName: 'Lead',
      eventId: 'lead_evt_test_1',
      eventSourceUrl: 'https://smart-soat.onlinemarket.uz/?stream=STR99&utm_source=facebook&utm_campaign=uz_cpa',
      userData: {
        clientIpAddress: '198.51.100.1',
        clientUserAgent: 'Mozilla/5.0',
        phone: '+998901234567',
        fbp: 'fb.1.1700000000000.123456789',
        fbc: 'fb.1.1700000000000.IwAR0abc',
      },
      customData: {
        currency: 'UZS',
        value: 590000,
        contentName: 'Smart Soat Pro',
        contentId: '1',
        numItems: 2,
        utmSource: 'facebook',
        utmMedium: 'cpc',
        utmCampaign: 'uz_cpa',
        streamCode: 'STR99',
        sourceType: 'affiliate',
      },
    });
    const capiEvent = capiPayload.data[0] as any;
    assert(
      capiEvent.event_name === 'Lead' &&
        capiEvent.event_id === 'lead_evt_test_1' &&
        capiEvent.event_source_url.includes('stream=STR99') &&
        capiEvent.user_data.fbp === 'fb.1.1700000000000.123456789' &&
        capiEvent.user_data.fbc === 'fb.1.1700000000000.IwAR0abc' &&
        Array.isArray(capiEvent.user_data.ph) &&
        capiEvent.user_data.ph[0].length === 64 &&
        capiEvent.custom_data.content_ids?.[0] === '1' &&
        capiEvent.custom_data.num_items === 2 &&
        capiEvent.custom_data.utm_source === 'facebook' &&
        capiEvent.custom_data.utm_campaign === 'uz_cpa' &&
        capiEvent.custom_data.stream_code === 'STR99' &&
        capiEvent.custom_data.source_type === 'affiliate',
      'Test 47: buildConversionsApiPayload forwards fbp, fbc, hashed phone, event_source_url, stream, and UTM data'
    );

    // 30. Customer OrderModalSuccess visibility rules (no order details, affiliate hides confirm button, owner_streams preserves CTA)
    const directModalState = resolveSuccessModalActions('direct', null);
    const ownerStreamModalState = resolveSuccessModalActions('direct', {
      socialNetworkName: 'Telegram',
      socialUrl: 'https://t.me/onlinemarketuz',
      ctaButtonText: 'Kanalga o‘tish',
    });
    const affiliateModalState = resolveSuccessModalActions('affiliate', {
      socialNetworkName: 'Telegram',
      socialUrl: 'https://t.me/should_never_show',
      ctaButtonText: 'Hidden',
    });

    assert(
      directModalState.showOrderDetails === false &&
        directModalState.showOwnerStreamCta === false &&
        directModalState.showConfirmButton === true &&
        ownerStreamModalState.showOrderDetails === false &&
        ownerStreamModalState.showOwnerStreamCta === true &&
        ownerStreamModalState.safeSocialUrl === 'https://t.me/onlinemarketuz' &&
        ownerStreamModalState.showConfirmButton === false &&
        affiliateModalState.showOrderDetails === false &&
        affiliateModalState.showOwnerStreamCta === false &&
        affiliateModalState.safeSocialUrl === null &&
        affiliateModalState.showConfirmButton === false,
      'Test 48: OrderModalSuccess hides order details for all leads, hides confirm button on CPA affiliate leads, and preserves owner_streams CTA'
    );

    // 31. Product gallery auto-rotation slide builder & cyclic index progression
    const slidesImgOnly = buildGallerySlides(['img1.jpg', '', 'img2.jpg'], false);
    const slidesWithVideo = buildGallerySlides(['img1.jpg', 'img2.jpg'], true);
    assert(
      slidesImgOnly.length === 2 &&
        slidesImgOnly.every(s => s.type === 'image') &&
        getNextGallerySlideIndex(0, slidesImgOnly.length) === 1 &&
        getNextGallerySlideIndex(1, slidesImgOnly.length) === 0 &&
        slidesWithVideo.length === 3 &&
        slidesWithVideo[2].type === 'video' &&
        getNextGallerySlideIndex(1, slidesWithVideo.length) === 2 &&
        getNextGallerySlideIndex(2, slidesWithVideo.length) === 0 &&
        getNextGallerySlideIndex(0, 1) === 0,
      'Test 49: buildGallerySlides & getNextGallerySlideIndex loop cleanly across images and optional video'
    );

    assert(
      shouldUseGallerySlideTimer({
        totalSlides: 3,
        activeMedia: 'image',
        isPaused: false,
        isVideoAutoplayBlocked: false,
      }) === true &&
        shouldUseGallerySlideTimer({
          totalSlides: 3,
          activeMedia: 'image',
          isPaused: true,
          isVideoAutoplayBlocked: false,
        }) === false &&
        shouldUseGallerySlideTimer({
          totalSlides: 3,
          activeMedia: 'video',
          isPaused: false,
          isVideoAutoplayBlocked: false,
        }) === false &&
        shouldUseGallerySlideTimer({
          totalSlides: 3,
          activeMedia: 'video',
          isPaused: false,
          isVideoAutoplayBlocked: true,
        }) === true &&
        shouldUseGallerySlideTimer({
          totalSlides: 1,
          activeMedia: 'image',
          isPaused: false,
          isVideoAutoplayBlocked: false,
        }) === false,
      'Test 50: shouldUseGallerySlideTimer disables short timer during video playback and enables fallback timer only when autoplay is blocked'
    );

    const parsedWatch = parseProductVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    const parsedShortLink = parseProductVideoUrl('https://youtu.be/AbCdEfGhI12?si=test');
    const parsedShorts = parseProductVideoUrl('https://www.youtube.com/shorts/XyZ12345678?feature=share');
    const testOrigin = 'https://onlinemarketshop.uz';
    const watchEmbedUrl = parsedWatch?.type === 'youtube' ? buildYoutubeEmbedUrl(parsedWatch.videoId, testOrigin) : '';
    const shortsEmbedUrl = parsedShorts?.type === 'youtube' ? buildYoutubeEmbedUrl(parsedShorts.videoId, testOrigin) : '';
    assert(
      parsedWatch?.type === 'youtube' &&
        parsedWatch.videoId === 'dQw4w9WgXcQ' &&
        parsedWatch.isShorts === false &&
        parsedShortLink?.type === 'youtube' &&
        parsedShortLink.videoId === 'AbCdEfGhI12' &&
        parsedShorts?.type === 'youtube' &&
        parsedShorts.videoId === 'XyZ12345678' &&
        parsedShorts.isShorts === true &&
        watchEmbedUrl ===
          `https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&mute=1&playsinline=1&enablejsapi=1&rel=0&origin=${testOrigin}` &&
        shortsEmbedUrl ===
          `https://www.youtube.com/embed/XyZ12345678?autoplay=1&mute=1&playsinline=1&enablejsapi=1&rel=0&origin=${testOrigin}`,
      'Test 51: parseProductVideoUrl & buildYoutubeEmbedUrl parse watch/youtu.be/shorts and append required autoplay/mute/playsinline/enablejsapi/rel/origin params'
    );

    const previewDefaultBadges = resolveProductTrustBadges(
      JSON.stringify([
        "O'zbekiston bo'ylab tezkor yetkazib berish.",
        "100% Sifat va original mahsulot kafolati.",
        "Mahsulot yetib borgach to'lov qilish.",
      ]),
      ['Default 1', 'Default 2', 'Default 3']
    );
    const previewCustomBadges = resolveProductTrustBadges(
      JSON.stringify(['2 yil rasmiy kafolat', 'Bepul konsultatsiya']),
      ['Default 1', 'Default 2', 'Default 3']
    );
    const livePreview = buildPreviewProductFromEditorState({
      title: 'Yangi Smart Soat Pro',
      slug: 'smart-soat-pro',
      description: 'Suvga chidamli\nAMOLED ekran',
      mainImage: '/uploads/main.jpg',
      additionalImages: '/uploads/a.jpg\n/uploads/b.jpg\n/uploads/c.jpg\n/uploads/d.jpg',
      videoUrl: 'https://www.youtube.com/shorts/XyZ12345678',
      originalPrice: '600000',
      discountPrice: '300000',
      currency: "so'm",
      countdownExpiry: '2027-01-01T12:00',
      timerEnabled: true,
      evergreenTimerEnabled: true,
      expiredMessage: 'Tugadi',
      promoBadge: '50% AKSIYA',
      orderButtonText: 'BUYURTMA',
      subButtonText: 'Yetkazib bergach to‘lov',
      nameFieldRequired: true,
      phoneFieldRequired: true,
      consentCheckbox: true,
      allowQuantitySelection: true,
      maxQuantity: '5',
      defaultQuantity: '2',
      allowSizeSelection: true,
      sizes: ['M', 'L'],
      sizeInput: 'XL',
      sizeRequired: true,
      trustBadges: '2 yil kafolat\nOriginal mahsulot',
      footerText: 'Custom Footer 2026',
      isPublished: true,
    });
    assert(
      previewDefaultBadges.length === 3 &&
        previewDefaultBadges[0] === 'Default 1' &&
        previewCustomBadges.length === 2 &&
        previewCustomBadges[0] === '2 yil rasmiy kafolat' &&
        livePreview.title === 'Yangi Smart Soat Pro' &&
        livePreview.slug === 'smart-soat-pro' &&
        livePreview.discountPercent === 50 &&
        JSON.parse(livePreview.additionalImages).length === 4 &&
        livePreview.videoUrl === 'https://www.youtube.com/shorts/XyZ12345678' &&
        JSON.parse(String(livePreview.sizes)).join(',') === 'M,L,XL' &&
        livePreview.defaultQuantity === 2 &&
        livePreview.evergreenTimerEnabled === true &&
        JSON.parse(livePreview.trustBadges).length === 2 &&
        livePreview.footerText === 'Custom Footer 2026',
      'Test 52: buildPreviewProductFromEditorState & resolveProductTrustBadges map all live unsaved form fields for 9:16 preview'
    );

    const previewOwnerUrl = buildOwnerStreamUrl({
      origin: 'https://onlinemarketshop.uz',
      productSlug: 'smart-soat',
      streamCode: 'tg-main',
      utmSource: 'telegram',
      utmMedium: 'channel',
      utmCampaign: 'spring_sale',
    });
    const urlEmptyEval = evaluateOwnerStreamUrlStatus('');
    const urlInvalidEval = evaluateOwnerStreamUrlStatus('javascript:alert(1)');
    const urlIncompleteEval = evaluateOwnerStreamUrlStatus('https://t.me/');
    const urlValidEval = evaluateOwnerStreamUrlStatus('https://t.me/onlinemarketshop_uz');
    assert(
      previewOwnerUrl ===
        'https://onlinemarketshop.uz/smart-soat?stream=tg-main&utm_source=telegram&utm_medium=channel&utm_campaign=spring_sale' &&
        urlEmptyEval.status === 'empty' &&
        urlEmptyEval.safeUrl === null &&
        urlInvalidEval.status === 'invalid' &&
        urlInvalidEval.safeUrl === null &&
        urlIncompleteEval.status === 'incomplete' &&
        urlIncompleteEval.safeUrl === 'https://t.me/' &&
        urlValidEval.status === 'valid' &&
        urlValidEval.safeUrl === 'https://t.me/onlinemarketshop_uz',
      'Test 53: buildOwnerStreamUrl & evaluateOwnerStreamUrlStatus build live UTM links and evaluate empty/invalid/incomplete/valid URLs'
    );

    // 32. Simplified 6-Field Self-Application Validation & Full Admin Vendor Validation
    const badStirVendor = validateVendorFormInput(
      {
        storeName: 'Tech Zone',
        ownerFullName: 'Rustam Alimov',
        phone: '+998 90 444 55 66',
        taxId: '12345',
        agreedToTerms: true,
      },
      { isSelfApplication: false }
    );
    const badPinflVendor = validateVendorFormInput(
      {
        storeName: 'Tech Zone',
        ownerFullName: 'Rustam Alimov',
        phone: '+998 90 444 55 66',
        pinfl: '123456',
        agreedToTerms: true,
      },
      { isSelfApplication: false }
    );
    const badDocUrlVendor = validateVendorFormInput(
      {
        storeName: 'Tech Zone',
        ownerFullName: 'Rustam Alimov',
        phone: '+998 90 444 55 66',
        documentUrl: 'javascript:alert(1)',
        agreedToTerms: true,
      },
      { isSelfApplication: false }
    );
    const missingTelegramSelfVendor = validateVendorFormInput(
      {
        ownerFullName: 'Dilshodbek Karimov',
        phone: '+998 91 555 66 77',
        telegram: '',
        productNotes: 'Smart soat Ultra 9',
        agreedToTerms: true,
      },
      { isSelfApplication: true }
    );
    const missingProductsSelfVendor = validateVendorFormInput(
      {
        ownerFullName: 'Dilshodbek Karimov',
        phone: '+998 91 555 66 77',
        telegram: '@dilshod_shop',
        productNotes: '',
        agreedToTerms: true,
      },
      { isSelfApplication: true }
    );
    const validSelfVendor = validateVendorFormInput(
      {
        ownerFullName: 'Dilshodbek Karimov',
        phone: '+998 91 555 66 77',
        telegram: 'dilshod_shop',
        productNotes: 'Smart soat Ultra 9, https://uzum.uz/smart-soat',
        marketplaceExperience: 'Uzumda 1 yil tajriba',
        startingCapital: '35 000 000',
        status: 'Faol', // Must be forcibly overridden to 'Tekshiruvda'
        adminNote: 'Attempted injected note', // Must be cleared
        agreedToTerms: true,
      },
      { isSelfApplication: true }
    );
    const urlOnlyDerivedName = deriveVendorStoreName('Azizbek', 'https://uzum.uz/product/12345');

    assert(
      !badStirVendor.valid &&
        badStirVendor.errorCode === 'TAX_ID' &&
        !badPinflVendor.valid &&
        badPinflVendor.errorCode === 'PINFL' &&
        !badDocUrlVendor.valid &&
        badDocUrlVendor.errorCode === 'DOCUMENT_URL' &&
        !missingTelegramSelfVendor.valid &&
        missingTelegramSelfVendor.errorCode === 'TELEGRAM' &&
        !missingProductsSelfVendor.valid &&
        missingProductsSelfVendor.errorCode === 'PRODUCT_NOTES' &&
        validSelfVendor.valid &&
        validSelfVendor.data.status === 'Tekshiruvda' &&
        validSelfVendor.data.adminNote === '' &&
        validSelfVendor.data.telegram === '@dilshod_shop' &&
        validSelfVendor.data.storeName.includes('Dilshodbek Karimov') &&
        validSelfVendor.data.storeName.includes('Smart soat Ultra 9') &&
        validSelfVendor.data.productNotes === 'Smart soat Ultra 9, https://uzum.uz/smart-soat' &&
        validSelfVendor.data.marketplaceExperience === 'Uzumda 1 yil tajriba' &&
        validSelfVendor.data.startingCapital === '35 000 000' &&
        urlOnlyDerivedName === 'Azizbek do‘koni' &&
        VENDOR_FULFILLMENT_MODELS.join(',') === 'FBS,FBO,DBS' &&
        normalizeVendorFulfillmentModel('invalid') === 'FBS',
      'Test 54: Simplified 6-field vendor self-application validates required fields, auto-derives storeName, forces Tekshiruvda, and keeps admin tax/doc checks intact'
    );

    // 33. Self-Applied 6-Field Vendor DB Persistence & Admin Full-Detail Completion -> Faol -> To‘xtatilgan
    if (validSelfVendor.valid) {
      const [selfVendorRow] = await db
        .insert(vendors)
        .values({
          uuid: `vendor-test-self-${Date.now()}`,
          ...validSelfVendor.data,
          status: 'Tekshiruvda',
          adminNote: '',
          applicationSource: 'self_apply',
          agreedAt: new Date(),
        })
        .returning();

      const [approvedSelfVendor] = await db
        .update(vendors)
        .set({
          storeName: 'Dilshod Electronics Store',
          businessType: 'MChJ',
          legalEntityName: '"DILSHOD TECH" MChJ',
          taxId: '305998877',
          pinfl: '31205950011221',
          isVatPayer: true,
          region: 'Toshkent shahri',
          status: 'Faol',
          fulfillmentModel: 'FBS',
          commissionAgreement: '40000 CPL tasdiqlandi',
          adminNote: 'Qo‘ng‘iroq orqali barcha rekvizitlar kiritildi',
          updatedAt: new Date(),
        })
        .where(eq(vendors.id, selfVendorRow.id))
        .returning();

      const [suspendedSelfVendor] = await db
        .update(vendors)
        .set({
          status: 'To‘xtatilgan',
          adminNote: 'Vaqtincha to‘xtatildi',
          updatedAt: new Date(),
        })
        .where(eq(vendors.id, selfVendorRow.id))
        .returning();

      await db.delete(vendors).where(eq(vendors.id, selfVendorRow.id));

      assert(
        selfVendorRow.status === 'Tekshiruvda' &&
          selfVendorRow.applicationSource === 'self_apply' &&
          selfVendorRow.productNotes === 'Smart soat Ultra 9, https://uzum.uz/smart-soat' &&
          selfVendorRow.marketplaceExperience === 'Uzumda 1 yil tajriba' &&
          selfVendorRow.startingCapital === '35 000 000' &&
          approvedSelfVendor.storeName === 'Dilshod Electronics Store' &&
          approvedSelfVendor.status === 'Faol' &&
          approvedSelfVendor.taxId === '305998877' &&
          approvedSelfVendor.isVatPayer === true &&
          approvedSelfVendor.fulfillmentModel === 'FBS' &&
          approvedSelfVendor.commissionAgreement === '40000 CPL tasdiqlandi' &&
          suspendedSelfVendor.status === 'To‘xtatilgan' &&
          suspendedSelfVendor.adminNote === 'Vaqtincha to‘xtatildi',
        'Test 55: Simplified self-applied vendor persists with Tekshiruvda/intake fields and accepts full admin details through moderation'
      );
    }

    // 34. Simple single-type Partner Stream creation + stream order quantity/total/CPA attribution
    const stTs = Date.now();
    const simplePassHash = await hashPassword('PartnerSimple#2026');
    const [simplePartner] = await db
      .insert(affiliates)
      .values({
        uuid: `aff-simple-${stTs}`,
        fullName: 'Sodda Oqim Hamkor',
        username: `simple_aff_${stTs}`,
        email: `simple_aff_${stTs}@example.uz`,
        phone: '+998901230099',
        passwordHash: simplePassHash,
        referralCode: `SMP${stTs.toString().slice(-5)}`,
        status: 'ACTIVE',
      })
      .returning();

    const simpleStreamCode = `${(stTs + 77).toString().slice(-6)}`;
    const [simpleStream] = await db
      .insert(affiliateStreams)
      .values({
        uuid: `str-simple-${stTs}`,
        streamCode: simpleStreamCode,
        affiliateId: simplePartner.id,
        productId: smartWatch!.id,
        name: 'Sodda Meta Oqim',
        subId1: null,
        subId2: null,
        utmSource: null,
        utmMedium: null,
        utmCampaign: null,
      })
      .returning();

    const [resolvedStreamLookup] = await db
      .select({ productId: affiliateStreams.productId, affiliateId: affiliateStreams.affiliateId })
      .from(affiliateStreams)
      .where(eq(affiliateStreams.streamCode, simpleStreamCode))
      .limit(1);

    const streamOrderQty = 3;
    const streamOrderTotal = Number(smartWatch!.discountPrice) * streamOrderQty;
    const streamOrderComm = computeInitialAffiliateCommission({
      sourceType: 'affiliate',
      product: smartWatch!,
      affiliate: simplePartner,
      totalAmount: streamOrderTotal,
      customerName: 'Javohir Karimov',
      phoneNumber: '+998901234500',
    });

    const [simpleStreamLead] = await db
      .insert(leads)
      .values({
        leadUuid: `lead-simple-stream-${stTs}`,
        customerName: 'Javohir Karimov',
        phoneNumber: '+998901234500',
        productId: smartWatch!.id,
        productTitleSnapshot: smartWatch!.title,
        productSubdomain: smartWatch!.slug,
        originalPriceSnapshot: smartWatch!.originalPrice,
        discountPriceSnapshot: smartWatch!.discountPrice,
        quantity: streamOrderQty,
        totalAmount: streamOrderTotal,
        region: 'Toshkent shahri',
        status: 'Yangi',
        sourceType: 'affiliate',
        affiliateId: simplePartner.id,
        affiliateCode: simplePartner.referralCode,
        streamId: simpleStream.id,
        streamCode: simpleStream.streamCode,
        commissionStatus: streamOrderComm.commissionStatus,
        commissionAmount: streamOrderComm.commissionAmount,
      })
      .returning();

    await db.delete(leads).where(eq(leads.id, simpleStreamLead.id));
    await db.delete(affiliateStreams).where(eq(affiliateStreams.id, simpleStream.id));
    await db.delete(affiliates).where(eq(affiliates.id, simplePartner.id));

    assert(
      simpleStream.name === 'Sodda Meta Oqim' &&
        simpleStream.subId1 === null &&
        simpleStream.utmSource === null &&
        resolvedStreamLookup?.productId === smartWatch!.id &&
        simpleStreamLead.quantity === 3 &&
        simpleStreamLead.totalAmount === streamOrderTotal &&
        simpleStreamLead.region === 'Toshkent shahri' &&
        simpleStreamLead.sourceType === 'affiliate' &&
        simpleStreamLead.streamId === simpleStream.id &&
        simpleStreamLead.streamCode === simpleStreamCode &&
        simpleStreamLead.affiliateId === simplePartner.id,
      'Test 56: Simple single-type partner stream creates cleanly, resolves product by streamCode, and attributes quantity/total/region/CPA lead'
    );

    // 57. Uzbekistan STIR (9-digit) & JShShIR / PINFL (14-digit) checksum + pattern validation
    const stirPrefix = '30599887';
    const stirCheck = computeUzbekStirCheckDigit(stirPrefix);
    const validStir = `${stirPrefix}${stirCheck}`;
    const validStirInspect = inspectUzbekStir(validStir);
    const badStirInspect = inspectUzbekStir(`${stirPrefix}${(stirCheck! + 1) % 10}`);
    const dummyStirInspect = inspectUzbekStir('111111111');
    const seqStirInspect = inspectUzbekStir('123456789');
    const shortStirInspect = inspectUzbekStir('30599');

    const pinflPrefix = '3120595001122'; // Male 1995-05-12
    const pinflCheck = computeUzbekPinflCheckDigit(pinflPrefix);
    const validPinfl = `${pinflPrefix}${pinflCheck}`;
    const validPinflInspect = inspectUzbekPinfl(validPinfl);
    const test54PinflInspect = inspectUzbekPinfl('31205950011223'); // check digit mismatch (1 vs 3)
    const dummyPinflInspect = inspectUzbekPinfl('00000000000000');
    const badPrefixPinflInspect = inspectUzbekPinfl('91205950011221');
    const badDatePinflInspect = inspectUzbekPinfl('33102950011221');
    const shortPinflInspect = inspectUzbekPinfl('31205950');

    assert(
      stirCheck !== null &&
        validStirInspect.status === 'valid' &&
        validStirInspect.checksumValid === true &&
        badStirInspect.status === 'checksum_mismatch' &&
        badStirInspect.checksumValid === false &&
        dummyStirInspect.status === 'invalid_pattern' &&
        seqStirInspect.status === 'invalid_pattern' &&
        shortStirInspect.status === 'incomplete' &&
        pinflCheck !== null &&
        validPinflInspect.status === 'valid' &&
        validPinflInspect.checksumValid === true &&
        validPinflInspect.birthYear === 1995 &&
        validPinflInspect.gender === 'male' &&
        test54PinflInspect.status === 'checksum_mismatch' &&
        dummyPinflInspect.status === 'invalid_pattern' &&
        badPrefixPinflInspect.status === 'invalid_structure' &&
        badDatePinflInspect.status === 'invalid_structure' &&
        shortPinflInspect.status === 'incomplete',
      'Test 57: STIR (9-digit) and PINFL (14-digit 7-3-1) checksum, date structure, and dummy pattern validators work accurately'
    );

    // 58. Legal entity name, customs/certificate document note & URL inspection + registry lookup links
    const suspiciousDocs = inspectVendorLegalAndDocs({
      businessType: 'Xitoy / Import savdo',
      legalEntityName: 'test company',
      documentNote: '',
      documentUrl: 'javascript:alert(1)',
    });
    const validDocs = inspectVendorLegalAndDocs({
      businessType: 'MChJ',
      legalEntityName: '"BARAKA IMPEX" MChJ',
      documentNote: 'Guvohnoma #UZ-442190, GTD #26001/14022026',
      documentUrl: 'https://drive.google.com/file/d/abc123/view',
    });
    const lookupWithStir = buildVendorLookupUrls({
      taxId: validStir,
      legalEntityName: '"BARAKA IMPEX" MChJ',
      storeName: 'Baraka Store',
    });
    const emptyLookup = buildVendorLookupUrls({});

    assert(
      suspiciousDocs.legalEntity === 'suspicious' &&
        suspiciousDocs.documentNote === 'import_recommended' &&
        suspiciousDocs.documentUrl === 'invalid' &&
        suspiciousDocs.safeDocumentUrl === null &&
        validDocs.legalEntity === 'valid' &&
        validDocs.documentNote === 'valid' &&
        validDocs.documentUrl === 'valid' &&
        validDocs.safeDocumentUrl === 'https://drive.google.com/file/d/abc123/view' &&
        Boolean(lookupWithStir.orginfoUrl?.startsWith('https://orginfo.uz/search/all/?q=')) &&
        Boolean(lookupWithStir.orginfoUrl?.includes(validStir)) &&
        Boolean(lookupWithStir.registrySearchUrl?.startsWith('https://www.google.com/search?q=')) &&
        emptyLookup.orginfoUrl === null &&
        emptyLookup.registrySearchUrl === null,
      'Test 58: Legal entity/customs note/URL verification and sanitized registry lookup URL builder handle valid, suspicious, and empty inputs cleanly'
    );

    // 59. Partner deletion transaction: cleans sessions/streams/payouts, preserves historical leads, and affiliates.delete permission exists
    const delTs = Date.now();
    const [affDelPerm] = await db
      .select()
      .from(permissions)
      .where(eq(permissions.code, 'affiliates.delete'))
      .limit(1);

    const [delPartner] = await db
      .insert(affiliates)
      .values({
        uuid: `aff-del-${delTs}`,
        fullName: 'Ochirish Test Hamkor',
        username: `del_partner_${delTs}`,
        email: `del_${delTs}@example.uz`,
        phone: '+998901112233',
        passwordHash: await hashPassword('DelPass2026!'),
        referralCode: `del${delTs.toString().slice(-6)}`,
        status: 'ACTIVE',
      })
      .returning();

    const [delStream] = await db
      .insert(affiliateStreams)
      .values({
        uuid: `str-del-${delTs}`,
        streamCode: `strdel-${delTs.toString().slice(-6)}`,
        affiliateId: delPartner.id,
        productId: smartWatch!.id,
        name: 'Ochirish Oqimi',
      })
      .returning();

    const [delPayout] = await db
      .insert(affiliatePayouts)
      .values({
        payoutUuid: `pay-del-${delTs}`,
        affiliateId: delPartner.id,
        amount: 50000,
        paymentDetails: '9860 0000 0000 0000',
        status: 'PENDING',
      })
      .returning();

    await createPartnerSession(delPartner.id);

    const [delLead] = await db
      .insert(leads)
      .values({
        leadUuid: `lead-del-${delTs}`,
        customerName: 'Saqlanadigan Buyurtma',
        phoneNumber: '+998909998877',
        productId: smartWatch!.id,
        productTitleSnapshot: smartWatch!.title,
        productSubdomain: smartWatch!.slug,
        originalPriceSnapshot: smartWatch!.originalPrice,
        discountPriceSnapshot: smartWatch!.discountPrice,
        quantity: 1,
        totalAmount: smartWatch!.discountPrice,
        status: 'Yangi',
        sourceType: 'affiliate',
        affiliateId: delPartner.id,
        affiliateCode: delPartner.referralCode,
        streamId: delStream.id,
        streamCode: delStream.streamCode,
        commissionStatus: 'HOLD',
        commissionAmount: 25000,
      })
      .returning();

    await db.transaction(async tx => {
      await tx.delete(affiliateSessions).where(eq(affiliateSessions.affiliateId, delPartner.id));
      await tx
        .update(leads)
        .set({ affiliateId: null, streamId: null, updatedAt: new Date() })
        .where(eq(leads.affiliateId, delPartner.id));
      await tx
        .update(affiliateApplications)
        .set({ affiliateId: null, updatedAt: new Date() })
        .where(eq(affiliateApplications.affiliateId, delPartner.id));
      await tx.delete(affiliateStreams).where(eq(affiliateStreams.affiliateId, delPartner.id));
      await tx.delete(affiliatePayouts).where(eq(affiliatePayouts.affiliateId, delPartner.id));
      await tx.delete(affiliates).where(eq(affiliates.id, delPartner.id));
    });

    const [remainingDelPartner] = await db.select().from(affiliates).where(eq(affiliates.id, delPartner.id));
    const [remainingDelStream] = await db.select().from(affiliateStreams).where(eq(affiliateStreams.id, delStream.id));
    const [remainingDelPayout] = await db.select().from(affiliatePayouts).where(eq(affiliatePayouts.id, delPayout.id));
    const [preservedLead] = await db.select().from(leads).where(eq(leads.id, delLead.id));

    await db.delete(leads).where(eq(leads.id, delLead.id));

    assert(
      Boolean(affDelPerm) &&
        !remainingDelPartner &&
        !remainingDelStream &&
        !remainingDelPayout &&
        Boolean(preservedLead) &&
        preservedLead.affiliateId === null &&
        preservedLead.streamId === null &&
        preservedLead.customerName === 'Saqlanadigan Buyurtma',
      'Test 59: affiliates.delete permission exists and partner deletion removes partner/sessions/streams/payouts while preserving historical leads'
    );

    // 60. Vendor Block/Unblock + "Ma’lumot tekshirildi" verification persistence & self-apply forced false
    const vTs = Date.now();
    const [verifiedVendor] = await db
      .insert(vendors)
      .values({
        uuid: `vnd-ver-${vTs}`,
        storeName: 'Tekshirilgan Do‘kon',
        ownerFullName: 'Kamoliddin Tursunov',
        phone: '+998901239988',
        businessType: 'MChJ',
        legalEntityName: '"KAMOL TRADE" MChJ',
        taxId: validStir,
        pinfl: validPinfl,
        applicationSource: 'self_apply',
        status: 'Tekshiruvda',
        agreedToTerms: true,
        agreedAt: new Date(),
        documentsVerified: false,
        documentsVerifiedAt: null,
        documentsVerifiedBy: '',
      })
      .returning();

    const [blockedVendor] = await db
      .update(vendors)
      .set({
        status: 'To‘xtatilgan',
        documentsVerified: true,
        documentsVerifiedAt: new Date(),
        documentsVerifiedBy: 'Super Admin',
      })
      .where(eq(vendors.id, verifiedVendor.id))
      .returning();

    const [unblockedVendor] = await db
      .update(vendors)
      .set({ status: 'Faol' })
      .where(eq(vendors.id, verifiedVendor.id))
      .returning();

    await db.delete(vendors).where(eq(vendors.id, verifiedVendor.id));

    assert(
      verifiedVendor.documentsVerified === false &&
        verifiedVendor.documentsVerifiedBy === '' &&
        blockedVendor.status === 'To‘xtatilgan' &&
        blockedVendor.documentsVerified === true &&
        blockedVendor.documentsVerifiedBy === 'Super Admin' &&
        blockedVendor.documentsVerifiedAt !== null &&
        unblockedVendor.status === 'Faol' &&
        unblockedVendor.documentsVerified === true,
      'Test 60: Vendor block/unblock transitions and "Ma’lumot tekshirildi" metadata persist cleanly in PostgreSQL'
    );

    // 61. Optional Region on Order Form & Mandatory Name/Phone Validation + DB Persistence without Region
    const optRegionTs = Date.now();
    const emptyRegionNull = normalizeOptionalOrderRegion('');
    const wsRegionNull = normalizeOptionalOrderRegion('   ');
    const nilRegionNull = normalizeOptionalOrderRegion(null);
    const validRegionNorm = normalizeOptionalOrderRegion('  Toshkent shahri  ');

    const [noRegionLead] = await db
      .insert(leads)
      .values({
        leadUuid: `lead-no-region-${optRegionTs}`,
        customerName: 'Murodjon Olimov',
        phoneNumber: '+998901112244',
        productId: smartWatch!.id,
        productTitleSnapshot: smartWatch!.title,
        productSubdomain: smartWatch!.slug,
        originalPriceSnapshot: smartWatch!.originalPrice,
        discountPriceSnapshot: smartWatch!.discountPrice,
        quantity: 1,
        totalAmount: smartWatch!.discountPrice,
        region: emptyRegionNull,
        status: 'Yangi',
      })
      .returning();

    const tgNoRegionMsg = formatNewLeadTelegramMessage({
      leadUuid: noRegionLead.leadUuid,
      customerName: noRegionLead.customerName,
      phoneNumber: noRegionLead.phoneNumber,
      productTitle: noRegionLead.productTitleSnapshot,
      discountPrice: noRegionLead.discountPriceSnapshot,
      region: noRegionLead.region,
      currency: "so'm",
      subdomain: noRegionLead.productSubdomain,
    });

    await db.delete(leads).where(eq(leads.id, noRegionLead.id));

    assert(
      emptyRegionNull === null &&
        wsRegionNull === null &&
        nilRegionNull === null &&
        validRegionNorm === 'Toshkent shahri' &&
        !isValidCustomerName('') &&
        isValidCustomerName('Murodjon') &&
        !isValidUzbekPhone('+998 90') &&
        isValidUzbekPhone('+998 90 111 22 44') &&
        noRegionLead.region === null &&
        !tgNoRegionMsg.includes('Viloyat:'),
      'Test 61: Order region is strictly optional (null/empty persists cleanly) while name and phone remain mandatory'
    );

    // 62. Optional Trust Badges: empty input must NEVER inject defaults & non-empty lines resolve cleanly
    const emptyBadgesStr = resolveProductTrustBadges('', ['Default 1', 'Default 2']);
    const emptyBadgesJson = resolveProductTrustBadges('[]', ['Default 1', 'Default 2']);
    const whitespaceBadges = resolveProductTrustBadges('  \n  \n ', ['Default 1']);
    const nullBadges = resolveProductTrustBadges(null, ['Default 1']);
    const normalizedEmpty = normalizeProductTrustBadges(['', '   ']);
    const emptyPreviewProduct = buildPreviewProductFromEditorState({
      title: 'Kafolatsiz Mahsulot',
      slug: 'kafolatsiz-mahsulot',
      description: 'Tavsif',
      mainImage: '/uploads/test.jpg',
      additionalImages: '',
      videoUrl: '',
      originalPrice: '300000',
      discountPrice: '150000',
      currency: "so'm",
      countdownExpiry: '',
      timerEnabled: false,
      evergreenTimerEnabled: false,
      expiredMessage: '',
      promoBadge: '',
      orderButtonText: 'BUYURTMA',
      subButtonText: '',
      nameFieldRequired: true,
      phoneFieldRequired: true,
      consentCheckbox: true,
      allowQuantitySelection: false,
      maxQuantity: '10',
      defaultQuantity: '1',
      allowSizeSelection: false,
      sizes: [],
      sizeRequired: false,
      trustBadges: '',
      footerText: '',
      isPublished: true,
    });
    const resolvedFromEmptyPreview = resolveProductTrustBadges(emptyPreviewProduct.trustBadges, [
      'Should not appear',
    ]);
    const customBadgesParsed = resolveProductTrustBadges('2 yil rasmiy kafolat\n\nTekshirib olish', [
      'Should not appear',
    ]);

    assert(
      emptyBadgesStr.length === 0 &&
        emptyBadgesJson.length === 0 &&
        whitespaceBadges.length === 0 &&
        nullBadges.length === 0 &&
        normalizedEmpty.length === 0 &&
        emptyPreviewProduct.trustBadges === '[]' &&
        resolvedFromEmptyPreview.length === 0 &&
        customBadgesParsed.length === 2 &&
        customBadgesParsed[0] === '2 yil rasmiy kafolat' &&
        customBadgesParsed[1] === 'Tekshirib olish',
      'Test 62: Optional trustBadges returns empty array when blank (no hidden defaults) and preserves entered lines'
    );

    // 63. Public customer storefront automatic system theme vs special portal isolation
    assert(
      !isSpecialPortalPath('/') &&
        !isSpecialPortalPath('/p/smart-soat', '?stream=abc') &&
        isSpecialPortalPath('/admin') &&
        isSpecialPortalPath('/partner/dashboard') &&
        isSpecialPortalPath('/vendor-apply') &&
        isSpecialPortalPath('/', '?admin=true') &&
        shouldFollowDeviceSystemTheme({ pathname: '/', search: '' }) &&
        shouldFollowDeviceSystemTheme({ pathname: '/p/smart-soat', search: '?stream=st1' }) &&
        !shouldFollowDeviceSystemTheme({ pathname: '/admin', isAuthenticatedAdminView: true }) &&
        !shouldFollowDeviceSystemTheme({ pathname: '/partner' }) &&
        !shouldFollowDeviceSystemTheme({ pathname: '/vendor-apply' }) &&
        !shouldFollowDeviceSystemTheme({ pathname: '/', isPreviewMode: true }) &&
        resolveEffectiveTheme({
          followSystemTheme: true,
          systemTheme: 'light',
          manualThemeMode: 'dark',
        }) === 'light' &&
        resolveEffectiveTheme({
          followSystemTheme: true,
          systemTheme: 'dark',
          manualThemeMode: 'light',
        }) === 'dark' &&
        resolveEffectiveTheme({
          followSystemTheme: false,
          systemTheme: 'dark',
          manualThemeMode: 'light',
        }) === 'light',
      'Test 63: Public storefront uses the public page mode (ignoring stale manual mode) while Admin/Partner/Vendor/Preview retain manual theme control'
    );

    // 64. 3-line Trust Badges placeholders (uz/ru/en) + empty-save stays empty & non-empty shows on customer page
    const expectedUzPlaceholder = [
      "O'zbekiston bo'ylab tezkor yetkazib berish.",
      "100% Sifat va original mahsulot kafolati.",
      "Mahsulot yetib borgach to'lov qilish.",
    ].join('\n');
    const typedCustomFromPlaceholder = expectedUzPlaceholder;
    const savedEmptyJson = JSON.stringify(normalizeProductTrustBadges(''));
    const savedFilledJson = JSON.stringify(normalizeProductTrustBadges(typedCustomFromPlaceholder));
    const resolvedEmpty = resolveProductTrustBadges(savedEmptyJson);
    const resolvedFilled = resolveProductTrustBadges(savedFilledJson);

    assert(
      uz.productEditor.trustBadgesPlaceholder === expectedUzPlaceholder &&
        ru.productEditor.trustBadgesPlaceholder.split('\n').length === 3 &&
        en.productEditor.trustBadgesPlaceholder.split('\n').length === 3 &&
        savedEmptyJson === '[]' &&
        resolvedEmpty.length === 0 &&
        resolvedFilled.length === 3 &&
        resolvedFilled[0] === "O'zbekiston bo'ylab tezkor yetkazib berish." &&
        resolvedFilled[1] === "100% Sifat va original mahsulot kafolati." &&
        resolvedFilled[2] === "Mahsulot yetib borgach to'lov qilish.",
      'Test 64: Trust Badges shows exact 3-line placeholder in uz/ru/en, saves empty as [] (hidden on customer page), and shows entered lines when saved'
    );

    // Test 65: Region field visibility resolution (product override > global setting)
    assert(
      normalizeRegionFieldMode('show') === 'show' &&
        normalizeRegionFieldMode('hide') === 'hide' &&
        normalizeRegionFieldMode('anything') === 'inherit' &&
        normalizeRegionFieldMode(undefined) === 'inherit' &&
        resolveRegionFieldVisibility('inherit', true) === true &&
        resolveRegionFieldVisibility('inherit', false) === false &&
        resolveRegionFieldVisibility(undefined, undefined) === true &&
        resolveRegionFieldVisibility('show', false) === true &&
        resolveRegionFieldVisibility('hide', true) === false,
      'Test 65: Region field mode normalizes safely and product show/hide overrides the global setting'
    );

    // Test 66: Global site setting persists (default true), and existing products default to 'inherit'
    {
      const originalSettings = await getSiteSettings();
      const disabledRes = await updateSiteSettings({ orderFormRegionEnabled: false });
      const enabledRes = await updateSiteSettings({ orderFormRegionEnabled: true });
      await updateSiteSettings({ orderFormRegionEnabled: originalSettings.orderFormRegionEnabled });
      const disabled = 'settings' in disabledRes ? disabledRes.settings : { orderFormRegionEnabled: null };
      const enabled = 'settings' in enabledRes ? enabledRes.settings : { orderFormRegionEnabled: null };
      const anyProduct = (await db.select().from(products).limit(1))[0];
      assert(
        disabled.orderFormRegionEnabled === false &&
          enabled.orderFormRegionEnabled === true &&
          (!anyProduct || ['inherit', 'show', 'hide'].includes(anyProduct.regionFieldMode)),
        'Test 66: site_settings order_form_region_enabled persists and products.region_field_mode has a safe default'
      );
    }

    // Test 67: Storefront routes + origin-based links (no hardcoded domains)
    {
      const home = parseStorefrontPath('/');
      const cat = parseStorefrontPath('/shop/product/smart-soat');
      const promo = parseStorefrontPath('/promo/smart-soat/');
      const legacy = parseStorefrontPath('/p/smart-soat');
      const unknown = parseStorefrontPath('/abc123');
      const reserved = parseStorefrontPath('/admin');
      const kPath = parseStorefrontPath('/k/1692');
      const codePath = parseStorefrontPath('/kjv-aqz');
      const origin = 'https://my-shop.example';
      assert(
        home.view === 'home' && home.slug === null &&
          cat.view === 'catalog' && cat.slug === 'smart-soat' &&
          promo.view === 'promo' && promo.slug === 'smart-soat' &&
          legacy.view === 'promo' && legacy.slug === 'smart-soat' &&
          unknown.view === null && reserved.view === null &&
          kPath.view === 'catalog' && kPath.slug === '1692' &&
          codePath.view === 'promo' && codePath.slug === 'kjv-aqz' &&
          catalogProductUrl('smart-soat', origin) === 'https://my-shop.example/shop/product/smart-soat' &&
          catalogProductUrl('1692', origin) === 'https://my-shop.example/k/1692' &&
          promoUrl('smart-soat', origin) === 'https://my-shop.example/smart-soat' &&
          promoUrl('soat-2024', origin) === 'https://my-shop.example/promo/soat-2024' &&
          promoUrlWithParams('a b', { stream: 'STR1', ref: '' }, origin) === 'https://my-shop.example/promo/a%20b?stream=STR1' &&
          displayPromoLabel('x', origin) === 'my-shop.example/promo/x',
        'Test 67: /, /k/<number>, /<letter-code>, /shop/product/:slug, /promo/:slug and legacy /p/:slug parse correctly; links are built from the current origin'
      );
    }

    // Test 68: Brand settings validate, persist and fall back to defaults
    {
      const original = await getSiteSettings();
      const tooShort = await updateSiteSettings({ brandName: 'A' });
      const badLogo = await updateSiteSettings({ logoUrl: 'javascript:alert(1)' });
      const saved = await updateSiteSettings({
        brandName: '  Mening Do‘konim  ',
        logoUrl: '/uploads/logo.png',
        siteTitle: 'Arzon narxlar',
        siteDescription: 'Tavsif\nikkinchi qator',
      });
      const savedSettings = 'settings' in saved ? saved.settings : null;
      await updateSiteSettings({
        brandName: original.brandName,
        logoUrl: original.logoUrl,
        siteTitle: original.siteTitle,
        siteDescription: original.siteDescription,
      });
      assert(
        'error' in tooShort &&
          'error' in badLogo &&
          sanitizeLogoUrl('') === '' &&
          sanitizeLogoUrl('https://cdn.example/logo.png') === 'https://cdn.example/logo.png' &&
          sanitizeLogoUrl('data:image/png;base64,AAA') === null &&
          savedSettings?.brandName === 'Mening Do‘konim' &&
          savedSettings?.logoUrl === '/uploads/logo.png' &&
          savedSettings?.siteTitle === 'Arzon narxlar' &&
          savedSettings?.siteDescription === 'Tavsif ikkinchi qator' &&
          (await getSiteSettings()).brandName === original.brandName,
        'Test 68: brand name/logo/title settings validate input, persist in site_settings and restore cleanly'
      );
    }

    // Test 69: Catalog/promo flags have safe defaults; catalog search and Telegram link use no hardcoded domain
    {
      const anyProduct = (await db.select().from(products).limit(1))[0];
      const tg = formatTgForBrandTest({
        leadUuid: 'u-1',
        customerName: 'Ali',
        phoneNumber: '+998901234567',
        productTitle: 'Soat',
        discountPrice: 1000,
        currency: "so'm",
        subdomain: 'smart-soat',
        productUrl: 'https://my-shop.example/promo/smart-soat',
      });
      const tgNoUrl = formatTgForBrandTest({
        leadUuid: 'u-2',
        customerName: 'Ali',
        phoneNumber: '+998901234567',
        productTitle: 'Soat',
        discountPrice: 1000,
        currency: "so'm",
        subdomain: 'smart-soat',
      });
      const items = [
        { id: 1, slug: 'a', title: 'Smart soat Ultra', mainImage: null, originalPrice: 2, discountPrice: 1, discountPercent: 50, currency: "so'm" },
        { id: 2, slug: 'b', title: 'Simsiz quloqchin', mainImage: null, originalPrice: 2, discountPrice: 1, discountPercent: 50, currency: "so'm" },
      ];
      assert(
        (!anyProduct ||
          (anyProduct.productType === 'cpa' &&
            anyProduct.catalogTimerEnabled === false &&
            anyProduct.catalogPromoEnabled === false)) &&
          tg.includes('https://my-shop.example/promo/smart-soat') &&
          !tg.includes('market.uz') &&
          !tgNoUrl.includes('market.uz') &&
          searchCatalog(items, 'SOAT').length === 1 &&
          searchCatalog(items, 'smart ultra')[0]?.slug === 'a' &&
          searchCatalog(items, '').length === 0,
        'Test 69: existing products default to CPA type with catalog timer/promo extras off; search and Telegram links are domain-agnostic'
      );
    }

    // Test 70: Catalog vs CPA product split — catalog products never reach partners, CPA never reach the catalog
    {
      const [target] = await db.select().from(products).where(eq(products.isPublished, true)).limit(1);
      const original = { productType: target.productType, cpaEnabled: target.cpaEnabled };
      // Move to catalog exactly like POST /api/products/:id/move-type does
      await db.update(products).set({ productType: 'catalog', cpaEnabled: false }).where(eq(products.id, target.id));
      const catalogRows = await db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.isPublished, true), eq(products.productType, 'catalog')));
      const partnerOfferRows = await db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.isPublished, true), eq(products.cpaEnabled, true), eq(products.productType, 'cpa')));
      await db.update(products).set(original).where(eq(products.id, target.id));
      const catalogAfterRevert = await db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.isPublished, true), eq(products.productType, 'catalog')));
      assert(
        catalogRows.some(r => r.id === target.id) &&
          !partnerOfferRows.some(r => r.id === target.id) &&
          !catalogAfterRevert.some(r => r.id === target.id) &&
          normalizeProductType(undefined) === 'cpa' &&
          normalizeProductType('catalog') === 'catalog' &&
          normalizeProductType('other') === 'cpa' &&
          storefrontViewForType('catalog') === 'catalog' &&
          storefrontViewForType(null) === 'promo' &&
          isCatalogProduct({ productType: 'catalog' }) &&
          !isCatalogProduct({}) &&
          parseStreamPath('/oqim/STR99') === 'STR99' &&
          parseStreamPath('/oqim/STR99/') === 'STR99' &&
          parseStreamPath('/oqim/a') === null &&
          parseStreamPath('/promo/x') === null &&
          streamPath('ABC_1') === '/oqim/ABC_1',
        'Test 70: catalog products appear only in the catalog (never as partner offers); CPA products never in the catalog; /oqim/:code parses'
      );
    }

    // 71. Qaraqalpaqsha landing language (site-owner streams only)
    {
      const kaaCode = `own-kaa-${Date.now().toString(36).slice(-5)}`;
      const [kaaStream] = await db
        .insert(ownerStreams)
        .values({
          uuid: `own-${crypto.randomUUID()}`,
          streamCode: kaaCode,
          productId: smartWatch!.id,
          createdByAdminId: adminRows[0]?.id ?? null,
          name: 'Nókis Telegram',
          socialNetworkName: 'Telegram',
          socialUrl: 'https://t.me/nukus_channel',
          ctaButtonText: 'Kanalǵa ótiw',
          landingLanguage: normalizeLandingLanguage('kaa'),
        })
        .returning();
      const [defaultStream] = await db
        .insert(ownerStreams)
        .values({
          uuid: `own-${crypto.randomUUID()}`,
          streamCode: `${kaaCode}-uz`,
          productId: smartWatch!.id,
          createdByAdminId: adminRows[0]?.id ?? null,
          name: 'Toshkent Telegram',
          socialNetworkName: 'Telegram',
          socialUrl: 'https://t.me/tashkent_channel',
          ctaButtonText: 'Kanalga o‘tish',
        })
        .returning();
      await db.delete(ownerStreams).where(eq(ownerStreams.id, kaaStream.id));
      await db.delete(ownerStreams).where(eq(ownerStreams.id, defaultStream.id));

      const allKaaKeysTranslated =
        kaaLanding.public.nameLabel === 'Atıńız' &&
        kaaLanding.public.phoneLabel === 'Telefon nomerińiz' &&
        kaaLanding.public.defaultOrderButton.includes('BUYIRTPA BERIW') &&
        kaaLanding.public.regionPlaceholder === 'Qala yamasa rayondı tańlań' &&
        kaaLanding.ownerStreams === uz.ownerStreams;
      const noCyrillic = !/[Ѐ-ӿ]/.test(
        JSON.stringify([kaaLanding.public, kaaLanding.timer, kaaLanding.successModal, kaaLanding.video])
      );
      assert(
        kaaStream.landingLanguage === 'kaa' &&
          defaultStream.landingLanguage === 'uz' &&
          normalizeLandingLanguage(undefined) === 'uz' &&
          normalizeLandingLanguage('ru') === 'uz' &&
          KARAKALPAKSTAN_DISTRICTS.length === 17 &&
          new Set(KARAKALPAKSTAN_DISTRICTS).size === 17 &&
          KARAKALPAKSTAN_DISTRICTS[0] === 'Nókis qalası' &&
          KARAKALPAKSTAN_DISTRICTS.includes('Ellikqala rayonı') &&
          formatKarakalpakstanRegion('Nókis qalası') === 'Qoraqalpog‘iston — Nókis qalası' &&
          normalizeOptionalOrderRegion(formatKarakalpakstanRegion('Shımbay rayonı')) === 'Qoraqalpog‘iston — Shımbay rayonı' &&
          allKaaKeysTranslated &&
          noCyrillic &&
          translateStandardLineToKaa("Mahsulot yetib borgach to'lov qilish.") === 'Ónim jetip barǵannan keyin tólew.' &&
          translateStandardLineToKaa('Maxsus matn') === 'Maxsus matn' &&
          translateServerErrorToKaa('Mahsulot topilmadi.') === 'Ónim tabılmadı.',
        'Test 71: owner streams store landing_language (default uz); Qaraqalpaqsha texts, 17 districts and "Qoraqalpog‘iston — ..." region format'
      );
    }

    // 72. Automatic Uzbek → Karakalpak product text translation for 'kaa' owner-stream landings
    {
      const uzDesc =
        'Farzandingiz qayerda ekanini bilish va u bilan bog‘lanish uchun qulay 4G GPS aqlli soat.\n\nAsosiy afzalliklari:\n• Ikki tomonlama qo‘ng‘iroq va ovozli xabarlar\n\nYetkazib berish O‘zbekiston bo‘ylab. To‘lov mahsulotni qo‘lingizga olgach.';
      const kaaDesc = translateUzToKaa(uzDesc);
      const key = kaaSourceKey('Bolalar uchun soat', uzDesc);
      const stored = resolveKaaProductTexts(
        { kaaTitle: 'Balalar ushın saat (redakciya)', kaaDescription: 'Qolda dúzetilgen', kaaSourceKey: key },
        { title: 'Bolalar uchun soat', description: uzDesc }
      );
      const stale = resolveKaaProductTexts(
        { kaaTitle: 'Eski', kaaDescription: 'Eski', kaaSourceKey: key },
        { title: 'Bolalar uchun yangi soat', description: uzDesc }
      );
      assert(
        kaaDesc.includes('Tiykarǵı abzallıqları:') &&
          kaaDesc.includes('Perzentińiz qay jerde ekenin biliw') &&
          kaaDesc.includes('Eki tárepleme qońıraw hám dawıslı xabarlar') &&
          kaaDesc.includes('Jetkerip beriw Ózbekstan boyınsha. Tólem ónimdi qolıńızǵa alǵannan keyin.') &&
          kaaDesc.includes('4G GPS') &&
          kaaDesc.split('\n').length === uzDesc.split('\n').length &&
          !/(uchun|bilan|mahsulot|yetkazib|afzallik)/i.test(kaaDesc) &&
          translateUzToKaa('Bolalar uchun GPS Smart Watch 4G') === 'Balalar ushın GPS Smart Watch 4G' &&
          translateUzToKaa('AirSound Pro Max') === 'AirSound Pro Max' &&
          stored.title === 'Balalar ushın saat (redakciya)' &&
          stored.description === 'Qolda dúzetilgen' &&
          stale.title === 'Balalar ushın jańa saat' &&
          kaaLanding.public.quantityPrompt === 'Neshewin almaqshısız, belgileń:' &&
          uz.public.quantityPrompt === 'Nechtasini olmoqchisiz, belgilang:',
        'Test 72: product title/description auto-translated to Karakalpak; admin edits kept until the Uzbek text changes; quantity prompt texts'
      );
    }

    // 73. Owner-stream auto redirect to the social link after an order
    {
      const [plain] = await db
        .insert(ownerStreams)
        .values({
          uuid: `own-${crypto.randomUUID()}`,
          streamCode: `own-ar-${Date.now().toString(36).slice(-5)}`,
          productId: smartWatch!.id,
          createdByAdminId: adminRows[0]?.id ?? null,
          name: 'Redirect test',
          socialNetworkName: 'Telegram',
          socialUrl: 'https://t.me/redirect_test',
          ctaButtonText: 'Telegram kanalga o‘tish',
        })
        .returning();
      await db.delete(ownerStreams).where(eq(ownerStreams.id, plain.id));
      assert(
        plain.autoRedirectEnabled === false &&
          plain.autoRedirectSeconds === 7 &&
          resolveAutoRedirectSeconds(plain) === null &&
          resolveAutoRedirectSeconds({ autoRedirectEnabled: true, autoRedirectSeconds: 10 }) === 10 &&
          resolveAutoRedirectSeconds({ autoRedirectEnabled: true, autoRedirectSeconds: 1 }) === 3 &&
          resolveAutoRedirectSeconds({ autoRedirectEnabled: true, autoRedirectSeconds: 99 }) === 30 &&
          resolveAutoRedirectSeconds(null) === null &&
          normalizeAutoRedirectSeconds('abc') === 7 &&
          normalizeAutoRedirectSeconds('12') === 12 &&
          uz.successModal.autoRedirectCountdown.replace('{N}', '7').replace('{network}', 'Telegram') ===
            '7s dan so‘ng Telegramga yo‘naltirilasiz...' &&
          kaaLanding.successModal.autoRedirectCountdown.replace('{N}', '7').replace('{network}', 'Telegram') ===
            '7s dan keyin Telegramǵa baǵdarlanasız...' &&
          !resolveSuccessModalActions('affiliate', { socialNetworkName: 'Telegram', socialUrl: 'https://t.me/x', ctaButtonText: 'x' }).showOwnerStreamCta,
        'Test 73: owner-stream auto redirect is off by default (7s), seconds clamp to 3-30, uz/kaa countdown texts; never for CPA partner leads'
      );
    }

    // 74. Phone anti-spam rules for every order: operator code + repeated/sequential digits
    {
      const okCodes = ['90', '91', '92', '93', '94', '95', '97', '98', '99', '33', '50', '77', '80', '87', '88', '20', '70'];
      assert(
        okCodes.every(c => hasValidUzbekOperatorCode(`+998 ${c} 214 53 86`)) &&
          !hasValidUzbekOperatorCode('+998 21 214 53 86') &&
          !hasValidUzbekOperatorCode('+998 11 214 53 86') &&
          !hasValidUzbekOperatorCode('+998 96 214 53 86') &&
          hasValidUzbekOperatorCode('901234567') === true &&
          checkCustomerPhone('+998 90 214 53 86') === null &&
          checkCustomerPhone('+998 90 123 45 67') === 'pattern' &&
          checkCustomerPhone('+998 21 214 53 86') === 'operator' &&
          checkCustomerPhone('+998 90 111 11 11') === 'pattern' &&
          checkCustomerPhone('+998 99 000 00 00') === 'pattern' &&
          checkCustomerPhone('+998 90 999 99 99') === 'pattern' &&
          checkCustomerPhone('+998 90 123 45 6') === 'format' &&
          isSequentialOrRepeatedPhone('+998 93 765 43 21') &&
          isSequentialOrRepeatedPhone('+998 99 999 99 99') &&
          !isSequentialOrRepeatedPhone('+998 90 998 87 76') &&
          hasInvalidOperatorPrefix('+998 21') && !hasInvalidOperatorPrefix('+998 2') && !hasInvalidOperatorPrefix('+998 20 1') &&
          fillOperatorCodes(uz.public.errPhoneOperator).includes('90, 91, 92, 93') &&
          fillOperatorCodes(uz.public.errPhoneOperator).includes('20, 70') &&
          kaaLanding.public.errPhoneOperator !== uz.public.errPhoneOperator &&
          translateServerErrorToKaa(fillOperatorCodes(uz.public.errPhoneOperator)) ===
            fillOperatorCodes(kaaLanding.public.errPhoneOperator) &&
          translateServerErrorToKaa(uz.public.errPhonePattern) === kaaLanding.public.errPhonePattern,
        'Test 74: order phones need a central-list operator code (90-99, 33, 50, 77, 80, 87, 88, 20, 70; 21 rejected) and no repeated/sequential digits; uz + kaa errors'
      );
    }

    // 75. Product OTP settings: DB defaults off/'sms', saved + reloaded, only active with a channel
    {
      const [otpProd] = await db
        .insert(products)
        .values({
          uuid: `prod-otp-${crypto.randomUUID()}`,
          title: 'OTP test',
          slug: `otp-test-${crypto.randomBytes(3).toString('hex')}`,
          description: 'x',
          mainImage: '',
          originalPrice: 200000,
          discountPrice: 100000,
        } as any)
        .returning();
      const defaultsOk = otpProd.requirePhoneOtp === false && otpProd.otpChannel === 'sms';
      await db.update(products).set({ requirePhoneOtp: true, otpChannel: 'hybrid' }).where(eq(products.id, otpProd.id));
      const [reloaded] = await db.select().from(products).where(eq(products.id, otpProd.id)).limit(1);
      await db.delete(products).where(eq(products.id, otpProd.id));
      assert(
        defaultsOk &&
          reloaded.requirePhoneOtp === true &&
          reloaded.otpChannel === 'hybrid' &&
          productRequiresOtp(reloaded) &&
          !productRequiresOtp({ requirePhoneOtp: true, otpChannel: 'none' }) &&
          !productRequiresOtp({ requirePhoneOtp: false, otpChannel: 'sms' }) &&
          !productRequiresOtp({}) &&
          normalizeOtpChannel('TELEGRAM') === 'telegram' &&
          normalizeOtpChannel('fax') === 'sms' &&
          [uz, ru, en].every(d => d.productEditor.otpToggleLabel && d.productEditor.otpChannelLabel) &&
          uz.productEditor.otpToggleLabel === '18+ / Telefon raqamini tasdiqlash (ixtiyoriy)',
        'Test 75: require_phone_otp (default false) + otp_channel (default sms) save and reload; OTP only when enabled with a channel other than none'
      );
    }

    // 76. OTP service: 4-digit code (test mode returns it), cooldown, wrong-code attempts, single-use token
    {
      resetOtpStoreForTests();
      const t0 = 1_900_000_000_000;
      const phone = '+998902145386';
      const first = await requestOtp({ productId: 42, phone, ip: '10.0.0.1', channel: 'sms', now: t0 });
      const cooldown = await requestOtp({ productId: 42, phone, ip: '10.0.0.1', channel: 'sms', now: t0 + 5_000 });
      const testCode = first.ok ? first.testCode || '' : '';
      const wrong = verifyOtp({ productId: 42, phone, code: testCode === '0000' ? '1111' : '0000', now: t0 + 6_000 });
      const otherProduct = verifyOtp({ productId: 43, phone, code: testCode, now: t0 + 6_500 });
      const good = verifyOtp({ productId: 42, phone, code: testCode, now: t0 + 7_000 });
      const reuse = verifyOtp({ productId: 42, phone, code: testCode, now: t0 + 7_500 });
      const token = good.ok ? good.token : '';
      const wrongPhoneToken = consumeOtpToken({ productId: 42, phone: '+998912145386', token, now: t0 + 8_000 });
      // token was consumed by the failed attempt above (single use) → request a fresh one for the happy path
      const second = await requestOtp({ productId: 42, phone, ip: '10.0.0.1', channel: 'hybrid', now: t0 + 70_000 });
      const good2 = verifyOtp({ productId: 42, phone, code: second.ok ? second.testCode || '' : '', now: t0 + 71_000 });
      const token2 = good2.ok ? good2.token : '';
      const consumed = consumeOtpToken({ productId: 42, phone, token: token2, now: t0 + 72_000 });
      const consumedAgain = consumeOtpToken({ productId: 42, phone, token: token2, now: t0 + 73_000 });

      // Too many wrong attempts lock the code
      const third = await requestOtp({ productId: 7, phone, ip: '10.0.0.2', channel: 'telegram', now: t0 });
      const code3 = third.ok ? third.testCode || '' : '';
      const bad = code3 === '9999' ? '8888' : '9999';
      let lastWrong: ReturnType<typeof verifyOtp> = { ok: false, code: 'OTP_INVALID' };
      for (let i = 0; i < OTP_MAX_ATTEMPTS; i++) lastWrong = verifyOtp({ productId: 7, phone, code: bad, now: t0 + 1000 + i });
      const afterLock = verifyOtp({ productId: 7, phone, code: code3, now: t0 + 2000 });
      const expired = await requestOtp({ productId: 8, phone, ip: '10.0.0.3', channel: 'sms', now: t0 });
      const expiredCode = expired.ok ? expired.testCode || '' : '';
      const late = verifyOtp({ productId: 8, phone, code: expiredCode, now: t0 + 6 * 60_000 });
      resetOtpStoreForTests();

      assert(
        first.ok && first.testMode && /^\d{4}$/.test(testCode) && first.resendIn === 60 && first.expiresIn === 300 &&
          !cooldown.ok && cooldown.code === 'OTP_COOLDOWN' &&
          !wrong.ok && wrong.code === 'OTP_INVALID' && wrong.attemptsLeft === OTP_MAX_ATTEMPTS - 1 &&
          !otherProduct.ok &&
          good.ok && !reuse.ok &&
          wrongPhoneToken === false &&
          second.ok && second.channel === 'hybrid' &&
          consumed === true && consumedAgain === false &&
          !lastWrong.ok && lastWrong.code === 'OTP_TOO_MANY_ATTEMPTS' &&
          !afterLock.ok && afterLock.code === 'OTP_TOO_MANY_ATTEMPTS' &&
          !late.ok && late.code === 'OTP_EXPIRED' &&
          kaaLanding.public.otpTitle !== uz.public.otpTitle &&
          kaaLanding.public.otpConfirm !== uz.public.otpConfirm,
        'Test 76: OTP 4-digit code (test mode returns it), 60s resend cooldown, 5 attempts, 5 min expiry, single-use token bound to product + phone; uz/kaa texts'
      );
    }

    // 77. Landing cache: TTL entries, shared in-flight load, invalidation guard, write middleware
    {
      invalidateLandingCache('test start');
      let loads = 0;
      const loader = async () => {
        loads += 1;
        await new Promise(r => setTimeout(r, 20));
        return { status: 200, body: { n: loads } };
      };
      const [a, b] = await Promise.all([getOrLoadLanding('t:a', loader), getOrLoadLanding('t:a', loader)]);
      const c = await getOrLoadLanding('t:a', loader);
      const loadsAfterHits = loads;
      invalidateLandingCache('test');
      const d = await getOrLoadLanding('t:a', loader);
      // A load that started before an invalidation must not repopulate the cache
      const slow = getOrLoadLanding('t:slow', loader);
      invalidateLandingCache('during load');
      await slow;
      const sizeAfterRace = landingCacheStats().size;
      const errLoads = { n: 0 };
      await getOrLoadLanding('t:err', async () => { errLoads.n += 1; return { status: 500, body: {} }; });
      await getOrLoadLanding('t:err', async () => { errLoads.n += 1; return { status: 500, body: {} }; });

      // Middleware clears only after successful writes
      await getOrLoadLanding('t:mw', loader);
      const finishHandlers: Array<() => void> = [];
      const fakeRes = (statusCode: number) => ({ statusCode, on: (_e: 'finish', cb: () => void) => { finishHandlers.push(cb); } });
      invalidateLandingCacheOnWrite({ method: 'GET' }, fakeRes(200), () => {});
      const getRegistered = finishHandlers.length;
      invalidateLandingCacheOnWrite({ method: 'PUT' }, fakeRes(400), () => {});
      finishHandlers.forEach(h => h());
      const sizeAfterFailedWrite = landingCacheStats().size;
      finishHandlers.length = 0;
      invalidateLandingCacheOnWrite({ method: 'PUT' }, fakeRes(200), () => {});
      finishHandlers.forEach(h => h());
      const sizeAfterWrite = landingCacheStats().size;

      assert(
        (a.body as any).n === 1 && (b.body as any).n === 1 && (c.body as any).n === 1 && loadsAfterHits === 1 &&
          (d.body as any).n === 2 &&
          sizeAfterRace === 0 &&
          errLoads.n === 2 &&
          getRegistered === 0 && sizeAfterFailedWrite === 1 && sizeAfterWrite === 0 &&
          PUBLIC_LANDING_CACHE_CONTROL === 'public, max-age=60, stale-while-revalidate=300',
        'Test 77: landing cache shares concurrent loads, serves hits, never caches 5xx, ignores pre-invalidation loads; cleared after successful admin writes only'
      );
    }

    // 78. Public landing loader: projected columns, cache invalidated by product edits, /lp/:slug route
    {
      invalidateLandingCache('test');
      const cols = Object.keys(publicProductColumns);
      const [cpaProd] = await db.select().from(products).where(eq(products.productType, 'cpa')).limit(1);
      let ok = Boolean(cpaProd);
      let freshTitleSeen = false;
      let firstHasInternal = true;
      if (cpaProd) {
        const first = await loadPublicLandingBySlug(cpaProd.slug, 'promo');
        firstHasInternal = 'cpaCommissionValue' in ((first.body as any).product || {});
        const originalTitle = cpaProd.title;
        await db.update(products).set({ title: `${originalTitle} (yangi)` }).where(eq(products.id, cpaProd.id));
        const stale = await loadPublicLandingBySlug(cpaProd.slug, 'promo'); // cached until invalidation
        invalidateLandingCache('product updated');
        const fresh = await loadPublicLandingBySlug(cpaProd.slug, 'promo');
        freshTitleSeen = (fresh.body as any).product?.title === `${originalTitle} (yangi)`;
        ok =
          first.status === 200 &&
          (stale.body as any).product?.title === originalTitle &&
          freshTitleSeen &&
          (fresh.body as any).product?.showRegionField !== undefined;
        await db.update(products).set({ title: originalTitle }).where(eq(products.id, cpaProd.id));
        invalidateLandingCache('restore');
      }
      const missing = await loadPublicLandingBySlug('yoq-bunday-mahsulot-xyz', 'promo');
      const badStream = await loadPublicLandingByStream('!!');
      const lp = parseStorefrontPathForLp('/lp/smart-soat');
      assert(
        ok &&
          !firstHasInternal &&
          !cols.includes('cpaCommissionValue') && !cols.includes('vendorId') && !cols.includes('salesCount') &&
          cols.includes('mainImage') && cols.includes('requirePhoneOtp') && cols.includes('productType') &&
          missing.status === 404 &&
          badStream.status === 400 &&
          lp.view === 'promo' && lp.slug === 'smart-soat',
        'Test 78: landing payload selects public columns only, stays cached until an admin change invalidates it; /lp/:slug opens the promo landing'
      );
    }

    // 79. Bot protection on every order form: fast-submit check, 3 orders / 15 min per phone and per IP,
    //     phone_verified column; Karakalpak versions of the spam errors
    {
      resetOrderLimitsForTests();
      const t0 = 1_900_000_000_000;
      const phone = '+998902145386';
      for (let i = 0; i < ORDER_LIMIT_MAX; i++) recordOrderForLimit(phone, '10.1.1.1', t0 + i * 1000);
      const phoneBlocked = isOrderLimitReached(phone, '10.9.9.9', t0 + 5000);
      const ipBlocked = isOrderLimitReached('+998912145386', '10.1.1.1', t0 + 5000);
      const otherOk = !isOrderLimitReached('+998912145386', '10.2.2.2', t0 + 5000);
      const afterWindow = !isOrderLimitReached(phone, '10.1.1.1', t0 + 15 * 60 * 1000 + 3000);
      resetOrderLimitsForTests();
      const leadCols = (await db.execute(
        sql`select column_default from information_schema.columns where table_name = 'leads' and column_name = 'phone_verified'`
      )) as unknown as { rows: Array<{ column_default: unknown }> };
      assert(
        isTooFastFormSubmit(800) && isTooFastFormSubmit(1999) && !isTooFastFormSubmit(2000) && !isTooFastFormSubmit(9000) &&
          !isTooFastFormSubmit(undefined) && isTooFastFormSubmit('abc') &&
          phoneBlocked && ipBlocked && otherOk && afterWindow &&
          leadCols.rows.length === 1 && String(leadCols.rows[0].column_default) === 'false' &&
          TOO_FAST_ERROR === uz.public.errTooFast && ORDER_LIMIT_ERROR === uz.public.errTooManyOrders &&
          translateServerErrorToKaa(TOO_FAST_ERROR) === kaaLanding.public.errTooFast &&
          translateServerErrorToKaa(ORDER_LIMIT_ERROR) === kaaLanding.public.errTooManyOrders &&
          kaaLanding.public.errTooManyOrders.includes('15 minut') &&
          formatTgForBrandTest({
            leadUuid: 'lead-x', customerName: 'A', phoneNumber: phone, productTitle: 'P', discountPrice: 1, currency: "so'm", subdomain: 'p',
            phoneVerified: true,
          }).includes('Telefon tasdiqlangan'),
        'Test 79: <2s submits rejected, max 3 orders per phone/IP in 15 min, leads.phone_verified (default false) + Telegram line; uz/kaa spam errors'
      );
    }

    // 80. Meta Pixel / CAPI config: admin (DB) value first, Render ENV fallback when the DB value is empty or the
    //     seed sample; "Jonli rejim" stays the CAPI master switch; test_event_code only when configured
    {
      const env = { META_PIXEL_ID: '1234567890123456', META_CAPI_TOKEN: 'EAAenvtoken123', META_TEST_EVENT_CODE: 'TEST777' };
      const seeded = { pixelId: '829104829104829', conversionsApiToken: 'EAAQ...capi_token_secret', testEventCode: '', isLive: false };
      const fromEnvDemo = resolveMetaTracking(seeded, env);
      const fromEnvLive = resolveMetaTracking({ ...seeded, isLive: true }, env);
      const dbWins = resolveMetaTracking({ pixelId: ' 999888777666555 ', conversionsApiToken: 'EAAdbtoken', testEventCode: 'DBTEST1', isLive: true }, env);
      const nothing = resolveMetaTracking(seeded, {});
      const noToken = resolveMetaTracking({ pixelId: '999888777666555', conversionsApiToken: '', isLive: true }, {});
      const masked = resolveMetaTracking({ pixelId: 'abc', conversionsApiToken: '••••••••cret', isLive: true }, env);
      const noConfig = resolveMetaTracking(null, env);
      const payload = buildConversionsApiPayload({ eventName: 'Lead', eventId: 'lead_evt_1', userData: {} });
      const withTest = buildConversionsApiRequestBody(payload, 'tok', 'TEST777') as Record<string, any>;
      const withoutTest = buildConversionsApiRequestBody(payload, 'tok', '') as Record<string, any>;
      const desc = describeMetaTracking(fromEnvLive);
      assert(
        fromEnvDemo.pixelId === env.META_PIXEL_ID && fromEnvDemo.pixelSource === 'env' &&
          fromEnvDemo.capiToken === env.META_CAPI_TOKEN && fromEnvDemo.tokenSource === 'env' &&
          fromEnvDemo.testEventCode === 'TEST777' && fromEnvDemo.testEventSource === 'env' &&
          fromEnvDemo.capiStatus === 'demo_mode' &&
          fromEnvLive.capiStatus === 'live' &&
          dbWins.pixelId === '999888777666555' && dbWins.pixelSource === 'db' && dbWins.capiToken === 'EAAdbtoken' &&
          dbWins.tokenSource === 'db' && dbWins.testEventCode === 'DBTEST1' && dbWins.testEventSource === 'db' &&
          nothing.pixelId === '' && nothing.pixelSource === 'none' && nothing.capiStatus === 'no_pixel' &&
          noToken.capiStatus === 'no_token' &&
          masked.pixelSource === 'env' && masked.tokenSource === 'env' &&
          noConfig.capiStatus === 'demo_mode' && noConfig.pixelSource === 'env' &&
          withTest.test_event_code === 'TEST777' && withTest.access_token === 'tok' && withTest.data[0].event_id === 'lead_evt_1' &&
          !('test_event_code' in withoutTest) &&
          desc.includes('pixel=ENV') && desc.includes('token=ENV') && !desc.includes('EAAenvtoken123'),
        'Test 80: Pixel ID / CAPI token / test_event_code read from DB first, Render ENV as fallback (seed samples ignored); DEMO keeps CAPI log-only; test_event_code added only when set'
      );
    }

    // 81. Meta secrets in /admin: never returned (only a "••••abcd" hint), seed samples cleaned from the DB,
    //     omitted / masked = unchanged, "" = cleared
    {
      const [row] = await db.select().from(adIntegrations).limit(1);
      if (row) {
        await db.update(adIntegrations).set({
          appSecret: '••••••••••••••••••••••••••••••••',
          accessToken: 'EAAC...meta_marketing_api_token',
          conversionsApiToken: 'EAAQ...capi_token_secret',
        }).where(eq(adIntegrations.id, row.id));
        await ensureSchemaExtensions();
      }
      const [cleaned] = await db.select().from(adIntegrations).limit(1);
      if (row) {
        await db.update(adIntegrations).set({
          appSecret: row.appSecret, accessToken: row.accessToken, conversionsApiToken: row.conversionsApiToken,
        }).where(eq(adIntegrations.id, row.id));
      }
      assert(
        (!row || (cleaned.appSecret === '' && cleaned.accessToken === '' && cleaned.conversionsApiToken === '')) &&
          nextSecretValue(undefined, 'old') === 'old' &&
          nextSecretValue('••••••••abcd', 'old') === 'old' &&
          nextSecretValue('', 'old') === '' &&
          nextSecretValue(null, 'old') === '' &&
          nextSecretValue('  newSecret123 ', 'old') === 'newSecret123' &&
          secretHint('0123456789abcdef') === '••••cdef' &&
          secretHint('EAAC...meta_marketing_api_token') === '' &&
          secretHint('••••••••••••') === '' &&
          secretHint('') === '',
        'Test 81: Meta secrets are never sent back (hint only), seed sample secrets are cleared, empty input clears and omitted/masked input keeps the stored value'
      );
    }

    // 82. External CPA: pure helpers (request mapping, token masking, redirect link, status words, SSRF guard)
    {
      const net: any = {
        apiUrl: 'https://api.net.example/orders?key={api_key}',
        httpMethod: 'POST',
        bodyFormat: 'json',
        authHeaderName: 'X-Api-Key',
        authToken: 'SECRET-TOKEN-1234',
        fieldMapping: JSON.stringify({ name: 'fio', phone: 'tel', offer_id: 'offer', click_id: 'sub1' }),
        extraParams: JSON.stringify({ source: 'shop', cid: '{click_id}' }),
        phoneFormat: '998',
      };
      const ctx: any = { name: 'Ali', phone: '+998901234567', region: 'Toshkent', offerId: 'OF-7', clickId: 'ckABC', quantity: 1, price: 100, total: 100, productTitle: 'X' };
      const req = buildCpaApiRequest(net, ctx);
      const body = JSON.parse(req.body || '{}');
      const getReq = buildCpaApiRequest({ ...net, httpMethod: 'GET' }, ctx);
      const formReq = buildCpaApiRequest({ ...net, bodyFormat: 'form' }, ctx);
      const r1 = buildCpaRedirectUrl('https://go.net.example/s/abc?sub1={click_id}', ctx, 'click_id');
      const r2 = buildCpaRedirectUrl('https://go.net.example/s/abc', ctx, 'aff_sub');
      assert(
        body.fio === 'Ali' && body.tel === '998901234567' && body.offer === 'OF-7' && body.sub1 === 'ckABC' &&
          body.source === 'shop' && body.cid === 'ckABC' && !('region' in body) &&
          req.headers['X-Api-Key'] === 'SECRET-TOKEN-1234' && req.url.includes('key=SECRET-TOKEN-1234') &&
          !req.summary.includes('SECRET-TOKEN-1234') &&
          getReq.method === 'GET' && !getReq.body && new URL(getReq.url).searchParams.get('sub1') === 'ckABC' &&
          formReq.headers['Content-Type'] === 'application/x-www-form-urlencoded' && (formReq.body || '').includes('fio=Ali') &&
          r1 === 'https://go.net.example/s/abc?sub1=ckABC' && r2 === 'https://go.net.example/s/abc?aff_sub=ckABC' &&
          buildCpaRedirectUrl('javascript:alert(1)', ctx, 'click_id') === null &&
          normalizeCpaPostbackStatus('Approved') === 'approved' && normalizeCpaPostbackStatus('hold') === 'hold' &&
          normalizeCpaPostbackStatus('rejected') === 'cancelled' && normalizeCpaPostbackStatus('xyz') === null &&
          parseCpaPayout('25 000,5') === 25000.5 && parseCpaPayout('-1') === null && parseCpaPayout('') === null &&
          interpretCpaApiResponse(200, '{"success":true,"data":{"id":77}}', 'data.id').ok &&
          interpretCpaApiResponse(200, '{"success":true,"data":{"id":77}}', 'data.id').externalId === '77' &&
          !interpretCpaApiResponse(200, '{"status":"error","message":"dup"}').ok &&
          !interpretCpaApiResponse(500, 'oops').ok &&
          isAllowedOutboundUrl('https://api.100k.uz/x', true) && !isAllowedOutboundUrl('http://127.0.0.1/x', true) &&
          !isAllowedOutboundUrl('http://10.1.2.3/x', true) && !isAllowedOutboundUrl('http://localhost:5432', true) &&
          !isAllowedOutboundUrl('file:///etc/passwd', false) &&
          leadStatusAfterPostback('Yangi', 'approved') === 'Tasdiqlandi' &&
          leadStatusAfterPostback('Yetkazildi', 'approved') === 'Yetkazildi' &&
          leadStatusAfterPostback('Yangi', 'cancelled') === 'Bekor qilindi' &&
          leadStatusAfterPostback('Bog‘lanildi', 'hold') === 'Bog‘lanildi' &&
          /^ck[0-9a-z]+$/.test(generateClickId()) && generateClickId() !== generateClickId(),
        'Test 82: external CPA request mapping (JSON/GET/form), token masked in the log, redirect click_id, postback status words, SSRF guard'
      );
    }

    // 83. External CPA access: SUPER_ADMIN only; network input validation; token never serialized
    {
      const v1 = validateCpaNetworkInput({ name: '100k.uz', mode: 'api', apiUrl: '' });
      const v2 = validateCpaNetworkInput({ name: '100k.uz', mode: 'api', apiUrl: 'https://api.100k.uz/order', authToken: 'tok-abcdef', fieldMapping: { name: 'bad name!' } });
      const v3 = validateCpaNetworkInput({ name: 'Alijahon', mode: 'redirect', redirectUrlTemplate: 'https://alijahon.uz/s/1?sub={click_id}' });
      const v4 = validateCpaNetworkInput({ name: '100k.uz', slug: '100K UZ', mode: 'api', apiUrl: 'https://api.100k.uz/order', authUsername: 'shop', authToken: 'tok-abcdef' });
      const ser = serializeCpaNetwork({ ...(v4.values as any), id: 1, postbackSecret: 'sec123', createdAt: new Date(), updatedAt: new Date() }, 'https://shop.example');
      const stripped = stripCpaLeadFields({ id: 1, customerName: 'A', clickId: 'ck1', cpaPayout: 5, cpaStatus: 'approved' } as any);
      assert(
        canManageCpaNetworks({ role: 'SUPER_ADMIN', permissions: [] }) &&
          !canManageCpaNetworks({ role: 'ADMIN', permissions: ['cpa_networks.manage'] }) &&
          !canManageCpaNetworks({ role: 'ADMIN', permissions: ['leads.view', 'products.manage'] }) &&
          !canManageCpaNetworks({ role: 'OPERATOR', permissions: [] }) &&
          !canManageCpaNetworks(null) &&
          Boolean(v1.error) && Boolean(v2.error) && !v3.error && v3.values?.mode === 'redirect' &&
          v4.values?.slug === '100k-uz' && v4.values?.authToken === 'tok-abcdef' &&
          ser.authToken === '' && !JSON.stringify(ser).includes('tok-abcdef') &&
          ser.postbackUrl.startsWith('https://shop.example/api/cpa/postback?network=100k-uz&secret=sec123') &&
          ser.postbackUrl.includes('click_id={click_id}') && ser.postbackUrl.includes('status={status}') && ser.postbackUrl.includes('payout={payout}') &&
          !('clickId' in stripped) && !('cpaPayout' in stripped) && stripped.customerName === 'A',
        'Test 83: CPA networks only for SUPER_ADMIN; input validated; auth token never sent to the browser; CPA lead fields stripped for others'
      );
    }

    // 84. External CPA flow in DB: link product → hidden from partners → API dispatch (fail + retry) → postback → stats
    {
      const suffix = crypto.randomBytes(3).toString('hex');
      const [net] = await db.insert(cpaNetworks).values({
        slug: `t-net-${suffix}`, name: 'Test Net', mode: 'api', isEnabled: true,
        apiUrl: 'https://api.net.example/orders', httpMethod: 'POST', bodyFormat: 'json',
        authHeaderName: 'Authorization', authToken: 'Bearer zzz-999',
        fieldMapping: JSON.stringify({ name: 'name', phone: 'phone', offer_id: 'offer_id', click_id: 'click_id' }),
        extraParams: '{}', phoneFormat: 'plus998', responseIdPath: 'order_id', redirectUrlTemplate: '', clickIdParam: 'click_id',
        postbackSecret: generatePostbackSecret(), notes: '',
      } as any).returning();
      const [prod] = await db.insert(products).values({
        uuid: `prod-cpa-${crypto.randomUUID()}`, title: 'Ext CPA test', slug: `ext-cpa-${suffix}`, description: 'x', mainImage: '',
        originalPrice: 300000, discountPrice: 199000, productType: 'cpa',
      } as any).returning();
      await db.insert(externalCpaProducts).values({ productId: prod.id, networkId: net.id, offerId: 'OFF-1', streamUrl: '', expectedPayout: 40000 } as any);
      const hiddenFromPartners = (await getExternalCpaProductIds()).has(prod.id);

      const clickId = generateClickId();
      const [lead] = await db.insert(leads).values({
        leadUuid: `cpa-lead-${suffix}`, customerName: 'CPA Test', phoneNumber: '+998901234567', productId: prod.id,
        productTitleSnapshot: prod.title, productSubdomain: prod.slug, originalPriceSnapshot: 300000, discountPriceSnapshot: 199000,
        status: 'Yangi', clickId, cpaNetworkId: net.id, cpaStatus: 'pending', cpaExpectedPayout: 40000,
      } as any).returning();

      const sentBodies: any[] = [];
      const failFetch = (async () => new Response('{"success":false,"message":"bad offer"}', { status: 200 })) as unknown as typeof fetch;
      const okFetch = (async (_url: any, init: any) => {
        sentBodies.push(JSON.parse(init.body));
        return new Response('{"success":true,"order_id":"EXT-55"}', { status: 200 });
      }) as unknown as typeof fetch;
      const first = await dispatchLeadToCpaNetwork(lead.id, failFetch);
      const [afterFail] = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.leadId, lead.id));
      const retry = await dispatchLeadToCpaNetwork(lead.id, okFetch);
      const deliveries = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.leadId, lead.id));
      const [afterSend] = await db.select().from(leads).where(eq(leads.id, lead.id));

      const badSecret = await applyCpaPostback({ network: net.slug, secret: 'wrong', clickId, status: 'approved', payout: '38000' });
      const unknownClick = await applyCpaPostback({ network: net.slug, secret: net.postbackSecret, clickId: 'ck-nope', status: 'approved' });
      const good = await applyCpaPostback({ network: net.slug, secret: net.postbackSecret, clickId, status: 'approved', payout: '38000' });
      const [afterPb] = await db.select().from(leads).where(eq(leads.id, lead.id));
      // a late retry must not overwrite the postback result
      await dispatchLeadToCpaNetwork(lead.id, okFetch);
      const [afterLateRetry] = await db.select().from(leads).where(eq(leads.id, lead.id));
      const stats = (await getCpaNetworkStats()).find(s => s.networkId === net.id);

      await db.delete(leads).where(eq(leads.id, lead.id));
      await db.delete(products).where(eq(products.id, prod.id));
      await db.delete(cpaNetworks).where(eq(cpaNetworks.id, net.id));

      assert(
        hiddenFromPartners &&
          first.status === 'failed' && afterFail.status === 'failed' && afterFail.errorMessage.includes('bad offer') &&
          retry.status === 'sent' && deliveries.length === 1 && deliveries[0].attempts === 2 && deliveries[0].status === 'sent' &&
          deliveries[0].externalOrderId === 'EXT-55' && !deliveries[0].requestSummary.includes('zzz-999') &&
          sentBodies[0].click_id === clickId && sentBodies[0].offer_id === 'OFF-1' && sentBodies[0].phone === '+998901234567' &&
          afterSend.cpaStatus === 'sent' && afterSend.cpaExternalOrderId === 'EXT-55' &&
          badSecret.httpStatus === 403 && unknownClick.httpStatus === 404 && good.httpStatus === 200 &&
          afterPb.cpaStatus === 'approved' && afterPb.cpaPayout === 38000 && afterPb.status === 'Tasdiqlandi' &&
          afterLateRetry.cpaStatus === 'approved' &&
          Boolean(stats) && stats!.totalLeads === 1 && stats!.approved === 1 && stats!.netIncome === 38000,
        'Test 84: external CPA product hidden from partners; API delivery logged with retry; postback needs the secret and updates status + payout; stats per network'
      );
    }

    // 85. External CPA redirect mode: first dispatch creates the delivery log row and returns the stream link with click_id
    {
      const suffix = crypto.randomBytes(3).toString('hex');
      const [net] = await db.insert(cpaNetworks).values({
        slug: `t-redir-${suffix}`, name: 'Redirect Net', mode: 'redirect', isEnabled: true,
        redirectUrlTemplate: 'https://go.net.example/s/1', clickIdParam: 'sub1', postbackSecret: generatePostbackSecret(),
      } as any).returning();
      const [prod] = await db.insert(products).values({
        uuid: `prod-redir-${crypto.randomUUID()}`, title: 'Redirect test', slug: `redir-${suffix}`, description: 'x', mainImage: '',
        originalPrice: 1000, discountPrice: 900, productType: 'cpa',
      } as any).returning();
      await db.insert(externalCpaProducts).values({ productId: prod.id, networkId: net.id, offerId: '', streamUrl: '', expectedPayout: 0 } as any);
      const [lead] = await db.insert(leads).values({
        leadUuid: `redir-lead-${suffix}`, customerName: 'R', phoneNumber: '+998901234568', productId: prod.id,
        productTitleSnapshot: prod.title, productSubdomain: prod.slug, originalPriceSnapshot: 1000, discountPriceSnapshot: 900,
        status: 'Yangi', clickId: `ckredir${suffix}`, cpaNetworkId: net.id, cpaStatus: 'pending',
      } as any).returning();
      const res = await dispatchLeadToCpaNetwork(lead.id);
      const dels = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.leadId, lead.id));
      await db.delete(leads).where(eq(leads.id, lead.id));
      await db.delete(products).where(eq(products.id, prod.id));
      await db.delete(cpaNetworks).where(eq(cpaNetworks.id, net.id));
      assert(
        res.status === 'redirected' && res.redirectUrl === `https://go.net.example/s/1?sub1=ckredir${suffix}` &&
          dels.length === 1 && dels[0].status === 'redirected' && dels[0].attempts === 1,
        'Test 85: redirect-mode network returns the stream link with click_id and logs one delivery row'
      );
    }

    // 86. Landing fixes: SONI quantity always honoured (clamped), Telegram shows "Soni: N dona" + total,
    //     Karakalpak "(majburiy)", gallery hint texts, landing skeleton route rule
    {
      const tg = formatNewLeadTelegramMessage({
        leadUuid: 'lead-qty-5', customerName: 'Qty Test', phoneNumber: '+998901234567', productTitle: 'Simsiz quloqchin',
        discountPrice: 225000, quantity: 5, totalAmount: 1125000, currency: "so'm", subdomain: 'simsiz-quloqchin',
        sourceType: 'direct', streamCode: 'kaatest1', streamName: 'Owner stream',
      } as any);
      assert(
        normalizeOrderQuantity(5, 10) === 5 &&
          normalizeOrderQuantity('3', 10) === 3 &&
          normalizeOrderQuantity(50, 10) === 10 &&
          normalizeOrderQuantity(0, 10) === 1 &&
          normalizeOrderQuantity(undefined, 10) === 1 &&
          normalizeOrderQuantity('abc', 10) === 1 &&
          normalizeOrderQuantity(2.6, 10) === 3 &&
          normalizeOrderQuantity(500, 500) === 99 &&
          tg.includes('Soni:</b> 5 dona') && tg.includes('1') && tg.includes('125') && tg.includes('× 5') &&
          kaaLanding.public.requiredBadge === '(majburiy)' &&
          !JSON.stringify(kaaLanding).includes('mindetli') &&
          uz.video.galleryHint === "Rasm yoki videoni katta ko'rish uchun bosing" &&
          kaaLanding.video.galleryHint === 'Súwret yamasa videonı úlken kóriw ushın basıń' &&
          uz.video.productVideoLabel === 'Mahsulot videosi' &&
          isLandingLocation('/promo/smart-soat', '') && isLandingLocation('/lp/x', '') && isLandingLocation('/oqim/abc12', '') &&
          isLandingLocation('/', '?stream=abc') && !isLandingLocation('/admin', '') && !isLandingLocation('/partner', '') &&
          !isLandingLocation('/shop/product/x', ''),
        'Test 86: order quantity from the SONI selector is kept (1..max), Telegram shows "Soni: 5 dona" with the total, kaa "(majburiy)", gallery hint, landing skeleton routes'
      );
    }

    // 87. Manual landing discount badge: optional, shown as typed ("30" → "-30%"), empty = no badge; stored on products
    {
      const [bp] = await db.insert(products).values({
        uuid: `prod-badge-${crypto.randomUUID()}`, title: 'Badge test', slug: `badge-${crypto.randomBytes(3).toString('hex')}`,
        description: 'x', mainImage: '', originalPrice: 137000, discountPrice: 100000,
      } as any).returning();
      const defaultEmpty = bp.discountBadgeText === '';
      await db.update(products).set({ discountBadgeText: normalizeDiscountBadgeText('  -30%  ') }).where(eq(products.id, bp.id));
      const [reloaded] = await db.select().from(products).where(eq(products.id, bp.id));
      const publicHasIt = 'discountBadgeText' in publicProductColumns;
      await db.delete(products).where(eq(products.id, bp.id));
      assert(
        defaultEmpty && reloaded.discountBadgeText === '-30%' && publicHasIt &&
          formatDiscountBadge('30') === '-30%' && formatDiscountBadge('30%') === '-30%' &&
          formatDiscountBadge('-30%') === '-30%' && formatDiscountBadge('−45 %') === '-45%' &&
          formatDiscountBadge('') === '' && formatDiscountBadge('   ') === '' && formatDiscountBadge(null) === '' &&
          formatDiscountBadge('0') === '' && formatDiscountBadge('HIT') === 'HIT' &&
          normalizeDiscountBadgeText('x'.repeat(40)).length === 16 &&
          calculateDiscountPercent(137000, 100000) === 27,
        'Test 87: optional manual landing discount badge ("30" → "-30%", text as typed, empty → hidden) is saved on products; calculator unchanged'
      );
    }


    // 88. Catalog variants: own price (empty → base price), sold-out flag / stock 0, sold-out sizes
    {
      const vs = normalizeProductVariants(
        JSON.stringify([
          { label: 'ELECTROLUX', originalPrice: 500000, discountPrice: 409000 },
          { label: 'GREEN', originalPrice: 0, discountPrice: 0 },
          { label: 'RED', discountPrice: 300000, available: false },
          { label: 'BLUE', discountPrice: 310000, stock: 0 },
          { label: 'OLD', discountPrice: 320000 },
        ]),
        { originalPrice: 450000, discountPrice: 350000 }
      );
      const byLabel = (l: string) => vs.find(v => v.label === l)!;
      const unavailable = parseUnavailableSizes('["41"," 42 ","41"]');
      assert(
        byLabel('ELECTROLUX').discountPrice === 409000 && byLabel('ELECTROLUX').available &&
          byLabel('GREEN').discountPrice === 350000 && byLabel('GREEN').originalPrice === 450000 &&
          !byLabel('RED').available && !byLabel('BLUE').available && byLabel('BLUE').stock === 0 &&
          byLabel('OLD').available && byLabel('OLD').stock === null &&
          firstAvailableVariant(vs)?.label === 'ELECTROLUX' &&
          firstAvailableVariant(vs.filter(v => !v.available)) === null &&
          formatOfferPriceRange(vs, 350000, "so'm", 'en-US') === "320,000 – 409,000 so'm" &&
          unavailable.length === 2 && isSizeUnavailable('42', unavailable) && !isSizeUnavailable('40', unavailable) &&
          parseUnavailableSizes('S, M').length === 2 && parseUnavailableSizes('') .length === 0,
        'Test 88: variants keep their own price (empty → base price), sold-out by flag or stock 0, sold-out sizes list'
      );
    }

    // 89. Catalog form / settings helpers: "+998 (XX) XXX-XX-XX" mask, support Telegram, delivery fee setting
    {
      const before = await getSiteSettings();
      const saved = await updateSiteSettings({ catalogDeliveryFee: 30000, supportTelegram: '@shop_help', supportHours: '09:00 – 21:00' });
      const bad = await updateSiteSettings({ supportTelegram: 'https://evil.example/x' });
      const badFee = await updateSiteSettings({ catalogDeliveryFee: -5 });
      const after = await getSiteSettings();
      await updateSiteSettings({
        catalogDeliveryFee: before.catalogDeliveryFee,
        supportTelegram: before.supportTelegram,
        supportHours: before.supportHours,
      });
      assert(
        formatUzbekPhoneMasked('901234567') === '+998 (90) 123-45-67' &&
          formatUzbekPhoneMasked('+998 (90) 12') === '+998 (90) 12' &&
          formatUzbekPhoneMasked('+998 (90') === '+998 (90' &&
          formatUzbekPhoneMasked('+998 ') === '+998 ' &&
          isValidUzbekPhone(formatUzbekPhoneMasked('901234567')) &&
          normalizeSupportTelegram('@shop_help') === 'https://t.me/shop_help' &&
          normalizeSupportTelegram('t.me/shop_help') === 'https://t.me/shop_help' &&
          normalizeSupportTelegram('https://evil.example') === null && normalizeSupportTelegram('') === '' &&
          'settings' in saved && saved.settings.catalogDeliveryFee === 30000 &&
          after.supportTelegram === 'https://t.me/shop_help' && 'error' in bad && 'error' in badFee,
        'Test 89: catalog phone mask, support Telegram normalisation and the delivery fee site setting'
      );
    }

    // 90. Telegram shows the chosen variant with its price, organic route and delivery total
    {
      const msg = formatNewLeadTelegramMessage({
        leadUuid: 'lead-org', customerName: 'Ali', phoneNumber: '+998901234567', productTitle: 'Changyutgich',
        discountPrice: 409000, quantity: 1, totalAmount: 409000, selectedSize: null, selectedVariant: 'ELECTROLUX',
        leadSource: 'organic_catalog', deliveryFee: 30000, currency: "so'm", subdomain: 'changyutgich', sourceType: 'direct',
      } as any);
      const promoMsg = formatNewLeadTelegramMessage({
        leadUuid: 'lead-promo', customerName: 'Ali', phoneNumber: '+998901234567', productTitle: 'Changyutgich',
        discountPrice: 409000, quantity: 1, totalAmount: 409000, currency: "so'm", subdomain: 'changyutgich', sourceType: 'direct',
      } as any);
      assert(
        msg.includes('ELECTROLUX') && msg.includes('409') && msg.includes('Organik katalog') &&
          msg.includes('Yetkazib berish bilan jami') && msg.includes('439') &&
          !promoMsg.includes('Yetkazib berish') && !promoMsg.includes('Tur / variant') && promoMsg.includes('O‘z do‘kon'),
        'Test 90: Telegram lead message shows the variant + its price and the delivery total for organic catalog orders only'
      );
    }

    // 91. Organic catalog stats: deduplicated views, organic-only leads, KPIs, daily series, top products
    {
      const range = resolveOrganicRange('2026-03-01', '2026-03-03');
      const swapped = resolveOrganicRange('2026-03-03', '2026-03-01');
      const defaults = resolveOrganicRange(undefined, 'bad');
      const agg = aggregateOrganicStats(
        range,
        [
          { productId: 1, day: '2026-03-01', count: 10 },
          { productId: 1, day: '2026-03-02', count: 10 },
          { productId: 2, day: '2026-03-02', count: 5 },
        ],
        [
          { productId: 1, productTitleSnapshot: 'A', status: 'Tasdiqlandi', totalAmount: 100000, discountPriceSnapshot: 100000, quantity: 1, selectedVariant: 'GREEN', selectedSize: null, createdAt: new Date('2026-03-01T10:00:00Z') },
          { productId: 1, productTitleSnapshot: 'A', status: 'Yangi', totalAmount: 120000, discountPriceSnapshot: 120000, quantity: 1, selectedVariant: 'GREEN', selectedSize: '42', createdAt: new Date('2026-03-02T20:30:00Z') },
          { productId: 2, productTitleSnapshot: 'B', status: 'Bekor qilindi', totalAmount: 50000, discountPriceSnapshot: 50000, quantity: 1, selectedVariant: null, selectedSize: null, createdAt: new Date('2026-03-02T01:00:00Z') },
        ],
        [{ id: 1, title: 'Product A', slug: 'a', mainImage: '/a.jpg' }]
      );
      const pA = agg.products.find(p => p.productId === 1)!;
      const pB = agg.products.find(p => p.productId === 2)!;

      // DB round trip: views are deduplicated per visitor, promo / ads leads are not counted
      resetCatalogViewDedupe();
      const [prod] = await db.insert(products).values({
        uuid: `prod-org-${crypto.randomUUID()}`, title: 'Organic test', slug: `org-${crypto.randomBytes(3).toString('hex')}`,
        description: 'x', mainImage: '', originalPrice: 200000, discountPrice: 150000,
      } as any).returning();
      const v1 = await recordCatalogProductView(prod.id, 'visitor-1');
      const v2 = await recordCatalogProductView(prod.id, 'visitor-1');
      const v3 = await recordCatalogProductView(prod.id, 'visitor-2');
      const base = {
        customerName: 'O', phoneNumber: '+998901112233', productId: prod.id, productTitleSnapshot: prod.title,
        productSubdomain: prod.slug, originalPriceSnapshot: 200000, discountPriceSnapshot: 150000, totalAmount: 150000, status: 'Yangi',
      };
      const inserted = await db.insert(leads).values([
        { ...base, leadUuid: `org-1-${prod.id}`, leadSource: 'organic_catalog', selectedVariant: 'GREEN', deliveryFee: 30000 },
        { ...base, leadUuid: `org-2-${prod.id}`, leadSource: '' },
      ] as any).returning();
      const today = resolveOrganicRange(undefined, undefined);
      const live = await loadOrganicStats(today);
      const liveRow = live.products.find(p => p.productId === prod.id);
      await db.delete(leads).where(sql`${leads.id} in (${sql.join(inserted.map(l => sql`${l.id}`), sql`, `)})`);
      await db.delete(catalogProductViews).where(eq(catalogProductViews.productId, prod.id));
      await db.delete(products).where(eq(products.id, prod.id));
      assert(
        range.days.length === 3 && swapped.from === '2026-03-01' && swapped.to === '2026-03-03' &&
          defaults.days.length === 7 &&
          agg.kpis.views === 25 && agg.kpis.leads === 3 && agg.kpis.conversion === 12 &&
          agg.kpis.revenue === 100000 && agg.kpis.pipelineAmount === 220000 &&
          agg.daily.map(d => d.leads).join(',') === '1,1,1' && agg.daily[0].views === 10 &&
          pA.title === 'Product A' && pA.leads === 2 && pA.conversion === 10 && pA.topOption === 'GREEN' && pA.totalAmount === 220000 &&
          pB.leads === 1 && pB.totalAmount === 0 && agg.products[0].productId === 1 &&
          agg.statuses.map(x => x.status).join('|') === 'Yangi|Tasdiqlandi|Bekor qilindi' &&
          v1 && !v2 && v3 && !!liveRow && liveRow.views === 2 && liveRow.leads === 1 && liveRow.topOption === 'GREEN',
        'Test 91: organic stats count deduplicated catalog views and organic_catalog leads only (KPIs, daily, top products)'
      );
    }


    // 92. Per-variant / per-size price and optional old price (discount only when old > price)
    {
      const sizes = ['39', '40', '41', '42'];
      const opts = normalizeSizeOptions(
        JSON.stringify([
          { label: '39', price: 300000, oldPrice: 400000, available: true },
          { name: '40', price: 320000, old_price: null },
          { label: '41', price: 330000, oldPrice: 300000, is_available: false },
          { label: 'XX', price: 1 },
        ]),
        sizes,
        '["42"]'
      );
      const o = (l: string) => opts.find(x => x.label === l)!;
      const base = { originalPrice: 500000, discountPrice: 350000 };
      const [electrolux, green] = normalizeProductVariants(
        [
          { label: 'ELECTROLUX', discountPrice: 409000, originalPrice: 620000 },
          { label: 'GREEN', discountPrice: 380000, originalPrice: 0 },
        ],
        base
      );
      const r1 = resolveCatalogUnitPrice(base, electrolux, null);
      const r2 = resolveCatalogUnitPrice(base, green, null);
      const r3 = resolveCatalogUnitPrice(base, green, o('39'));
      const r4 = resolveCatalogUnitPrice(base, electrolux, o('40'));
      const r5 = resolveCatalogUnitPrice(base, electrolux, o('42'));
      const r6 = resolveCatalogUnitPrice(base, null, null);
      assert(
        opts.length === 4 && o('39').oldPrice === 400000 && o('40').oldPrice === 0 &&
          o('41').oldPrice === 0 && !o('41').available && !o('42').available && o('42').price === 0 &&
          r1.price === 409000 && r1.oldPrice === 620000 &&
          r2.price === 380000 && r2.oldPrice === 380000 &&
          r3.price === 300000 && r3.oldPrice === 400000 &&
          r4.price === 320000 && r4.oldPrice === 320000 &&
          r5.price === 409000 && r5.oldPrice === 620000 &&
          r6.price === 350000 && r6.oldPrice === 500000,
        'Test 92: each variant / size has its own price and optional old price; a discount shows only when old price > price'
      );
    }

    // 93. CPA networks audit: auth types, order payload, duplicate-send guard, inactive / removed binding log,
    //     retry after failure, test request, delivery-based stats
    {
      const ctx: any = {
        orderId: 'lead-uuid-1', name: 'Ali', phone: '+998901234567', region: 'Samarqand', offerId: 'OF-9', externalProductId: 'P-77',
        flowId: '', sku: 'SKU-1', stream: 'abc123', clickId: 'ck1', quantity: 2, price: 100, total: 200, productTitle: 'Soat',
        utmSource: 'fb', utmCampaign: 'spring',
      };
      const base: any = {
        apiUrl: 'https://api.net.example/orders', httpMethod: 'POST', bodyFormat: 'json', authHeaderName: '', authToken: 'TOKEN-abcdef',
        fieldMapping: JSON.stringify({
          order_id: 'order_id', name: 'name', phone: 'phone', region: 'region', offer_id: 'offer_id', external_product_id: 'product_id',
          flow_id: 'flow_id', quantity: 'qty', total: 'sum', sku: 'sku', stream: 'stream', utm_source: 'utm_source',
        }),
        extraParams: JSON.stringify({ source: 'shop', sub2: 'net' }), phoneFormat: 'plus998',
      };
      const bearer = buildCpaApiRequest({ ...base, authType: 'bearer' }, ctx, { extraPayload: '{"sub2":"product"}', idempotencyKey: 'k1' });
      const apiKey = buildCpaApiRequest({ ...base, authType: 'api_key' }, ctx);
      const custom = buildCpaApiRequest({ ...base, authType: 'custom_header', authHeaderName: 'X-Token' }, ctx);
      const query = buildCpaApiRequest({ ...base, authType: 'query_param', authHeaderName: 'key' }, ctx);
      const none = buildCpaApiRequest({ ...base, authType: 'none' }, ctx);
      const body = JSON.parse(bearer.body || '{}');
      const noType = validateCpaNetworkInput({ name: 'Net', mode: 'api', apiUrl: 'https://api.net.example/x', authType: 'bearer' });
      const badType = validateCpaNetworkInput({ name: 'Net', mode: 'api', apiUrl: 'https://api.net.example/x', authType: 'magic', authToken: 't' });
      const emptySlug = validateCpaNetworkInput({ name: 'Sotuvchi.com', slug: '', mode: 'api', apiUrl: 'https://api.sotuvchi.example/x' });
      const badSlug = validateCpaNetworkInput({ name: 'Net', slug: '!!!', mode: 'api', apiUrl: 'https://api.sotuvchi.example/x' });
      const customNoName = validateCpaNetworkInput({ name: 'Net', mode: 'api', apiUrl: 'https://api.net.example/x', authType: 'custom_header', authToken: 't' });
      const existingNet: any = { ...(validateCpaNetworkInput({ name: 'Net', mode: 'api', apiUrl: 'https://api.net.example/x', authType: 'bearer', authToken: 'keep-me-123' }).values), id: 5 };
      const editKeep = validateCpaNetworkInput({ name: 'Net 2' }, existingNet);
      const ftCalls: any[] = [];
      const probe = await testCpaNetworkConnection({ ...base, authType: 'bearer', mode: 'api', redirectUrlTemplate: '', clickIdParam: 'click_id', responseIdPath: 'id' } as any, 'OF-T',
        (async (url: any, init: any) => { ftCalls.push({ url, init }); return new Response('{"ok":true,"id":"T-1"}', { status: 201 }); }) as any);
      const probeFail = await testCpaNetworkConnection({ ...base, authType: 'none', mode: 'api', redirectUrlTemplate: '', clickIdParam: 'click_id', responseIdPath: '' } as any, '',
        (async () => new Response('Unauthorized', { status: 401 })) as any);
      const rates = summarizeCpaStats([
        { networkId: 1, name: 'A', slug: 'a', isEnabled: true, sentTotal: 4, delivered: 3, failed: 1, inProgress: 0, skipped: 1, successRate: 75, failRate: 25, totalLeads: 5, approved: 1, pending: 2, cancelled: 0, netIncome: 10, expectedIncome: 5 },
        { networkId: 2, name: 'B', slug: 'b', isEnabled: true, sentTotal: 6, delivered: 3, failed: 3, inProgress: 0, skipped: 0, successRate: 50, failRate: 50, totalLeads: 6, approved: 0, pending: 3, cancelled: 1, netIncome: 0, expectedIncome: 0 },
      ]);

      // ---- DB flow
      const suffix = crypto.randomBytes(3).toString('hex');
      const [net] = await db.insert(cpaNetworks).values({
        slug: `t-audit-${suffix}`, name: 'Audit Net', mode: 'api', isEnabled: true, apiUrl: 'https://api.net.example/orders',
        httpMethod: 'POST', bodyFormat: 'json', authType: 'bearer', authHeaderName: '', authToken: 'zzz-secret-1',
        fieldMapping: JSON.stringify({ order_id: 'order_id', name: 'name', phone: 'phone', offer_id: 'offer_id', external_product_id: 'product_id', quantity: 'qty', total: 'sum', sku: 'sku' }),
        extraParams: '{}', phoneFormat: 'plus998', responseIdPath: 'id', postbackSecret: generatePostbackSecret(),
      } as any).returning();
      const [prod] = await db.insert(products).values({
        uuid: `prod-audit-${crypto.randomUUID()}`, title: 'Audit CPA', slug: `audit-cpa-${suffix}`, description: 'x', mainImage: '',
        originalPrice: 300000, discountPrice: 200000, productType: 'cpa',
        variantsJson: JSON.stringify([{ label: 'Qora', sku: 'AUD-BLK', price: 200000 }]),
      } as any).returning();
      await db.insert(externalCpaProducts).values({ productId: prod.id, networkId: net.id, offerId: 'OF-A', externalProductId: 'EP-1', isActive: false, extraPayload: '{"sub3":"x"}' } as any);
      const mkLead = async (n: number) => (await db.insert(leads).values({
        leadUuid: `audit-${suffix}-${n}`, customerName: 'Audit', phoneNumber: '+998901112233', productId: prod.id, productTitleSnapshot: prod.title,
        productSubdomain: prod.slug, originalPriceSnapshot: 300000, discountPriceSnapshot: 200000, quantity: 2, totalAmount: 400000,
        selectedVariant: 'Qora', status: 'Yangi', clickId: `ckaudit${suffix}${n}`, cpaNetworkId: net.id, cpaStatus: 'pending',
      } as any).returning())[0];
      const lead = await mkLead(1);
      let calls = 0;
      const bodies: any[] = [];
      const slowOk = (async (_u: any, init: any) => {
        calls++;
        bodies.push({ body: JSON.parse(init.body), headers: init.headers });
        await new Promise(r => setTimeout(r, 80));
        return new Response('{"id":"EXT-1"}', { status: 200 });
      }) as any;

      const inactive = await dispatchLeadToCpaNetwork(lead.id, slowOk);
      const [skippedRow] = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.leadId, lead.id));
      await db.update(externalCpaProducts).set({ isActive: true }).where(eq(externalCpaProducts.productId, prod.id));
      const failOnce = await dispatchLeadToCpaNetwork(lead.id, (async () => new Response('{"success":false,"message":"limit"}', { status: 200 })) as any);
      const [parallelA, parallelB] = await Promise.all([dispatchLeadToCpaNetwork(lead.id, slowOk), dispatchLeadToCpaNetwork(lead.id, slowOk)]);
      const again = await dispatchLeadToCpaNetwork(lead.id, slowOk);
      const rowsAfter = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.leadId, lead.id));
      const [leadAfter] = await db.select().from(leads).where(eq(leads.id, lead.id));

      // a binding removed after the order arrived is logged with a clear reason
      const lead2 = await mkLead(2);
      await db.delete(externalCpaProducts).where(eq(externalCpaProducts.productId, prod.id));
      const removed = await dispatchLeadToCpaNetwork(lead2.id, slowOk);
      const [removedRow] = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.leadId, lead2.id));
      const stats = (await getCpaNetworkStats()).find(x => x.networkId === net.id);

      await db.delete(leads).where(inArray(leads.id, [lead.id, lead2.id]));
      await db.delete(products).where(eq(products.id, prod.id));
      await db.delete(cpaNetworks).where(eq(cpaNetworks.id, net.id));

      const sent = bodies[0] || { body: {}, headers: {} };
      assert(
        bearer.headers.Authorization === 'Bearer TOKEN-abcdef' && bearer.headers['Idempotency-Key'] === 'k1' &&
          !bearer.summary.includes('TOKEN-abcdef') &&
          body.order_id === 'lead-uuid-1' && body.product_id === 'P-77' && body.qty === '2' && body.sum === '200' && body.sku === 'SKU-1' &&
          body.stream === 'abc123' && body.region === 'Samarqand' && body.utm_source === 'fb' && !('flow_id' in body) &&
          body.source === 'shop' && body.sub2 === 'product' &&
          apiKey.headers['X-Api-Key'] === 'TOKEN-abcdef' && custom.headers['X-Token'] === 'TOKEN-abcdef' &&
          new URL(query.url).searchParams.get('key') === 'TOKEN-abcdef' && !query.summary.includes('TOKEN-abcdef') &&
          !none.headers.Authorization && !Object.values(none.headers).includes('TOKEN-abcdef') && !none.url.includes('TOKEN') &&
          Boolean(noType.error) && Boolean(badType.error) && Boolean(customNoName.error) &&
          emptySlug.values?.slug === 'sotuvchi-com' && Boolean(badSlug.error) &&
          editKeep.values?.authToken === 'keep-me-123' && editKeep.values?.authType === 'bearer' &&
          probe.ok && probe.httpStatus === 201 && probe.externalId === 'T-1' && ftCalls.length === 1 &&
          JSON.parse(ftCalls[0].init.body).offer_id === 'OF-T' && !probe.request.includes('TOKEN-abcdef') &&
          !probeFail.ok && probeFail.httpStatus === 401 && probeFail.error === 'HTTP 401' &&
          rates.sentTotal === 10 && rates.delivered === 6 && rates.failed === 4 && rates.successRate === 60 && rates.failRate === 40 && rates.skipped === 1 &&
          inactive.status === 'skipped' && skippedRow.status === 'skipped' && skippedRow.errorMessage.includes('nofaol') &&
          failOnce.status === 'failed' &&
          [parallelA, parallelB].filter(x => x.status === 'sent' && !x.duplicate).length === 1 &&
          [parallelA, parallelB].filter(x => x.duplicate).length === 1 &&
          again.status === 'sent' && again.duplicate === true && calls === 1 &&
          rowsAfter.length === 1 && rowsAfter[0].status === 'sent' && rowsAfter[0].attempts === 3 &&
          rowsAfter[0].idempotencyKey === `${lead.id}:${net.id}` && JSON.parse(rowsAfter[0].attemptLog).length === 3 &&
          sent.body.order_id === `audit-${suffix}-1` && sent.body.offer_id === 'OF-A' && sent.body.product_id === 'EP-1' &&
          sent.body.qty === '2' && sent.body.sum === '400000' && sent.body.sku === 'AUD-BLK' && sent.body.sub3 === 'x' &&
          sent.headers.Authorization === 'Bearer zzz-secret-1' &&
          leadAfter.cpaStatus === 'sent' && leadAfter.cpaExternalOrderId === 'EXT-1' &&
          removed.status === 'skipped' && removedRow?.status === 'skipped' && removedRow.errorMessage.includes('o‘chirilgan') &&
          Boolean(stats) && stats!.sentTotal === 1 && stats!.delivered === 1 && stats!.skipped === 1 && stats!.successRate === 100,
        'Test 93: CPA auth types + full order payload; empty slug derived from the name; duplicate sends blocked (parallel + repeat); inactive / removed binding logged as skipped; test request; stats from the delivery log'
      );
    }

    // 94. Yuboraman.uz webhook: JSON POST with lead data; HTTP errors / network failures / timeouts never throw
    {
      const sample = {
        leadUuid: 'yb-test-1', leadId: 7, eventId: 'evt-1', customerName: 'Ali', phoneNumber: '+998901234567',
        region: 'Toshkent', productId: 3, productTitle: 'Soat', productSlug: 'soat', productUrl: 'https://x.test/p/soat',
        quantity: 2, unitPrice: 100000, totalAmount: 200000, streamCode: 'S1', utmSource: 'fb', selectedVariant: 'Qora',
      };
      const ybCalls: Array<{ url: string; init: any }> = [];
      const okFetch = (async (url: string, init: any) => { ybCalls.push({ url, init }); return new Response('{"ok":true}', { status: 200 }); }) as unknown as typeof fetch;
      const ok = await sendLeadToYuboraman(sample, okFetch);
      const bad = await sendLeadToYuboraman(sample, (async () => new Response('err', { status: 500 })) as unknown as typeof fetch);
      const down = await sendLeadToYuboraman(sample, (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch);
      const body = JSON.parse(ybCalls[0]?.init?.body || '{}');
      assert(
        ok.ok && ok.status === 200 && ybCalls.length === 1 && ybCalls[0].url === YUBORAMAN_WEBHOOK_URL &&
          ybCalls[0].init.method === 'POST' && ybCalls[0].init.headers['Content-Type'] === 'application/json' &&
          body.name === 'Ali' && body.phone === '+998901234567' && body.order_id === 'yb-test-1' &&
          body.product_name === 'Soat' && body.stream === 'S1' && body.total === 200000 && body.quantity === 2 &&
          body.variant === 'Qora' && body.utm_source === 'fb' && body.pixel_id === '1807303709833982' &&
          !bad.ok && bad.status === 500 && !down.ok && down.status === null && down.error === 'ECONNREFUSED',
        'Test 94: Yuboraman webhook gets a JSON POST with name/phone/product/stream; failures are reported, never thrown'
      );
    }

    // 95. Lenient order-name check: extra words / place / quantity next to the name are accepted
    {
      const okNames = ['Majit Azatovich Nokisten 3 dana kerek', 'Majit Azatovich', 'Ali', 'Шахноза', 'O‘g‘iloy', 'Nukus, 2 dona', 'Test Testov'];
      const badNames = ['', '   ', 'a', '12345', 'aaaa', 'test', 'qwerty', 'asdf 123'];
      assert(
        okNames.every(n => !isMeaninglessCustomerName(n)) && badNames.every(n => isMeaninglessCustomerName(n)) &&
          isSuspiciousCustomerName('Majit Azatovich Nokisten 3 dana kerek'),
        'Test 95: order form accepts a name with extra words / digits; only empty-like or pure gibberish is refused (review flag unchanged)'
      );
    }

    // 96. Site-owner stream landing follows the CPA product form settings; only partner traffic forces fields
    {
      assert(
        isOwnerStreamCode('own-a1b2c3') && isOwnerStreamCode(' OWN-xyz ') && !isOwnerStreamCode('482913') && !isOwnerStreamCode('') &&
          !hasPartnerStreamAttribution({ stream: 'own-a1b2c3' }) && !hasPartnerStreamAttribution({}) &&
          hasPartnerStreamAttribution({ stream: '482913' }) && hasPartnerStreamAttribution({ ref: 'p1' }) &&
          hasPartnerStreamAttribution({ aff: '7', stream: 'own-a1b2c3' }),
        'Test 96: ?stream=own-… is not partner traffic (landing uses the product form settings); numeric partner streams, ref and aff still are'
      );
    }

    // 97. Landing page templates: organic is always first / fallback; CTA auto-hide and gallery rules
    {
      const ids = LANDING_TEMPLATES.map(tpl => tpl.id);
      const slides = [
        { type: 'image' as const },
        { type: 'image' as const },
        { type: 'video' as const },
      ];
      assert(
        ids[0] === 'organik' && ids.length === 16 && new Set(ids).size === 16 &&
          ['blue-pro', 'sobrevenniy', 'emerald-aksiya', 'iphone-dial', 'tez-buyurtma-dark', 'tez-buyurtma', 'pulse-dark', 'trust-modern', 'chaqqon-light', 'chaqqon-dark'].every(id => ids.includes(id)) &&
          ids.slice(11).join(',') === 'pulse-modern,retro-blue,amirbek-design,kitoblab,flash-sale-blue' &&
          resolveCtaAutoHide('flash-sale-blue', 'default') === true && resolveCtaAutoHide('pulse-modern', 'default') === true &&
          resolveCtaAutoHide('kitoblab', 'on') === false &&
          normalizeLandingTemplate('') === 'organik' && normalizeLandingTemplate('deleted-one') === 'organik' &&
          normalizeLandingTemplate(' Pulse-Dark ') === 'pulse-dark' &&
          resolveCtaAutoHide('pulse-dark', 'default') === true && resolveCtaAutoHide('pulse-dark', 'off') === false &&
          resolveCtaAutoHide('sobrevenniy', 'on') === false && resolveCtaAutoHide('organik', 'on') === false &&
          nextAutoGalleryIndex(slides, 0) === 1 && nextAutoGalleryIndex(slides, 1) === 0 && nextAutoGalleryIndex(slides, 2) === null &&
          nextAutoGalleryIndex([{ type: 'image' }, { type: 'video' }], 0) === null &&
          normalizeGalleryMode('auto') === 'auto' && normalizeGalleryMode('x') === 'manual' &&
          normalizeGalleryInterval(1) === 2 && normalizeGalleryInterval(99) === 15 && normalizeGalleryInterval('abc') === 4,
        'Test 97: template list keeps "organik" first and as fallback; floating CTA hide follows template / product setting; auto gallery rotates photos only (a video slide is never auto-entered or left)'
      );
    }

    // 98. Landing cache stale-while-revalidate: an expired entry is served at once and refreshed in the background
    {
      invalidateLandingCache('swr test');
      let n = 0;
      const loader = async () => {
        n += 1;
        await new Promise(r => setTimeout(r, 30));
        return { status: 200, body: { n } };
      };
      await getOrLoadLanding('t:swr', loader);
      ageLandingCacheEntryForTests('t:swr', LANDING_CACHE_TTL_MS + 1000);
      const t0 = Date.now();
      const stale = await getOrLoadLanding('t:swr', loader);
      const staleMs = Date.now() - t0;
      const staleAgain = await getOrLoadLanding('t:swr', loader); // refresh still running: no second load
      await new Promise(r => setTimeout(r, 60));
      const fresh = await getOrLoadLanding('t:swr', loader);
      ageLandingCacheEntryForTests('t:swr', LANDING_CACHE_TTL_MS + LANDING_CACHE_STALE_MS + 1000);
      const tooOld = await getOrLoadLanding('t:swr', loader);
      invalidateLandingCache('swr test end');
      assert(
        (stale.body as any).n === 1 && staleMs < 20 && (staleAgain.body as any).n === 1 && (fresh.body as any).n === 2 && (tooOld.body as any).n === 3 && n === 3,
        'Test 98: landing cache serves an expired entry instantly (stale-while-revalidate) with one background refresh; very old entries reload'
      );
    }

    // 99. 100k.uz Lead Source API: Basic Auth only in the header, target/leads bodies, null order_id = failure,
    //     webhook with X-Webhook-Secret updates the order; other networks keep the generic integration
    {
      const v100 = validateCpaNetworkInput({ name: '100k.uz', slug: '100k', mode: 'api', apiUrl: HUNDREDK_TARGET_ENDPOINT, authType: 'bearer', authToken: 'pw-secret-1' });
      const v100ok = validateCpaNetworkInput({ name: '100k.uz', slug: '100k', mode: 'api', apiUrl: HUNDREDK_TARGET_ENDPOINT, authUsername: 'shopuser', authToken: 'pw secret:1', webhookSecret: 'wh-abc-123' });
      const vOther = validateCpaNetworkInput({ name: 'Alijahon.uz', slug: 'alijahon', mode: 'api', apiUrl: 'https://alijahon.uz/api/order', authType: 'bearer', authToken: 'tok-alij-1' });
      const ser100 = serializeCpaNetwork({ id: 1, ...(v100ok.values as any), postbackSecret: 'pb', createdAt: new Date(), updatedAt: new Date() }, 'https://shop.example');
      const serOther = serializeCpaNetwork({ id: 2, ...(vOther.values as any), postbackSecret: 'pb', createdAt: new Date(), updatedAt: new Date() }, 'https://shop.example');

      const ctx = { orderId: 'o1', name: 'Ali Valiyev', phone: '+998901234567', offerId: 'OFF', flowId: '4512', clickId: 'ck1', quantity: 1, price: 1, total: 1, productTitle: 'x' };
      const reqT = build100kRequest({ apiUrl: HUNDREDK_TARGET_ENDPOINT, authToken: 'pw secret:1', authUsername: 'shopuser' }, ctx);
      const reqL = build100kRequest({ apiUrl: HUNDREDK_LEADS_ENDPOINT, authToken: 'pw secret:1', authUsername: 'shopuser' }, { ...ctx, flowId: 'abc-stream' });
      const bodyT = JSON.parse(reqT.body!);
      const bodyL = JSON.parse(reqL.body!);
      const noLeak = [reqT.url, reqT.body!, reqT.summary, reqL.body!, reqL.summary].every(t => !t.includes('pw secret') && !t.includes('shopuser:'));

      const suffix = crypto.randomBytes(3).toString('hex');
      const [net] = await db.insert(cpaNetworks).values({
        slug: `100k-t${suffix}`, name: '100k test', mode: 'api', isEnabled: true, apiUrl: HUNDREDK_TARGET_ENDPOINT,
        httpMethod: 'POST', bodyFormat: 'json', authType: 'basic', authUsername: 'shopuser', authToken: 'pw-9',
        webhookSecret: 'wh-secret-9', fieldMapping: '{}', extraParams: '{}', phoneFormat: 'plus998',
        postbackSecret: generatePostbackSecret(), notes: '',
      } as any).returning();
      const [prod] = await db.insert(products).values({
        uuid: `prod-100k-${crypto.randomUUID()}`, title: '100k test', slug: `hk-${suffix}`, description: 'x', mainImage: '',
        originalPrice: 300000, discountPrice: 199000, productType: 'cpa',
      } as any).returning();
      await db.insert(externalCpaProducts).values({ productId: prod.id, networkId: net.id, offerId: '', externalFlowId: '777', streamUrl: '', expectedPayout: 30000 } as any);
      const [lead] = await db.insert(leads).values({
        leadUuid: `hk-lead-${suffix}`, customerName: 'Hk Test', phoneNumber: '+998901112233', productId: prod.id,
        productTitleSnapshot: prod.title, productSubdomain: prod.slug, originalPriceSnapshot: 300000, discountPriceSnapshot: 199000,
        status: 'Yangi', clickId: `ckhk${suffix}`, cpaNetworkId: net.id, cpaStatus: 'pending',
      } as any).returning();

      const calls: { url: string; init: any }[] = [];
      const nullFetch = (async (url: any, init: any) => {
        calls.push({ url: String(url), init });
        return new Response('{"success":true,"data":{"order_id":null}}', { status: 200 });
      }) as unknown as typeof fetch;
      const okFetch = (async (url: any, init: any) => {
        calls.push({ url: String(url), init });
        return new Response('{"success":true,"data":{"order_id":98765}}', { status: 200 });
      }) as unknown as typeof fetch;
      const r1 = await dispatchLeadToCpaNetwork(lead.id, nullFetch);
      const [d1] = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.leadId, lead.id));
      const r2 = await dispatchLeadToCpaNetwork(lead.id, okFetch);
      const [afterSend] = await db.select().from(leads).where(eq(leads.id, lead.id));
      const sent = JSON.parse(calls[1].init.body);
      const authHeader = calls[1].init.headers.Authorization;

      const wrongSecret = await apply100kWebhook({ slug: net.slug, secretHeader: 'nope', body: { order_id: 98765, status: 'accepted' } });
      const noSecret = await apply100kWebhook({ slug: net.slug, secretHeader: undefined, body: { order_id: 98765, status: 'accepted' } });
      const accepted = await apply100kWebhook({ slug: net.slug, secretHeader: 'wh-secret-9', body: { order_id: 98765, status: 'accepted', total_price: 199000, admin_bonus: '25000', currency: 'UZS', quantity: 1 } });
      const [afterAcc] = await db.select().from(leads).where(eq(leads.id, lead.id));
      const delivered = await apply100kWebhook({ slug: net.slug, secretHeader: 'wh-secret-9', body: { data: { id: 98765, status: 'delivered' } } });
      const [afterDel] = await db.select().from(leads).where(eq(leads.id, lead.id));
      const cancelled = await apply100kWebhook({ slug: net.slug, secretHeader: 'wh-secret-9', body: { order_id: '98765', status: 'cancelled', reason: 'Mijoz rad etdi' } });
      const [afterCan] = await db.select().from(leads).where(eq(leads.id, lead.id));
      const unknownOrder = await apply100kWebhook({ slug: net.slug, secretHeader: 'wh-secret-9', body: { order_id: 1, status: 'accepted' } });
      const otherSlug = await apply100kWebhook({ slug: 'alijahon', secretHeader: '', body: { order_id: 98765, status: 'accepted' } });

      await db.delete(leads).where(eq(leads.id, lead.id));
      await db.delete(products).where(eq(products.id, prod.id));
      await db.delete(cpaNetworks).where(eq(cpaNetworks.id, net.id));

      assert(
        Boolean(v100.error) && !v100ok.error && v100ok.values?.authType === 'basic' && v100ok.values?.authUsername === 'shopuser' &&
          vOther.values?.authType === 'bearer' && !is100kNetwork({ slug: 'alijahon', apiUrl: 'https://alijahon.uz/api/order' }) &&
          is100kNetwork({ slug: '100k-uz', apiUrl: '' }) && is100kNetwork({ slug: 'x', apiUrl: 'https://api.100k.uz/a' }) &&
          ser100.authToken === '' && ser100.webhookSecret === '' && Boolean(ser100.webhookSecretHint) && !JSON.stringify(ser100).includes('pw secret') &&
          !JSON.stringify(ser100).includes('wh-abc-123') && ser100.webhookUrl === 'https://shop.example/api/cpa/webhook/100k' &&
          serOther.is100k === false && serOther.webhookUrl === '' &&
          Object.keys(bodyT).sort().join(',') === 'client_full_name,customer_phone,stream_id' && bodyT.stream_id === 4512 && bodyT.customer_phone === '+998901234567' &&
          Object.keys(bodyL).sort().join(',') === 'customer_name,customer_phone,stream_id' && bodyL.stream_id === 'abc-stream' && bodyL.customer_name === 'Ali Valiyev' &&
          reqT.headers.Authorization === `Basic ${Buffer.from('shopuser:pw secret:1').toString('base64')}` && noLeak &&
          interpret100kResponse(200, '{"data":{"order_id":null}}').ok === false && interpret100kResponse(200, '{"data":{"id":5}}').externalId === '5' &&
          interpret100kResponse(401, '{"message":"Unauthorized"}').reason.includes('Basic Auth') &&
          r1.status === 'failed' && d1.errorMessage.includes('order_id = null') &&
          r2.status === 'sent' && afterSend.cpaExternalOrderId === '98765' && calls[1].url === HUNDREDK_TARGET_ENDPOINT &&
          sent.stream_id === 777 && sent.customer_phone === '+998901112233' && sent.client_full_name === 'Hk Test' && !('password' in sent) &&
          authHeader === `Basic ${Buffer.from('shopuser:pw-9').toString('base64')}` &&
          wrongSecret.httpStatus === 401 && noSecret.httpStatus === 401 &&
          accepted.httpStatus === 200 && afterAcc.status === 'Tasdiqlandi' && afterAcc.cpaStatus === 'approved' && afterAcc.cpaPayout === 25000 &&
          afterAcc.cpaExternalStatus === 'accepted' && JSON.parse(afterAcc.cpaStatusNote || '{}').total_price === 199000 &&
          delivered.httpStatus === 200 && afterDel.status === 'Yakunlandi' && afterDel.cpaExternalStatus === 'delivered' &&
          cancelled.httpStatus === 200 && afterCan.status === 'Bekor qilindi' && afterCan.cpaStatus === 'cancelled' && afterCan.cpaPayout === 0 &&
          JSON.parse(afterCan.cpaStatusNote || '{}').reason === 'Mijoz rad etdi' &&
          unknownOrder.httpStatus === 404 && otherSlug.httpStatus === 404 &&
          buildCpaApiRequest({ apiUrl: 'https://x.example/o', httpMethod: 'POST', bodyFormat: 'json', authType: 'basic', authUsername: 'u1', authHeaderName: '', authToken: 'p-123456', fieldMapping: '{"phone":"phone"}', extraParams: '{}', phoneFormat: 'plus998' }, ctx as any).headers.Authorization === `Basic ${Buffer.from('u1:p-123456').toString('base64')}` &&
          is100kNetwork({ slug: 'other', apiUrl: 'https://100k.uz/api/target' }),
        'Test 99: 100k.uz — Basic Auth header only, target/leads bodies, null order_id is a failure, order_id saved, webhook checks X-Webhook-Secret and maps accepted/delivered/cancelled; other networks unchanged'
      );
    }

    // 100. Integrations: Telegram settings validation, field rows, inbound parsing, binding Telegram copy with topic,
    //      inbound Facebook / Google Ads lead → 100k.uz + Telegram, failure log + retry, list stats
    {
      const prevToken = process.env.TELEGRAM_BOT_TOKEN;
      process.env.TELEGRAM_BOT_TOKEN = 'test-bot-token';
      const tgOk = validateTelegramSettings({ enabled: true, chatId: '-4606069738', forum: true, topicId: '7' });
      const tgBad = validateTelegramSettings({ enabled: true, chatId: 'abc' });
      const tgTopicBad = validateTelegramSettings({ enabled: true, chatId: '-1001234567890', forum: true, topicId: 'x' });
      const rowsRes = normalizeFieldRows([{ key: 'stream_id', mode: 'manual', value: '805702' }, { key: 'customer_phone', mode: 'form', value: 'phone' }, { key: 'sub1', mode: 'template', value: 'fb-{utm_campaign}' }]);
      const badRows = normalizeFieldRows([{ key: 'x', mode: 'form', value: 'nope' }]);
      const roundTrip = templatesToFieldRows(fieldRowsToTemplates(rowsRes.rows!));
      const gads = parseInboundLead({ lead_id: 'L1', user_column_data: [{ column_id: 'FULL_NAME', string_value: 'Ali Valiyev' }, { column_id: 'PHONE_NUMBER', string_value: '+998 90 123 45 67' }], google_key: 'k' });
      const fb = parseInboundLead({ field_data: [{ name: 'full_name', values: ['Vali'] }, { name: 'phone_number', values: ['901112233'] }] });

      const calls: { url: string; body: any; headers: any }[] = [];
      let failTelegram = true;
      const fakeFetch = (async (url: any, init: any) => {
        const u = String(url);
        calls.push({ url: u, body: init?.body ? (() => { try { return JSON.parse(init.body); } catch { return init.body; } })() : null, headers: init?.headers });
        if (u.includes('api.telegram.org')) {
          return failTelegram
            ? new Response('{"ok":false,"description":"Bad Request: chat not found"}', { status: 400 })
            : new Response('{"ok":true,"result":{"message_id":1}}', { status: 200 });
        }
        return new Response('{"success":true,"data":{"order_id":4242}}', { status: 200 });
      }) as unknown as typeof fetch;

      const suffix = crypto.randomBytes(3).toString('hex');
      const [net] = await db.insert(cpaNetworks).values({
        slug: `100k-i${suffix}`, name: '100k int', mode: 'api', isEnabled: true, apiUrl: HUNDREDK_TARGET_ENDPOINT,
        authType: 'basic', authUsername: 'u', authToken: 'p', postbackSecret: generatePostbackSecret(),
      } as any).returning();
      const [prod] = await db.insert(products).values({
        uuid: `prod-int-${crypto.randomUUID()}`, title: 'Int test', slug: `int-${suffix}`, description: 'x', mainImage: '',
        originalPrice: 300000, discountPrice: 199000, productType: 'cpa',
      } as any).returning();
      await db.insert(externalCpaProducts).values({
        productId: prod.id, networkId: net.id, offerId: '', externalFlowId: '805702', streamUrl: '', expectedPayout: 0,
        tgEnabled: true, tgChatId: '-4606069738', tgForum: true, tgTopicId: '7',
      } as any);
      const [lead] = await db.insert(leads).values({
        leadUuid: `int-lead-${suffix}`, customerName: 'Int Mijoz', phoneNumber: '+998901234500', productId: prod.id,
        productTitleSnapshot: prod.title, productSubdomain: prod.slug, originalPriceSnapshot: 300000, discountPriceSnapshot: 199000,
        quantity: 2, totalAmount: 398000, status: 'Yangi',
      } as any).returning();
      await runSiteLeadIntegrations(lead.id, fakeFetch);
      const [failLog] = await db.select().from(integrationLogs).where(eq(integrationLogs.leadId, lead.id));
      const tgCall = calls.find(c => c.url.includes('api.telegram.org'));
      failTelegram = false;
      const retry = await retryFailed({ keys: [`b:${prod.id}`] }, fakeFetch);
      const [afterRetry] = await db.select().from(integrationLogs).where(eq(integrationLogs.id, failLog.id));

      const [integ] = await db.insert(leadIntegrations).values({
        name: 'FB → 100k', source: 'facebook', destType: 'cpa_network', networkId: net.id,
        fields: JSON.stringify([{ key: 'stream_id', mode: 'manual', value: '805702' }, { key: 'customer_phone', mode: 'form', value: 'phone' }, { key: 'client_full_name', mode: 'form', value: 'name' }]),
        tgEnabled: true, tgChatId: '-4606069738', tgForum: false, tgTopicId: '', inboundToken: `ab${crypto.randomBytes(12).toString('hex')}`,
      } as any).returning();
      calls.length = 0;
      const inbound = await handleInboundLead(integ.inboundToken, { full_name: 'Gani', phone_number: '901112244' }, fakeFetch);
      const apiCall = calls.find(c => c.url === HUNDREDK_TARGET_ENDPOINT);
      const noPhone = await handleInboundLead(integ.inboundToken, { full_name: 'X' }, fakeFetch);
      const badToken = await handleInboundLead('zz', {}, fakeFetch);
      const draft = await testIntegrationDraft({ destType: 'telegram', telegram: { enabled: true, chatId: '-4606069738', forum: true, topicId: '9' }, name: 'T' }, fakeFetch);
      const list = await listIntegrations();
      const bItem = list.find(i => i.key === `b:${prod.id}`);
      const iItem = list.find(i => i.key === `i:${integ.id}`);

      await db.delete(integrationLogs).where(inArray(integrationLogs.integrationKey, [`b:${prod.id}`, `i:${integ.id}`]));
      await db.delete(leadIntegrations).where(eq(leadIntegrations.id, integ.id));
      await db.delete(leads).where(eq(leads.id, lead.id));
      await db.delete(products).where(eq(products.id, prod.id));
      await db.delete(cpaNetworks).where(eq(cpaNetworks.id, net.id));
      if (prevToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
      else process.env.TELEGRAM_BOT_TOKEN = prevToken;

      assert(
        tgOk.value?.topicId === '7' && Boolean(tgBad.error) && Boolean(tgTopicBad.error) &&
          rowsRes.rows?.length === 3 && Boolean(badRows.error) && JSON.stringify(roundTrip) === JSON.stringify(rowsRes.rows) &&
          gads.name === 'Ali Valiyev' && gads.phone === '+998 90 123 45 67' && fb.name === 'Vali' && fb.phone === '901112233' &&
          failLog?.status === 'failed' && failLog.errorMessage.includes('Chat ID') &&
          tgCall?.body?.chat_id === '-4606069738' && tgCall?.body?.message_thread_id === 7 && String(tgCall?.body?.text).includes('Int Mijoz') &&
          retry.ok >= 1 && afterRetry.status === 'sent' && afterRetry.attempts === 2 &&
          inbound.httpStatus === 200 && (inbound.body as any).delivered === true &&
          apiCall?.body?.stream_id === 805702 && apiCall?.body?.customer_phone === '+998901112244' && apiCall?.body?.client_full_name === 'Gani' &&
          String(apiCall?.headers?.Authorization || '').startsWith('Basic ') &&
          noPhone.httpStatus === 400 && badToken.httpStatus === 404 &&
          draft.length === 1 && draft[0].ok && calls.some(c => c.body?.message_thread_id === 9) &&
          Boolean(bItem) && bItem!.telegram.enabled && bItem!.streamId === '805702' && bItem!.is100k && bItem!.stats.week === 1 &&
          Boolean(iItem) && iItem!.source === 'facebook' && iItem!.stats.week === 1,
        'Test 100: integrations — Telegram chat/topic validation, field rows, Facebook / Google Ads lead parsing, Telegram copy with topic + failure log + retry, inbound lead → 100k.uz Basic Auth, list stats'
      );
    }

    // 101. Single delivery channel per CPA product (site / Yuboraman.uz / Targenix) + owner-stream A/B overrides
    {
      const calls: { url: string; body: any }[] = [];
      const fakeFetch = (async (url: any, init: any) => {
        calls.push({ url: String(url), body: init?.body ? (() => { try { return JSON.parse(init.body); } catch { return init.body; } })() : null });
        if (String(url).includes('targenix-fail')) return new Response('down', { status: 502 });
        return new Response('{"success":true,"data":{"order_id":5151}}', { status: 200 });
      }) as unknown as typeof fetch;
      const sfx = crypto.randomBytes(3).toString('hex');
      const [net] = await db.insert(cpaNetworks).values({
        slug: `100k-ch${sfx}`, name: '100k ch', mode: 'api', isEnabled: true, apiUrl: HUNDREDK_TARGET_ENDPOINT,
        authType: 'basic', authUsername: 'u', authToken: 'p', postbackSecret: generatePostbackSecret(),
      } as any).returning();
      const [prod] = await db.insert(products).values({
        uuid: `prod-ch-${crypto.randomUUID()}`, title: 'Kanal test', slug: `ch-${sfx}`, description: 'x', mainImage: 'https://img.example/main.jpg',
        originalPrice: 300000, discountPrice: 199000, productType: 'cpa', isPublished: true, landingTemplate: 'organik',
      } as any).returning();
      // a binding saved the old way (no channel columns sent) → default 'site'
      await db.insert(externalCpaProducts).values({ productId: prod.id, networkId: net.id, offerId: '', externalFlowId: '111111', streamUrl: '', expectedPayout: 0 } as any);
      const [binding] = await db.select().from(externalCpaProducts).where(eq(externalCpaProducts.productId, prod.id));
      const mkStream = async (code: string, extra: Record<string, unknown>) =>
        (await db.insert(ownerStreams).values({
          uuid: `own-${crypto.randomUUID()}`, streamCode: code, productId: prod.id, name: code, socialNetworkName: 'Telegram',
          socialUrl: 'https://t.me/x', ctaButtonText: 'Kanal', ...extra,
        } as any).returning())[0];
      const sA = await mkStream(`aba${sfx}`, { coverImage: 'https://img.example/a.jpg', landingTemplate: 'blue-pro', cpaStreamId: '805702' });
      const sB = await mkStream(`abb${sfx}`, { coverImage: '/uploads/b.webp', cpaStreamId: '905703', deliveryChannel: 'yuboraman' });
      let n = 0;
      const mkLead = async (ownerStreamId: number | null, streamCode: string | null = null) =>
        (await db.insert(leads).values({
          leadUuid: `ch-lead-${sfx}-${++n}`, customerName: 'Kanal Mijoz', phoneNumber: `+99890111${String(n).padStart(4, '0')}`, productId: prod.id,
          productTitleSnapshot: prod.title, productSubdomain: prod.slug, originalPriceSnapshot: 300000, discountPriceSnapshot: 199000,
          quantity: 1, totalAmount: 199000, status: 'Yangi', ownerStreamId, streamCode, cpaNetworkId: net.id, cpaStatus: 'pending',
        } as any).returning())[0];

      // product 'site' + stream A (stream_id override) → 100k API with 805702, no webhook
      const leadA = await mkLead(sA.id);
      const rA = await dispatchLeadToCpaNetwork(leadA.id, fakeFetch);
      const callA = calls.splice(0);
      // stream B overrides the channel → only Yuboraman (default URL), stream_id 905703, no 100k call
      const leadB = await mkLead(sB.id, sB.streamCode);
      const rB = await dispatchLeadToCpaNetwork(leadB.id, fakeFetch);
      const callB = calls.splice(0);
      const rBdup = await dispatchLeadToCpaNetwork(leadB.id, fakeFetch);
      const callBdup = calls.splice(0);
      // product → Targenix without URL: failure logged, nothing sent; with URL: only Targenix
      await db.update(externalCpaProducts).set({ deliveryChannel: 'targenix' }).where(eq(externalCpaProducts.productId, prod.id));
      const leadT = await mkLead(null);
      const rTnoUrl = await dispatchLeadToCpaNetwork(leadT.id, fakeFetch);
      const callTnoUrl = calls.splice(0);
      await db.update(externalCpaProducts).set({ targenixUrl: 'https://app.targenix.uz/api/webhooks/ingest/abc123' }).where(eq(externalCpaProducts.productId, prod.id));
      const rT = await dispatchLeadToCpaNetwork(leadT.id, fakeFetch);
      const callT = calls.splice(0);
      // stream A has no channel override → follows the product (Targenix) with its own stream_id
      const leadA2 = await mkLead(sA.id);
      await dispatchLeadToCpaNetwork(leadA2.id, fakeFetch);
      const callA2 = calls.splice(0);
      // failing webhook → 'failed' delivery, order untouched
      await db.update(externalCpaProducts).set({ targenixUrl: 'https://targenix-fail.example/in' }).where(eq(externalCpaProducts.productId, prod.id));
      const leadF = await mkLead(null);
      const rF = await dispatchLeadToCpaNetwork(leadF.id, fakeFetch);
      calls.splice(0);
      const [leadFAfter] = await db.select().from(leads).where(eq(leads.id, leadF.id));

      // landing: stream A shows its own cover + template; stream B its cover; product page unchanged
      invalidateLandingCache('test 101');
      const landA = await loadPublicLandingByStream(sA.streamCode);
      const landB = await loadPublicLandingByStream(sB.streamCode);
      const landSlug = await loadPublicLandingBySlug(prod.slug, 'promo');
      const pA = (landA.body as any).product;
      const pB = (landB.body as any).product;
      const pS = (landSlug.body as any).product;

      await db.delete(leads).where(eq(leads.productId, prod.id));
      await db.delete(ownerStreams).where(eq(ownerStreams.productId, prod.id));
      await db.delete(products).where(eq(products.id, prod.id));
      await db.delete(cpaNetworks).where(eq(cpaNetworks.id, net.id));
      invalidateLandingCache('test 101 end');

      assert(
        binding.deliveryChannel === 'site' && binding.yuboramanUrl === '' && binding.targenixUrl === '' &&
          resolveDeliveryChannel('site', null) === 'site' && resolveDeliveryChannel('targenix', 'yuboraman') === 'yuboraman' &&
          resolveDeliveryChannel(undefined, 'default') === 'site' &&
          rA.status === 'sent' && callA.length === 1 && callA[0].url === HUNDREDK_TARGET_ENDPOINT && callA[0].body?.stream_id === 805702 &&
          rB.status === 'sent' && callB.length === 1 && callB[0].url === YUBORAMAN_WEBHOOK_URL && callB[0].body?.stream_id === 905703 &&
          callB[0].body?.phone === '+998901110002' && callB[0].body?.stream === sB.streamCode &&
          rBdup.duplicate === true && callBdup.length === 0 &&
          rTnoUrl.status === 'failed' && callTnoUrl.length === 0 &&
          rT.status === 'sent' && callT.length === 1 && callT[0].url.startsWith('https://app.targenix.uz/') && callT[0].body?.stream_id === 111111 &&
          callT[0].body?.pixel_id === undefined &&
          callA2.length === 1 && callA2[0].url.startsWith('https://app.targenix.uz/') && callA2[0].body?.stream_id === 805702 &&
          rF.status === 'failed' && leadFAfter.cpaStatus === 'failed' && leadFAfter.status === 'Yangi' &&
          pA.mainImage === 'https://img.example/a.jpg' && pA.landingTemplate === 'blue-pro' &&
          pB.mainImage === '/uploads/b.webp' && pB.landingTemplate === 'organik' &&
          pS.mainImage === 'https://img.example/main.jpg' && pS.landingTemplate === 'organik' &&
          normalizeCoverImage('javascript:alert(1)') === undefined && normalizeCoverImage('') === null &&
          normalizeStreamIdOverride('80 5') === undefined && normalizeStreamIdOverride('805702') === '805702',
        'Test 101: delivery channel — exactly one of site CPA / Yuboraman.uz / Targenix, stream overrides (stream_id, channel, cover image, template), no duplicates, product page unchanged'
      );
    }

    // 102. Manual landing light/dark mode: stream → product → 'dark' (never the visitor's OS mode)
    {
      const sfx = crypto.randomBytes(3).toString('hex');
      // product inserted without the new column → default 'dark'
      const [pDef] = await db.insert(products).values({
        uuid: `prod-th-${crypto.randomUUID()}`, title: 'Rejim test', slug: `th-${sfx}`, description: 'x', mainImage: 'https://img.example/m.jpg',
        originalPrice: 200000, discountPrice: 149000, productType: 'cpa', isPublished: true,
      } as any).returning();
      const [pLight] = await db.insert(products).values({
        uuid: `prod-thl-${crypto.randomUUID()}`, title: 'Rejim test L', slug: `thl-${sfx}`, description: 'x', mainImage: 'https://img.example/l.jpg',
        originalPrice: 200000, discountPrice: 149000, productType: 'cpa', isPublished: true, landingTheme: 'light',
      } as any).returning();
      const mkStream = async (productId: number, code: string, extra: Record<string, unknown>) =>
        (await db.insert(ownerStreams).values({
          uuid: `own-${crypto.randomUUID()}`, streamCode: code, productId, name: code, socialNetworkName: 'Telegram',
          socialUrl: 'https://t.me/x', ctaButtonText: 'Kanal', ...extra,
        } as any).returning())[0];
      const sNone = await mkStream(pLight.id, `thn${sfx}`, {});
      const sDark = await mkStream(pLight.id, `thd${sfx}`, { landingTheme: 'dark' });
      const sLight = await mkStream(pDef.id, `thl${sfx}`, { landingTheme: 'light' });
      invalidateLandingCache('test 102');
      const lDef = await loadPublicLandingBySlug(pDef.slug, 'promo');
      const lLight = await loadPublicLandingBySlug(pLight.slug, 'promo');
      const lNone = await loadPublicLandingByStream(sNone.streamCode);
      const lDark = await loadPublicLandingByStream(sDark.streamCode);
      const lStreamLight = await loadPublicLandingByStream(sLight.streamCode);
      // client-side reload of /promo/:slug?stream=CODE applies the same overrides
      const clientApplied = applyStreamOverrides(
        (lLight.body as any).product,
        (lDark.body as any).streamOverrides
      );
      await db.delete(ownerStreams).where(eq(ownerStreams.productId, pDef.id));
      await db.delete(ownerStreams).where(eq(ownerStreams.productId, pLight.id));
      await db.delete(products).where(eq(products.id, pDef.id));
      await db.delete(products).where(eq(products.id, pLight.id));
      invalidateLandingCache('test 102 end');

      assert(
        pDef.landingTheme === 'dark' &&
          (lDef.body as any).product.landingTheme === 'dark' &&
          (lLight.body as any).product.landingTheme === 'light' &&
          (lNone.body as any).product.landingTheme === 'light' && !(lNone.body as any).streamOverrides &&
          (lDark.body as any).product.landingTheme === 'dark' && (lDark.body as any).streamOverrides?.landingTheme === 'dark' &&
          (lStreamLight.body as any).product.landingTheme === 'light' &&
          (lStreamLight.body as any).product.mainImage === 'https://img.example/m.jpg' &&
          clientApplied.landingTheme === 'dark' &&
          resolveLandingTheme(undefined) === 'dark' && resolveLandingTheme('light') === 'light' &&
          resolveLandingTheme('light', 'dark') === 'dark' && resolveLandingTheme('dark', 'light') === 'light' &&
          resolveLandingTheme('light', '') === 'light' && resolveLandingTheme('bogus', 'bogus') === 'dark' &&
          normalizeStreamLandingTheme('default') === null && normalizeLandingTheme('LIGHT') === 'light',
        "Test 102: landing mode — product default 'dark', product 'light', stream override wins (server + client), empty stream = product's mode"
      );
    }

    // 103. Admin product card: real stock / sales only (no placeholder "Zaxira: 50 · Sotuv: 0")
    {
      const bound = { isActive: true, externalFlowId: '805702' };
      const sent = (cpaStatus: string, status = 'Yangi', count = 1, units = 1) => ({ status, cpaStatus, count, units });
      const noStream = computeProductCardStats({ stockManual: null, binding: { isActive: true, externalFlowId: '' }, streamIdOverrides: 0, leads: [sent('sent')] });
      const streamOnly = computeProductCardStats({ stockManual: null, binding: { isActive: true, externalFlowId: ' ' }, streamIdOverrides: 1, leads: [sent('approved', 'Yangi', 2, 3)] });
      const noneSent = computeProductCardStats({ stockManual: null, binding: bound, streamIdOverrides: 0, leads: [sent('none')] });
      const real = computeProductCardStats({
        stockManual: 12, binding: bound, streamIdOverrides: 0,
        leads: [sent('approved', 'Yangi', 2, 2), sent('cancelled'), sent('sent', 'Yakunlandi', 1, 3), sent('pending')],
      });
      const zeroReal = computeProductCardStats({ stockManual: null, binding: bound, streamIdOverrides: 0, leads: [sent('pending')] });
      const paused = computeProductCardStats({ stockManual: null, binding: { isActive: false, externalFlowId: '805702' }, streamIdOverrides: 0, leads: [] });
      const site = computeProductCardStats({ stockManual: 0, binding: null, streamIdOverrides: 0, leads: [sent('none', 'Tasdiqlandi', 1, 4), sent('none')] });
      assert(
        noStream.sales === null && noStream.missingStreamId && noStream.stock === null &&
          streamOnly.sales === 3 && streamOnly.salesSource === 'cpa' &&
          noneSent.sales === null && !noneSent.missingStreamId &&
          real.sales === 5 && real.stock === 12 &&
          zeroReal.sales === 0 &&
          paused.sales === null && paused.stock === null && !paused.externalCpa &&
          site.sales === 4 && site.salesSource === 'site' && site.stock === 0 &&
          parseOptionalStock('') === null && parseOptionalStock(null) === null && parseOptionalStock('7') === 7 &&
          parseOptionalStock(-1) === undefined && parseOptionalStock('abc') === undefined,
        'Test 103: product card stats — stock only when entered, CPA sales only with stream_id + real network data, no placeholder 50 / 0'
      );
    }

    // 104. Catalog delivery fee / time and support contacts: product override → Settings → default
    {
      const defaults = { catalogDeliveryFee: 30000, catalogDeliveryTime: 'Odatda 2–4 kun', supportTelegram: '@shop_help', supportPhone: '', supportHours: '' };
      const inherit = resolveCatalogDelivery({ deliveryFeeOverride: null, deliveryTime: null }, defaults);
      const freeOwn = resolveCatalogDelivery({ deliveryFeeOverride: 0, deliveryTime: 'Ertaga' }, defaults);
      const emptyDefaults = resolveCatalogDelivery(null, { catalogDeliveryFee: 0, catalogDeliveryTime: '' });
      const support = resolveCatalogSupport({ supportPhone: '+998 90 123 45 67' }, defaults);
      const none = resolveCatalogSupport({}, { supportTelegram: '', supportPhone: '', supportHours: '' });
      assert(
        inherit.fee === 30000 && inherit.time === 'Odatda 2–4 kun' &&
          freeOwn.fee === 0 && freeOwn.time === 'Ertaga' &&
          emptyDefaults.fee === 0 && emptyDefaults.time === 'Odatda 1–3 kun' &&
          parseOptionalDeliveryFee('') === null && parseOptionalDeliveryFee('0') === 0 && parseOptionalDeliveryFee('25 000') === 25000 &&
          parseOptionalDeliveryFee(-5) === undefined && parseOptionalDeliveryFee('abc') === undefined &&
          normalizeTelegramLink('@shop_help') === 'https://t.me/shop_help' && normalizeTelegramLink('https://evil.com/x') === null &&
          normalizeTelegramLink('') === '' &&
          normalizeSupportPhone('+998 (90) 123-45-67') === '+998 (90) 123-45-67' && normalizeSupportPhone('12ab') === null &&
          phoneHref('+998 90 123 45 67') === 'tel:+998901234567' &&
          support.telegramUrl === 'https://t.me/shop_help' && support.telegramLabel === '@shop_help' &&
          support.phoneHref === 'tel:+998901234567' && support.hours === '' && support.hasAny &&
          !none.hasAny && none.telegramUrl === '' && none.phone === '' &&
          isCatalogInStock({ inStock: false }) === false && isCatalogInStock({}) === true,
        'Test 104: catalog delivery (override / Settings / default, 0 = Bepul) and support contacts (t.me / tel:, empty hidden)'
      );
    }

    // 105. "Sizga ham yoqishi mumkin": no current product, same category in stock (discount, newest), max 8, fill
    {
      const item = (id: number, category: string, extra: Record<string, unknown> = {}) => ({
        id, category, inStock: true, discountPercent: 0, popularity: 0, createdAt: `2026-01-${String(id).padStart(2, '0')}T00:00:00Z`, ...extra,
      });
      const items = [
        item(1, 'Poyabzal'),
        item(2, 'Poyabzal'),
        item(3, 'Poyabzal', { discountPercent: 20 }),
        item(7, 'Poyabzal', { discountPercent: 40, createdAt: '2025-12-01T00:00:00Z' }),
        item(4, 'poyabzal ', { inStock: false }),
        item(8, 'Kiyim', { inStock: false, popularity: 999 }),
        item(5, 'Kiyim', { popularity: 50 }),
        item(6, 'Kiyim', { popularity: 5, discountPercent: 30 }),
        ...Array.from({ length: 10 }, (_, i) => item(20 + i, 'Uy')),
      ];
      const recs = pickCatalogRecommendations({ id: 1, category: 'Poyabzal' }, items, 8);
      const ids = recs.map(r => r.id);
      const noCat = pickCatalogRecommendations({ id: 5, category: '' }, items, 8);
      assert(
        recs.length === 8 && !ids.includes(1) && ids[0] === 3 && ids[1] === 7 && ids[2] === 2 && ids[3] === 5 && ids[4] === 6 &&
          ids.indexOf(4) === -1 && ids.indexOf(8) === -1 &&
          noCat.length === 8 && !noCat.some(r => r.id === 5 || r.id === 8 || r.id === 4) && noCat[0].id === 6 &&
          pickCatalogRecommendations({ id: 9, category: 'Poyabzal' }, [item(9, 'Poyabzal')], 8).length === 0 &&
          pickCatalogRecommendations({ id: 4, category: 'Poyabzal' }, items, 8).every(r => r.id !== 4),
        'Test 105: catalog recommendations — current product excluded, same category in stock first (discount → newest), in-stock popular fill, no sold-out, limit 8'
      );
    }

    // 106. Archived / test orders are kept but excluded from statistics; partner stock = stock_manual only
    {
      assert(
        leadBucketOf({ archivedAt: null, isTest: false }) === 'active' &&
          leadBucketOf({ archivedAt: new Date(), isTest: false }) === 'archived' &&
          leadBucketOf({ archivedAt: new Date(), isTest: true }) === 'test' &&
          normalizeLeadBucket('archived') === 'archived' && normalizeLeadBucket('x') === 'active' &&
          isStatisticsLead({ archivedAt: null, isTest: false }) && !isStatisticsLead({ archivedAt: '2026-01-01', isTest: false }) &&
          !isStatisticsLead({ archivedAt: null, isTest: true }) &&
          partnerVisibleStock(null) === null && partnerVisibleStock(undefined) === null && partnerVisibleStock(0) === 0 &&
          partnerVisibleStock(12) === 12,
        'Test 106: lead buckets (active / archived / test) and partner stock from stock_manual (no fake 50)'
      );
    }

    // 107. Home page layout: 3 modes, banner product (chosen → discounted → newest), settings validation
    {
      const card = (id: number, extra: Record<string, unknown> = {}) => ({
        id, originalPrice: 100, discountPrice: 100, discountPercent: 0, inStock: true, category: '', ...extra,
      });
      const items = [
        card(9, { inStock: false, originalPrice: 200, discountPercent: 50 }),
        card(8),
        card(7, { originalPrice: 150, discountPercent: 33, category: 'Kiyim' }),
        card(6, { category: 'kiyim ' }),
        card(5, { category: 'Uy' }),
      ];
      const invalid = await updateSiteSettings({ homeLayout: 'giant-banner' });
      const badId = await updateSiteSettings({ homeHeroProductId: -3 });
      const saved = await updateSiteSettings({ homeLayout: 'minimal', homeHeroProductId: '5', homeHeroCta: '  Xarid qilish  ' });
      const reset = await updateSiteSettings({ homeLayout: 'split', homeHeroProductId: null, homeHeroCta: '' });
      assert(
        normalizeHomeLayout('slider') === 'slider' && normalizeHomeLayout('x') === 'split' && normalizeHomeLayout(undefined) === 'split' &&
          parseHeroProductId('') === null && parseHeroProductId('12') === 12 && parseHeroProductId('abc') === undefined &&
          pickHomeHeroProduct(items, 5)?.id === 5 &&
          pickHomeHeroProduct(items, 999)?.id === 7 &&
          pickHomeHeroProduct(items, null)?.id === 7 &&
          pickHomeHeroProduct(items.filter(p => p.id !== 7), null)?.id === 8 &&
          pickHomeHeroProduct([], null) === null &&
          pickHomeSlides(items, 3).map(p => p.id).join(',') === '7,8,6' &&
          catalogCategories(items).join('|') === 'Kiyim|Uy' &&
          'error' in invalid && 'error' in badId &&
          'settings' in saved && saved.settings.homeLayout === 'minimal' && saved.settings.homeHeroProductId === 5 &&
          saved.settings.homeHeroCta === 'Xarid qilish' &&
          'settings' in reset && reset.settings.homeLayout === 'split' && reset.settings.homeHeroProductId === null &&
          reset.settings.homeHeroCta === 'Buyurtma berish',
        'Test 107: home page layout — split / slider / minimal, banner product fallback, settings validation and defaults'
      );
    }

    // 108. Statistics card → orders filter: single status, "all" and the confirmed group (confirmed + delivery + completed)
    {
      const group = ['Yangi', 'Tasdiqlandi', 'Yetkazishga berildi', 'Yakunlandi', 'Bekor qilindi'].filter(st =>
        leadMatchesStatusFilter(st, CONFIRMED_STATUS_GROUP)
      );
      const exported = filterLeadsForExport(
        [
          { id: 1, status: 'Tasdiqlandi' },
          { id: 2, status: 'Yakunlandi' },
          { id: 3, status: 'Bekor qilindi' },
          { id: 4, status: 'Yangi' },
        ] as any,
        { status: CONFIRMED_STATUS_GROUP }
      );
      assert(
        group.join('|') === 'Tasdiqlandi|Yetkazishga berildi|Yakunlandi' &&
          leadMatchesStatusFilter('Bekor qilindi', 'Bekor qilindi') && !leadMatchesStatusFilter('Yangi', 'Bekor qilindi') &&
          leadMatchesStatusFilter('Yangi', 'all') && leadMatchesStatusFilter('Yangi', '') &&
          exported.map((l: any) => l.id).join(',') === '1,2',
        'Test 108: orders status filter — single status, all, and the "confirmed" group used by the statistics cards'
      );
    }

    // 109. Sotuvchi.com: phone / region_id / payload, `code` branching (201, 409, 422, 404, 429), HMAC webhook,
    //      event_id dedupe, status mapping, orders back-sync; 100k.uz and Alijahon.uz keep their own paths
    {
      const pure =
        sotuvchiPhone('+998 (90) 123-45-67') === '998901234567' && sotuvchiPhone('901234567') === '998901234567' &&
        sotuvchiRegionId('Toshkent shahri') === 12 && sotuvchiRegionId('Toshkent viloyati') === 13 &&
        sotuvchiRegionId('Farg‘ona viloyati') === 3 && sotuvchiRegionId('Qoraqalpog‘iston — Nókis qalası') === 8 &&
        sotuvchiRegionId('Xorazm viloyati') === 14 && sotuvchiRegionId('Самарканд') === 9 && sotuvchiRegionId('Andijon') === 1 &&
        sotuvchiRegionId('Surxondaryo viloyati') === 11 && sotuvchiRegionId('Sirdaryo viloyati') === 10 && sotuvchiRegionId('') === null &&
        isSotuvchiNetwork({ slug: 'sotuvchi' }) && isSotuvchiNetwork({ slug: 'x', apiUrl: 'https://sotuvchi.com/api/v2/order' }) &&
        !isSotuvchiNetwork({ slug: '100k' }) && !isSotuvchiNetwork({ slug: 'alijahon', apiUrl: 'https://alijahon.uz/api/order' }) &&
        retryAfterMs('3') === 3000 && retryAfterMs('') === null && retryAfterMs('999', 30000) === 30000;
      const pay = buildSotuvchiOrderPayload({ offerId: '512', phone: '+998901234567', name: 'Ali', stream: 'abc', externalId: 'uuid-1', region: 'Buxoro viloyati', clickId: 'ck', fbp: '', ip: '1.2.3.4' });
      const badOffer = buildSotuvchiOrderPayload({ offerId: 'OFF-1', phone: '+998901234567' });
      const created = interpretSotuvchiOrderResponse(201, '{"ok":true,"id":777,"warnings":["region_guessed"]}');
      const dup = interpretSotuvchiOrderResponse(409, '{"ok":false,"code":"duplicate_order","message":"exists","id":777}');
      const stopped = interpretSotuvchiOrderResponse(422, '{"ok":false,"code":"offer_stopped","message":"stopped"}');
      const badPhone = interpretSotuvchiOrderResponse(422, '{"ok":false,"code":"invalid_phone","message":"bad"}');
      const notFound = interpretSotuvchiOrderResponse(404, '{"ok":false,"code":"offer_not_found"}');
      const limited = interpretSotuvchiOrderResponse(429, '{"ok":false,"code":"rate_limited"}');
      const mapping =
        sotuvchiStatusUpdate('new', 'Yangi', 0, null)?.leadStatus === 'Yangi' &&
        sotuvchiStatusUpdate('confirmed', 'Yangi', 0, null)?.leadStatus === 'Tasdiqlandi' &&
        sotuvchiStatusUpdate('sent', 'Tasdiqlandi', 0, null)?.leadStatus === 'Yetkazishga berildi' &&
        sotuvchiStatusUpdate('delivered', 'Yetkazishga berildi', 0, null)?.leadStatus === 'Yakunlandi' &&
        sotuvchiStatusUpdate('paid', 'Yakunlandi', 0, 45000)?.payout === 45000 &&
        sotuvchiStatusUpdate('returned', 'Yakunlandi', 9, null)?.leadStatus === 'Bekor qilindi' &&
        sotuvchiStatusUpdate('trash', 'Yangi', 0, null)?.cpaStatus === 'cancelled' &&
        sotuvchiStatusUpdate(null, 'Yangi', 0, null) === null && sotuvchiStatusUpdate('sent', 'Yakunlandi', 0, null)?.leadStatus === 'Yakunlandi';
      const body = '{"event":"webhook.test","event_id":"e1"}';
      const sig = signSotuvchiBody(body, 'whsec');
      const sigOld = signSotuvchiBody(body, 'whsec', Math.floor(Date.now() / 1000) - 600);
      const sigChecks =
        verifySotuvchiSignature(body, sig, 'whsec').ok && !verifySotuvchiSignature(body + ' ', sig, 'whsec').ok &&
        !verifySotuvchiSignature(body, sig, 'other').ok && !verifySotuvchiSignature(body, sigOld, 'whsec').ok &&
        !verifySotuvchiSignature(body, 't=1,v1=zz', 'whsec').ok && !verifySotuvchiSignature(body, sig, '').ok;
      const vS = validateCpaNetworkInput({ name: 'Sotuvchi.com', slug: 'sotuvchi', mode: 'api', apiUrl: '', authType: 'none', authToken: 'sk-live-1', webhookSecret: 'whsec' });
      const vSnoKey = validateCpaNetworkInput({ name: 'Sotuvchi.com', slug: 'sotuvchi', mode: 'api', apiUrl: '' });
      const vAlij = validateCpaNetworkInput({ name: 'Alijahon.uz', slug: 'alijahon', mode: 'api', apiUrl: 'https://alijahon.uz/api/order', authType: 'api_key', authHeaderName: 'X-Api-Key', authToken: 'tok' });

      // DB: dispatch → 201 id saved; 409 → "accepted", not resent; webhook signature / dedupe / statuses; back-sync
      const suffix = crypto.randomBytes(3).toString('hex');
      const [net] = await db.insert(cpaNetworks).values({
        slug: `sotuvchi-t${suffix}`, name: 'Sotuvchi test', mode: 'api', isEnabled: true, apiUrl: SOTUVCHI_ORDER_URL,
        httpMethod: 'POST', bodyFormat: 'json', authType: 'bearer', authToken: 'sk-test-9', webhookSecret: 'whsec-9',
        fieldMapping: '{}', extraParams: '{}', phoneFormat: '998', postbackSecret: generatePostbackSecret(), notes: '',
      } as any).returning();
      const [prod] = await db.insert(products).values({
        uuid: `prod-sot-${crypto.randomUUID()}`, title: 'Sotuvchi test', slug: `sot-${suffix}`, description: 'x', mainImage: '',
        originalPrice: 300000, discountPrice: 199000, productType: 'cpa',
      } as any).returning();
      await db.insert(externalCpaProducts).values({ productId: prod.id, networkId: net.id, offerId: '512', externalFlowId: 'strm7', streamUrl: '', expectedPayout: 30000 } as any);
      const mkLead = async (tag: string) =>
        (await db.insert(leads).values({
          leadUuid: `sot-lead-${tag}-${suffix}`, customerName: 'Sot Test', phoneNumber: '+998901112233', region: 'Toshkent viloyati', productId: prod.id,
          productTitleSnapshot: prod.title, productSubdomain: prod.slug, originalPriceSnapshot: 300000, discountPriceSnapshot: 199000,
          status: 'Yangi', clickId: `cksot${tag}${suffix}`, cpaNetworkId: net.id, cpaStatus: 'pending', fbclid: 'fbx', fbp: 'fb.1.1.2', fbc: 'fb.1.1.fbx',
          landingPage: 'https://shop.example/promo/x', ipAddress: '5.6.7.8', userAgent: 'UA/1', metaCampaignId: 'c1', metaAdsetId: 's1', metaAdId: 'a1', utmSource: 'facebook',
        } as any).returning())[0];
      const leadA = await mkLead('a');
      const leadB = await mkLead('b');
      const calls: { url: string; init: any }[] = [];
      const fetchSeq = (answers: [number, string, Record<string, string>?][]) =>
        (async (url: any, init: any) => {
          calls.push({ url: String(url), init });
          const [st, txt, hdr] = answers.shift()!;
          return new Response(txt, { status: st, headers: hdr || {} });
        }) as unknown as typeof fetch;
      const rA = await dispatchLeadToCpaNetwork(leadA.id, fetchSeq([[429, '{"ok":false,"code":"rate_limited"}', { 'Retry-After': '0' }], [201, `{"ok":true,"id":9${suffix.length}01}`]]));
      const sentBody = JSON.parse(calls[1].init.body);
      const auth = calls[1].init.headers.Authorization;
      const [afterA] = await db.select().from(leads).where(eq(leads.id, leadA.id));
      const [delA] = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.leadId, leadA.id));
      const callsBefore = calls.length;
      const rAgain = await dispatchLeadToCpaNetwork(leadA.id, fetchSeq([[500, '{}']]));
      const notResent = calls.length === callsBefore && rAgain.duplicate === true;
      const rB = await dispatchLeadToCpaNetwork(leadB.id, fetchSeq([[409, '{"ok":false,"code":"duplicate_order","message":"x"}']]));
      const [afterB] = await db.select().from(leads).where(eq(leads.id, leadB.id));
      const [delB] = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.leadId, leadB.id));
      const leadC = await mkLead('c');
      const rC = await dispatchLeadToCpaNetwork(leadC.id, fetchSeq([[422, '{"ok":false,"code":"offer_stopped","message":"stopped"}']]));
      const [netAfterStop] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, net.id));
      const orderIdA = afterA.cpaExternalOrderId!;

      const send = async (payload: Record<string, unknown>, secret = 'whsec-9', t?: number) => {
        const raw = JSON.stringify(payload);
        const r = await receiveSotuvchiWebhook({ slug: net.slug, rawBody: Buffer.from(raw), signature: signSotuvchiBody(raw, secret, t) });
        if (r.process) await r.process();
        return r;
      };
      const unsigned = await receiveSotuvchiWebhook({ slug: net.slug, rawBody: Buffer.from('{"event":"webhook.test"}'), signature: undefined });
      const wrongSig = await send({ event: 'webhook.test', event_id: `w0-${suffix}` }, 'bad-secret');
      const stale = await send({ event: 'webhook.test', event_id: `w00-${suffix}` }, 'whsec-9', Math.floor(Date.now() / 1000) - 400);
      const testEv = await send({ event: 'webhook.test', event_id: `w1-${suffix}` });
      const conf = await send({ event: 'order.status_changed', event_id: `w2-${suffix}`, data: { order_id: String(orderIdA), status: 'confirmed', previous_status: 'new' } });
      const [afterConf] = await db.select().from(leads).where(eq(leads.id, leadA.id));
      const again = await send({ event: 'order.status_changed', event_id: `w2-${suffix}`, data: { order_id: String(orderIdA), status: 'cancelled' } });
      const [afterAgain] = await db.select().from(leads).where(eq(leads.id, leadA.id));
      await send({ event: 'order.status_changed', event_id: `w3-${suffix}`, order_id: String(orderIdA), status: null });
      const [afterNull] = await db.select().from(leads).where(eq(leads.id, leadA.id));
      await send({ event: 'order.status_changed', event_id: `w4-${suffix}`, order_id: String(orderIdA), status: 'paid', pay_for: 42000, substatus: 'ok' });
      const [afterPaid] = await db.select().from(leads).where(eq(leads.id, leadA.id));
      await send({ event: 'offer.status_changed', event_id: `w5-${suffix}`, offer_id: 512, accepting_orders: false, status: 'stopped' });
      await send({ event: 'offer.price_changed', event_id: `w6-${suffix}`, offer_id: 512, price: 210000, previous_price: 199000, pay_for: 40000, previous_pay_for: 42000 });
      const vid = await send({ event: 'ad.video_requested', event_id: `w7-${suffix}` });
      const [netAlerts] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, net.id));
      const events = await db.select().from(cpaWebhookEvents).where(eq(cpaWebhookEvents.networkId, net.id));

      // back-sync: two pages, order id as a NUMBER, the newest updated_at becomes the cursor
      const syncFetch = fetchSeq([
        [200, JSON.stringify({ data: [{ id: Number(orderIdA), status: 'returned', updated_at: '2026-12-01T10:00:00Z' }], next_cursor: 'p2' })],
        [200, JSON.stringify({ data: [{ id: 123456789, status: 'new', updated_at: '2026-12-02T10:00:00Z' }], next_cursor: null })],
      ]);
      const sync = await syncSotuvchiOrders(netAlerts, syncFetch);
      const syncUrls = calls.slice(-2).map(c => c.url);
      const [afterSync] = await db.select().from(leads).where(eq(leads.id, leadA.id));
      const [netSynced] = await db.select().from(cpaNetworks).where(eq(cpaNetworks.id, net.id));

      await db.delete(cpaWebhookEvents).where(eq(cpaWebhookEvents.networkId, net.id));
      await db.delete(integrationLogs).where(eq(integrationLogs.integrationKey, `b:${prod.id}`));
      await db.delete(cpaDeliveries).where(eq(cpaDeliveries.networkId, net.id));
      for (const l of [leadA, leadB, leadC]) await db.delete(leads).where(eq(leads.id, l.id));
      await db.delete(externalCpaProducts).where(eq(externalCpaProducts.productId, prod.id));
      await db.delete(products).where(eq(products.id, prod.id));
      await db.delete(cpaNetworks).where(eq(cpaNetworks.id, net.id));

      const checks: [boolean, string][] = [
        [pure, 'pure helpers'],
        [pay.payload?.offer_id === 512 && pay.payload?.phone === '998901234567' && pay.payload?.region_id === 2 && pay.payload?.stream === 'abc' && pay.payload?.external_id === 'uuid-1' && !('fbp' in (pay.payload || {})) && Boolean(badOffer.error), 'payload'],
        [created.outcome === 'created' && created.externalId === '777' && created.warnings[0] === 'region_guessed' && dup.outcome === 'duplicate' && stopped.offerStopped && stopped.outcome === 'failed' && badPhone.code === 'invalid_phone' && notFound.code === 'offer_not_found' && limited.rateLimited, 'codes'],
        [mapping, 'status mapping'],
        [sigChecks, 'signature'],
        [vS.values?.authType === 'bearer' && vS.values?.apiUrl === SOTUVCHI_ORDER_URL && Boolean(vSnoKey.error) && vAlij.values?.authType === 'api_key' && vAlij.values?.apiUrl === 'https://alijahon.uz/api/order', 'validation'],
        [rA.status === 'sent' && calls[0].url === SOTUVCHI_ORDER_URL && auth === 'Bearer sk-test-9' && !calls[1].init.body.includes('sk-test-9') && !delA.requestSummary.includes('sk-test-9') && !delA.requestSummary.includes('901112233'), 'dispatch auth/log'],
        [sentBody.offer_id === 512 && sentBody.phone === '998901112233' && sentBody.stream === 'strm7' && sentBody.region_id === 13 && sentBody.external_id === leadA.leadUuid && sentBody.click_id === leadA.clickId && sentBody.fbp === 'fb.1.1.2' && sentBody.fbc === 'fb.1.1.fbx' && sentBody.client_ua === 'UA/1' && sentBody.event_source_url === 'https://shop.example/promo/x' && sentBody.ad_id === 'a1' && sentBody.campaign_id === 'c1' && sentBody.adset_id === 's1' && sentBody.ip === '5.6.7.8', 'dispatch body'],
        [afterA.cpaStatus === 'sent' && Boolean(orderIdA) && delA.externalOrderId === orderIdA && notResent, 'dispatch saved id / no resend'],
        [rB.status === 'sent' && rB.duplicate === true && afterB.cpaStatus === 'sent' && delB.status === 'sent' && /allaqachon/.test(delB.errorMessage), '409 duplicate'],
        [rC.status === 'failed' && /offer_stopped|to‘xtatilgan/.test(String(rC.error)) && /offer_stopped/.test(netAfterStop.alerts), '422 offer_stopped alert'],
        [unsigned.httpStatus === 401 && wrongSig.httpStatus === 401 && stale.httpStatus === 401 && testEv.httpStatus === 200, 'webhook 401/200'],
        [conf.httpStatus === 200 && afterConf.status === 'Tasdiqlandi' && afterConf.cpaStatus === 'approved' && afterConf.cpaExternalStatus === 'confirmed', 'order.status_changed'],
        [again.httpStatus === 200 && (again.body as any).duplicate === true && afterAgain.status === 'Tasdiqlandi', 'event_id dedupe'],
        [afterNull.status === 'Tasdiqlandi' && afterNull.cpaExternalStatus === 'confirmed', 'status null = no change'],
        [afterPaid.status === 'Yakunlandi' && afterPaid.cpaPayout === 42000 && /substatus/.test(afterPaid.cpaStatusNote || ''), 'paid + pay_for'],
        [/offer_stopped/.test(netAlerts.alerts) && /price_changed/.test(netAlerts.alerts) && vid.httpStatus === 200 && events.length >= 7 && events.every(e => e.status !== 'received'), 'offer events / alerts'],
        [sync.ok && sync.pages === 2 && sync.received === 2 && sync.updated === 1 && sync.unmatched === 1 && afterSync.status === 'Bekor qilindi' && netSynced.syncCursor === '2026-12-02T10:00:00Z' && syncUrls[0].startsWith('https://apiv3.sotuvchi.com/api/v2/orders?') && syncUrls[0].includes('limit=200') && syncUrls[1].includes('cursor=p2'), 'back-sync'],
      ];
      const failed = checks.filter(c => !c[0]).map(c => c[1]);
      assert(failed.length === 0, `Test 109: Sotuvchi.com — Bearer order send (201 / 409 / 422 / 429), region_id, signed webhooks with event_id dedupe, status mapping, back-sync${failed.length ? ` [FAILED: ${failed.join(', ')}]` : ''}`);
    }

    // 110. URL structure: /k/<number>, /<letter-code>, /oqim/<id>, 301 for old links, stream binding, RBAC
    {
      const pool = createPool();
      const checks: Array<[boolean, string]> = [];
      const sfx = crypto.randomBytes(3).toString('hex');
      const base = { description: 'x', mainImage: '', originalPrice: 200000, discountPrice: 150000 };
      const mk = async (vals: Record<string, any>) => (await db.insert(products).values({ ...base, ...vals } as any).returning())[0];
      const cleanupProducts: number[] = [];
      const cleanupAffiliates: number[] = [];
      const server = express();
      server.use(express.json());
      server.use(cookieParser());
      server.use('/api/partner', partnerRoutesForTest);
      server.use('/api/leads', leadRoutesForTest);
      server.use(legacyLinkRedirect());
      server.get('*', (_req, res) => res.status(200).send('spa'));
      const httpServer = server.listen(0);
      const port = (httpServer.address() as any).port;
      const url = (pth: string) => `http://127.0.0.1:${port}${pth}`;
      try {
        // --- generation + section isolation (DB trigger)
        const cat = await mk({ uuid: `prod-url-c-${sfx}`, title: 'URL katalog', slug: 'qolda-yozilgan', productType: 'catalog', isPublished: true });
        const cpa = await mk({ uuid: `prod-url-p-${sfx}`, title: 'URL cpa', slug: 'qolda-yozilgan-2', productType: 'cpa', isPublished: true, cpaEnabled: true });
        const cpa2 = await mk({ uuid: `prod-url-q-${sfx}`, title: 'URL cpa 2', slug: '', productType: 'cpa', isPublished: true, cpaEnabled: true });
        cleanupProducts.push(cat.id, cpa.id, cpa2.id);
        checks.push([isCatalogCode(cat.slug) && /^[a-z]{3}-[a-z]{3}$/.test(cpa.slug) && /^[a-z]{3}-[a-z]{3}$/.test(cpa2.slug) && cpa.slug !== cpa2.slug, 'auto codes (catalog number / CPA 3+3 letters, unique)']);
        await db.update(products).set({ slug: 'boshqa-kod' }).where(eq(products.id, cpa.id));
        const [cpaAfterEdit] = await db.select().from(products).where(eq(products.id, cpa.id));
        checks.push([cpaAfterEdit.slug === cpa.slug, 'manual code edit ignored (DB)']);
        let checkBlocked = false;
        try {
          await pool.query(`ALTER TABLE products DISABLE TRIGGER products_slug_guard`);
          await pool.query(`UPDATE products SET slug = 'harf-kod' WHERE id = $1`, [cat.id]);
        } catch {
          checkBlocked = true;
        } finally {
          await pool.query(`ALTER TABLE products ENABLE TRIGGER products_slug_guard`);
        }
        checks.push([checkBlocked, 'CHECK keeps catalog numeric / CPA letters']);
        // type switch: new code in the new section, old code kept as alias
        const switched = await mk({ uuid: `prod-url-s-${sfx}`, title: 'URL switch', slug: '', productType: 'cpa', isPublished: true });
        cleanupProducts.push(switched.id);
        const [asCatalog] = await db.update(products).set({ productType: 'catalog' }).where(eq(products.id, switched.id)).returning();
        const switchAlias = await db.select().from(productSlugAliases).where(eq(productSlugAliases.productId, switched.id));
        checks.push([isCatalogCode(asCatalog.slug) && switchAlias.some(a => a.slug === switched.slug), 'type switch → new code + alias']);

        // --- 301 redirects (query kept), old ad links with own-* streams
        await db.insert(productSlugAliases).values([
          { slug: `eski-promo-${sfx}`, productId: cpa.id },
          { slug: `eski-katalog-${sfx}`, productId: cat.id },
        ]);
        invalidateLandingCache('test 110');
        const get = (pth: string) => fetch(url(pth), { redirect: 'manual' });
        const r1 = await get(`/promo/eski-promo-${sfx}?stream=own-6ab402&utm_source=facebook&fbclid=FB1`);
        const r2 = await get(`/?p=eski-promo-${sfx}&stream=own-e99083&utm_campaign=c1`);
        const r3 = await get(`/shop/product/eski-katalog-${sfx}?utm_source=ig`);
        const r4 = await get(`/promo/${cpa.slug}?stream=5`);
        const r5 = await get(`/${cpa.slug}?stream=own-6ab402`);
        const r6 = await get(`/k/${cat.slug}`);
        const r7 = await get(`/eski-promo-${sfx}`);
        checks.push([
          r1.status === 301 && r1.headers.get('location') === `/${cpa.slug}?stream=own-6ab402&utm_source=facebook&fbclid=FB1` &&
            r2.status === 301 && r2.headers.get('location') === `/${cpa.slug}?stream=own-e99083&utm_campaign=c1` &&
            r3.status === 301 && r3.headers.get('location') === `/k/${cat.slug}?utm_source=ig` &&
            r4.status === 301 && r4.headers.get('location') === `/${cpa.slug}?stream=5` &&
            r7.status === 301 && r7.headers.get('location') === `/${cpa.slug}`,
          `301 old links → new code, query kept (${r1.status} ${r1.headers.get('location')} | ${r2.headers.get('location')} | ${r3.headers.get('location')})`,
        ]);
        checks.push([r5.status === 200 && r6.status === 200, 'canonical /<code> and /k/<number> not redirected']);
        const reserved = await get('/admin');
        checks.push([reserved.status === 200 && !isCpaCode('admin') && !isCpaCode('oqim') && isCpaCode('kjv-aqz') && !isCpaCode('abc1'), 'reserved words never a CPA code']);
        const ownUrl = buildOwnerStreamUrl({ origin: 'https://karvonshop.uz', productSlug: 'kjv-aqz', streamCode: 'own-6ab402' });
        checks.push([ownUrl === 'https://karvonshop.uz/kjv-aqz?stream=own-6ab402', 'own-* stream link in the new format']);
        const byOld = await loadPublicLandingBySlug(`eski-promo-${sfx}`, 'promo');
        checks.push([byOld.status === 200 && (byOld.body as any).product?.slug === cpa.slug, 'old slug served with the new code (SPA moves to it)']);

        // --- partner streams: sequential ids, no reuse, partner_id from the token
        const passHash = await bcrypt.hash('PartnerPass123!', 4);
        const mkAff = async (n: string) =>
          (await db.insert(affiliates).values({
            uuid: `aff-url-${n}-${sfx}`, fullName: `URL Partner ${n}`, username: `url_${n}_${sfx}`, email: `url_${n}_${sfx}@example.uz`,
            phone: '+998901230000', passwordHash: passHash, referralCode: `U${n.toUpperCase()}${sfx}`.slice(0, 12), status: 'ACTIVE',
          }).returning())[0];
        const affA = await mkAff('a');
        const affB = await mkAff('b');
        cleanupAffiliates.push(affA.id, affB.id);
        const tokA = await createPartnerSession(affA.id);
        const tokB = await createPartnerSession(affB.id);
        const createStream = async (tok: string, body: Record<string, unknown>) => {
          const r = await fetch(url('/api/partner/streams'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: JSON.stringify(body) });
          return { status: r.status, body: (await r.json()) as any };
        };
        const sA1 = await createStream(tokA, { productId: cpa.id, name: 'A birinchi', streamCode: '999999', id: 1, affiliateId: affB.id });
        const sB1 = await createStream(tokB, { productId: cpa.id, name: 'B birinchi' });
        const sA2 = await createStream(tokA, { productId: cpa.id, name: 'A qayta' });
        const sBad = await createStream(tokA, { productId: 99999999, name: 'Yo‘q mahsulot' });
        const ids = [sA1, sB1, sA2].map(x => Number(x.body?.stream?.id));
        checks.push([
          sA1.status === 201 && sB1.status === 201 && sA2.status === 201 &&
            ids[1] > ids[0] && ids[2] > ids[1] && new Set(ids).size === 3 &&
            sA1.body.stream.streamCode === String(ids[0]) && sA2.body.stream.streamCode === String(ids[2]) &&
            sA1.body.stream.affiliateId === affA.id && sB1.body.stream.affiliateId === affB.id && sA2.body.stream.productId === cpa.id,
          `2 partners same product + repeat → new sequential ids, body id/code/partner ignored (${ids.join(',')})`,
        ]);
        checks.push([sBad.status === 404, 'stream for a missing product refused']);
        const streamAudit = await db.select().from(auditLogs).where(and(eq(auditLogs.action, 'CREATE_PARTNER_STREAM'), eq(auditLogs.targetId, String(ids[0]))));
        checks.push([streamAudit.length === 1, 'stream creation audited']);
        const byId = await loadPublicLandingByStream(String(ids[1]));
        checks.push([byId.status === 200 && (byId.body as any).product?.id === cpa.id, '/oqim/<id> opens the stream product']);

        // --- click + order bound through the stream id (partner_id + product_id)
        const submit = async (stream: string, productId: number, ip: string) => {
          const phone = `+99890${String(Math.floor(1000000 + Math.random() * 8999999))}`;
          const r = await fetch(url('/api/leads/submit'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
            body: JSON.stringify({ customerName: 'Url Test', phoneNumber: phone, productId, quantity: 1, formFillMs: 6000, stream, region: 'Toshkent shahri', landingPage: `https://karvonshop.uz/oqim/${stream}` }),
          });
          const body = (await r.json()) as any;
          const [lead] = await db.select().from(leads).where(eq(leads.phoneNumber, phone.replace('+', ''))).limit(1);
          const [lead2] = lead ? [lead] : await db.select().from(leads).where(eq(leads.phoneNumber, phone)).limit(1);
          return { status: r.status, body, lead: lead2 };
        };
        const okLead = await submit(String(ids[1]), cpa.id, `10.110.0.${Math.floor(Math.random() * 200) + 1}`);
        const wrongProduct = await submit(String(ids[1]), cpa2.id, `10.111.0.${Math.floor(Math.random() * 200) + 1}`);
        checks.push([
          Boolean(okLead.lead) && okLead.lead.streamId === ids[1] && okLead.lead.affiliateId === affB.id && okLead.lead.productId === cpa.id,
          `order bound via stream id → partner + product (${okLead.status} ${okLead.body?.error || ''})`,
        ]);
        checks.push([Boolean(wrongProduct.lead) && wrongProduct.lead.streamId === null && wrongProduct.lead.affiliateId === null, 'stream of another product → no attribution']);
        if (okLead.lead) await db.delete(leads).where(eq(leads.id, okLead.lead.id));
        if (wrongProduct.lead) await db.delete(leads).where(eq(leads.id, wrongProduct.lead.id));

        // --- RBAC: only SUPER_ADMIN / ADMIN manage products & codes
        const roleCheck = (role: string) => {
          let code = 0;
          let nexted = false;
          const res: any = { status: (c: number) => ((code = c), res), json: () => res };
          requireRole(...PRODUCT_MANAGER_ROLES)({ user: { role } } as any, res, () => { nexted = true; });
          return nexted ? 200 : code;
        };
        checks.push([roleCheck('SUPER_ADMIN') === 200 && roleCheck('ADMIN') === 200 && roleCheck('OPERATOR') === 403, 'RBAC: OPERATOR cannot manage products']);

        // SQL reserved list == TS list
        const sqlReserved = (await pool.query(`SELECT oms_reserved_slugs() AS r`)).rows[0].r as string[];
        checks.push([JSON.stringify([...sqlReserved].sort()) === JSON.stringify([...RESERVED_TOP_LEVEL_SLUGS].sort()), 'reserved list in sync (SQL / TS)']);
      } finally {
        httpServer.close();
        if (cleanupAffiliates.length) {
          await db.delete(affiliateStreams).where(inArray(affiliateStreams.affiliateId, cleanupAffiliates));
          await db.delete(affiliates).where(inArray(affiliates.id, cleanupAffiliates));
        }
        if (cleanupProducts.length) await db.delete(products).where(inArray(products.id, cleanupProducts));
      }
      const failedChecks = checks.filter(c => !c[0]).map(c => c[1]);
      assert(failedChecks.length === 0, `Test 110: URL structure — auto codes, catalog/CPA isolation, 301 for old links (query kept), own-* links, /oqim/<id> sequential per call, stream binding, RBAC${failedChecks.length ? ` [FAILED: ${failedChecks.join(' | ')}]` : ''}`);
    }

    // 111. Site-owner stream "Sayt" (catalog) redirect target; social streams unchanged
    {
      const checks: Array<[boolean, string]> = [];
      checks.push([
        normalizeRedirectTarget(undefined) === 'social' && normalizeRedirectTarget('site') === 'site' && normalizeRedirectTarget('x') === 'social' &&
          sanitizeOwnerRedirectUrl('', 'site') === '/shop' && sanitizeOwnerRedirectUrl('/k/1001', 'site') === '/k/1001' &&
          sanitizeOwnerRedirectUrl('//evil.example', 'site') === null && sanitizeOwnerRedirectUrl('javascript:alert(1)', 'site') === null &&
          sanitizeOwnerRedirectUrl('/shop', 'social') === null && sanitizeOwnerRedirectUrl('https://instagram.com/x', 'social') === 'https://instagram.com/x' &&
          resolveOwnerRedirectUrl('/shop', 'https://karvonshop.uz') === 'https://karvonshop.uz/shop' &&
          resolveOwnerRedirectUrl('https://t.me/kanal', 'https://karvonshop.uz') === 'https://t.me/kanal',
        'url rules',
      ]);
      checks.push([
        uz.successModal.siteRedirectCountdown.replace('{N}', '7') === '7s dan so‘ng saytimizga yo‘naltirilasiz...' &&
          uz.successModal.siteRedirectNote === 'Boshqa mahsulotlarimizni ham ko‘rish uchun pastdagi Saytimizga o‘ting!' &&
          uz.ownerStreams.siteCtaDefault === 'Saytga o‘tish' &&
          uz.ownerStreams.autoRedirectLabel.replace('{platform}', 'Instagram') === 'Avtomatik Instagramga yo‘naltirish' &&
          uz.ownerStreams.autoRedirectLabelSite === 'Avtomatik saytga yo‘naltirish',
        'texts',
      ]);

      const [admin] = await db.select().from(users).where(eq(users.role, 'SUPER_ADMIN')).limit(1);
      const [prod] = await db.insert(products).values({
        uuid: `prod-site-${crypto.randomUUID()}`, title: 'Sayt redirect test', slug: '', description: 'x', mainImage: '',
        originalPrice: 200000, discountPrice: 150000, productType: 'cpa', isPublished: true,
      } as any).returning();
      const adminToken = crypto.randomBytes(24).toString('hex');
      await db.insert(sessions).values({ token: adminToken, userId: admin.id, expiresAt: new Date(Date.now() + 3600_000) } as any);
      const server = express();
      server.set('trust proxy', 1);
      server.use(express.json());
      server.use(cookieParser());
      server.use('/api/owner-streams', ownerStreamRoutesForTest);
      server.use('/api/leads', leadRoutesForTest);
      const httpServer = server.listen(0);
      const port = (httpServer.address() as any).port;
      const api = async (method: string, pth: string, body?: unknown, headers: Record<string, string> = {}) => {
        const r = await fetch(`http://127.0.0.1:${port}${pth}`, {
          method,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`, ...headers },
          body: body ? JSON.stringify(body) : undefined,
        });
        return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
      };
      const created: number[] = [];
      try {
        const social = await api('POST', '/api/owner-streams', {
          productId: prod.id, name: 'Insta oqim', socialNetworkName: 'Instagram', socialUrl: 'https://instagram.com/karvon',
          ctaButtonText: 'Instagram sahifamizga o‘tish', autoRedirectEnabled: true, autoRedirectSeconds: 5,
        });
        const site = await api('POST', '/api/owner-streams', {
          productId: prod.id, name: 'Sayt oqim', redirectTarget: 'site', socialNetworkName: 'Instagram', redirectUrl: '', ctaButtonText: '',
          autoRedirectEnabled: true, autoRedirectSeconds: 6,
        });
        const badSite = await api('POST', '/api/owner-streams', { productId: prod.id, name: 'Yomon', redirectTarget: 'site', redirectUrl: '//evil.example', ctaButtonText: 'x x' });
        if (social.body?.stream?.id) created.push(social.body.stream.id);
        if (site.body?.stream?.id) created.push(site.body.stream.id);
        const ss = social.body?.stream || {};
        const st = site.body?.stream || {};
        checks.push([social.status === 201 && ss.redirectTarget === 'social' && ss.socialUrl === 'https://instagram.com/karvon' && ss.redirectUrl === ss.socialUrl, `social stream unchanged (${social.status} ${social.body?.error || ''})`]);
        checks.push([site.status === 201 && st.redirectTarget === 'site' && st.socialUrl === '/shop' && st.redirectUrl === '/shop' && st.socialNetworkName === 'Sayt' && st.ctaButtonText === 'Saytga o‘tish', `site stream saved (${site.status} ${site.body?.error || ''})`]);
        checks.push([badSite.status === 400, 'unsafe site link refused']);
        // edit keeps the target when the body does not send it; can switch back to social
        const kept = await api('PUT', `/api/owner-streams/${st.id}`, { productId: prod.id, name: 'Sayt oqim 2', redirectUrl: '/k/1001', ctaButtonText: 'Saytga o‘tish' });
        const back = await api('PUT', `/api/owner-streams/${st.id}`, { productId: prod.id, name: 'Sayt oqim 2', redirectTarget: 'social', socialNetworkName: 'Telegram', socialUrl: 'https://t.me/karvon', ctaButtonText: 'Telegram kanalga o‘tish' });
        checks.push([kept.status === 200 && kept.body.stream.redirectTarget === 'site' && kept.body.stream.socialUrl === '/k/1001' && back.status === 200 && back.body.stream.redirectTarget === 'social' && back.body.stream.socialUrl === 'https://t.me/karvon', 'edit keeps / switches target']);
        await api('PUT', `/api/owner-streams/${st.id}`, { productId: prod.id, name: 'Sayt oqim', redirectTarget: 'site', redirectUrl: '/shop', ctaButtonText: 'Saytga o‘tish' });

        // order on the "Sayt" stream → CTA with the full site link + target
        const order = async (code: string, ip: string) => {
          const phone = `+99890${String(Math.floor(1000000 + Math.random() * 8999999))}`;
          return api('POST', '/api/leads/submit', {
            customerName: 'Sayt Test', phoneNumber: phone, productId: prod.id, quantity: 1, formFillMs: 6000, stream: code, region: 'Toshkent shahri',
          }, { Origin: 'https://karvonshop.uz', 'X-Forwarded-For': ip });
        };
        const o1 = await order(st.streamCode, `10.120.0.${Math.floor(Math.random() * 200) + 1}`);
        const o2 = await order(ss.streamCode, `10.121.0.${Math.floor(Math.random() * 200) + 1}`);
        const c1 = o1.body?.ownerStreamCta;
        const c2 = o2.body?.ownerStreamCta;
        checks.push([o1.status === 201 && c1?.redirectTarget === 'site' && c1?.socialUrl === 'https://karvonshop.uz/shop' && c1?.autoRedirectSeconds === 6 && c1?.ctaButtonText === 'Saytga o‘tish', `site order CTA (${o1.status} ${JSON.stringify(o1.body)})`]);
        checks.push([o2.status === 201 && c2?.redirectTarget === 'social' && c2?.socialUrl === 'https://instagram.com/karvon' && c2?.ctaButtonText === 'Instagram sahifamizga o‘tish', `social order CTA unchanged (${o2.status})`]);
        const site2 = resolveSuccessModalActions('direct', c1);
        checks.push([site2.showOwnerStreamCta && site2.safeSocialUrl === 'https://karvonshop.uz/shop', 'success modal shows the site CTA']);
        for (const o of [o1, o2]) if (o.body?.leadUuid) await db.delete(leads).where(eq(leads.leadUuid, o.body.leadUuid));
      } finally {
        httpServer.close();
        if (created.length) await db.delete(ownerStreams).where(inArray(ownerStreams.id, created));
        await db.delete(sessions).where(eq(sessions.token, adminToken));
        await db.delete(products).where(eq(products.id, prod.id));
      }
      const failedChecks = checks.filter(c => !c[0]).map(c => c[1]);
      assert(failedChecks.length === 0, `Test 111: owner stream "Sayt" redirect target (texts, /shop default, saved in API, order CTA) while social streams stay unchanged${failedChecks.length ? ` [FAILED: ${failedChecks.join(' | ')}]` : ''}`);
    }

    // 112. Catalog isolation: /k/<number> orders are source = catalog, never reach 100k.uz / CPA / webhooks;
    //      no offer_id → external send cancelled; Buyurtmalar filter source=catalog&productId
    {
      const checks: Array<[boolean, string]> = [];
      const sfx = crypto.randomBytes(3).toString('hex');
      const created: { products: number[]; nets: number[]; integs: number[]; leads: number[]; affs: number[] } = { products: [], nets: [], integs: [], leads: [], affs: [] };
      const server = express();
      server.set('trust proxy', 1);
      server.use(express.json());
      server.use(cookieParser());
      server.use('/api/leads', leadRoutesForTest);
      const httpServer = server.listen(0);
      const port = (httpServer.address() as any).port;
      const adminToken = crypto.randomBytes(24).toString('hex');
      const [admin] = await db.select().from(users).where(eq(users.role, 'SUPER_ADMIN')).limit(1);
      await db.insert(sessions).values({ token: adminToken, userId: admin.id, expiresAt: new Date(Date.now() + 3600_000) } as any);
      try {
        const [net] = await db.insert(cpaNetworks).values({
          slug: `100k-${sfx}`, name: '100k.uz test', mode: 'api', isEnabled: true, apiUrl: 'https://api.100k.uz/api/shop/v1/lead', httpMethod: 'POST', bodyFormat: 'json',
          authHeaderName: 'Authorization', authToken: 'tok', fieldMapping: '{}', extraParams: '{}', phoneFormat: 'plus998', responseIdPath: 'id',
          redirectUrlTemplate: '', clickIdParam: 'click_id', postbackSecret: generatePostbackSecret(), notes: '',
        } as any).returning();
        created.nets.push(net.id);
        const mk = async (vals: Record<string, any>) => {
          const [p] = await db.insert(products).values({ description: 'x', mainImage: '', originalPrice: 200000, discountPrice: 150000, isPublished: true, slug: '', ...vals } as any).returning();
          created.products.push(p.id);
          return p;
        };
        const cat = await mk({ uuid: `prod-iso-c-${sfx}`, title: 'Izolyatsiya katalog', productType: 'catalog', showInCatalog: true });
        const cpaNoOffer = await mk({ uuid: `prod-iso-n-${sfx}`, title: 'Offer yo‘q CPA', productType: 'cpa' });
        // even a (wrong) binding on a catalog product must never be used
        await db.insert(externalCpaProducts).values({ productId: cat.id, networkId: net.id, offerId: 'JOYNAMOZ-1', streamUrl: '', expectedPayout: 1, isActive: true } as any);
        await db.insert(externalCpaProducts).values({ productId: cpaNoOffer.id, networkId: net.id, offerId: '', externalFlowId: '', streamUrl: '', expectedPayout: 1, isActive: true } as any);
        const [integ] = await db.insert(leadIntegrations).values({
          name: `Site hook ${sfx}`, source: 'site', destType: 'webhook', webhookUrl: 'https://hook.example/lead', bodyFormat: 'json', fields: '[]',
          inboundToken: `ab${crypto.randomBytes(12).toString('hex')}`, isActive: true,
        } as any).returning();
        created.integs.push(integ.id);

        const submit = async (productId: number, extra: Record<string, unknown> = {}) => {
          const phone = `+99890${String(Math.floor(1000000 + Math.random() * 8999999))}`;
          const r = await fetch(`http://127.0.0.1:${port}/api/leads/submit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.130.${Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 200) + 1}` },
            body: JSON.stringify({ customerName: 'Katalog Test', phoneNumber: phone, productId, quantity: 1, formFillMs: 6000, region: 'Toshkent shahri', ...extra }),
          });
          const body = (await r.json()) as any;
          const [lead] = body?.leadUuid ? await db.select().from(leads).where(eq(leads.leadUuid, body.leadUuid)).limit(1) : [];
          if (lead) created.leads.push(lead.id);
          return { status: r.status, body, lead };
        };
        // /k/1001 order, with a stray ?stream= / ref in the URL
        const k = await submit(cat.id, { leadSource: 'organic_catalog', stream: 'own-6ab402', ref: 'XYZ', landingPage: `https://karvonshop.uz/k/${cat.slug}?stream=own-6ab402` });
        await new Promise(r => setTimeout(r, 300));
        const kl = k.lead;
        checks.push([
          k.status === 201 && kl && kl.leadSource === 'organic_catalog' && kl.streamId === null && kl.affiliateId === null && kl.ownerStreamId === null &&
            kl.sourceType === 'direct' && kl.cpaNetworkId === null && kl.cpaStatus === 'none',
          `catalog order: source=catalog, no stream / partner / CPA (${k.status} ${JSON.stringify({ s: kl?.leadSource, st: kl?.streamId, cpa: kl?.cpaStatus })})`,
        ]);
        // even without leadSource from the client, a catalog product order is catalog
        const k2 = await submit(cat.id);
        checks.push([k2.status === 201 && k2.lead?.leadSource === 'organic_catalog', 'catalog product → catalog source without client hint']);
        const deliveries = await db.select().from(cpaDeliveries).where(inArray(cpaDeliveries.leadId, [kl.id, k2.lead.id]));
        let hundredkCalls = 0;
        const spy = (async (url: any) => {
          if (String(url).includes('100k') || String(url).includes('hook.example')) hundredkCalls++;
          return new Response('{"id":1}', { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as typeof fetch;
        const forced = await dispatchLeadToCpaNetwork(kl.id, spy);
        await runSiteLeadIntegrations(kl.id, spy);
        checks.push([deliveries.length === 0 && forced.status === 'skipped' && hundredkCalls === 0, `catalog lead never sent to 100k.uz / webhook (${forced.status}, calls=${hundredkCalls})`]);

        // CPA product whose binding has no offer_id: no fallback id, the send is cancelled with a log
        const n = await submit(cpaNoOffer.id);
        await new Promise(r => setTimeout(r, 300));
        hundredkCalls = 0;
        const noOffer = await dispatchLeadToCpaNetwork(n.lead.id, spy);
        const [nd] = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.leadId, n.lead.id)).limit(1);
        checks.push([noOffer.status === 'failed' && /offer_id/.test(String(noOffer.error)) && hundredkCalls === 0 && Boolean(nd) && /offer_id/.test(nd.errorMessage || ''), `no offer_id → cancelled (${noOffer.status} ${noOffer.error})`]);
        // the same site webhook does fire for a normal (non-catalog) order
        hundredkCalls = 0;
        await runSiteLeadIntegrations(n.lead.id, spy);
        checks.push([hundredkCalls === 1, 'site webhook still works for CPA orders']);

        // Buyurtmalar list: source badges + filter source=catalog&productId
        const list = async (q: string) => {
          const r = await fetch(`http://127.0.0.1:${port}/api/leads?limit=500&${q}`, { headers: { Authorization: `Bearer ${adminToken}` } });
          return (await r.json()) as any;
        };
        const byCat = await list(`source=catalog&productId=${cat.id}`);
        const allCat = await list('source=catalog');
        checks.push([
          byCat.leads.length === 2 && byCat.leads.every((l: any) => l.productId === cat.id && l.leadSource === 'organic_catalog') &&
            allCat.leads.every((l: any) => l.leadSource === 'organic_catalog') && typeof allCat.sourceCounts?.catalog === 'number' && allCat.sourceCounts.catalog >= 2,
          `leads filter source=catalog&productId (${byCat.leads?.length})`,
        ]);
        checks.push([
          leadPrimarySource({ leadSource: 'organic_catalog' }) === 'catalog' && leadPrimarySource({ sourceType: 'affiliate' }) === 'cpa_partner' &&
            leadPrimarySource({ ownerStreamId: 3 }) === 'own_stream' && leadPrimarySource({}) === 'direct' &&
            !leadMatchesSourceFilter({ sourceType: 'direct', leadSource: 'organic_catalog' }, 'direct') && !leadMatchesSourceFilter({ sourceType: 'direct' }, 'catalog'),
          'source kinds / filters',
        ]);
      } finally {
        httpServer.close();
        if (created.leads.length) {
          await db.delete(cpaDeliveries).where(inArray(cpaDeliveries.leadId, created.leads));
          await db.delete(integrationLogs).where(inArray(integrationLogs.leadId, created.leads));
          await db.delete(leads).where(inArray(leads.id, created.leads));
        }
        if (created.integs.length) await db.delete(leadIntegrations).where(inArray(leadIntegrations.id, created.integs));
        if (created.products.length) {
          await db.delete(externalCpaProducts).where(inArray(externalCpaProducts.productId, created.products));
          await db.delete(products).where(inArray(products.id, created.products));
        }
        if (created.nets.length) await db.delete(cpaNetworks).where(inArray(cpaNetworks.id, created.nets));
        await db.delete(sessions).where(eq(sessions.token, adminToken));
      }
      const failedChecks = checks.filter(c => !c[0]).map(c => c[1]);
      assert(failedChecks.length === 0, `Test 112: catalog isolation — /k/ orders source=catalog, no 100k.uz / CPA / webhook, no offer_id fallback, leads filter source=catalog&productId${failedChecks.length ? ` [FAILED: ${failedChecks.join(' | ')}]` : ''}`);
    }

    // 113. Owner-stream "Sayt havolasi": trimmed, invisible copy-paste characters removed, valid http(s) URLs accepted
    {
      const { sanitizeOwnerRedirectUrl: so, evaluateOwnerStreamUrlStatus: ev, cleanUrlInput: cu } = await import('../../lib/leadValidation.ts');
      const ok =
        so('https://karvonshop.uz', 'site') === 'https://karvonshop.uz/' &&
        so('  https://karvonshop.uz/shop  ', 'site') === 'https://karvonshop.uz/shop' &&
        so('\u200ehttps://karvonshop.uz', 'site') === 'https://karvonshop.uz/' &&
        so('\u2066https://karvonshop.uz/k/1001\u2069', 'site') === 'https://karvonshop.uz/k/1001' &&
        so('\u200b/shop', 'site') === '/shop' &&
        ev('\u200bhttps://t.me/karvon').status === 'valid' &&
        so('javascript:alert(1)', 'site') === null && so('karvonshop uz', 'site') === null &&
        cu(' \ufeffhttps://a.uz ') === 'https://a.uz';
      assert(ok, 'Test 113: site redirect URL accepts https://karvonshop.uz (trim + invisible chars), rejects unsafe values');
    }

    // 114. One primary source per order: DB trigger + backfill, exclusive filters, counts add up to "Barchasi"
    {
      const checks: Array<[boolean, string]> = [];
      const sfx = crypto.randomBytes(3).toString('hex');
      const server = express();
      server.use(express.json());
      server.use(cookieParser());
      server.use('/api/leads', leadRoutesForTest);
      const httpServer = server.listen(0);
      const port = (httpServer.address() as any).port;
      const adminToken = crypto.randomBytes(24).toString('hex');
      const [admin] = await db.select().from(users).where(eq(users.role, 'SUPER_ADMIN')).limit(1);
      await db.insert(sessions).values({ token: adminToken, userId: admin.id, expiresAt: new Date(Date.now() + 3600_000) } as any);
      const ids = { product: 0, aff: 0, stream: 0, leads: [] as number[] };
      try {
        const [prod] = await db.insert(products).values({ uuid: `prod-src-${sfx}`, title: 'Manba test', description: 'x', mainImage: '', originalPrice: 100000, discountPrice: 90000, slug: '', productType: 'cpa', isPublished: true } as any).returning();
        ids.product = prod.id;
        const [aff] = await db.insert(affiliates).values({ uuid: `aff-src-${sfx}`, fullName: 'Manba hamkor', username: `src_${sfx}`, email: `src_${sfx}@example.uz`, phone: '+998901230001', passwordHash: 'x', referralCode: `SRC${sfx}`.toUpperCase(), status: 'ACTIVE' } as any).returning();
        ids.aff = aff.id;
        const [own] = await db.insert(ownerStreams).values({ uuid: `own-${crypto.randomUUID()}`, streamCode: `own-s${sfx}`, productId: prod.id, name: 'Manba oqim', socialNetworkName: 'Telegram', socialUrl: 'https://t.me/x', ctaButtonText: 'Go' } as any).returning();
        ids.stream = own.id;
        const base = { customerName: 'Manba', productId: prod.id, productTitleSnapshot: prod.title, productSubdomain: prod.slug, originalPriceSnapshot: 100000, discountPriceSnapshot: 90000, status: 'Yangi' };
        const rows = [
          { ...base, leadUuid: `lead-src-d1-${sfx}`, phoneNumber: '+998901110001', sourceType: 'direct' },
          { ...base, leadUuid: `lead-src-d2-${sfx}`, phoneNumber: '+998901110002', sourceType: 'direct' },
          { ...base, leadUuid: `lead-src-c1-${sfx}`, phoneNumber: '+998901110003', sourceType: 'direct', leadSource: 'organic_catalog' },
          // stale / mixed row: catalog wins over an owner stream id
          { ...base, leadUuid: `lead-src-c2-${sfx}`, phoneNumber: '+998901110004', sourceType: 'direct', leadSource: 'organic_catalog', ownerStreamId: own.id },
          { ...base, leadUuid: `lead-src-o1-${sfx}`, phoneNumber: '+998901110005', sourceType: 'direct', ownerStreamId: own.id },
          { ...base, leadUuid: `lead-src-o2-${sfx}`, phoneNumber: '+998901110006', sourceType: 'direct', ownerStreamId: own.id },
          { ...base, leadUuid: `lead-src-p1-${sfx}`, phoneNumber: '+998901110007', sourceType: 'affiliate', affiliateId: aff.id, affiliateCode: aff.referralCode },
        ];
        const inserted = await db.insert(leads).values(rows as any).returning();
        ids.leads = inserted.map(l => l.id);
        const stored = Object.fromEntries(inserted.map(l => [l.leadUuid.split('-')[2], l.primarySource]));
        checks.push([
          stored.d1 === 'direct' && stored.c1 === 'catalog' && stored.c2 === 'catalog' && stored.o1 === 'own_stream' && stored.p1 === 'cpa_partner',
          `DB trigger sets primary_source (${JSON.stringify(stored)})`,
        ]);
        // backfill: wipe the column and re-run the migration
        const sqlPool = createPool();
        await sqlPool.query('UPDATE leads SET primary_source = NULL WHERE id = ANY($1)', [ids.leads]);
        await sqlPool.query(readFileSync(new URL('../../db/migrations/20261224_lead_primary_source.sql', import.meta.url), 'utf8'));
        const refilled = await db.select().from(leads).where(inArray(leads.id, ids.leads));
        checks.push([refilled.every(l => l.primarySource === leadPrimarySource({ ...l, primarySource: null })), 'migration backfills existing rows']);

        const list = async (q: string) => {
          const r = await fetch(`http://127.0.0.1:${port}/api/leads?limit=500&productId=${prod.id}${q}`, { headers: { Authorization: `Bearer ${adminToken}` } });
          return (await r.json()) as any;
        };
        const all = await list('');
        const c = all.sourceCounts;
        checks.push([
          c.all === 7 && c.direct === 2 && c.catalog === 2 && c.own_stream === 2 && c.cpa_partner === 1 &&
            c.direct + c.catalog + c.own_stream + c.cpa_partner === c.all && c.affiliate === 1 && c.owner === 2,
          `counts are exclusive and add up (${JSON.stringify(c)})`,
        ]);
        for (const [f, n] of [['direct', 2], ['catalog', 2], ['own_stream', 2], ['cpa_partner', 1], ['affiliate', 1], ['owner', 2]] as const) {
          const r = await list(`&source=${f}`);
          checks.push([r.total === n && r.leads.length === n && r.statusCounts.total === n, `filter ${f}: list ${r.total} = chip ${n}`]);
        }
        checks.push([all.leads.every((l: any) => ['direct', 'catalog', 'own_stream', 'cpa_partner'].includes(l.primarySource)), 'API returns primarySource for badges']);
        const cc = countLeadsBySource(refilled);
        checks.push([cc.direct + cc.catalog + cc.own_stream + cc.cpa_partner === cc.all, 'countLeadsBySource adds up']);
      } finally {
        httpServer.close();
        if (ids.leads.length) await db.delete(leads).where(inArray(leads.id, ids.leads));
        if (ids.stream) await db.delete(ownerStreams).where(eq(ownerStreams.id, ids.stream));
        if (ids.aff) await db.delete(affiliates).where(eq(affiliates.id, ids.aff));
        if (ids.product) await db.delete(products).where(eq(products.id, ids.product));
        await db.delete(sessions).where(eq(sessions.token, adminToken));
      }
      const failedChecks = checks.filter(x => !x[0]).map(x => x[1]);
      assert(failedChecks.length === 0, `Test 114: one primary source per order — trigger + backfill, exclusive filters, chip counts = list${failedChecks.length ? ` [FAILED: ${failedChecks.join(' | ')}]` : ''}`);
    }

    // 115. CPA dry run (CPA_OUTBOUND_DISABLED / CPA_DRY_RUN): no outbound CPA / webhook request, order still saved,
    //      logged as skipped_dry_run; catalog guard unchanged; turning the flag off restores sending
    {
      const checks: Array<[boolean, string]> = [];
      const sfx = crypto.randomBytes(3).toString('hex');
      const created: { products: number[]; nets: number[]; integs: number[]; leads: number[] } = { products: [], nets: [], integs: [], leads: [] };
      const prevFlags = { a: process.env.CPA_OUTBOUND_DISABLED, b: process.env.CPA_DRY_RUN };
      const server = express();
      server.set('trust proxy', 1);
      server.use(express.json());
      server.use(cookieParser());
      server.use('/api/leads', leadRoutesForTest);
      const httpServer = server.listen(0);
      const port = (httpServer.address() as any).port;
      let calls: string[] = [];
      const spy = (async (url: any) => {
        calls.push(String(url));
        return new Response('{"id":77,"status":"ok"}', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }) as typeof fetch;
      try {
        const { isCpaOutboundDisabled: isOff } = await import('../cpaOutbound.ts');
        const { sendLeadToYuboraman: sendY } = await import('../yuboramanService.ts');
        checks.push([
          isOff({ CPA_DRY_RUN: 'true' } as any) && isOff({ CPA_OUTBOUND_DISABLED: '1' } as any) && !isOff({} as any) && !isOff({ CPA_DRY_RUN: 'false' } as any),
          'flag parsing',
        ]);
        const [net] = await db.insert(cpaNetworks).values({
          slug: `100k-dry-${sfx}`, name: '100k.uz dry', mode: 'api', isEnabled: true, apiUrl: 'https://api.100k.uz/api/shop/v1/lead', httpMethod: 'POST', bodyFormat: 'json',
          authHeaderName: 'Authorization', authToken: 'tok', fieldMapping: '{}', extraParams: '{}', phoneFormat: 'plus998', responseIdPath: 'id',
          redirectUrlTemplate: '', clickIdParam: 'click_id', postbackSecret: generatePostbackSecret(), notes: '',
        } as any).returning();
        created.nets.push(net.id);
        const mk = async (vals: Record<string, any>) => {
          const [p] = await db.insert(products).values({ description: 'x', mainImage: '', originalPrice: 200000, discountPrice: 150000, isPublished: true, slug: '', ...vals } as any).returning();
          created.products.push(p.id);
          return p;
        };
        const cpa = await mk({ uuid: `prod-dry-p-${sfx}`, title: 'Dry CPA', productType: 'cpa' });
        const cat = await mk({ uuid: `prod-dry-c-${sfx}`, title: 'Dry katalog', productType: 'catalog', showInCatalog: true });
        await db.insert(externalCpaProducts).values({ productId: cpa.id, networkId: net.id, offerId: '805702', externalFlowId: '805702', streamUrl: '', expectedPayout: 1, isActive: true } as any);
        const [integ] = await db.insert(leadIntegrations).values({
          name: `Dry hook ${sfx}`, source: 'site', destType: 'webhook', webhookUrl: 'https://hook.example/dry', bodyFormat: 'json', fields: '[]',
          inboundToken: `ab${crypto.randomBytes(12).toString('hex')}`, isActive: true,
        } as any).returning();
        created.integs.push(integ.id);

        process.env.CPA_OUTBOUND_DISABLED = 'true';
        const r = await fetch(`http://127.0.0.1:${port}/api/leads/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.150.${Math.floor(Math.random() * 200)}.9` },
          body: JSON.stringify({ customerName: 'Dry Run', phoneNumber: '+998935557731', productId: cpa.id, quantity: 1, formFillMs: 6000 }),
        });
        const body = (await r.json()) as any;
        await new Promise(res => setTimeout(res, 400));
        const [lead] = body?.leadUuid ? await db.select().from(leads).where(eq(leads.leadUuid, body.leadUuid)).limit(1) : [];
        if (lead) created.leads.push(lead.id);
        checks.push([r.status === 201 && Boolean(lead), `order saved while dry run is on (${r.status})`]);
        calls = [];
        const d = await dispatchLeadToCpaNetwork(lead.id, spy);
        const [del] = await db.select().from(cpaDeliveries).where(eq(cpaDeliveries.leadId, lead.id)).limit(1);
        checks.push([d.status === 'skipped' && calls.length === 0 && /^skipped_dry_run/.test(del?.errorMessage || '') && del?.status === 'skipped', `100k.uz not called, delivery logged skipped_dry_run (${d.status} ${del?.errorMessage})`]);
        const y = await sendY({ leadUuid: lead.leadUuid, leadId: lead.id, eventId: 'e', customerName: 'Dry', phoneNumber: '+998935557731', region: null, productTitle: 'x', quantity: 1, totalAmount: 1 } as any, spy);
        checks.push([!y.ok && calls.length === 0 && /skipped_dry_run/.test(y.error || ''), 'Yuboraman webhook not called']);
        await runSiteLeadIntegrations(lead.id, spy);
        const logs = await db.select().from(integrationLogs).where(and(eq(integrationLogs.leadId, lead.id), eq(integrationLogs.integrationKey, `i:${integ.id}`)));
        checks.push([calls.length === 0 && logs.length > 0 && logs.every(l => l.status === 'skipped_dry_run'), `site webhook not called, log = ${logs.map(l => l.status).join(',')}`]);
        // catalog guard unchanged (its own reason, before the dry-run check)
        const [catLead] = await db.insert(leads).values({ leadUuid: `lead-dry-c-${sfx}`, customerName: 'K', phoneNumber: '+998935557732', productId: cat.id, productTitleSnapshot: cat.title, productSubdomain: cat.slug, originalPriceSnapshot: 1, discountPriceSnapshot: 1, status: 'Yangi', leadSource: 'organic_catalog' } as any).returning();
        created.leads.push(catLead.id);
        const c = await dispatchLeadToCpaNetwork(catLead.id, spy);
        checks.push([c.status === 'skipped' && /Katalog/.test(String(c.error)) && calls.length === 0, 'catalog guard unchanged']);

        // flag off → sending works again (no code change)
        delete process.env.CPA_OUTBOUND_DISABLED;
        await db.delete(cpaDeliveries).where(eq(cpaDeliveries.leadId, lead.id));
        calls = [];
        const live = await dispatchLeadToCpaNetwork(lead.id, spy);
        checks.push([calls.some(u => u.includes('100k.uz')) && live.status !== 'skipped', `flag off → 100k.uz called again (${live.status}, ${calls.length})`]);
      } finally {
        if (prevFlags.a === undefined) delete process.env.CPA_OUTBOUND_DISABLED; else process.env.CPA_OUTBOUND_DISABLED = prevFlags.a;
        if (prevFlags.b === undefined) delete process.env.CPA_DRY_RUN; else process.env.CPA_DRY_RUN = prevFlags.b;
        httpServer.close();
        if (created.leads.length) {
          await db.delete(cpaDeliveries).where(inArray(cpaDeliveries.leadId, created.leads));
          await db.delete(integrationLogs).where(inArray(integrationLogs.leadId, created.leads));
          await db.delete(leads).where(inArray(leads.id, created.leads));
        }
        if (created.integs.length) await db.delete(leadIntegrations).where(inArray(leadIntegrations.id, created.integs));
        if (created.products.length) {
          await db.delete(externalCpaProducts).where(inArray(externalCpaProducts.productId, created.products));
          await db.delete(products).where(inArray(products.id, created.products));
        }
        if (created.nets.length) await db.delete(cpaNetworks).where(inArray(cpaNetworks.id, created.nets));
      }
      const failedChecks = checks.filter(x => !x[0]).map(x => x[1]);
      assert(failedChecks.length === 0, `Test 115: CPA dry run — order saved, no 100k.uz / webhook request (skipped_dry_run), catalog guard kept, flag off restores sending${failedChecks.length ? ` [FAILED: ${failedChecks.join(' | ')}]` : ''}`);
    }

    // 116. One Telegram order alert per lead and chat (main alert + binding / integration copies), unified
    //      format, Ads Manager source label, delivery path, failed send can be retried
    {
      const checks: Array<[boolean, string]> = [];
      const { leadSourceLabel: srcLabel } = await import('../../lib/leadTelegramFormat.ts');
      const { notifyLeadMainChat: notifyMain } = await import('../leadTelegram.ts');
      checks.push([srcLabel({ isTest: true, utmSource: 'ig' }) === 'Test lid', 'test lead']);
      checks.push([srcLabel({ utmSource: 'test' }) === 'Test lid', 'utm test']);
      checks.push([srcLabel({ utmSource: 'ig', utmMedium: 'paid' }) === 'Instagram', 'utm ig']);
      checks.push([srcLabel({ utmSource: 'facebook', utmMedium: 'Facebook_Mobile_Feed' }) === 'Facebook', 'utm facebook']);
      checks.push([srcLabel({ landingPage: 'https://karvonshop.uz/abc?publisher_platform=audience_network' }) === 'Audience Network', 'publisher_platform an']);
      checks.push([srcLabel({ utmMedium: 'Instagram_Stories' }) === 'Instagram', 'placement in utm_medium']);
      checks.push([srcLabel({ utmSource: 'wa' }) === 'WhatsApp', 'whatsapp']);
      checks.push([srcLabel({ referrer: 'https://www.threads.net/@x' }) === 'Threads', 'threads referrer']);
      checks.push([srcLabel({ referrer: 'https://l.instagram.com/' }) === 'Instagram', 'instagram referrer']);
      checks.push([srcLabel({ fbclid: 'IwAR123' }) === 'Facebook', 'fbclid only → Facebook (not Direct)']);
      checks.push([srcLabel({ landingPage: 'https://karvonshop.uz/abc?fbclid=IwAR1' }) === 'Facebook', 'fbclid in landing url']);
      checks.push([srcLabel({ utmSource: 'google' }) === 'google', 'other utm kept']);
      checks.push([srcLabel({}) === "To'g'ridan-to'g'ri (Direct)", 'real direct fallback']);

      const prev = { token: process.env.TELEGRAM_BOT_TOKEN, chat: process.env.TELEGRAM_CHAT_ID };
      process.env.TELEGRAM_BOT_TOKEN = 'test-bot-token';
      process.env.TELEGRAM_CHAT_ID = '-1009990001';
      const sfx = crypto.randomBytes(3).toString('hex');
      const created: { nets: number[]; prods: number[]; leads: number[] } = { nets: [], prods: [], leads: [] };
      const tgCalls: any[] = [];
      let failTg = false;
      const fakeFetch = (async (url: any, init: any) => {
        if (String(url).includes('api.telegram.org')) {
          const body = JSON.parse(init.body);
          // only this test's chats (other tests may leave active "site" integrations to other chats)
          if (['-1009990001', '-1007770002'].includes(String(body.chat_id))) tgCalls.push(body);
          await new Promise(r => setTimeout(r, 20));
          return failTg ? new Response('{"ok":false,"description":"Bad Request"}', { status: 400 }) : new Response('{"ok":true,"result":{"message_id":1}}', { status: 200 });
        }
        return new Response('{}', { status: 200 });
      }) as unknown as typeof fetch;
      try {
        const [net] = await db.insert(cpaNetworks).values({ slug: `100k-tg${sfx}`, name: '100k.uz', mode: 'api', isEnabled: true, apiUrl: 'https://api.100k.uz/x', postbackSecret: generatePostbackSecret() } as any).returning();
        created.nets.push(net.id);
        const mkProd = async (chatId: string) => {
          const [p] = await db.insert(products).values({ uuid: `prod-tg-${crypto.randomUUID()}`, title: 'Tg mahsulot', slug: `tg-${crypto.randomBytes(3).toString('hex')}`, description: 'x', mainImage: '', originalPrice: 300000, discountPrice: 199000, productType: 'cpa' } as any).returning();
          created.prods.push(p.id);
          await db.insert(externalCpaProducts).values({ productId: p.id, networkId: net.id, offerId: '', externalFlowId: '805702', streamUrl: '', expectedPayout: 0, isActive: true, tgEnabled: true, tgChatId: chatId, tgForum: chatId === '-1009990001', tgTopicId: chatId === '-1009990001' ? '7' : '' } as any);
          return p;
        };
        const mkLead = async (p: any, extra: Record<string, any> = {}) => {
          const [l] = await db.insert(leads).values({ leadUuid: `lead-tg-${crypto.randomUUID()}`, customerName: 'Tg Mijoz', phoneNumber: '+998901234577', productId: p.id, productTitleSnapshot: p.title, productSubdomain: p.slug, originalPriceSnapshot: 300000, discountPriceSnapshot: 199000, quantity: 2, totalAmount: 398000, status: 'Yangi', landingPage: `https://karvonshop.uz/${p.slug}?utm_source=ig&fbclid=x`, ...extra } as any).returning();
          created.leads.push(l.id);
          return l;
        };
        // same chat as the main alert (even another forum topic) → exactly one message, sent in parallel
        const pSame = await mkProd('-1009990001');
        const l1 = await mkLead(pSame, { utmSource: 'ig' });
        await Promise.all([notifyMain(l1.id, { productUrl: `https://karvonshop.uz/${pSame.slug}` }, fakeFetch), runSiteLeadIntegrations(l1.id, fakeFetch)]);
        const text = String(tgCalls[0]?.text || '');
        const logs1 = await db.select().from(integrationLogs).where(eq(integrationLogs.leadId, l1.id));
        checks.push([tgCalls.length === 1, `one message for one lead in one chat (${tgCalls.length})`]);
        checks.push([logs1.some(l => l.status === 'skipped_duplicate') || logs1.length === 0 || logs1.some(l => l.status === 'sent'), `integration log (${logs1.map(l => l.status)})`]);
        checks.push([
          text.startsWith('🔔 <b>YANGI BUYURTMA KELDI!</b> 100k.uz') &&
            text.includes('🛍️ <b>Mahsulot:</b> Tg mahsulot') &&
            text.includes('🔢 <b>Soni:</b> 2 dona') &&
            text.includes("💰 <b>Jami summa:</b> <b>398 000 so'm</b>") &&
            text.includes('👤 <b>Mijozning ismi:</b> Tg Mijoz') &&
            text.includes('📞 <b>Telefon raqami:</b> +998901234577') &&
            text.includes("🎯 <b>O'z do'kon (Direct):</b>") && text.includes('Oqim ID: <code>805702</code>') &&
            text.includes('🌐 <b>Kelgan manbasi (UTM / Reklama):</b> Instagram') &&
            text.includes(`🔗 <b>Mahsulot sahifasi:</b> https://karvonshop.uz/${pSame.slug}`) &&
            text.includes(`🆔 <b>Buyurtma:</b> <code>${l1.leadUuid}</code>`) &&
            text.includes("🛣️ <b>Lid yuborilgan yo'l:</b> Saytning o‘zidagi CPA funksiya") &&
            !text.includes('Yangi lid'),
          `unified format: ${text.replace(/\n/g, ' | ').slice(0, 600)}`,
        ]);
        // repeated calls (retry / double submit hook) → still one
        await notifyMain(l1.id, {}, fakeFetch);
        await runSiteLeadIntegrations(l1.id, fakeFetch);
        checks.push([tgCalls.length === 1, `repeat calls do not resend (${tgCalls.length})`]);

        // another chat (partner group) → its own single copy; Yuboraman channel path + test lead label
        await db.update(externalCpaProducts).set({ deliveryChannel: 'yuboraman', yuboramanUrl: 'https://yuboraman.uz/api/webhook/abcdefghijklmnopqrstu' } as any).where(eq(externalCpaProducts.productId, pSame.id));
        const pOther = await mkProd('-1007770002');
        await db.update(externalCpaProducts).set({ deliveryChannel: 'targenix', targenixUrl: 'https://targenix.uz/hook/1' } as any).where(eq(externalCpaProducts.productId, pOther.id));
        tgCalls.length = 0;
        const l2 = await mkLead(pOther, { isTest: true });
        await notifyMain(l2.id, {}, fakeFetch);
        await runSiteLeadIntegrations(l2.id, fakeFetch);
        await runSiteLeadIntegrations(l2.id, fakeFetch);
        const chats = tgCalls.map(c => c.chat_id).sort();
        checks.push([chats.length === 2 && chats[0] === '-1007770002' && chats[1] === '-1009990001', `one per chat (${chats})`]);
        checks.push([String(tgCalls[0]?.text).includes('Kelgan manbasi (UTM / Reklama):</b> Test lid') && String(tgCalls[0]?.text).includes("Lid yuborilgan yo'l:</b> Targenix orqali (https://targenix.uz/hook/1)"), 'test lid + targenix path']);
        tgCalls.length = 0;
        const l3 = await mkLead(pSame);
        await notifyMain(l3.id, {}, fakeFetch);
        checks.push([/Yuboraman\.uz orqali \(https:\/\/yuboraman\.uz\/api\/webhook\/abcdef…\)/.test(String(tgCalls[0]?.text)), `yuboraman path masked: ${String(tgCalls[0]?.text).split('\n').pop()}`]);

        // failed send releases the lock → the next attempt delivers
        tgCalls.length = 0;
        failTg = true;
        const l4 = await mkLead(pOther);
        await notifyMain(l4.id, {}, fakeFetch);
        failTg = false;
        await notifyMain(l4.id, {}, fakeFetch);
        await notifyMain(l4.id, {}, fakeFetch);
        checks.push([tgCalls.length === 2, `failed send retried once, then deduped (${tgCalls.length})`]);
      } finally {
        if (prev.token === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = prev.token;
        if (prev.chat === undefined) delete process.env.TELEGRAM_CHAT_ID; else process.env.TELEGRAM_CHAT_ID = prev.chat;
        if (created.leads.length) {
          await db.delete(telegramLeadNotifications).where(inArray(telegramLeadNotifications.leadId, created.leads));
          await db.delete(integrationLogs).where(inArray(integrationLogs.leadId, created.leads));
          await db.delete(cpaDeliveries).where(inArray(cpaDeliveries.leadId, created.leads));
          await db.delete(leads).where(inArray(leads.id, created.leads));
        }
        if (created.prods.length) {
          await db.delete(externalCpaProducts).where(inArray(externalCpaProducts.productId, created.prods));
          await db.delete(products).where(inArray(products.id, created.prods));
        }
        if (created.nets.length) await db.delete(cpaNetworks).where(inArray(cpaNetworks.id, created.nets));
      }
      const bad = checks.filter(c => !c[0]).map(c => c[1]);
      assert(bad.length === 0, `Test 116: one Telegram alert per lead and chat, unified format, Ads Manager source, delivery path, retry after failure${bad.length ? ` [FAILED: ${bad.join(' | ')}]` : ''}`);
    }

    console.log(`\n--- TEST RUN RESULTS: ${passed} PASSED, ${failed} FAILED ---`);
    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('Test execution error:', err);
    process.exit(1);
  }
}

runTests();
