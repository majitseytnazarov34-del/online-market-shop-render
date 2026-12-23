import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Save,
  Copy,
  Check,
  Smartphone,
  Eye,
  Tablet,
  Monitor,
  LayoutTemplate,
  AlertCircle,
  AlertTriangle,
  Upload,
  Image as ImageIcon,
  Trash2,
  Film,
  Ruler,
  Hash,
  Info,
  Handshake,
  Award,
  Layers,
  Plus,
  ExternalLink,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { normalizeOtpChannel, OTP_CHANNELS, type OtpChannel } from '../../../lib/phoneSecurity.ts';
import { Product, ProductCreative, ProductVariant, VendorOption } from '../../../types/index.ts';
import {
  EMPTY_EXTERNAL_CPA_STATE,
  ExternalCpaFormState,
  ExternalCpaProductSection,
  saveExternalCpaConfig,
  externalCpaTelegramError,
  externalCpaChannelError,
} from './cpa/ExternalCpaProductSection.tsx';
import { fillCpa, getCpaNetworksTexts } from '../../../i18n/cpaNetworksTexts.ts';
import { apiRequest } from '../../../lib/api.ts';
import { ErrorBoundary } from '../../common/ErrorBoundary.tsx';
import { ProductLandingPage } from '../../public/ProductLandingPage.tsx';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import {
  calculateDiscountPercent,
  normalizeRegionFieldMode,
  parseProductSizes,
} from '../../../lib/leadValidation.ts';
import {
  buildPreviewProductFromEditorState,
  formatDiscountBadge,
  normalizeProductVariants,
  normalizeSizeOptions,
} from '../../../lib/productCatalog.ts';
import { promoUrl, catalogProductUrl } from '../../../lib/siteLinks.ts';
import { normalizeProductType } from '../../../lib/productType.ts';
import {
  TIMER_ACCENTS,
  TIMER_MODES,
  TIMER_STYLES,
  DEFAULT_TIMER_ACCENT,
  DEFAULT_TIMER_MODE,
  DEFAULT_TIMER_STYLE,
  normalizeTimerAccent,
  normalizeTimerMode,
  normalizeTimerStyle,
} from '../../../lib/timerStyles.ts';
import { applyRichTextStyle, renderRichText } from '../../../lib/richText.tsx';
import { CountdownTimer } from '../../public/CountdownTimer.tsx';
import {
  GALLERY_INTERVAL_DEFAULT,
  GALLERY_INTERVAL_MAX,
  GALLERY_INTERVAL_MIN,
  LANDING_TEMPLATES,
  ORGANIC_TEMPLATE_ID,
  getLandingTemplate,
  normalizeCtaAutoHide,
  normalizeGalleryInterval,
  normalizeGalleryMode,
  normalizeLandingTemplate,
  type CtaAutoHideMode,
  type GalleryMode,
} from '../../../lib/landingTemplates.ts';
import { DevicePreviewFrame, PREVIEW_DEVICES, type PreviewDevice } from './DevicePreviewFrame.tsx';
import { normalizeLandingTheme, type LandingTheme } from '../../../lib/landingTheme.ts';
import { getLandingThemeTexts } from '../../../i18n/landingThemeTexts.ts';
import { getProductCardStatsTexts } from '../../../i18n/productCardStatsTexts.ts';
import { blobToDataUrl, fetchImageBlob, isLikelyOptimizedUrl, optimizeImageBlob } from '../../../lib/imageOptimize.ts';
import type { ProductType } from '../../../types/index.ts';

interface ProductEditorModalProps {
  product: Product | null; // null for new product
  /** Which menu opened the editor: "Katalog mahsulotlari" or "CPA mahsulotlar" (used for new products) */
  productType?: ProductType;
  isOpen: boolean;
  onClose: () => void;
  /** errorMessage: the product was saved but a follow-up step (external CPA link) failed */
  onSaved: (errorMessage?: string) => void;
  /** Site owner only: shows the "Tashqi CPA mahsulot" block (external CPA networks). */
  canManageCpaNetworks?: boolean;
}

function safeParseArray(value: string | null | undefined, fallback: string[] = []): string[] {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : fallback;
  } catch {
    return fallback;
  }
}

function toLocalDateTimeInput(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return '';
  const d = new Date(isoOrDate);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toUzbekSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/o['‘’`ʻ]/g, 'o')
    .replace(/g['‘’`ʻ]/g, 'g')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export const ProductEditorModal: React.FC<ProductEditorModalProps> = ({
  product,
  productType: listProductType = 'cpa',
  isOpen,
  onClose,
  onSaved,
  canManageCpaNetworks = false,
}) => {
  // All hooks MUST be called unconditionally before any early return
  const { t, dateLocale, language } = useLanguage();
  const cpaTx = getCpaNetworksTexts(language);
  const themeTx = getLandingThemeTexts(language);
  const statsTx = getProductCardStatsTexts(language);
  const [externalCpa, setExternalCpa] = useState<ExternalCpaFormState>(EMPTY_EXTERNAL_CPA_STATE);
  // A fresh editor (other product / reopened) never reuses the previous product's external CPA link;
  // the section below loads the real value right after this reset.
  useEffect(() => {
    setExternalCpa(EMPTY_EXTERNAL_CPA_STATE);
  }, [product?.id, isOpen]);
  const isAdminAuthenticated =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('admin_token'));
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [isSlugManuallyEdited, setIsSlugManuallyEdited] = useState(false);
  const [description, setDescription] = useState('');
  const [vendorOptions, setVendorOptions] = useState<VendorOption[]>([]);
  const [vendorId, setVendorId] = useState<string>('');
  // Optional manual stock: '' = unknown (not shown on the admin card)
  const [stockQuantity, setStockQuantity] = useState('');
  const [salesCount, setSalesCount] = useState('0');
  const [leadBonus, setLeadBonus] = useState('0');
  const [preorderCount, setPreorderCount] = useState('0');
  const [isTop, setIsTop] = useState(false);
  const [isSandbox, setIsSandbox] = useState(false);
  const [isContest, setIsContest] = useState(false);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [creatives, setCreatives] = useState<ProductCreative[]>([]);
  const [creativeTitle, setCreativeTitle] = useState('');
  const [creativeUrl, setCreativeUrl] = useState('');
  const [isUploadingCreative, setIsUploadingCreative] = useState(false);
  const [creativeUploadProgress, setCreativeUploadProgress] = useState(0);
  const [creativeError, setCreativeError] = useState<string | null>(null);
  const [mainImage, setMainImage] = useState('');
  const [additionalImages, setAdditionalImages] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [originalPrice, setOriginalPrice] = useState('500000');
  const [discountPrice, setDiscountPrice] = useState('250000');
  const [currency, setCurrency] = useState("so'm");
  const [countdownExpiry, setCountdownExpiry] = useState('');
  const [timerEnabled, setTimerEnabled] = useState(true);
  const [evergreenTimerEnabled, setEvergreenTimerEnabled] = useState(false);
  const [timerStyle, setTimerStyle] = useState<string>(DEFAULT_TIMER_STYLE);
  const [timerMode, setTimerMode] = useState<string>(DEFAULT_TIMER_MODE);
  const [timerAccent, setTimerAccent] = useState<string>(DEFAULT_TIMER_ACCENT);
  // Ad landing page template + floating button / photo gallery behaviour (CPA products)
  const [landingTemplate, setLandingTemplate] = useState<string>(ORGANIC_TEMPLATE_ID);
  const [ctaAutoHide, setCtaAutoHide] = useState<CtaAutoHideMode>('default');
  // Manual landing + order form mode (never the visitor's OS mode); default dark
  const [landingTheme, setLandingTheme] = useState<LandingTheme>('dark');
  const [galleryMode, setGalleryMode] = useState<GalleryMode>('manual');
  const [galleryIntervalSec, setGalleryIntervalSec] = useState<number>(GALLERY_INTERVAL_DEFAULT);
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>('phone');
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);
  const [expiredMessage, setExpiredMessage] = useState('Ushbu aksiya muddati tugadi!');
  const [promoBadge, setPromoBadge] = useState('50% CHEGIRMA — AKSIYA');
  const [discountBadgeText, setDiscountBadgeText] = useState('');
  const [nameFieldRequired, setNameFieldRequired] = useState(true);
  const [phoneFieldRequired, setPhoneFieldRequired] = useState(true);
  // Order form "Viloyat / Hudud" select for this product: inherit global setting / show / hide
  const [regionFieldMode, setRegionFieldMode] = useState<'inherit' | 'show' | 'hide'>('inherit');
  // Catalog products: optional countdown timer / promo extras on /shop/product/:slug (off by default)
  const [catalogTimerEnabled, setCatalogTimerEnabled] = useState(false);
  const [catalogPromoEnabled, setCatalogPromoEnabled] = useState(false);
  // Optional 18+ / phone confirmation (OTP) for this product (catalog and CPA)
  const [requirePhoneOtp, setRequirePhoneOtp] = useState(false);
  const [otpChannel, setOtpChannel] = useState<OtpChannel>('sms');
  const [copiedStorefrontLink, setCopiedStorefrontLink] = useState(false);
  const [globalRegionFieldEnabled, setGlobalRegionFieldEnabled] = useState(true);
  const [orderButtonText, setOrderButtonText] = useState('🛒 BUYURTMA BERISH');
  const [subButtonText, setSubButtonText] = useState('💰To‘lovni mahsulot qo‘lingizga yetib borgach amalga oshirasiz');
  const [consentCheckbox, setConsentCheckbox] = useState(true);
  const [allowQuantitySelection, setAllowQuantitySelection] = useState(false);
  const [maxQuantity, setMaxQuantity] = useState('10');
  const [defaultQuantity, setDefaultQuantity] = useState('1');
  const [allowSizeSelection, setAllowSizeSelection] = useState(false);
  const [sizes, setSizes] = useState<string[]>([]);
  // Per-size catalog settings: own price (empty = variant / product price), old price (discount), stock status
  const [sizeMeta, setSizeMeta] = useState<Record<string, { price: string; oldPrice: string; available: boolean }>>({});
  const sizeMetaOf = (label: string) => sizeMeta[label.trim().toLowerCase()] ?? { price: '', oldPrice: '', available: true };
  const patchSizeMeta = (label: string, patch: Partial<{ price: string; oldPrice: string; available: boolean }>) =>
    setSizeMeta(prev => ({ ...prev, [label.trim().toLowerCase()]: { ...sizeMetaOf(label), ...patch } }));
  const [sizeInput, setSizeInput] = useState('');
  const [sizeRequired, setSizeRequired] = useState(true);
  const [trustBadges, setTrustBadges] = useState('');
  const [footerText, setFooterText] = useState('Online Market Shop © 2026. Barcha huquqlar himoyalangan.');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [cpaEnabled, setCpaEnabled] = useState(false);
  // Existing products keep their own type; new ones get the type of the menu they were created from
  const effectiveProductType: ProductType = normalizeProductType(product ? product.productType : listProductType);
  const isCatalogType = effectiveProductType === 'catalog';
  const [cpaModel, setCpaModel] = useState<'CPL' | 'CPS'>('CPL');
  const [cpaCommissionValue, setCpaCommissionValue] = useState('30000');
  const [cpaTargetStatus, setCpaTargetStatus] = useState<'Tasdiqlandi' | 'Yakunlandi'>('Tasdiqlandi');

  const [activeTab, setActiveTab] = useState<'editor' | 'preview'>('editor');
  const [previewGalleryIndex, setPreviewGalleryIndex] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingMain, setIsUploadingMain] = useState(false);
  const [mainUploadProgress, setMainUploadProgress] = useState<number>(0);
  const [isUploadingExtra, setIsUploadingExtra] = useState(false);
  const [optimizeStatus, setOptimizeStatus] = useState<{ busy: boolean; text: string | null; tone: 'ok' | 'warn' }>({
    busy: false,
    text: null,
    tone: 'ok',
  });
  const [extraUploadProgress, setExtraUploadProgress] = useState<number>(0);
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [videoUploadProgress, setVideoUploadProgress] = useState<number>(0);
  const [videoUploadSizeMb, setVideoUploadSizeMb] = useState<string | null>(null);
  const [originalPriceError, setOriginalPriceError] = useState<string | null>(null);
  const [discountPriceError, setDiscountPriceError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const mainFileInputRef = useRef<HTMLInputElement>(null);
  const extraFileInputRef = useRef<HTMLInputElement>(null);
  const videoFileInputRef = useRef<HTMLInputElement>(null);
  const creativeFileInputRef = useRef<HTMLInputElement>(null);
  const bodyScrollRef = useRef<HTMLDivElement>(null);

  // Sync form state whenever modal opens or selected product changes
  useEffect(() => {
    if (!isOpen) return;

    setActiveTab('editor');
    setPreviewGalleryIndex(0);
    setError(null);
    setOriginalPriceError(null);
    setDiscountPriceError(null);
    setMainUploadProgress(0);
    setExtraUploadProgress(0);
    setVideoUploadProgress(0);
    setVideoUploadSizeMb(null);
    setCopiedLink(false);

    if (product) {
      setTitle(product.title || '');
      setSlug(product.slug || '');
      setIsSlugManuallyEdited(true);
      setDescription(product.description || '');
      setVendorId(product.vendorId ? String(product.vendorId) : '');
      setStockQuantity(product.stockManual === null || product.stockManual === undefined ? '' : String(product.stockManual));
      setSalesCount(String(product.salesCount ?? 0));
      setLeadBonus(String(product.leadBonus ?? 0));
      setPreorderCount(String(product.preorderCount ?? 0));
      setIsTop(Boolean(product.isTop));
      setIsSandbox(Boolean(product.isSandbox));
      setIsContest(Boolean(product.isContest));
      setVariants(
        normalizeProductVariants(product.variants ?? product.variantsJson, {
          sizes: product.sizes,
          originalPrice: product.originalPrice,
          discountPrice: product.discountPrice,
        }).map(v => ({ ...v, originalPrice: v.originalPrice > v.discountPrice ? v.originalPrice : 0 }))
      );
      setCreatives(Array.isArray(product.creatives) ? product.creatives : []);
      setCreativeTitle('');
      setCreativeUrl('');
      setCreativeError(null);
      setMainImage(product.mainImage || '');
      setAdditionalImages(safeParseArray(product.additionalImages).join('\n'));
      setVideoUrl(product.videoUrl || '');
      setOriginalPrice(String(product.originalPrice ?? 0));
      setDiscountPrice(String(product.discountPrice ?? 0));
      setCurrency(product.currency || "so'm");
      setCountdownExpiry(toLocalDateTimeInput(product.countdownExpiry));
      setTimerEnabled(product.timerEnabled ?? true);
      setEvergreenTimerEnabled(Boolean(product.evergreenTimerEnabled));
      setTimerStyle(normalizeTimerStyle(product.timerStyle));
      setTimerMode(normalizeTimerMode(product.timerMode));
      setTimerAccent(normalizeTimerAccent(product.timerAccent));
      setLandingTemplate(normalizeLandingTemplate(product.landingTemplate));
      setCtaAutoHide(normalizeCtaAutoHide(product.ctaAutoHide));
      setLandingTheme(normalizeLandingTheme(product.landingTheme));
      setGalleryMode(normalizeGalleryMode(product.galleryMode));
      setGalleryIntervalSec(normalizeGalleryInterval(product.galleryIntervalSec));
      setExpiredMessage(product.expiredMessage ?? 'Ushbu aksiya muddati tugadi!');
      setPromoBadge(product.promoBadge ?? '');
      setDiscountBadgeText(product.discountBadgeText ?? '');
      setNameFieldRequired(product.nameFieldRequired ?? true);
      setPhoneFieldRequired(product.phoneFieldRequired ?? true);
      setRegionFieldMode(normalizeRegionFieldMode(product.regionFieldMode));
      setCatalogTimerEnabled(product.catalogTimerEnabled === true);
      setCatalogPromoEnabled(product.catalogPromoEnabled === true);
      setRequirePhoneOtp(product.requirePhoneOtp === true);
      setOtpChannel(normalizeOtpChannel(product.otpChannel));
      setOrderButtonText(product.orderButtonText || '🛒 BUYURTMA BERISH');
      setSubButtonText(product.subButtonText ?? '💰To‘lovni mahsulot qo‘lingizga yetib borgach amalga oshirasiz');
      setConsentCheckbox(product.consentCheckbox ?? true);
      setAllowQuantitySelection(Boolean(product.allowQuantitySelection));
      setMaxQuantity(String(product.maxQuantity ?? 10));
      setDefaultQuantity(String(product.defaultQuantity ?? 1));
      setAllowSizeSelection(Boolean(product.allowSizeSelection));
      setSizes(parseProductSizes(product.sizes));
      setSizeMeta(
        Object.fromEntries(
          normalizeSizeOptions(product.sizeOptions, parseProductSizes(product.sizes), product.unavailableSizes).map(o => [
            o.label.toLowerCase(),
            { price: o.price ? String(o.price) : '', oldPrice: o.oldPrice ? String(o.oldPrice) : '', available: o.available },
          ])
        )
      );
      setSizeInput('');
      setSizeRequired(product.sizeRequired ?? true);
      setTrustBadges(safeParseArray(product.trustBadges).join('\n'));
      setFooterText(product.footerText ?? 'Online Market Shop © 2026. Barcha huquqlar himoyalangan.');
      setSeoTitle(product.seoTitle || '');
      setSeoDescription(product.seoDescription || '');
      setIsPublished(product.isPublished ?? true);
      setCpaEnabled(Boolean(product.cpaEnabled));
      setCpaModel(product.cpaModel === 'CPS' ? 'CPS' : 'CPL');
      setCpaCommissionValue(String(product.cpaCommissionValue ?? (product.cpaModel === 'CPS' ? 10 : 30000)));
      setCpaTargetStatus(product.cpaTargetStatus === 'Yakunlandi' ? 'Yakunlandi' : 'Tasdiqlandi');
    } else {
      const defaultExpiry = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
      setTitle('');
      setSlug('');
      setIsSlugManuallyEdited(false);
      setDescription('');
      setVendorId('');
      setStockQuantity('');
      setSalesCount('0');
      setLeadBonus('0');
      setPreorderCount('0');
      setIsTop(false);
      setIsSandbox(false);
      setIsContest(false);
      setVariants([]);
      setCreatives([]);
      setCreativeTitle('');
      setCreativeUrl('');
      setCreativeError(null);
      setMainImage('');
      setAdditionalImages('');
      setVideoUrl('');
      setOriginalPrice('500000');
      setDiscountPrice('250000');
      setCurrency("so'm");
      setCountdownExpiry(toLocalDateTimeInput(defaultExpiry));
      setTimerEnabled(true);
      setEvergreenTimerEnabled(false);
      setTimerStyle(DEFAULT_TIMER_STYLE);
      setTimerMode(DEFAULT_TIMER_MODE);
      setTimerAccent(DEFAULT_TIMER_ACCENT);
      setLandingTemplate(ORGANIC_TEMPLATE_ID);
      setLandingTheme('dark');
      setCtaAutoHide('default');
      setGalleryMode('manual');
      setGalleryIntervalSec(GALLERY_INTERVAL_DEFAULT);
      setExpiredMessage('Ushbu aksiya muddati tugadi!');
      setPromoBadge('50% CHEGIRMA — AKSIYA');
      setDiscountBadgeText('');
      setNameFieldRequired(true);
      setPhoneFieldRequired(true);
      setRegionFieldMode('inherit');
      setCatalogTimerEnabled(false);
      setCatalogPromoEnabled(false);
      setOrderButtonText('🛒 BUYURTMA BERISH');
      setSubButtonText('💰To‘lovni mahsulot qo‘lingizga yetib borgach amalga oshirasiz');
      setConsentCheckbox(true);
      setAllowQuantitySelection(false);
      setMaxQuantity('10');
      setDefaultQuantity('1');
      setAllowSizeSelection(false);
      setSizes([]);
      setSizeMeta({});
      setSizeInput('');
      setSizeRequired(true);
      setTrustBadges('');
      setFooterText('Online Market Shop © 2026. Barcha huquqlar himoyalangan.');
      setSeoTitle('');
      setSeoDescription('');
      setIsPublished(true);
      setCpaEnabled(false);
      setCpaModel('CPL');
      setCpaCommissionValue('30000');
      setCpaTargetStatus('Tasdiqlandi');
    }
  }, [product, isOpen]);

  // Generate QR code for product URL
  useEffect(() => {
    if (!isOpen) return;
    const currentSlug = slug || 'mahsulot';
    const sampleUrl = isCatalogType ? catalogProductUrl(currentSlug) : promoUrl(currentSlug);
    QRCode.toDataURL(sampleUrl, { width: 200, margin: 2 })
      .then(url => setQrCodeUrl(url))
      .catch(() => {});
  }, [slug, isOpen, isCatalogType]);

  // Load Store Owner (Vendor) options & saved creatives strictly in authenticated Admin session
  useEffect(() => {
    if (!isOpen || !isAdminAuthenticated) return;
    apiRequest<{ vendors: VendorOption[] }>('/api/vendors/options')
      .then(res => setVendorOptions(res.vendors || []))
      .catch(() => {});
    if (product?.id) {
      apiRequest<{ creatives: ProductCreative[] }>(`/api/products/${product.id}/creatives`)
        .then(res => setCreatives(res.creatives || []))
        .catch(() => {});
    }
  }, [isOpen, isAdminAuthenticated, product?.id]);

  const livePreviewProduct = React.useMemo(
    () =>
      buildPreviewProductFromEditorState({
        id: product?.id,
        uuid: product?.uuid,
        title,
        slug,
        description,
        mainImage,
        additionalImages,
        videoUrl,
        originalPrice,
        discountPrice,
        currency,
        countdownExpiry,
        timerEnabled,
        evergreenTimerEnabled,
        timerStyle,
        timerMode,
        timerAccent,
        landingTemplate,
        landingTheme,
        ctaAutoHide,
        galleryMode,
        galleryIntervalSec,
        expiredMessage,
        promoBadge,
        discountBadgeText,
        orderButtonText,
        subButtonText,
        nameFieldRequired,
        phoneFieldRequired,
        regionFieldMode,
        globalRegionFieldEnabled,
        requirePhoneOtp,
        otpChannel,
        consentCheckbox,
        allowQuantitySelection,
        maxQuantity,
        defaultQuantity,
        allowSizeSelection,
        sizes,
        sizeInput,
        sizeRequired,
        trustBadges,
        footerText,
        seoTitle,
        seoDescription,
        isPublished,
        variants,
      }),
    [
      product?.id,
      product?.uuid,
      title,
      slug,
      description,
      mainImage,
      additionalImages,
      videoUrl,
      originalPrice,
      discountPrice,
      currency,
      countdownExpiry,
      timerEnabled,
      evergreenTimerEnabled,
      timerStyle,
      timerMode,
      timerAccent,
      landingTemplate,
      landingTheme,
      ctaAutoHide,
      galleryMode,
      galleryIntervalSec,
      expiredMessage,
      promoBadge,
      discountBadgeText,
      orderButtonText,
      subButtonText,
      nameFieldRequired,
      phoneFieldRequired,
      regionFieldMode,
      globalRegionFieldEnabled,
      requirePhoneOtp,
      otpChannel,
      consentCheckbox,
      allowQuantitySelection,
      maxQuantity,
      defaultQuantity,
      allowSizeSelection,
      sizes,
      sizeInput,
      sizeRequired,
      trustBadges,
      footerText,
      seoTitle,
      seoDescription,
      isPublished,
      variants,
    ]
  );

  useEffect(() => {
    if (!isOpen) return;
    bodyScrollRef.current?.scrollTo({ top: 0 });
  }, [activeTab, isOpen]);

  // Global "show region on order form" setting (for the 'inherit' option label and live preview)
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    apiRequest<{ settings: { orderFormRegionEnabled: boolean } }>('/api/system/site-settings')
      .then(res => {
        if (!cancelled && res?.settings) setGlobalRegionFieldEnabled(res.settings.orderFormRegionEnabled !== false);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen || !isAdminAuthenticated) return null;

  const uploadWithProgress = (
    url: string,
    body: XMLHttpRequestBodyInit,
    contentType: string,
    onProgress: (percent: number) => void,
    fallbackError: string
  ): Promise<{ url: string }> => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('Content-Type', contentType);
      const token = localStorage.getItem('admin_token');
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }

      xhr.upload.onprogress = evt => {
        if (evt.lengthComputable && evt.total > 0) {
          const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
          onProgress(pct);
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300 && data.url) {
            onProgress(100);
            resolve({ url: data.url });
          } else {
            reject(new Error(data.error || fallbackError));
          }
        } catch {
          reject(new Error(fallbackError));
        }
      };

      xhr.onerror = () => reject(new Error(t.common.networkError));
      xhr.onabort = () => reject(new Error(fallbackError));
      xhr.send(body);
    });
  };

  const uploadImageFile = async (
    file: File,
    onProgress: (percent: number) => void
  ): Promise<string> => {
    const validImageMime = /^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type);
    const validImageExt = /\.(jpe?g|png|webp|gif)$/i.test(file.name);
    if (!validImageMime && !validImageExt) {
      throw new Error(t.productEditor.errImageType);
    }
    // Large photos are accepted: they are scaled down and re-encoded as WebP before upload
    if (file.size > 25 * 1024 * 1024) {
      throw new Error(t.productEditor.errImageSize);
    }

    onProgress(5);
    const optimized = await optimizeImageBlob(file);
    if (optimized.blob.size > 5 * 1024 * 1024) {
      throw new Error(t.productEditor.errImageSize);
    }
    const dataUrl = await blobToDataUrl(optimized.blob).catch(() => {
      throw new Error(t.productEditor.errFileRead);
    });

    const res = await uploadWithProgress(
      '/api/products/upload-image',
      JSON.stringify({ dataUrl }),
      'application/json',
      pct => onProgress(Math.max(10, pct)),
      t.productEditor.errMainUpload
    );
    return res.url;
  };

  const handleMainImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || isUploadingMain) return;
    setError(null);
    setIsUploadingMain(true);
    setMainUploadProgress(0);
    try {
      const url = await uploadImageFile(file, setMainUploadProgress);
      setMainImage(url);
    } catch (err: any) {
      setError(err.message || t.productEditor.errMainUpload);
    } finally {
      setIsUploadingMain(false);
      setMainUploadProgress(0);
      e.target.value = '';
    }
  };

  /**
   * Re-encodes already uploaded heavy photos (e.g. 2.6 MB PNG creatives) as light WebP copies and puts the
   * new URLs into the form; the admin then saves the product. The old files stay untouched in storage.
   */
  const handleOptimizeImages = async () => {
    if (optimizeStatus.busy) return;
    const mainUrl = mainImage.trim();
    const extras = additionalImages.split('\n').map((u: string) => u.trim()).filter(Boolean);
    const targets = Array.from(new Set([mainUrl, ...extras].filter(u => u && !isLikelyOptimizedUrl(u))));
    if (targets.length === 0) {
      setOptimizeStatus({ busy: false, text: t.productEditor.optimizeImagesNone, tone: 'ok' });
      return;
    }
    setOptimizeStatus({ busy: true, text: t.productEditor.optimizeImagesBusy.replace('{n}', `0/${targets.length}`), tone: 'ok' });
    const replaced = new Map<string, string>();
    let before = 0;
    let after = 0;
    let failed = 0;
    for (let i = 0; i < targets.length; i++) {
      const url = targets[i];
      try {
        const blob = await fetchImageBlob(url);
        const optimized = await optimizeImageBlob(blob);
        before += blob.size;
        if (optimized.changed) {
          const res = await uploadWithProgress(
            '/api/products/upload-image',
            JSON.stringify({ dataUrl: await blobToDataUrl(optimized.blob) }),
            'application/json',
            () => {},
            t.productEditor.errMainUpload
          );
          replaced.set(url, res.url);
          after += optimized.blob.size;
        } else {
          after += blob.size;
        }
      } catch {
        failed += 1;
      }
      setOptimizeStatus({ busy: true, text: t.productEditor.optimizeImagesBusy.replace('{n}', `${i + 1}/${targets.length}`), tone: 'ok' });
    }
    if (replaced.size > 0) {
      if (replaced.has(mainUrl)) setMainImage(replaced.get(mainUrl)!);
      setAdditionalImages(extras.map((u: string) => replaced.get(u) ?? u).join('\n'));
    }
    const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
    const parts: string[] = [];
    if (replaced.size > 0) {
      parts.push(
        t.productEditor.optimizeImagesResult
          .replace('{count}', String(replaced.size))
          .replace('{before}', kb(before))
          .replace('{after}', kb(after))
      );
    } else if (failed < targets.length) {
      parts.push(t.productEditor.optimizeImagesNone);
    }
    if (failed > 0) parts.push(t.productEditor.optimizeImagesFailed.replace('{count}', String(failed)));
    setOptimizeStatus({ busy: false, text: parts.join(' '), tone: failed > 0 ? 'warn' : 'ok' });
  };

  const handleExtraImagesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    if (files.length === 0 || isUploadingExtra) return;
    setError(null);
    setIsUploadingExtra(true);
    setExtraUploadProgress(0);
    try {
      const uploadedUrls: string[] = [];
      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        const url = await uploadImageFile(file, filePct => {
          const overall = Math.round(((idx + filePct / 100) / files.length) * 100);
          setExtraUploadProgress(overall);
        });
        uploadedUrls.push(url);
      }
      const existingList = additionalImages
        .split('\n')
        .map((s: string) => s.trim())
        .filter(Boolean);
      setAdditionalImages([...existingList, ...uploadedUrls].join('\n'));
    } catch (err: any) {
      setError(err.message || t.productEditor.errExtraUpload);
    } finally {
      setIsUploadingExtra(false);
      setExtraUploadProgress(0);
      e.target.value = '';
    }
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || isUploadingVideo) return;
    setError(null);

    const validType =
      file.type === 'video/mp4' ||
      file.type === 'video/webm' ||
      file.type === 'video/quicktime' ||
      /\.(mp4|webm|mov)$/i.test(file.name);

    if (!validType) {
      setError(t.productEditor.errVideoFormat);
      e.target.value = '';
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setError(t.productEditor.errVideoSize);
      e.target.value = '';
      return;
    }

    setIsUploadingVideo(true);
    setVideoUploadProgress(1);
    setVideoUploadSizeMb((file.size / (1024 * 1024)).toFixed(1));
    try {
      const res = await uploadWithProgress(
        '/api/products/upload-video',
        file,
        file.type || 'video/mp4',
        setVideoUploadProgress,
        t.productEditor.errVideoUpload
      );
      setVideoUrl(res.url);
    } catch (err: any) {
      setError(err.message || t.productEditor.errVideoUpload);
    } finally {
      setIsUploadingVideo(false);
      setVideoUploadProgress(0);
      setVideoUploadSizeMb(null);
      e.target.value = '';
    }
  };

  const handleUploadCreativeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !product?.id || isUploadingCreative) return;
    setCreativeError(null);
    if (file.size > 100 * 1024 * 1024) {
      setCreativeError('Fayl hajmi 100 MB dan oshmasligi kerak.');
      e.target.value = '';
      return;
    }

    setIsUploadingCreative(true);
    setCreativeUploadProgress(2);
    try {
      const uploadRes = await new Promise<{
        url: string;
        mediaType: 'video' | 'image';
        originalFilename: string;
        mimeType: string;
        fileSizeBytes: number;
      }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `/api/products/${product.id}/creatives/upload`, true);
        xhr.withCredentials = true;
        xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
        xhr.setRequestHeader('X-Original-Filename', encodeURIComponent(file.name));
        const token = localStorage.getItem('admin_token');
        if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

        xhr.upload.onprogress = evt => {
          if (evt.lengthComputable && evt.total > 0) {
            setCreativeUploadProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
          }
        };
        xhr.onload = () => {
          try {
            const data = JSON.parse(xhr.responseText || '{}');
            if (xhr.status >= 200 && xhr.status < 300 && data.url) {
              setCreativeUploadProgress(100);
              resolve(data);
            } else {
              reject(new Error(data.error || t.common.errorOccurred));
            }
          } catch {
            reject(new Error(t.common.errorOccurred));
          }
        };
        xhr.onerror = () => reject(new Error(t.common.networkError));
        xhr.send(file);
      });

      const finalTitle =
        creativeTitle.trim() || file.name.replace(/\.[^.]+$/, '') || `Kreativ ${creatives.length + 1}`;
      const savedRes = await apiRequest<{ creative: ProductCreative }>(
        `/api/products/${product.id}/creatives`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: finalTitle,
            mediaType: uploadRes.mediaType,
            fileUrl: uploadRes.url,
            originalFilename: uploadRes.originalFilename,
            mimeType: uploadRes.mimeType,
            fileSizeBytes: uploadRes.fileSizeBytes,
          }),
        }
      );
      setCreatives(prev => [savedRes.creative, ...prev]);
      setCreativeTitle('');
    } catch (err: any) {
      setCreativeError(err.message || t.common.errorOccurred);
    } finally {
      setIsUploadingCreative(false);
      setCreativeUploadProgress(0);
      e.target.value = '';
    }
  };

  const handleAddCreativeUrl = async () => {
    if (!product?.id || !creativeUrl.trim()) return;
    setCreativeError(null);
    const trimmedUrl = creativeUrl.trim();
    const isImg = /\.(jpe?g|png|webp|gif)(\?|$)/i.test(trimmedUrl);
    const finalTitle = creativeTitle.trim() || `Kreativ ${creatives.length + 1}`;
    try {
      const savedRes = await apiRequest<{ creative: ProductCreative }>(
        `/api/products/${product.id}/creatives`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: finalTitle,
            mediaType: isImg ? 'image' : 'video',
            fileUrl: trimmedUrl,
          }),
        }
      );
      setCreatives(prev => [savedRes.creative, ...prev]);
      setCreativeTitle('');
      setCreativeUrl('');
    } catch (err: any) {
      setCreativeError(err.message || t.common.errorOccurred);
    }
  };

  const handleDeleteCreative = async (creativeId: number) => {
    if (!product?.id) return;
    setCreativeError(null);
    try {
      await apiRequest(`/api/products/${product.id}/creatives/${creativeId}`, { method: 'DELETE' });
      setCreatives(prev => prev.filter(c => c.id !== creativeId));
    } catch (err: any) {
      setCreativeError(err.message || t.common.errorOccurred);
    }
  };

  const handleCopyLink = () => {
    const sampleUrl = isCatalogType ? catalogProductUrl(slug || 'mahsulot') : promoUrl(slug || 'mahsulot');
    navigator.clipboard.writeText(sampleUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const showFormError = (msg: string) => {
    setActiveTab('editor');
    setError(msg);
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOriginalPriceError(null);
    setDiscountPriceError(null);

    if (isUploadingMain || isUploadingExtra || isUploadingVideo) {
      return;
    }
    if (canManageCpaNetworks && !isCatalogType && externalCpa.enabled && !externalCpa.networkId) {
      setError(`${cpaTx.extSectionTitle}: ${cpaTx.extChooseNetwork}`);
      return;
    }
    if (canManageCpaNetworks && !isCatalogType) {
      const chErr = externalCpaChannelError(externalCpa);
      if (chErr) {
        setError(`${cpaTx.extSectionTitle}: ${chErr === 'targenix' ? cpaTx.extErrTargenixUrl : cpaTx.extErrWebhookUrl}`);
        return;
      }
      const tgErr = externalCpaTelegramError(externalCpa);
      if (tgErr) {
        setError(`${cpaTx.extSectionTitle}: ${tgErr === 'chat' ? cpaTx.extTgErrChat : cpaTx.extTgErrTopic}`);
        return;
      }
    }

    if (!title.trim() || title.trim().length < 2) {
      showFormError(t.productEditor.errTitleMin);
      return;
    }

    // Link code is generated by the server (/k/<number> or /<letter-code>); never sent as an edit
    const cleanSlug = slug;

    if (!mainImage.trim()) {
      showFormError(t.productEditor.errMainImageReq);
      return;
    }

    const origTrimmed = originalPrice.trim();
    const discTrimmed = discountPrice.trim();
    const parsedOriginal = Number(origTrimmed);
    const parsedDiscount = Number(discTrimmed);

    if (!origTrimmed || !Number.isFinite(parsedOriginal) || parsedOriginal < 0) {
      setOriginalPriceError(t.productEditor.errOriginalPriceInvalid);
      showFormError(t.productEditor.errOriginalPriceInvalid);
      return;
    }

    if (!discTrimmed || !Number.isFinite(parsedDiscount) || parsedDiscount <= 0) {
      setDiscountPriceError(t.productEditor.errDiscountPriceInvalid);
      showFormError(t.productEditor.errDiscountPriceInvalid);
      return;
    }

    const parsedMaxQty = Math.max(1, Math.min(99, Math.round(Number(maxQuantity) || 10)));
    const parsedDefQty = Math.max(1, Math.min(parsedMaxQty, Math.round(Number(defaultQuantity) || 1)));
    const finalSizes = parseProductSizes([...sizes, ...sizeInput.split(',')]);

    if (allowSizeSelection && sizeRequired && finalSizes.length === 0) {
      showFormError(t.productEditor.errSizesRequiredIfMandatory);
      return;
    }

    const parsedCpaVal = Number(cpaCommissionValue || 0);
    if (!isCatalogType && cpaEnabled && (!Number.isFinite(parsedCpaVal) || parsedCpaVal < 0)) {
      showFormError('CPA komissiya qiymati manfiy bo‘lmasligi kerak.');
      return;
    }
    if (!isCatalogType && cpaEnabled && cpaModel === 'CPS' && parsedCpaVal > 100) {
      showFormError('CPS foiz stavkasi 100% dan oshmasligi kerak.');
      return;
    }

    const computedDiscountPercent = calculateDiscountPercent(parsedOriginal, parsedDiscount);

    setIsSaving(true);

    try {
      const additionalImagesArray = additionalImages
        .split('\n')
        .map((s: string) => s.trim())
        .filter(Boolean);

      const trustBadgesArray = trustBadges
        .split('\n')
        .map((s: string) => s.trim())
        .filter(Boolean);

      const cleanedVariants = variants
        .map(v => ({
          label: v.label.trim(),
          sku: v.sku?.trim() || undefined,
          // Empty price = the product's base price (filled in by the server)
          originalPrice: Math.max(0, Math.round(Number(v.originalPrice) || 0)),
          discountPrice: Math.max(0, Math.round(Number(v.discountPrice) || 0)),
          available: v.available !== false,
          stock: v.available === false ? 0 : null,
        }))
        .filter(v => v.label.length > 0);

      const payload = {
        title: title.trim(),
        slug: cleanSlug,
        description,
        ...(isAdminAuthenticated
          ? {
              vendorId: vendorId ? Number(vendorId) : null,
              // '' → null: no stock shown on the card (the stored stock_quantity stays as it was)
              stockManual: stockQuantity.trim() === '' ? null : Math.max(0, Math.round(Number(stockQuantity) || 0)),
              salesCount: Math.max(0, Math.round(Number(salesCount) || 0)),
              leadBonus: Math.max(0, Math.round(Number(leadBonus) || 0)),
              preorderCount: Math.max(0, Math.round(Number(preorderCount) || 0)),
              isTop,
              isSandbox,
              isContest,
            }
          : {}),
        variants: cleanedVariants,
        mainImage: mainImage.trim(),
        additionalImages: JSON.stringify(additionalImagesArray),
        videoUrl: videoUrl.trim(),
        originalPrice: parsedOriginal,
        discountPrice: parsedDiscount,
        discountPercent: computedDiscountPercent,
        currency: currency.trim() || "so'm",
        countdownExpiry: countdownExpiry ? new Date(countdownExpiry).toISOString() : null,
        timerEnabled,
        evergreenTimerEnabled,
        timerStyle,
        timerMode,
        timerAccent,
        landingTemplate,
        landingTheme,
        ctaAutoHide,
        galleryMode,
        galleryIntervalSec,
        expiredMessage,
        promoBadge,
        discountBadgeText: discountBadgeText.trim(),
        orderButtonText: orderButtonText.trim() || '🛒 BUYURTMA BERISH',
        subButtonText,
        nameFieldRequired,
        phoneFieldRequired,
        regionFieldMode,
        productType: effectiveProductType,
        catalogTimerEnabled,
        catalogPromoEnabled,
        requirePhoneOtp,
        otpChannel,
        consentCheckbox,
        allowQuantitySelection,
        maxQuantity: parsedMaxQty,
        defaultQuantity: parsedDefQty,
        allowSizeSelection,
        sizes: finalSizes,
        sizeOptions: finalSizes.map(label => {
          const meta = sizeMetaOf(label);
          return {
            label,
            price: Math.max(0, Math.round(Number(meta.price) || 0)),
            oldPrice: Math.max(0, Math.round(Number(meta.oldPrice) || 0)),
            available: meta.available !== false,
          };
        }),
        sizeRequired,
        cpaEnabled: isCatalogType ? false : cpaEnabled,
        cpaModel,
        cpaCommissionValue: Number.isFinite(parsedCpaVal) && parsedCpaVal >= 0 ? parsedCpaVal : 0,
        cpaTargetStatus,
        trustBadges: JSON.stringify(trustBadgesArray),
        footerText,
        seoTitle: seoTitle.trim() || title.trim(),
        seoDescription: seoDescription.trim() || description.slice(0, 160),
        isPublished,
      };

      let savedProductId: number | null = product ? product.id : null;
      if (product) {
        await apiRequest(`/api/products/${product.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        const created = await apiRequest<{ product?: { id: number } }>('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        savedProductId = created?.product?.id ?? null;
      }

      // Site owner only: link / update / unlink the external CPA network (separate admin-only API)
      let followUpError: string | undefined;
      if (canManageCpaNetworks && !isCatalogType && savedProductId) {
        try {
          await saveExternalCpaConfig(savedProductId, externalCpa);
        } catch (cpaErr: any) {
          followUpError = fillCpa(cpaTx.extErrSave, { error: cpaErr?.message || cpaTx.errSave });
        }
      }

      onSaved(followUpError);
      onClose();
    } catch (err: any) {
      setError(err.message || t.productEditor.errSave);
    } finally {
      setIsSaving(false);
    }
  };

  const extraImagesList = additionalImages
    .split('\n')
    .map((s: string) => s.trim())
    .filter(Boolean);

  const liveDiscountPercent = calculateDiscountPercent(Number(originalPrice), Number(discountPrice));

  const addSizesFromRaw = (rawText: string) => {
    const incoming = parseProductSizes(rawText.split(','));
    if (incoming.length === 0) return;
    setSizes(prev => parseProductSizes([...prev, ...incoming]));
    setSizeInput('');
  };

  const removeSizeChip = (sizeToRemove: string) => {
    setSizes(prev => prev.filter(s => s !== sizeToRemove));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-5xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Top Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-[#2e2f36] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/90 dark:bg-[#222227]/90">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                <span>{product ? t.productEditor.editTitle : t.productEditor.createTitle}</span>
                <span
                  data-testid="editor-product-type"
                  className={`text-[11px] px-2 py-0.5 rounded-full font-bold border ${
                    isCatalogType
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35'
                      : 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/35'
                  }`}
                >
                  {isCatalogType ? t.productEditor.typeCatalogBadge : t.productEditor.typeCpaBadge}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35 font-semibold">
                  {t.productEditor.paramsBadge}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {t.productEditor.modalSubtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="sm:hidden p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-[#2b2c33] transition shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2">
            {/* View Mode Switcher */}
            <div className="bg-slate-100 dark:bg-[#141417] p-1 rounded-xl flex items-center gap-1 border border-slate-200 dark:border-[#32343d] w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setActiveTab('editor')}
                className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                  activeTab === 'editor'
                    ? 'bg-amber-500 text-black shadow'
                    : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                {t.productEditor.tabEdit}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('preview')}
                className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-semibold rounded-lg transition flex items-center justify-center gap-1 cursor-pointer ${
                  activeTab === 'preview'
                    ? 'bg-amber-500 text-black shadow'
                    : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>{t.productEditor.tabPreview}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="hidden sm:flex p-2 min-w-[40px] min-h-[40px] items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-[#2b2c33] transition shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {product && (/\(nusxa\)/i.test(product.title) || /-nusxa-/i.test(product.slug)) && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-500/15 dark:border-amber-500/40 dark:text-amber-200 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t.productEditor.copyProductNotice}</span>
          </div>
        )}

        {error && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 dark:bg-red-950/60 dark:border-red-500/40 dark:text-red-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Modal Body */}
        <div ref={bodyScrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6">
          <form
            id="product-form"
            noValidate
            onSubmit={handleSave}
            className={activeTab === 'editor' ? 'space-y-6' : 'hidden'}
          >
            {/* Section 1: Basic & Subdomain */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 sm:p-5">
                <h4 className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider mb-4">
                  {t.productEditor.sec1Title}
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.productEditor.nameLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={e => {
                        const val = e.target.value;
                        setTitle(val);
                      }}
                      placeholder={t.productEditor.namePlaceholder}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.productEditor.slugLabel}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        disabled={!slug}
                        data-testid="product-slug-readonly"
                        value={slug ? (isCatalogType ? catalogProductUrl(slug) : promoUrl(slug)) : ''}
                        placeholder={t.productEditor.slugPlaceholder}
                        className="w-full min-w-0 bg-slate-50 dark:bg-[#101013] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm font-mono text-amber-700 dark:text-amber-300 placeholder-slate-400 dark:placeholder-zinc-500 cursor-default focus:outline-none"
                      />
                      {slug && (
                        <button
                          type="button"
                          data-testid="product-slug-copy"
                          aria-label={t.productEditor.slugLabel}
                          title={t.productEditor.slugLabel}
                          onClick={() => {
                            navigator.clipboard?.writeText(isCatalogType ? catalogProductUrl(slug) : promoUrl(slug)).catch(() => {});
                          }}
                          className="shrink-0 w-10 h-10 rounded-xl border border-slate-300 dark:border-[#32343d] text-slate-600 dark:text-zinc-300 hover:border-amber-500 hover:text-amber-600 dark:hover:text-amber-400 flex items-center justify-center"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-4">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.productEditor.descriptionLabel}
                  </label>
                  {/* Bold / regular formatting: wraps the selected text in **…** (rendered bold on the landing) */}
                  <div className="flex items-center gap-1.5 mb-1.5" role="toolbar" aria-label={t.productEditor.descriptionLabel}>
                    {(['bold', 'regular'] as const).map(kind => (
                      <button
                        key={kind}
                        type="button"
                        data-testid={`desc-${kind}-btn`}
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => {
                          const el = descriptionRef.current;
                          if (!el) return;
                          const res = applyRichTextStyle(description, el.selectionStart ?? 0, el.selectionEnd ?? 0, kind);
                          setDescription(res.value);
                          requestAnimationFrame(() => {
                            el.focus();
                            el.setSelectionRange(res.start, res.end);
                          });
                        }}
                        className={`px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#32343d] bg-white dark:bg-[#141417] text-xs text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer ${
                          kind === 'bold' ? 'font-black' : 'font-normal'
                        }`}
                      >
                        {kind === 'bold' ? `B · ${t.productEditor.descBoldBtn}` : `A · ${t.productEditor.descRegularBtn}`}
                      </button>
                    ))}
                  </div>
                  <textarea
                    ref={descriptionRef}
                    rows={6}
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    placeholder={t.productEditor.descriptionPlaceholder}
                    data-testid="product-description-input"
                    className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                  <p className="text-[10px] text-slate-500 dark:text-zinc-500 mt-1 leading-snug">{t.productEditor.descFormatHint}</p>
                  {description.includes('**') && (
                    <div className="mt-2 p-3 rounded-xl bg-white dark:bg-[#18181c] border border-slate-200 dark:border-[#32343d]">
                      <div className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">{t.productEditor.descPreviewLabel}</div>
                      <p data-testid="desc-format-preview" className="text-sm leading-relaxed whitespace-pre-line break-words text-slate-700 dark:text-zinc-200 font-normal">
                        {renderRichText(description, 'font-bold text-slate-900 dark:text-white')}
                      </p>
                    </div>
                  )}
                </div>

                {isAdminAuthenticated && (
                  <>
                    <div className="mt-4 pt-4 border-t border-slate-200 dark:border-[#32343d] grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.productEditor.vendorLabel}
                        </label>
                        <select
                          value={vendorId}
                          onChange={e => setVendorId(e.target.value)}
                          className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                        >
                          <option value="" className="bg-white text-slate-900 dark:bg-[#1c1c20] dark:text-white">
                            {t.productEditor.vendorNoneOption}
                          </option>
                          {vendorOptions.map(v => (
                            <option
                              key={v.id}
                              value={String(v.id)}
                              className="bg-white text-slate-900 dark:bg-[#1c1c20] dark:text-white"
                            >
                              {v.storeName} ({v.status})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {statsTx.stockOptionalLabel}
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={stockQuantity}
                          placeholder="—"
                          title={statsTx.stockOptionalHint}
                          data-testid="product-stock-manual"
                          onChange={e => setStockQuantity(e.target.value)}
                          className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-amber-500"
                        />
                        <p className="mt-1 text-[10.5px] text-slate-500 dark:text-zinc-400 leading-snug">{statsTx.stockOptionalHint}</p>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.productEditor.salesCountLabel}
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={salesCount}
                          onChange={e => setSalesCount(e.target.value)}
                          className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.productEditor.leadBonusLabel}
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="500"
                          value={leadBonus}
                          onChange={e => setLeadBonus(e.target.value)}
                          className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.productEditor.preorderCountLabel}
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={preorderCount}
                          onChange={e => setPreorderCount(e.target.value)}
                          className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-5">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isTop}
                          onChange={e => setIsTop(e.target.checked)}
                          className="rounded border-slate-300 dark:border-[#3a3c46] accent-amber-500"
                        />
                        <span>{t.productEditor.isTopLabel}</span>
                      </label>

                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSandbox}
                          onChange={e => setIsSandbox(e.target.checked)}
                          className="rounded border-slate-300 dark:border-[#3a3c46] accent-amber-500"
                        />
                        <span>{t.productEditor.isSandboxLabel}</span>
                      </label>

                      <label className="flex items-center gap-2 text-xs font-semibold text-violet-700 dark:text-violet-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isContest}
                          onChange={e => setIsContest(e.target.checked)}
                          className="rounded border-slate-300 dark:border-[#3a3c46] accent-violet-500"
                        />
                        <Award className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.productEditor.isContestLabel}</span>
                      </label>
                    </div>
                  </>
                )}
              </div>

              {/* Section 2: Media & Images */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 sm:p-5">
                <h4 className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider mb-3">
                  {t.productEditor.sec2Title}
                </h4>

                {/* Media Size, Format & File Size Guideline Box */}
                <div className="mb-4 p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-500/[0.07] border border-amber-200 dark:border-amber-500/25 space-y-1.5 text-xs text-slate-700 dark:text-zinc-300">
                  <div className="flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-300">
                    <Info className="w-4 h-4 shrink-0" />
                    <span>{t.productEditor.mediaGuideTitle}</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-700 dark:text-zinc-300">
                    {t.productEditor.mediaGuideImage}
                  </p>
                  <p className="text-[11px] leading-relaxed text-slate-700 dark:text-zinc-300">
                    {t.productEditor.mediaGuideVideo}
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                      {t.productEditor.mainImageLabel}
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        required
                        value={mainImage}
                        onChange={e => setMainImage(e.target.value)}
                        placeholder={t.productEditor.mainImagePlaceholder}
                        className="flex-1 bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                      />
                      <input
                        ref={mainFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleMainImageUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={isUploadingMain}
                        onClick={() => mainFileInputRef.current?.click()}
                        className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 dark:bg-[#141417] dark:hover:bg-[#2b2c33] border border-slate-300 dark:border-[#32343d] text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center justify-center gap-1.5 shrink-0 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <Upload className="w-4 h-4" />
                        <span>
                          {isUploadingMain
                            ? `${t.productEditor.uploadingProgressPrefix} ${mainUploadProgress}%`
                            : t.productEditor.uploadImageBtn}
                        </span>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1.5">
                      {t.productEditor.imageLimitsHint}
                    </p>
                    {isUploadingMain && (
                      <div className="mt-2 space-y-1">
                        <div className="w-full h-2 bg-slate-200 dark:bg-[#141417] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-500 transition-all duration-150"
                            style={{ width: `${mainUploadProgress}%` }}
                          />
                        </div>
                      </div>
                    )}
                    {mainImage && (
                      <div className="mt-2.5 flex items-center gap-3">
                        <img
                          src={mainImage}
                          alt={t.productEditor.mainImagePreviewHint}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-[#32343d] bg-slate-100 dark:bg-[#141417]"
                        />
                        <span className="text-[11px] text-slate-500 dark:text-zinc-400">{t.productEditor.mainImagePreviewHint}</span>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-200 dark:border-[#32343d]">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                        {t.productEditor.extraImagesLabel}
                      </label>
                      <input
                        ref={extraFileInputRef}
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleExtraImagesUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={isUploadingExtra}
                        onClick={() => extraFileInputRef.current?.click()}
                        className="text-xs text-amber-700 hover:text-amber-600 dark:text-amber-400 dark:hover:text-amber-300 font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>
                          {isUploadingExtra
                            ? `${t.productEditor.uploadingProgressPrefix} ${extraUploadProgress}%`
                            : t.productEditor.addGalleryBtn}
                        </span>
                      </button>
                    </div>

                    {isUploadingExtra && (
                      <div className="mb-2 space-y-1">
                        <div className="w-full h-2 bg-slate-200 dark:bg-[#141417] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-500 transition-all duration-150"
                            style={{ width: `${extraUploadProgress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <textarea
                      rows={3}
                      value={additionalImages}
                      onChange={e => setAdditionalImages(e.target.value)}
                      placeholder="https://images.unsplash.com/...&#10;/uploads/..."
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-700 dark:text-zinc-300 placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />

                    {extraImagesList.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-2.5">
                        {extraImagesList.map((imgUrl, i) => (
                          <div key={i} className="relative group w-14 h-14 rounded-xl overflow-hidden border border-slate-200 dark:border-[#32343d] bg-slate-100 dark:bg-[#141417]">
                            <img src={imgUrl} alt={`Extra ${i + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={() => {
                                const updated = extraImagesList.filter((_, idx) => idx !== i);
                                setAdditionalImages(updated.join('\n'));
                              }}
                              className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 flex items-center justify-center text-red-400 transition cursor-pointer"
                              title={t.productEditor.removeImageTitle}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* One click: heavy photos already uploaded → light WebP copies (faster ad landing) */}
                  {(mainImage.trim() || extraImagesList.length > 0) && (
                    <div className="pt-3 border-t border-slate-200 dark:border-[#32343d]" data-testid="optimize-images-block">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 flex-1 min-w-[180px]">
                          {t.productEditor.optimizeImagesHint}
                        </p>
                        <button
                          type="button"
                          onClick={handleOptimizeImages}
                          disabled={optimizeStatus.busy || isUploadingMain || isUploadingExtra}
                          data-testid="optimize-images-btn"
                          className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          {t.productEditor.optimizeImagesBtn}
                        </button>
                      </div>
                      {optimizeStatus.text && (
                        <p
                          data-testid="optimize-images-status"
                          className={`mt-2 text-[11px] font-semibold ${
                            optimizeStatus.tone === 'warn' ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {optimizeStatus.text}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Video URL Field & MP4 File Upload */}
                  <div className="pt-3 border-t border-slate-200 dark:border-[#32343d]">
                    <label htmlFor="product-video-url" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                      <Film className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>{t.productEditor.videoUrlLabel}</span>
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        id="product-video-url"
                        type="text"
                        value={videoUrl}
                        onChange={e => setVideoUrl(e.target.value)}
                        placeholder={t.productEditor.videoUrlPlaceholder}
                        autoComplete="off"
                        spellCheck={false}
                        className="flex-1 bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                      />
                      <input
                        ref={videoFileInputRef}
                        type="file"
                        accept="video/mp4,.mp4,video/webm,video/quicktime"
                        onChange={handleVideoUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={isUploadingVideo}
                        onClick={() => videoFileInputRef.current?.click()}
                        className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 dark:bg-[#141417] dark:hover:bg-[#2b2c33] border border-slate-300 dark:border-[#32343d] text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center justify-center gap-1.5 shrink-0 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <Upload className="w-4 h-4 shrink-0" />
                        <span>
                          {isUploadingVideo
                            ? `${t.productEditor.uploadingVideoBtn} ${videoUploadProgress}%`
                            : t.productEditor.uploadVideoBtn}
                        </span>
                      </button>
                    </div>

                    {isUploadingVideo && (
                      <div className="mt-2.5 p-2.5 rounded-xl bg-white dark:bg-[#18181c] border border-amber-300 dark:border-amber-500/35 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold">
                          <span className="text-amber-700 dark:text-amber-300">
                            {t.productEditor.uploadingProgressPrefix} {videoUploadProgress}%
                          </span>
                          {videoUploadSizeMb && (
                            <span className="text-slate-500 dark:text-zinc-400 font-mono">{videoUploadSizeMb} MB / 50 MB</span>
                          )}
                        </div>
                        <div className="w-full h-2 bg-slate-200 dark:bg-[#141417] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-150"
                            style={{ width: `${videoUploadProgress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1.5">
                      {t.productEditor.videoLimitsHint}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-500 mt-0.5">
                      {t.productEditor.videoHint}
                    </p>
                  </div>
                </div>
              </div>

              {/* Section 3: Pricing & Timer */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 sm:p-5">
                <h4 className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider mb-4">
                  {t.productEditor.sec3Title}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.productEditor.oldPriceLabel}
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={originalPrice}
                      onChange={e => {
                        setOriginalPrice(e.target.value);
                        if (originalPriceError) setOriginalPriceError(null);
                      }}
                      className={`w-full bg-white dark:bg-[#141417] border rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none ${
                        originalPriceError
                          ? 'border-red-500 focus:border-red-400'
                          : 'border-slate-300 dark:border-[#32343d] focus:border-amber-500'
                      }`}
                    />
                    {originalPriceError && (
                      <p className="text-[11px] text-red-600 dark:text-red-400 mt-1 font-medium">{originalPriceError}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.productEditor.discountPriceLabel}
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={discountPrice}
                      onChange={e => {
                        setDiscountPrice(e.target.value);
                        if (discountPriceError) setDiscountPriceError(null);
                      }}
                      className={`w-full bg-white dark:bg-[#141417] border rounded-xl px-3.5 py-2.5 text-sm font-bold text-emerald-600 dark:text-emerald-400 focus:outline-none ${
                        discountPriceError
                          ? 'border-red-500 focus:border-red-400'
                          : 'border-slate-300 dark:border-[#32343d] focus:border-emerald-500'
                      }`}
                    />
                    {discountPriceError && (
                      <p className="text-[11px] text-red-600 dark:text-red-400 mt-1 font-medium">{discountPriceError}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.productEditor.currencyLabel}
                    </label>
                    <input
                      type="text"
                      value={currency}
                      onChange={e => setCurrency(e.target.value)}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                {/* Live Discount Percentage Indicator */}
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#18181c] border border-slate-200 dark:border-[#32343d]">
                  <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                    {t.productEditor.discountPercentBadgeLabel}
                  </span>
                  {liveDiscountPercent > 0 ? (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-500/15 dark:border-red-500/40 dark:text-red-300 text-xs font-black tabular-nums">
                      -{liveDiscountPercent}%
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-600 dark:bg-[#222227] dark:border-[#32343d] dark:text-zinc-400 text-xs font-bold tabular-nums">
                      {t.productEditor.noDiscountLabel}
                    </span>
                  )}
                </div>

                {/* Manual landing discount badge (optional). The calculator above stays as a helper. */}
                <div className="mt-3 px-3.5 py-3 rounded-xl bg-white dark:bg-[#18181c] border border-slate-200 dark:border-[#32343d]" data-testid="discount-badge-settings">
                  <label htmlFor="discount-badge-text" className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.productEditor.discountBadgeManualLabel}
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="discount-badge-text"
                      type="text"
                      maxLength={16}
                      value={discountBadgeText}
                      onChange={e => setDiscountBadgeText(e.target.value)}
                      placeholder={t.productEditor.discountBadgeManualPlaceholder}
                      data-testid="discount-badge-input"
                      className="flex-1 min-w-0 bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                    {liveDiscountPercent > 0 && (
                      <button
                        type="button"
                        onClick={() => setDiscountBadgeText(`-${liveDiscountPercent}%`)}
                        data-testid="discount-badge-use-calculated"
                        className="shrink-0 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-[#32343d] text-xs font-bold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#222227] cursor-pointer"
                      >
                        {t.productEditor.discountBadgeUseCalculated} (-{liveDiscountPercent}%)
                      </button>
                    )}
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
                    <span>{t.productEditor.discountBadgePreviewLabel}</span>
                    {formatDiscountBadge(discountBadgeText) ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-gradient-to-r from-brand-700 to-brand-600 text-white text-xs font-black tabular-nums">
                        {formatDiscountBadge(discountBadgeText)}
                      </span>
                    ) : (
                      <span className="font-semibold">{t.productEditor.discountBadgeHidden}</span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-zinc-500 mt-1 leading-snug">{t.productEditor.discountBadgeManualHint}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 pt-4 border-t border-slate-200 dark:border-[#32343d]">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.productEditor.timerExpiryLabel}
                    </label>
                    <input
                      type="datetime-local"
                      value={countdownExpiry}
                      onChange={e => setCountdownExpiry(e.target.value)}
                      disabled={evergreenTimerEnabled}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.productEditor.expiredMessageLabel}
                    </label>
                    <input
                      type="text"
                      value={expiredMessage}
                      onChange={e => setExpiredMessage(e.target.value)}
                      disabled={evergreenTimerEnabled}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                {evergreenTimerEnabled && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300/90 mt-2 font-medium">
                    {t.productEditor.evergreenActiveOverrideNote}
                  </p>
                )}

                <div className="space-y-3 mt-4">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="timerEnabled"
                      checked={timerEnabled}
                      onChange={e => setTimerEnabled(e.target.checked)}
                      className="rounded border-slate-300 dark:border-[#3a3c46] accent-amber-500"
                    />
                    <label htmlFor="timerEnabled" className="text-xs font-medium text-slate-700 dark:text-zinc-300 cursor-pointer">
                      {t.productEditor.timerEnabledLabel}
                    </label>
                  </div>

                  {/* Optional 24-Hour Evergreen Cyclic Timer Toggle */}
                  <div className="p-3.5 rounded-xl bg-white dark:bg-[#18181c] border border-amber-300 dark:border-amber-500/30 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                        {t.productEditor.evergreenTimerLabel}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">
                        {t.productEditor.evergreenTimerDesc}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={evergreenTimerEnabled}
                      onClick={() => setEvergreenTimerEnabled(prev => !prev)}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                        evergreenTimerEnabled ? 'bg-amber-500' : 'bg-slate-300 dark:bg-[#3a3c46]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          evergreenTimerEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Timer look: type (11 styles), shown units (mode) and colour, with a live preview */}
                  <div className="p-3.5 rounded-xl bg-white dark:bg-[#18181c] border border-slate-200 dark:border-[#32343d] space-y-3" data-testid="timer-look-panel">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{t.productEditor.timerLookTitle}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label htmlFor="timer-style-select" className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.productEditor.timerStyleLabel}
                        </label>
                        <select id="timer-style-select" data-testid="timer-style-select" value={timerStyle} onChange={e => setTimerStyle(e.target.value)} className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer">
                          {TIMER_STYLES.map(id => (
                            <option key={id} value={id}>
                              {t.productEditor.timerStyleNames[id] ?? id}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="timer-mode-select" className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.productEditor.timerModeLabel}
                        </label>
                        <select id="timer-mode-select" data-testid="timer-mode-select" value={timerMode} onChange={e => setTimerMode(e.target.value)} className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer">
                          {TIMER_MODES.map(id => (
                            <option key={id} value={id}>
                              {t.productEditor.timerModeNames[id] ?? id}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="timer-accent-select" className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.productEditor.timerAccentLabel}
                        </label>
                        <select id="timer-accent-select" data-testid="timer-accent-select" value={timerAccent} onChange={e => setTimerAccent(e.target.value)} className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer">
                          {TIMER_ACCENTS.map(id => (
                            <option key={id} value={id}>
                              {t.productEditor.timerAccentNames[id] ?? id}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold text-slate-500 dark:text-zinc-400 mb-1">{t.productEditor.timerPreviewLabel}</div>
                      <div className="max-w-[420px]" data-testid="timer-look-preview">
                        <CountdownTimer
                          expiryDate={null}
                          enabled
                          evergreenEnabled
                          expiredMessage=""
                          productKey="editor-preview"
                          useContextLanguage
                          timerStyle={timerStyle}
                          timerMode={timerMode}
                          timerAccent={timerAccent}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Landing + order form light/dark mode (manual; the visitor's device mode is never used) */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 sm:p-5 space-y-3" data-testid="landing-theme-section">
                <div>
                  <h4 className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider">{themeTx.title}</h4>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">{themeTx.hint}</p>
                </div>
                <div role="radiogroup" aria-label={themeTx.title} className="grid grid-cols-2 gap-2.5" data-testid="landing-theme">
                  {(['dark', 'light'] as const).map(mode => {
                    const selected = landingTheme === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-testid={`landing-theme-${mode}`}
                        onClick={() => setLandingTheme(mode)}
                        className={`p-2.5 rounded-xl border-2 transition cursor-pointer flex items-center gap-2.5 min-w-0 text-left ${
                          selected
                            ? 'border-amber-500 bg-amber-50 dark:bg-amber-500/10'
                            : 'border-slate-200 dark:border-[#32343d] bg-white dark:bg-[#18181c] hover:border-amber-400/60'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-9 h-9 rounded-lg shrink-0 border border-black/10 flex items-center justify-center text-base"
                          style={{ background: mode === 'dark' ? '#0F0F12' : '#F8F9FA' }}
                        >
                          {mode === 'dark' ? '🌙' : '☀️'}
                        </span>
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                          {mode === 'dark' ? themeTx.dark : themeTx.light}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {!isCatalogType && landingTemplate !== ORGANIC_TEMPLATE_ID && (
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">{themeTx.templateNote}</p>
                )}
              </div>

              {/* Section 3A: Ad landing page template, floating order button and photo gallery (CPA products) */}
              {!isCatalogType && (() => {
                const activeTpl = getLandingTemplate(landingTemplate);
                return (
                <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 sm:p-5 space-y-4" data-testid="landing-template-section">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider flex items-center gap-1.5">
                        <LayoutTemplate className="w-4 h-4" />
                        {t.productEditor.templateSectionTitle}
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">{t.productEditor.templateSectionHint}</p>
                    </div>
                    <button
                      type="button"
                      data-testid="template-preview-btn"
                      onClick={() => setActiveTab('preview')}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {t.productEditor.templatePreviewBtn}
                    </button>
                  </div>

                  <div role="radiogroup" aria-label={t.productEditor.templateSectionTitle} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" data-testid="template-list">
                    {LANDING_TEMPLATES.map(tpl => {
                      const selected = activeTpl.id === tpl.id;
                      const pal = tpl.palette;
                      const isOrganic = tpl.id === ORGANIC_TEMPLATE_ID;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          data-testid={`template-option-${tpl.id}`}
                          onClick={() => setLandingTemplate(tpl.id)}
                          className={`text-left p-2.5 rounded-xl border-2 transition cursor-pointer flex gap-2.5 items-start min-w-0 ${
                            selected
                              ? 'border-amber-500 bg-amber-50 dark:bg-amber-500/10'
                              : 'border-slate-200 dark:border-[#32343d] bg-white dark:bg-[#18181c] hover:border-amber-400/60'
                          }`}
                        >
                          {/* Mini swatch: page, card, button colours of the template */}
                          <span
                            aria-hidden="true"
                            className="w-11 h-14 rounded-lg shrink-0 p-1 flex flex-col gap-0.5 border border-black/10"
                            style={{ background: isOrganic ? 'linear-gradient(180deg,#7a1e3c,#19191f)' : pal.page }}
                          >
                            <span className="flex-1 rounded" style={{ background: isOrganic ? '#ffffff' : pal.surface }} />
                            <span className="h-2 rounded-sm" style={{ background: isOrganic ? '#b03a62' : pal.button }} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-extrabold text-slate-900 dark:text-white">{tpl.name}</span>
                              {isOrganic && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                  {t.productEditor.templateAlwaysAvailable}
                                </span>
                              )}
                              {selected && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500 text-black">{t.productEditor.templateSelectedBadge}</span>
                              )}
                            </span>
                            <span className="block text-[10.5px] text-slate-500 dark:text-zinc-400 leading-snug mt-0.5">
                              {t.productEditor.templateDescriptions[tpl.id] ?? tpl.description}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {activeTpl.id !== ORGANIC_TEMPLATE_ID && (
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-snug p-2.5 rounded-lg bg-white dark:bg-[#18181c] border border-slate-200 dark:border-[#32343d]" data-testid="template-timer-note">
                      {t.productEditor.templateTimerNote}
                    </p>
                  )}

                  {/* Floating "order now" button near the form */}
                  <div className="p-3.5 rounded-xl bg-white dark:bg-[#18181c] border border-slate-200 dark:border-[#32343d] space-y-2">
                    <label htmlFor="cta-auto-hide-select" className="block text-xs font-bold text-slate-900 dark:text-white">
                      {t.productEditor.ctaAutoHideLabel}
                    </label>
                    {activeTpl.stickyCta ? (
                      <>
                        <select
                          id="cta-auto-hide-select"
                          data-testid="cta-auto-hide-select"
                          value={ctaAutoHide}
                          onChange={e => setCtaAutoHide(normalizeCtaAutoHide(e.target.value))}
                          className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                        >
                          {(['default', 'on', 'off'] as const).map(m => (
                            <option key={m} value={m}>
                              {t.productEditor.ctaAutoHideNames[m]}
                              {m === 'default' ? ` (${t.productEditor.ctaAutoHideNames[activeTpl.autoHideCtaNearForm ? 'on' : 'off']})` : ''}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">{t.productEditor.ctaAutoHideHint}</p>
                      </>
                    ) : (
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400" data-testid="cta-no-sticky-note">{t.productEditor.ctaNoStickyNote}</p>
                    )}
                  </div>

                  {/* Photo gallery: manual / automatic (photos only, a video never autoplays) */}
                  <div className="p-3.5 rounded-xl bg-white dark:bg-[#18181c] border border-slate-200 dark:border-[#32343d] space-y-2.5" data-testid="gallery-mode-panel">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{t.productEditor.galleryModeLabel}</div>
                    <div role="radiogroup" className="grid grid-cols-2 gap-2">
                      {(['manual', 'auto'] as const).map(m => (
                        <button
                          key={m}
                          type="button"
                          role="radio"
                          aria-checked={galleryMode === m}
                          data-testid={`gallery-mode-${m}`}
                          onClick={() => setGalleryMode(m)}
                          className={`px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer transition ${
                            galleryMode === m
                              ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300'
                              : 'border-slate-200 dark:border-[#32343d] text-slate-700 dark:text-zinc-300'
                          }`}
                        >
                          {t.productEditor.galleryModeNames[m]}
                        </button>
                      ))}
                    </div>
                    {galleryMode === 'auto' && (
                      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300">
                        <span>{t.productEditor.galleryIntervalLabel}</span>
                        <input
                          type="number"
                          data-testid="gallery-interval-input"
                          min={GALLERY_INTERVAL_MIN}
                          max={GALLERY_INTERVAL_MAX}
                          value={galleryIntervalSec}
                          onChange={e => setGalleryIntervalSec(Number(e.target.value))}
                          onBlur={() => setGalleryIntervalSec(normalizeGalleryInterval(galleryIntervalSec))}
                          className="w-20 bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-lg px-2.5 py-1.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </label>
                    )}
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">{t.productEditor.galleryModeHint}</p>
                  </div>
                </div>
                );
              })()}

              {/* Section 3B: Customer Order Options (Quantity & Size) */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 sm:p-5 space-y-4">
                <h4 className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider">
                  {t.productEditor.orderParamsTitle}
                </h4>

                {/* Quantity Selection Toggle */}
                <div className="p-3.5 rounded-xl bg-white dark:bg-[#18181c] border border-slate-200 dark:border-[#32343d] space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Hash className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>{t.productEditor.qtyToggleLabel}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">
                        {t.productEditor.qtyToggleDesc}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={allowQuantitySelection}
                      onClick={() => setAllowQuantitySelection(prev => !prev)}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                        allowQuantitySelection ? 'bg-amber-500' : 'bg-slate-300 dark:bg-[#3a3c46]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          allowQuantitySelection ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {allowQuantitySelection && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-200 dark:border-[#32343d]">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.productEditor.qtyDefaultLabel}
                        </label>
                        <input
                          type="number"
                          min="1"
                          max={Math.max(1, Number(maxQuantity) || 10)}
                          value={defaultQuantity}
                          onChange={e => setDefaultQuantity(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.productEditor.qtyMaxLabel}
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="99"
                          value={maxQuantity}
                          onChange={e => setMaxQuantity(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Optional 18+ / phone confirmation (OTP) */}
                <div
                  data-testid="otp-settings"
                  className="p-3.5 rounded-xl bg-white dark:bg-[#18181c] border border-slate-200 dark:border-[#32343d] space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>{t.productEditor.otpToggleLabel}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">
                        {t.productEditor.otpToggleDesc}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={requirePhoneOtp}
                      aria-label={t.productEditor.otpToggleLabel}
                      data-testid="otp-toggle"
                      onClick={() => setRequirePhoneOtp(prev => !prev)}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                        requirePhoneOtp ? 'bg-amber-500' : 'bg-slate-300 dark:bg-[#3a3c46]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          requirePhoneOtp ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {requirePhoneOtp && (
                    <div className="pt-3 border-t border-slate-200 dark:border-[#32343d] space-y-2">
                      <label htmlFor="otp-channel" className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                        {t.productEditor.otpChannelLabel}
                      </label>
                      <select
                        id="otp-channel"
                        data-testid="otp-channel"
                        value={otpChannel}
                        onChange={e => setOtpChannel(normalizeOtpChannel(e.target.value))}
                        className="w-full bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                      >
                        {OTP_CHANNELS.map(ch => (
                          <option key={ch} value={ch}>
                            {ch === 'none'
                              ? t.productEditor.otpChannelNone
                              : ch === 'sms'
                              ? t.productEditor.otpChannelSms
                              : ch === 'telegram'
                              ? t.productEditor.otpChannelTelegram
                              : t.productEditor.otpChannelHybrid}
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">
                        {otpChannel === 'none' ? t.productEditor.otpChannelNoneHint : t.productEditor.otpTestModeHint}
                      </p>
                    </div>
                  )}
                </div>

                {/* Size Selection Toggle */}
                <div className="p-3.5 rounded-xl bg-white dark:bg-[#18181c] border border-slate-200 dark:border-[#32343d] space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Ruler className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>{t.productEditor.sizeToggleLabel}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-snug">
                        {t.productEditor.sizeToggleDesc}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={allowSizeSelection}
                      onClick={() => setAllowSizeSelection(prev => !prev)}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                        allowSizeSelection ? 'bg-amber-500' : 'bg-slate-300 dark:bg-[#3a3c46]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          allowSizeSelection ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {allowSizeSelection && (
                    <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-[#32343d]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-slate-500 dark:text-zinc-400 mr-1">{t.productEditor.sizeTemplatesLabel}</span>
                        <button
                          type="button"
                          onClick={() => setSizes(['S', 'M', 'L', 'XL', 'XXL'])}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-300 dark:border-[#32343d] text-[11px] font-semibold text-amber-700 dark:text-amber-300 transition cursor-pointer"
                        >
                          {t.productEditor.templateClothing}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSizes(['38', '39', '40', '41', '42', '43'])}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-300 dark:border-[#32343d] text-[11px] font-semibold text-amber-700 dark:text-amber-300 transition cursor-pointer"
                        >
                          {t.productEditor.templateShoes}
                        </button>
                        {sizes.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSizes([])}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#141417] dark:hover:bg-[#2b2c33] border border-slate-300 dark:border-[#32343d] text-[11px] font-semibold text-slate-600 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-300 transition cursor-pointer"
                          >
                            {t.productEditor.templateClear}
                          </button>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={sizeInput}
                          onChange={e => setSizeInput(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ',') {
                              e.preventDefault();
                              addSizesFromRaw(sizeInput);
                            }
                          }}
                          placeholder={t.productEditor.sizeInputPlaceholder}
                          className="flex-1 bg-slate-50 dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                        />
                        <button
                          type="button"
                          onClick={() => addSizesFromRaw(sizeInput)}
                          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] border border-slate-300 dark:border-[#32343d] text-xs font-bold text-amber-700 dark:text-amber-400 shrink-0 cursor-pointer"
                        >
                          {t.productEditor.sizeAddBtn}
                        </button>
                      </div>

                      {sizes.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {sizes.map(sz => (
                            <span
                              key={sz}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold ${
                                !sizeMetaOf(sz).available
                                  ? 'bg-slate-100 border-slate-300 text-slate-400 dark:bg-white/[0.04] dark:border-white/[0.12] dark:text-zinc-500'
                                  : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/15 dark:border-amber-500/40 dark:text-amber-200'
                              }`}
                            >
                              <span className={!sizeMetaOf(sz).available ? 'line-through' : ''}>
                                {!sizeMetaOf(sz).available ? '🚫 ' : ''}
                                {sz}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeSizeChip(sz)}
                                aria-label={`${sz} ${t.productEditor.removeImageTitle}`}
                                className="text-amber-700 hover:text-red-600 dark:text-amber-300 dark:hover:text-red-400 font-bold leading-none cursor-pointer"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}

                      {sizes.length > 0 && (
                        <div className="space-y-2" data-testid="size-price-rows">
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400">{t.productEditor.sizeStockHint}</p>
                          <div className="hidden sm:grid grid-cols-12 gap-2 px-2.5 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                            <span className="col-span-2">{t.productEditor.sizeColName}</span>
                            <span className="col-span-3">{t.productEditor.variantDiscPricePlaceholder}</span>
                            <span className="col-span-4">{t.productEditor.variantOrigPricePlaceholder}</span>
                            <span className="col-span-3">{t.productEditor.sizeColStatus}</span>
                          </div>
                          {sizes.map(sz => {
                            const meta = sizeMetaOf(sz);
                            return (
                              <div
                                key={sz}
                                data-testid="size-price-row"
                                className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center bg-white dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl p-2.5"
                              >
                                <span className="col-span-2 sm:col-span-2 text-sm font-black text-slate-900 dark:text-white">{sz}</span>
                                <input
                                  type="number"
                                  min="0"
                                  value={meta.price}
                                  data-testid="size-price-input"
                                  onChange={e => patchSizeMeta(sz, { price: e.target.value })}
                                  placeholder={t.productEditor.sizePriceFallback}
                                  title={t.productEditor.variantDiscPricePlaceholder}
                                  className="sm:col-span-3 bg-slate-50 dark:bg-[#1c1c20] border border-slate-200 dark:border-[#32343d] rounded-lg px-2.5 py-2 text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums focus:outline-none focus:border-amber-500"
                                />
                                <input
                                  type="number"
                                  min="0"
                                  value={meta.oldPrice}
                                  data-testid="size-old-price-input"
                                  onChange={e => patchSizeMeta(sz, { oldPrice: e.target.value })}
                                  placeholder={t.productEditor.sizeOldPriceNone}
                                  title={t.productEditor.variantOrigPricePlaceholder}
                                  className="sm:col-span-4 bg-slate-50 dark:bg-[#1c1c20] border border-slate-200 dark:border-[#32343d] rounded-lg px-2.5 py-2 text-xs font-mono text-slate-700 dark:text-zinc-300 tabular-nums focus:outline-none focus:border-amber-500"
                                />
                                <select
                                  value={meta.available ? 'available' : 'soldout'}
                                  data-testid="size-stock-select"
                                  onChange={e => patchSizeMeta(sz, { available: e.target.value !== 'soldout' })}
                                  className={`col-span-2 sm:col-span-3 border rounded-lg px-2 py-2 text-xs font-bold focus:outline-none focus:border-amber-500 cursor-pointer ${
                                    !meta.available
                                      ? 'bg-slate-100 dark:bg-white/[0.04] border-slate-300 dark:border-[#3a3c46] text-slate-500 dark:text-zinc-400'
                                      : 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                  }`}
                                >
                                  <option value="available">✅ {t.productEditor.variantStatusAvailable}</option>
                                  <option value="soldout">🚫 {t.productEditor.variantStatusSoldOut}</option>
                                </select>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={sizeRequired}
                          onChange={e => setSizeRequired(e.target.checked)}
                          className="rounded border-slate-300 dark:border-[#3a3c46] accent-amber-500"
                        />
                        <span>{t.productEditor.sizeRequiredLabel}</span>
                      </label>
                    </div>
                  )}
                </div>
              </div>

              {/* Site owner only: product fulfilled by an external CPA network (100k.uz, Alijahon.uz, ...) */}
              {canManageCpaNetworks && !isCatalogType && isOpen && (
                <ExternalCpaProductSection
                  productId={product ? product.id : null}
                  salePriceLabel={`${Number(discountPrice || 0).toLocaleString(dateLocale)} ${currency === "so'm" ? t.common.currency : currency}`}
                  state={externalCpa}
                  onChange={setExternalCpa}
                />
              )}

              {/* Section 3C: CPA / Affiliate Program Terms (CPA products only) */}
              {!isCatalogType && (
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider flex items-center gap-1.5">
                      <Handshake className="w-4 h-4 shrink-0" />
                      <span>{t.productEditor.secCpaTitle}</span>
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1 leading-snug">
                      {t.productEditor.cpaEnabledDesc}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cpaEnabled}
                    onClick={() => setCpaEnabled(prev => !prev)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                      cpaEnabled ? 'bg-amber-500' : 'bg-slate-300 dark:bg-[#3a3c46]'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        cpaEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {cpaEnabled && (
                  <div className="pt-3 border-t border-slate-200 dark:border-[#32343d] space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.productEditor.cpaModelLabel}
                        </label>
                        <select
                          value={cpaModel}
                          onChange={e => setCpaModel(e.target.value === 'CPS' ? 'CPS' : 'CPL')}
                          className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                        >
                          <option value="CPL" className="bg-white text-slate-900 dark:bg-[#1c1c20] dark:text-white">{t.productEditor.cpaModelCpl}</option>
                          <option value="CPS" className="bg-white text-slate-900 dark:bg-[#1c1c20] dark:text-white">{t.productEditor.cpaModelCps}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {cpaModel === 'CPS'
                            ? t.productEditor.cpaValuePercentLabel
                            : t.productEditor.cpaValueUzsLabel}
                        </label>
                        <input
                          type="number"
                          min="0"
                          max={cpaModel === 'CPS' ? '100' : undefined}
                          step={cpaModel === 'CPS' ? '0.5' : '1000'}
                          value={cpaCommissionValue}
                          onChange={e => setCpaCommissionValue(e.target.value)}
                          className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm font-bold text-amber-700 dark:text-amber-300 focus:outline-none focus:border-amber-500 tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                          {t.productEditor.cpaTargetLabel}
                        </label>
                        <select
                          value={cpaTargetStatus}
                          onChange={e =>
                            setCpaTargetStatus(e.target.value === 'Yakunlandi' ? 'Yakunlandi' : 'Tasdiqlandi')
                          }
                          className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                        >
                          <option value="Tasdiqlandi" className="bg-white text-slate-900 dark:bg-[#1c1c20] dark:text-white">{t.productEditor.cpaTargetConfirmed}</option>
                          <option value="Yakunlandi" className="bg-white text-slate-900 dark:bg-[#1c1c20] dark:text-white">{t.productEditor.cpaTargetCompleted}</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#18181c] border border-slate-200 dark:border-[#32343d] text-xs">
                      <span className="text-slate-600 dark:text-zinc-400">{t.productEditor.cpaPreviewLabel}</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {(() => {
                          const val = Math.max(0, Number(cpaCommissionValue) || 0);
                          const price = Math.max(0, Number(discountPrice) || 0);
                          const estimated =
                            cpaModel === 'CPS' ? Math.round((price * val) / 100) : Math.round(val);
                          return `${estimated.toLocaleString(dateLocale)} ${currency || "so'm"}`;
                        })()}
                      </span>
                    </div>
                  </div>
                )}
              </div>
              )}

              {/* Section 4: Form & Button Customization */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 sm:p-5">
                <h4 className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider mb-4">
                  {t.productEditor.sec4Title}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.productEditor.promoBadgeLabel}
                    </label>
                    <input
                      type="text"
                      value={promoBadge}
                      onChange={e => setPromoBadge(e.target.value)}
                      placeholder={t.productEditor.promoBadgePlaceholder}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.productEditor.orderBtnTextLabel}
                    </label>
                    <input
                      type="text"
                      value={orderButtonText}
                      onChange={e => setOrderButtonText(e.target.value)}
                      placeholder={t.public.defaultOrderButton}
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="mt-4">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.productEditor.subBtnTextLabel}
                  </label>
                  <input
                    type="text"
                    value={subButtonText}
                    onChange={e => setSubButtonText(e.target.value)}
                    placeholder={t.public.defaultSubButton}
                    className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="mt-4">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1 flex-wrap">
                    <span>{t.productEditor.trustBadgesLabel}</span>
                    <span className="text-[11px] font-semibold lowercase text-emerald-600 dark:text-emerald-400">
                      {t.public.optionalBadge}
                    </span>
                  </label>
                  <textarea
                    rows={4}
                    value={trustBadges}
                    onChange={e => setTrustBadges(e.target.value)}
                    placeholder={t.productEditor.trustBadgesPlaceholder}
                    className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                    {t.productEditor.trustBadgesHint}
                  </p>
                </div>

                <div className="flex flex-wrap gap-6 mt-4 pt-4 border-t border-slate-200 dark:border-[#32343d]">
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={nameFieldRequired}
                      onChange={e => setNameFieldRequired(e.target.checked)}
                      className="rounded border-slate-300 dark:border-[#3a3c46] accent-amber-500"
                    />
                    <span>{t.productEditor.nameRequiredLabel}</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={phoneFieldRequired}
                      onChange={e => setPhoneFieldRequired(e.target.checked)}
                      className="rounded border-slate-300 dark:border-[#3a3c46] accent-amber-500"
                    />
                    <span>{t.productEditor.phoneRequiredLabel}</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPublished}
                      onChange={e => setIsPublished(e.target.checked)}
                      className="rounded border-slate-300 dark:border-[#3a3c46] accent-emerald-500"
                    />
                    <span>{t.productEditor.isPublishedLabel}</span>
                  </label>
                </div>

                <div className="mt-4">
                  <label
                    htmlFor="product-region-field-mode"
                    className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
                  >
                    {t.productEditor.regionFieldModeLabel}
                  </label>
                  <select
                    id="product-region-field-mode"
                    value={regionFieldMode}
                    onChange={e => setRegionFieldMode(normalizeRegionFieldMode(e.target.value))}
                    className="w-full sm:w-auto min-w-[260px] bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 cursor-pointer"
                  >
                    <option value="inherit">
                      {`${t.productEditor.regionFieldModeInherit} (${
                        globalRegionFieldEnabled
                          ? t.productEditor.regionFieldInheritOn
                          : t.productEditor.regionFieldInheritOff
                      })`}
                    </option>
                    <option value="show">{t.productEditor.regionFieldModeShow}</option>
                    <option value="hide">{t.productEditor.regionFieldModeHide}</option>
                  </select>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                    {t.productEditor.regionFieldModeHint}
                  </p>
                </div>

                {/* Catalog products only: catalog page extras (CPA products have no catalog page) */}
                {isCatalogType && (
                  <div className="mt-5 p-4 rounded-2xl bg-slate-50 dark:bg-[#1a1a1e] border border-slate-200 dark:border-[#32343d] space-y-3" data-testid="catalog-page-settings">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
                      {t.productEditor.catalogPageHeading}
                    </h4>
                    {([
                      { id: 'catalogTimerEnabled', checked: catalogTimerEnabled, set: setCatalogTimerEnabled, label: t.productEditor.catalogTimerLabel, hint: t.productEditor.catalogTimerHint },
                      { id: 'catalogPromoEnabled', checked: catalogPromoEnabled, set: setCatalogPromoEnabled, label: t.productEditor.catalogPromoLabel, hint: t.productEditor.catalogPromoHint },
                    ] as const).map(opt => (
                      <label key={opt.id} htmlFor={`storefront-${opt.id}`} className="flex items-start gap-2.5 cursor-pointer">
                        <input
                          id={`storefront-${opt.id}`}
                          type="checkbox"
                          checked={opt.checked}
                          onChange={e => opt.set(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 dark:border-[#3a3c46] accent-amber-500"
                        />
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold text-slate-800 dark:text-zinc-200">{opt.label}</span>
                          <span className="block text-[11px] text-slate-500 dark:text-zinc-400">{opt.hint}</span>
                        </span>
                      </label>
                    ))}
                    <div className="pt-2 border-t border-slate-200 dark:border-[#32343d] flex items-center gap-2 text-[11px]">
                      <span className="shrink-0 font-semibold text-slate-600 dark:text-zinc-300">{t.productEditor.catalogLinkLabel}</span>
                      <code className="flex-1 min-w-0 truncate font-mono text-amber-700 dark:text-amber-300">{catalogProductUrl(slug || 'mahsulot')}</code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(catalogProductUrl(slug || 'mahsulot')).catch(() => {});
                          setCopiedStorefrontLink(true);
                          setTimeout(() => setCopiedStorefrontLink(false), 1800);
                        }}
                        className="shrink-0 px-2 py-1 rounded-lg border border-slate-300 dark:border-[#3a3c46] text-slate-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-[#26262c] font-semibold"
                      >
                        {copiedStorefrontLink ? t.productEditor.linkCopied : t.productEditor.linkCopy}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Section 5: SEO & Footer */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 sm:p-5">
                <h4 className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider mb-4">
                  {t.productEditor.sec5Title}
                </h4>

                {/* SEO title field removed: the saved value is kept, new products use the product title */}
                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                      {t.productEditor.footerTextLabel}
                    </label>
                    <input
                      type="text"
                      value={footerText}
                      onChange={e => setFooterText(e.target.value)}
                      placeholder="Online Market Shop © 2026"
                      className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="mt-4">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                    {t.productEditor.seoDescLabel}
                  </label>
                  <input
                    type="text"
                    value={seoDescription}
                    onChange={e => setSeoDescription(e.target.value)}
                    placeholder={t.productEditor.seoDescPlaceholder}
                    className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Section 6: Product Variants (Pricing & SKU rows) */}
              <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider flex items-center gap-1.5">
                      <Layers className="w-4 h-4 shrink-0" />
                      <span>{t.productEditor.variantsTitle}</span>
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                      {t.productEditor.variantsSubtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setVariants(prev => [
                        ...prev,
                        {
                          label: '',
                          sku: '',
                          // Empty old price = no discount on this variant
                          originalPrice: 0,
                          discountPrice: Number(discountPrice) || 0,
                          available: true,
                        },
                      ])
                    }
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.productEditor.variantAddBtn}</span>
                  </button>
                </div>

                {variants.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-zinc-500">{t.productEditor.variantsEmpty}</p>
                ) : (
                  <div className="space-y-2.5" data-testid="variant-rows">
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">{t.productEditor.variantPriceHint}</p>
                    {variants.map((vr, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl p-2.5"
                      >
                        <input
                          type="text"
                          value={vr.label}
                          onChange={e =>
                            setVariants(prev =>
                              prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                            )
                          }
                          placeholder={t.productEditor.variantLabelPlaceholder}
                          className="sm:col-span-3 bg-slate-50 dark:bg-[#1c1c20] border border-slate-200 dark:border-[#32343d] rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                        <input
                          type="text"
                          value={vr.sku || ''}
                          onChange={e =>
                            setVariants(prev =>
                              prev.map((item, i) => (i === idx ? { ...item, sku: e.target.value } : item))
                            )
                          }
                          placeholder={t.productEditor.variantSkuPlaceholder}
                          className="sm:col-span-2 bg-slate-50 dark:bg-[#1c1c20] border border-slate-200 dark:border-[#32343d] rounded-lg px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                        <input
                          data-testid="variant-price-input"
                          type="number"
                          min="1"
                          required={vr.label.trim().length > 0}
                          value={vr.discountPrice || ''}
                          onChange={e =>
                            setVariants(prev =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, discountPrice: Number(e.target.value) || 0 } : item
                              )
                            )
                          }
                          placeholder={t.productEditor.variantDiscPricePlaceholder}
                          title={t.productEditor.variantDiscPricePlaceholder}
                          className="sm:col-span-2 bg-slate-50 dark:bg-[#1c1c20] border border-slate-200 dark:border-[#32343d] rounded-lg px-2.5 py-2 text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums focus:outline-none focus:border-amber-500"
                        />
                        <input
                          type="number"
                          min="0"
                          data-testid="variant-old-price-input"
                          value={vr.originalPrice || ''}
                          onChange={e =>
                            setVariants(prev =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, originalPrice: Number(e.target.value) || 0 } : item
                              )
                            )
                          }
                          placeholder={t.productEditor.variantOrigPricePlaceholder}
                          title={t.productEditor.variantOrigPricePlaceholder}
                          className="sm:col-span-2 bg-slate-50 dark:bg-[#1c1c20] border border-slate-200 dark:border-[#32343d] rounded-lg px-2.5 py-2 text-xs font-mono text-slate-700 dark:text-zinc-300 tabular-nums focus:outline-none focus:border-amber-500"
                        />
                        <select
                          value={vr.available === false ? 'soldout' : 'available'}
                          data-testid="variant-stock-select"
                          onChange={e =>
                            setVariants(prev =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, available: e.target.value !== 'soldout', stock: e.target.value === 'soldout' ? 0 : null }
                                  : item
                              )
                            )
                          }
                          className={`sm:col-span-2 border rounded-lg px-2 py-2 text-xs font-bold focus:outline-none focus:border-amber-500 cursor-pointer ${
                            vr.available === false
                              ? 'bg-slate-100 dark:bg-white/[0.04] border-slate-300 dark:border-[#3a3c46] text-slate-500 dark:text-zinc-400'
                              : 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          <option value="available">✅ {t.productEditor.variantStatusAvailable}</option>
                          <option value="soldout">🚫 {t.productEditor.variantStatusSoldOut}</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => setVariants(prev => prev.filter((_, i) => i !== idx))}
                          className="sm:col-span-1 p-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/60 flex items-center justify-center cursor-pointer"
                          title={t.common.delete}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Section 7: Original-Quality Ad Creatives for CPA partners (Admin Only, CPA products only) */}
              {isAdminAuthenticated && !isCatalogType && (
                <div className="bg-slate-50 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] rounded-2xl p-4 sm:p-5 space-y-3.5">
                  <div>
                    <h4 className="text-xs uppercase font-bold text-amber-600 dark:text-amber-400 tracking-wider flex items-center gap-1.5">
                      <Film className="w-4 h-4 shrink-0" />
                      <span>{t.productEditor.creativesTitle}</span>
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                      {t.productEditor.creativesSubtitle}
                    </p>
                  </div>

                  {!product?.id ? (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
                      {t.productEditor.creativesSaveFirstHint}
                    </div>
                  ) : (
                    <>
                      {creativeError && (
                        <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/40 text-xs text-red-700 dark:text-red-300">
                          {creativeError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                            {t.productEditor.creativeTitleLabel}
                          </label>
                          <input
                            type="text"
                            value={creativeTitle}
                            onChange={e => setCreativeTitle(e.target.value)}
                            placeholder={t.productEditor.creativeTitlePlaceholder}
                            className="w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                            {t.productEditor.creativeUrlLabel}
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={creativeUrl}
                              onChange={e => setCreativeUrl(e.target.value)}
                              placeholder={t.productEditor.creativeUrlPlaceholder}
                              className="flex-1 bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                            />
                            <button
                              type="button"
                              onClick={handleAddCreativeUrl}
                              disabled={!creativeUrl.trim()}
                              className="px-3 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-[#2b2c33] dark:hover:bg-[#363842] text-xs font-bold text-slate-800 dark:text-white disabled:opacity-50 cursor-pointer shrink-0"
                            >
                              {t.productEditor.creativeAddUrlBtn}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          ref={creativeFileInputRef}
                          type="file"
                          accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleUploadCreativeFile}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={isUploadingCreative}
                          onClick={() => creativeFileInputRef.current?.click()}
                          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {isUploadingCreative
                              ? `${t.productEditor.uploadingProgressPrefix} ${creativeUploadProgress}%`
                              : t.productEditor.creativeUploadBtn}
                          </span>
                        </button>
                      </div>

                      {creatives.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-zinc-500">{t.productEditor.creativesEmpty}</p>
                      ) : (
                        <div className="divide-y divide-slate-200 dark:divide-[#32343d] bg-white dark:bg-[#141417] border border-slate-200 dark:border-[#32343d] rounded-xl overflow-hidden">
                          {creatives.map(c => (
                            <div key={c.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {c.mediaType === 'image' ? (
                                  <ImageIcon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                                ) : (
                                  <Film className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 dark:text-white truncate">{c.title}</div>
                                  <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate tabular-nums">
                                    {c.mediaType === 'image' ? t.productEditor.creativeTypeImage : t.productEditor.creativeTypeVideo}
                                    {c.fileSizeBytes ? ` · ${(c.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB` : ''}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <a
                                  href={c.fileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#222227] dark:hover:bg-[#2b2c33] text-slate-700 dark:text-zinc-300"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCreative(c.id)}
                                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-red-50 dark:bg-[#222227] dark:hover:bg-red-950 text-red-600 dark:text-red-400 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </form>

          {activeTab === 'preview' && (
            /* Live 9:16 Mobile View Simulation (Full real ProductLandingPage inside a 9:16 mobile screen) */
            <div className="flex flex-col items-center justify-start py-1 sm:py-2">
              <div className="text-center mb-3 space-y-1.5 max-w-md px-2">
                <span className="text-xs text-amber-600 dark:text-amber-400 font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  {t.productEditor.previewHeading}
                </span>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  {t.productEditor.previewSubheading}
                </p>
                <div className="inline-flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] text-[11px] font-mono text-slate-600 dark:text-zinc-300">
                  <span className="truncate max-w-[220px] sm:max-w-[300px]">
                    {isCatalogType ? catalogProductUrl(livePreviewProduct.slug || 'mahsulot') : promoUrl(livePreviewProduct.slug || 'mahsulot')}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-bold ${
                      isPublished
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-600 dark:bg-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {isPublished ? t.common.active : t.common.inactive}
                  </span>
                </div>
              </div>

              {/* Device switch: the landing renders at the real width of a phone / tablet / desktop */}
              <div role="tablist" aria-label="Preview device" className="mb-3 inline-flex rounded-xl bg-slate-100 dark:bg-[#222227] border border-slate-200 dark:border-[#32343d] p-1 gap-1" data-testid="preview-device-switch">
                {(Object.keys(PREVIEW_DEVICES) as PreviewDevice[]).map(dev => {
                  const Icon = dev === 'phone' ? Smartphone : dev === 'tablet' ? Tablet : Monitor;
                  const activeDev = previewDevice === dev;
                  return (
                    <button
                      key={dev}
                      type="button"
                      role="tab"
                      aria-selected={activeDev}
                      data-testid={`preview-device-${dev}`}
                      onClick={() => setPreviewDevice(dev)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                        activeDev
                          ? 'bg-white dark:bg-[#32343d] text-amber-700 dark:text-amber-300 shadow-sm'
                          : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.productEditor.previewDeviceNames[dev] ?? dev}</span>
                      <span className="hidden sm:inline font-mono font-normal opacity-70">{PREVIEW_DEVICES[dev].width}px</span>
                    </button>
                  );
                })}
              </div>

              <DevicePreviewFrame
                device={previewDevice}
                theme={landingTheme}
                maxHeight={Math.max(360, Math.min(680, Math.round((typeof window !== 'undefined' ? window.innerHeight : 900) * 0.92) - 330))}
              >
                <ErrorBoundary resetKey={`${product?.id ?? 'new'}-${activeTab}`}>
                  <ProductLandingPage
                    product={livePreviewProduct}
                    previewMode
                    initialGalleryIndex={previewGalleryIndex}
                    onGalleryIndexChange={setPreviewGalleryIndex}
                  />
                </ErrorBoundary>
              </DevicePreviewFrame>
            </div>
          )}
        </div>

        {/* Modal Bottom Actions */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-200 dark:border-[#2e2f36] bg-slate-50/90 dark:bg-[#222227]/90 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {qrCodeUrl && (
              <div className="flex items-center gap-2 bg-white dark:bg-[#141417] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#32343d] w-full sm:w-auto">
                <img src={qrCodeUrl} alt="QR Code" className="w-8 h-8 rounded bg-white p-0.5 shrink-0" />
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="text-xs text-slate-700 hover:text-slate-900 dark:text-zinc-300 dark:hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />}
                  <span>{copiedLink ? t.productEditor.copyLinkSuccess : t.productEditor.copyLinkDefault}</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 min-h-[42px] rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-[#2b2c33] dark:hover:bg-[#353740] text-xs font-semibold text-slate-700 dark:text-zinc-200 transition cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              form="product-form"
              disabled={isSaving || isUploadingMain || isUploadingExtra || isUploadingVideo}
              className="flex-1 sm:flex-none justify-center px-5 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-extrabold text-xs tracking-wide shadow-md shadow-amber-500/20 active:scale-95 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4 text-black shrink-0" />
              <span>{isSaving ? t.common.saving : t.productEditor.saveAndPublishBtn}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
