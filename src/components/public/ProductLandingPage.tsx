import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import {
  ShoppingBag,
  CheckCircle,
  Phone,
  User,
  ArrowRight,
  Sparkles,
  MapPin,
  Minus,
  Plus,
  Ruler,
  Play,
  Image as ImageIcon,
} from 'lucide-react';
import { OwnerStreamCta, Product } from '../../types/index.ts';
import { CountdownTimer } from './CountdownTimer.tsx';
import { renderRichText } from '../../lib/richText.tsx';
import { OrderModalSuccess } from './OrderModalSuccess.tsx';
import { OrderOtpModal } from './OrderOtpModal.tsx';
import {
  checkCustomerPhone,
  fillOperatorCodes,
  hasInvalidOperatorPrefix,
  MIN_FORM_FILL_MS,
  productRequiresOtp,
} from '../../lib/phoneSecurity.ts';
// Full-screen viewer (with the video player) is downloaded only when the buyer opens it
const GalleryLightbox = lazy(() => import('./GalleryLightbox.tsx'));
import { apiRequest } from '../../lib/api.ts';
import {
  extractAffiliateParams,
  extractUtmParams,
  getMetaBrowserCookies,
  trackPixelEvent,
  trackStreamVisitOnce,
} from '../../lib/metaPixel.ts';
import { uz } from '../../i18n/translations/uz.ts';
import {
  kaaLanding,
  translateOrderButtonToKaa,
  translateServerErrorToKaa,
  translateStandardLineToKaa,
  translateSubButtonToKaa,
} from '../../i18n/landing/kaa.ts';
import {
  KARAKALPAKSTAN_DISTRICTS,
  formatKarakalpakstanRegion,
  type LandingLanguage,
} from '../../lib/landingLanguage.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { ThemeSwitcher } from '../common/ThemeSwitcher.tsx';
import { LanguageSwitcher } from '../common/LanguageSwitcher.tsx';
import {
  UZBEKISTAN_REGIONS,
  calculateDiscountPercent,
  formatUzbekPhoneInput,
  formatUzbekPhoneMasked,
  isDummyUzbekPhone,
  isMeaninglessCustomerName,
  isValidCustomerName,
  isValidUzbekPhone,
  normalizeOptionalOrderRegion,
  parseProductSizes,
  resolveRegionFieldVisibility,
  resolveSuccessModalActions,
  hasPartnerStreamAttribution,
} from '../../lib/leadValidation.ts';
import {
  buildGallerySlides,
  firstAvailableVariant,
  formatDiscountBadge,
  getVideoThumbnailUrl,
  isSizeUnavailable,
  normalizeProductVariants,
  normalizeSizeOptions,
  parseProductVideoUrl,
  resolveCatalogUnitPrice,
  resolveProductTrustBadges,
} from '../../lib/productCatalog.ts';
import { useBrand, useDocumentTitle } from '../../brand/BrandContext.tsx';
import { isCatalogInStock, resolveCatalogDelivery, resolveCatalogSupport } from '../../lib/catalogDelivery.ts';
import { BrandLogo } from '../catalog/BrandLogo.tsx';
import { CATALOG_TEXT } from '../catalog/catalogText.ts';
import { handleSpaLinkClick } from '../../lib/siteLinks.ts';
import {
  ORGANIC_TEMPLATE_ID,
  getLandingTemplate,
  nextAutoGalleryIndex,
  normalizeGalleryInterval,
  normalizeGalleryMode,
  resolveCtaAutoHide,
} from '../../lib/landingTemplates.ts';

// Catalog-only parts (/shop/product/:slug) are separate chunks: the ad landing never downloads them
const SiteHeader = lazy(() => import('../catalog/SiteHeader.tsx').then(m => ({ default: m.SiteHeader })));
const SiteFooter = lazy(() => import('../catalog/SiteFooter.tsx').then(m => ({ default: m.SiteFooter })));
const CatalogOrderPanel = lazy(() => import('./catalog/CatalogOrderPanel.tsx'));
const CatalogProductExtras = lazy(() => import('./catalog/CatalogProductExtras.tsx'));
// Ad landing page templates (everything except the organic landing) are a separate chunk
const TemplateLanding = lazy(() => import('./templates/TemplateLanding.tsx'));


/**
 * "CPA hamkor bo‘lish" and "Do‘kon ochish" links in the buyer page footer.
 * Hidden from buyers for now. To show them again (e.g. after connecting your own domain),
 * change this to `true`. The /partner and /vendor-apply pages keep working either way.
 */
const SHOW_PUBLIC_RECRUITMENT_LINKS = false;

interface ProductLandingPageProps {
  product: Product;
  /** 'promo' = target ad landing (/promo/:slug, all ad features); 'catalog' = storefront page (/shop/product/:slug) */
  variant?: 'promo' | 'catalog';
  onSecretAdminOpen?: () => void;
  /** Opens the shop-owner login (catalog header "Kabinet" menu) */
  onVendorLogin?: () => void;
  previewMode?: boolean;
  initialGalleryIndex?: number;
  onGalleryIndexChange?: (index: number) => void;
  /** Buyer-facing language of a site-owner stream landing ('kaa' = Qaraqalpaqsha). Ignored on catalog pages. */
  landingLanguage?: LandingLanguage;
}


/** Delay before sending the buyer to an external CPA network link (lets the Pixel "Lead" event leave). */
const CPA_REDIRECT_DELAY_MS = 1500;

function safeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export const ProductLandingPage: React.FC<ProductLandingPageProps> = ({
  product,
  variant = 'promo',
  onSecretAdminOpen,
  onVendorLogin,
  previewMode = false,
  initialGalleryIndex = 0,
  onGalleryIndexChange,
  landingLanguage = 'uz',
}) => {
  const { t: contextT, dateLocale: contextDateLocale } = useLanguage();
  // Karakalpak only for owner-stream target landings (never the catalog storefront)
  const kaaActive = landingLanguage === 'kaa' && variant !== 'catalog';
  const t = kaaActive ? kaaLanding : previewMode ? contextT : uz;
  const kaaTranslations = kaaActive ? kaaLanding : undefined;
  const dateLocale = previewMode ? contextDateLocale : 'uz-UZ';
  const isCatalog = variant === 'catalog' && !previewMode;
  const brand = useBrand();
  const { brandName } = brand;
  useDocumentTitle(product.title || null, !previewMode);

  // Karakalpak landing: mark the document language for browsers / screen readers
  useEffect(() => {
    if (!kaaActive || previewMode) return;
    const root = document.documentElement;
    const previous = root.lang;
    root.lang = 'kaa';
    return () => {
      root.lang = previous;
    };
  }, [kaaActive, previewMode]);

  const affAttribution = React.useMemo(
    () => (previewMode ? {} : extractAffiliateParams()),
    [previewMode]
  );
  // CPA partner traffic forces name / phone / quantity; a site-owner stream (?stream=own-…) keeps
  // the product's own form settings, the same as the CPA product landing.
  const hasPartnerStreamTraffic = hasPartnerStreamAttribution(affAttribution);

  const parsedSizes = React.useMemo(() => parseProductSizes(product.sizes), [product.sizes]);
  const maxAllowedQty = Math.max(1, Math.min(99, Number(product.maxQuantity || 10)));
  // Catalog product page: 1-click form (name + phone, no region / quantity); operator clarifies the address
  const showNameField = isCatalog || Boolean(product.nameFieldRequired) || hasPartnerStreamTraffic;
  const showPhoneField = isCatalog || Boolean(product.phoneFieldRequired) || hasPartnerStreamTraffic;
  const showQtySelector = !isCatalog && (Boolean(product.allowQuantitySelection) || hasPartnerStreamTraffic);
  // "Viloyat / Hudud" select: product override ('show' / 'hide') or the global site setting (server-resolved)
  const showRegionField = !isCatalog && resolveRegionFieldVisibility(product.regionFieldMode, product.showRegionField);

  // Catalog only: variants ("Turlar") with their own prices, and sold-out sizes
  const catalogVariants = React.useMemo(() => {
    if (!isCatalog) return [];
    const list = normalizeProductVariants(product.variants ?? product.variantsJson, {
      originalPrice: product.originalPrice,
      discountPrice: product.discountPrice,
    });
    // Older products store their size list as price-less "variants": the size buttons already show them
    const sizeKeys = new Set(parsedSizes.map(sz => sz.toLowerCase()));
    if (
      list.length > 0 &&
      product.allowSizeSelection &&
      sizeKeys.size > 0 &&
      list.every(v => sizeKeys.has(v.label.toLowerCase()) && v.discountPrice === product.discountPrice)
    ) {
      return [];
    }
    return list;
  }, [isCatalog, product.variants, product.variantsJson, product.originalPrice, product.discountPrice, product.allowSizeSelection, parsedSizes]);
  // Catalog only: each size may have its own price, old price (discount) and stock status
  const catalogSizeOptions = React.useMemo(
    () => (isCatalog ? normalizeSizeOptions(product.sizeOptions, parsedSizes, product.unavailableSizes) : []),
    [isCatalog, product.sizeOptions, product.unavailableSizes, parsedSizes]
  );
  const unavailableSizes = React.useMemo(
    () => catalogSizeOptions.filter(o => !o.available).map(o => o.label),
    [catalogSizeOptions]
  );
  const [selectedVariantLabel, setSelectedVariantLabel] = useState<string>('');
  const selectedVariant = catalogVariants.find(v => v.label === selectedVariantLabel) ?? null;
  const allVariantsSoldOut = catalogVariants.length > 0 && !catalogVariants.some(v => v.available);
  const initialQty = showQtySelector
    ? Math.max(1, Math.min(maxAllowedQty, Number(product.defaultQuantity || 1)))
    : 1;

  const [galleryIndex, setGalleryIndex] = useState<number>(initialGalleryIndex);
  // Full-screen gallery viewer: slide index, or null when closed (opened only by the buyer's tap)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isOrderFormVisible, setIsOrderFormVisible] = useState<boolean>(false);
  const [customerName, setCustomerName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('+998 ');
  const [region, setRegion] = useState('');
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [sizeError, setSizeError] = useState(false);
  const [quantity, setQuantity] = useState<number>(initialQty);
  const [honeypot, setHoneypot] = useState(''); // Anti-spam honeypot
  // Older builds kept a per-tab "order done" lock in sessionStorage; drop it so a returning
  // customer never lands on a frozen "order accepted" card.
  const legacyOrderDoneKey = `oms_order_done_${String(product.slug || product.id)}`;
  useEffect(() => {
    try {
      window.sessionStorage.removeItem(legacyOrderDoneKey);
    } catch {
      // storage blocked: nothing to clean
    }
  }, [legacyOrderDoneKey]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // Optional 18+ / phone confirmation (only products with requirePhoneOtp + a delivery channel)
  const requiresOtp = productRequiresOtp(product);
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  // Anti-bot: time since the order form opened (orders faster than MIN_FORM_FILL_MS are rejected)
  const formOpenedAtRef = useRef<number>(Date.now());
  const phoneOperatorError = fillOperatorCodes(t.public.errPhoneOperator);
  const [successData, setSuccessData] = useState<{
    leadUuid: string;
    customerName: string;
    phoneNumber: string;
    productTitle: string;
    price: number;
    currency: string;
    selectedSize?: string | null;
    quantity: number;
    region?: string | null;
    sourceType?: 'direct' | 'affiliate';
    ownerStreamCta?: OwnerStreamCta | null;
  } | null>(null);

  const formRef = useRef<HTMLDivElement | null>(null);
  // The catalog order panel is a lazy chunk: re-run the form visibility observer once it mounts
  const [catalogFormMounted, setCatalogFormMounted] = useState(0);
  const attachCatalogForm = React.useCallback((el: HTMLDivElement | null) => {
    formRef.current = el;
    if (el) setCatalogFormMounted(n => n + 1);
  }, []);
  const galleryStripRef = useRef<HTMLDivElement>(null);
  const secretClickCountRef = useRef<number>(0);
  const lastSecretClickRef = useRef<number>(0);

  const handleSecretClick = () => {
    if (!onSecretAdminOpen) return;
    const now = Date.now();
    if (now - lastSecretClickRef.current > 1500) {
      secretClickCountRef.current = 1;
    } else {
      secretClickCountRef.current += 1;
    }
    lastSecretClickRef.current = now;

    if (secretClickCountRef.current >= 5) {
      secretClickCountRef.current = 0;
      onSecretAdminOpen();
    }
  };

  // Parse images
  const additionalImagesList: string[] = React.useMemo(() => {
    try {
      const parsed = JSON.parse(product.additionalImages || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [product.additionalImages]);

  const allImages = React.useMemo(
    () => [product.mainImage, ...additionalImagesList].filter(Boolean),
    [product.mainImage, additionalImagesList]
  );
  const parsedVideo = React.useMemo(() => parseProductVideoUrl(product.videoUrl), [product.videoUrl]);
  const videoThumbSrc = React.useMemo(
    // No product image as a stand-in cover: YouTube uses its own thumbnail, a direct video its own first frame
    () => getVideoThumbnailUrl(product.videoUrl),
    [product.videoUrl]
  );
  /** First frame of a direct (mp4/webm) video, shown instead of a poster / creative image */
  const directVideoFrame = (className: string) =>
    parsedVideo && parsedVideo.type === 'direct' ? (
      <video
        src={`${parsedVideo.src.split('#')[0]}#t=0.1`}
        muted
        playsInline
        preload="metadata"
        aria-hidden="true"
        tabIndex={-1}
        data-testid="video-first-frame"
        className={`${className} pointer-events-none`}
      />
    ) : null;
  const gallerySlides = React.useMemo(
    () => buildGallerySlides(allImages, Boolean(parsedVideo)),
    [allImages, parsedVideo]
  );
  const safeGalleryIndex = gallerySlides.length > 0 ? galleryIndex % gallerySlides.length : 0;
  const activeSlide = gallerySlides[safeGalleryIndex] ?? { type: 'image' as const, src: product.mainImage, imageIndex: 0 };
  const activeMedia: 'image' | 'video' = activeSlide.type;
  const selectedImage = activeSlide.type === 'image' ? activeSlide.src : product.mainImage;
  /**
   * The hero photo gets the whole connection first: thumbnails (other full-size photos) start loading
   * only after it is shown, or after a short fallback delay, so they never slow the first screen down.
   */
  const [heroReady, setHeroReady] = useState<boolean>(() => !product.mainImage);
  const markHeroReady = React.useCallback(() => setHeroReady(true), []);
  useEffect(() => {
    if (heroReady) return;
    const timer = window.setTimeout(() => setHeroReady(true), 3000);
    return () => window.clearTimeout(timer);
  }, [heroReady]);


  // Standardized guarantee lines (or custom trust badges edited by admin)
  const trustBadgesList: string[] = React.useMemo(
    () => {
      const list = resolveProductTrustBadges(product.trustBadges, [
        t.public.trustFastDelivery,
        t.public.trustOriginal,
        t.public.trustCashOnDelivery,
      ]);
      return kaaActive ? list.map(translateStandardLineToKaa) : list;
    },
    [product.trustBadges, t, kaaActive]
  );

  const displayCurrency = product.currency === "so'm" ? t.common.currency : product.currency;
  const rawBtn = (product.orderButtonText || '').trim();
  const displayOrderBtn = kaaActive
    ? translateOrderButtonToKaa(rawBtn)
    : !rawBtn ||
    rawBtn === 'BUYURTMA BERISH' ||
    rawBtn === 'BUYURTMA BERISH - 50% CHEGIRMA' ||
    rawBtn === '🛍️ BUYURTMA BERISH' ||
    rawBtn === '🛍️ BUYURTMA BERISH ->' ||
    rawBtn === 'BEPUL YETKAZISH BILAN BUYURTMA QILISH'
      ? t.public.defaultOrderButton
      : rawBtn;

  const rawSubBtn = (product.subButtonText || '').trim();
  const displaySubBtn = kaaActive
    ? translateSubButtonToKaa(rawSubBtn)
    : !rawSubBtn ||
    rawSubBtn === 'To‘lovni mahsulotni tekshirib olgach qilasiz' ||
    rawSubBtn === 'To‘lovni mahsulotni qo‘lingizga olib tekshirgach qilasiz' ||
    rawSubBtn === 'To‘lovni mahsulot qo‘lingizga yetib borgach amalga oshirasiz' ||
    rawSubBtn === "Oldindan to'lov talab qilinmaydi" ||
    rawSubBtn === "Buyurtmani topshirishda to'lov qilasiz"
      ? t.public.defaultSubButton
      : rawSubBtn;
  // Default footer note uses the brand name from admin settings
  const displayFooterText =
    kaaActive && product.footerText && /barcha huquqlar himoyalangan/i.test(product.footerText)
      ? product.footerText.replace(/barcha huquqlar himoyalangan/i, 'Barlıq huqıqlar qorǵalǵan')
      : !product.footerText ||
    product.footerText === 'Online Market Shop © 2026. Barcha huquqlar himoyalangan.'
      ? t.public.footerDefaultNote.replace('Online Market Shop', brandName)
      : product.footerText;

  // Discount badge next to the old price.
  // Ad landing: only the admin's hand-written value ("-30%", "HIT"); empty field = no badge.
  // Catalog product page: the calculated percentage, as before.
  const discountPercent =
    product.originalPrice > product.discountPrice
      ? calculateDiscountPercent(product.originalPrice, product.discountPrice)
      : 0;
  const discountBadge = isCatalog
    ? discountPercent > 0
      ? `-${discountPercent}%`
      : ''
    : formatDiscountBadge(product.discountBadgeText);

  const showSizeSelector = Boolean(product.allowSizeSelection && parsedSizes.length > 0);
  const effectiveQuantity = showQtySelector ? quantity : 1;
  // Unit price: the chosen variant's price on the catalog page, the product price everywhere else
  // Catalog: the chosen size's own price wins, then the chosen variant's, then the product's
  const catalogPrice = resolveCatalogUnitPrice(
    { originalPrice: Number(product.originalPrice || 0), discountPrice: Number(product.discountPrice || 0) },
    selectedVariant,
    isCatalog && selectedSize ? catalogSizeOptions.find(o => o.label === selectedSize) : null
  );
  const unitPrice = isCatalog ? catalogPrice.price : Number(product.discountPrice || 0);
  const unitOriginalPrice = isCatalog ? catalogPrice.oldPrice : Number(product.originalPrice || 0);
  const totalAmount = unitPrice * effectiveQuantity;
  // Catalog delivery: the product's own fee / time override, else Admin → Sozlamalar (server uses the same rule)
  const catalogDelivery = resolveCatalogDelivery(product, brand);
  const catalogSupport = React.useMemo(
    () => resolveCatalogSupport(product, brand),
    [product.supportTelegram, product.supportPhone, product.supportHours, brand.supportTelegram, brand.supportPhone, brand.supportHours]
  );
  const catalogOutOfStock = isCatalog && !isCatalogInStock(product);
  const deliveryFee = isCatalog ? catalogDelivery.fee : 0;

  // Sync product-scoped state when switching products (preserve selected gallery slide in live editor preview)
  useEffect(() => {
    if (!previewMode) {
      setGalleryIndex(0);
    }
    setLightboxIndex(null);
    setSelectedSize('');
    setSizeError(false);
    setQuantity(initialQty);
  }, [product.id, previewMode, initialQty]);

  // Catalog: preselect the first variant that is in stock
  useEffect(() => {
    setSelectedVariantLabel(firstAvailableVariant(catalogVariants)?.label ?? '');
  }, [catalogVariants]);

  // Organic catalog statistics: one view per product page open (the server deduplicates repeats)
  useEffect(() => {
    if (!isCatalog || !product.id) return;
    try {
      const body = JSON.stringify({ productId: product.id });
      const sent =
        typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function'
          ? navigator.sendBeacon('/api/tracking/catalog-view', new Blob([body], { type: 'application/json' }))
          : false;
      if (!sent) {
        void fetch('/api/tracking/catalog-view', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          keepalive: true,
        }).catch(() => {});
      }
    } catch {
      // statistics must never break the page
    }
  }, [isCatalog, product.id]);

  useEffect(() => {
    onGalleryIndexChange?.(safeGalleryIndex);
  }, [safeGalleryIndex, onGalleryIndexChange]);

  // Gallery mode (product setting): 'manual' = changes only on the buyer's tap / swipe (default);
  // 'auto' = photos advance every N seconds. Only photos rotate: a video slide is skipped and, when the
  // buyer selects it, the timer stops there. A video never plays by itself (only on the buyer's tap).
  const galleryAuto = !isCatalog && normalizeGalleryMode(product.galleryMode) === 'auto';
  const galleryIntervalMs = normalizeGalleryInterval(product.galleryIntervalSec) * 1000;
  useEffect(() => {
    if (!galleryAuto || lightboxIndex !== null) return;
    const next = nextAutoGalleryIndex(gallerySlides, safeGalleryIndex);
    if (next === null) return;
    const timer = window.setTimeout(() => setGalleryIndex(next), galleryIntervalMs);
    return () => window.clearTimeout(timer);
  }, [galleryAuto, galleryIntervalMs, gallerySlides, safeGalleryIndex, lightboxIndex]);

  // Keep active thumbnail smoothly scrolled into view inside the horizontal strip only
  useEffect(() => {
    const strip = galleryStripRef.current;
    if (!strip) return;
    const activeThumb = strip.children[safeGalleryIndex] as HTMLElement | undefined;
    if (!activeThumb) return;
    const targetLeft = activeThumb.offsetLeft - strip.clientWidth / 2 + activeThumb.clientWidth / 2;
    strip.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [safeGalleryIndex]);

  const handleSelectGalleryIndex = (idx: number) => {
    setGalleryIndex(idx);
  };

  // Phone swipe on the main frame: left = next photo / video, right = previous (wraps around)
  const swipeRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastSwipeAtRef = useRef(0);
  const SWIPE_MIN_PX = 40;
  const handleGalleryTouchStart = (e: React.TouchEvent) => {
    if (gallerySlides.length < 2 || e.touches.length !== 1) return;
    swipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  };
  const handleGalleryTouchEnd = (e: React.TouchEvent) => {
    const start = swipeRef.current;
    swipeRef.current = null;
    if (!start || gallerySlides.length < 2) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    // Horizontal, long enough and not a slow vertical scroll
    if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.2 || Date.now() - start.t > 900) return;
    lastSwipeAtRef.current = Date.now();
    const n = gallerySlides.length;
    setGalleryIndex(((safeGalleryIndex + (dx < 0 ? 1 : -1)) % n + n) % n);
  };

  const openLightbox = (idx: number) => {
    if (previewMode || gallerySlides.length === 0) return;
    // A swipe must not also open the full-screen viewer
    if (Date.now() - lastSwipeAtRef.current < 450) return;
    setLightboxIndex(idx);
  };

  // Track ViewContent and affiliate stream visit on mount (skipped during admin 9:16 preview)
  // Once per product: a background refresh of the same product (cached page → fresh data) must not repeat it
  const viewTrackedForRef = useRef<string | number | null>(null);
  useEffect(() => {
    if (previewMode) return;
    if (viewTrackedForRef.current === product.id) return;
    viewTrackedForRef.current = product.id;
    trackStreamVisitOnce();
    trackPixelEvent('ViewContent', {
      content_name: product.title,
      content_category: product.slug,
      content_ids: [String(product.id)],
      content_type: 'product',
      value: product.discountPrice,
      currency: 'UZS',
    });
  }, [previewMode, product.id, product.title, product.slug, product.discountPrice]);

  const phoneReady = isValidUzbekPhone(phoneNumber) && !isDummyUzbekPhone(phoneNumber) && checkCustomerPhone(phoneNumber) === null;

  const applyPhoneValue = (raw: string) => {
    setPhoneNumber(isCatalog ? formatUzbekPhoneMasked(raw) : formatUzbekPhoneInput(raw));
    if (
      errorMessage === t.public.errPhoneInvalid ||
      errorMessage === phoneOperatorError ||
      errorMessage === t.public.errPhonePattern
    ) {
      setErrorMessage(null);
    }
  };
  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => applyPhoneValue(e.target.value);

  /**
   * Catalog: the confirmation was closed — empty name / phone (placeholders show again) so stale data never
   * stays in the form. Nothing is locked and the tab stays open: the buyer can still order other products.
   */
  const resetCatalogOrderForm = () => {
    setSuccessData(null);
    setCustomerName('');
    setPhoneNumber('');
    setRegion('');
    setHoneypot('');
    setErrorMessage(null);
  };

  /**
   * Plain confirmation closed: clear the form and leave the page. window.close() works only for
   * script-opened tabs / some in-app browsers; when the tab stays open we navigate to about:blank
   * so the customer is never stuck on the landing. No lock is kept for a later visit.
   */
  const finishPlainOrder = () => {
    setSuccessData(null);
    setCustomerName('');
    setPhoneNumber('+998 ');
    setRegion('');
    setSelectedSize('');
    setQuantity(initialQty);
    setHoneypot('');
    setErrorMessage('');
    try {
      window.close();
    } catch {
      // ignore: fall through to about:blank
    }
    window.setTimeout(() => {
      if (window.closed) return;
      try {
        window.location.replace('about:blank');
      } catch {
        // ignore
      }
    }, 150);
  };

  const handlePhoneFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    requestAnimationFrame(() => {
      if (input.selectionStart !== null && input.selectionStart < 5 && input.selectionEnd === input.selectionStart) {
        const len = input.value.length;
        input.setSelectionRange(len, len);
      }
    });
  };

  const handlePhoneKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? 0;
    if (start === end && ((e.key === 'Backspace' && start <= 5) || (e.key === 'Delete' && start < 5))) {
      e.preventDefault();
      const len = input.value.length;
      input.setSelectionRange(len, len);
    }
  };

  // Smart sticky top CTA visibility: fade out when the bottom order form is visible on screen
  useEffect(() => {
    const formEl = formRef.current;
    if (!formEl || typeof IntersectionObserver === 'undefined') return;

    // Admin preview: the landing scrolls inside a box, or inside the device-preview iframe document
    const scrollRoot: Element | Document | null = previewMode
      ? (formEl.closest('.overflow-y-auto') as Element | null) ??
        (formEl.ownerDocument !== document ? formEl.ownerDocument : null)
      : null;

    const observer = new IntersectionObserver(
      entries => {
        const entry = entries[0];
        if (!entry) return;
        setIsOrderFormVisible(entry.isIntersecting);
      },
      {
        root: scrollRoot,
        rootMargin: '-64px 0px -16px 0px',
        threshold: 0.06,
      }
    );

    observer.observe(formEl);
    return () => observer.disconnect();
  }, [previewMode, product.id, catalogFormMounted]);

  const scrollToOrderForm = () => {
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSizeError(false);

    const normalizedRegion = showRegionField ? normalizeOptionalOrderRegion(region) : null;

    if (honeypot) {
      setSuccessData({
        leadUuid: 'lead-test',
        customerName,
        phoneNumber,
        productTitle: product.title,
        price: totalAmount,
        currency: product.currency,
        selectedSize: selectedSize || null,
        quantity: effectiveQuantity,
        region: normalizedRegion,
      });
      return;
    }

    if (showNameField && !isValidCustomerName(customerName)) {
      setErrorMessage(t.public.errNameRequired);
      return;
    }

    if (showNameField && isMeaninglessCustomerName(customerName)) {
      setErrorMessage(t.public.errNameSuspicious);
      return;
    }

    if (showPhoneField && !isValidUzbekPhone(phoneNumber)) {
      setErrorMessage(t.public.errPhoneInvalid);
      return;
    }

    if (showPhoneField) {
      const phoneIssue = checkCustomerPhone(phoneNumber);
      if (phoneIssue === 'operator') {
        setErrorMessage(phoneOperatorError);
        return;
      }
      if (phoneIssue === 'pattern') {
        setErrorMessage(t.public.errPhonePattern);
        return;
      }
    }

    if (showSizeSelector && product.sizeRequired !== false && !selectedSize) {
      setSizeError(true);
      setErrorMessage(t.public.errSizeRequired);
      return;
    }

    if (isCatalog && selectedSize && isSizeUnavailable(selectedSize, unavailableSizes)) {
      setSizeError(true);
      setErrorMessage(CATALOG_TEXT.sizeSoldOut);
      return;
    }

    if (catalogOutOfStock) {
      setErrorMessage(CATALOG_TEXT.allSoldOut);
      return;
    }

    if (isCatalog && catalogVariants.length > 0 && (!selectedVariant || !selectedVariant.available)) {
      setErrorMessage(allVariantsSoldOut ? CATALOG_TEXT.allSoldOut : CATALOG_TEXT.chooseVariant);
      return;
    }

    if (previewMode) {
      setSuccessData({
        leadUuid: 'preview-lead',
        customerName: customerName.trim(),
        phoneNumber,
        productTitle: product.title || t.productEditor.namePlaceholder,
        price: totalAmount,
        currency: product.currency,
        selectedSize: showSizeSelector ? selectedSize || null : null,
        quantity: effectiveQuantity,
        region: normalizedRegion,
        sourceType: 'direct',
        ownerStreamCta: null,
      });
      return;
    }

    if (Date.now() - formOpenedAtRef.current < MIN_FORM_FILL_MS) {
      setErrorMessage(t.public.errTooFast);
      return;
    }

    if (requiresOtp) {
      setOtpModalOpen(true);
      return;
    }

    await submitLead(null);
  };

  const submitLead = async (otpToken: string | null) => {
    const normalizedRegion = showRegionField ? normalizeOptionalOrderRegion(region) : null;
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const utm = extractUtmParams();
      const affParams = extractAffiliateParams();
      const { fbp, fbc } = getMetaBrowserCookies();

      const response = await apiRequest<{
        success: boolean;
        isDuplicate?: boolean;
        leadUuid: string;
        eventId?: string;
        quantity?: number;
        totalAmount?: number;
        selectedSize?: string | null;
        region?: string | null;
        sourceType?: 'direct' | 'affiliate';
        ownerStreamCta?: OwnerStreamCta | null;
        /** External CPA network in redirect mode: the order is saved, then the buyer continues there */
        cpaRedirectUrl?: string | null;
        message: string;
      }>('/api/leads/submit', {
        method: 'POST',
        body: JSON.stringify({
          customerName: customerName.trim(),
          phoneNumber,
          productId: product.id,
          productSubdomain: product.slug,
          selectedSize: showSizeSelector ? selectedSize || null : null,
          ...(isCatalog
            ? { selectedVariant: selectedVariant ? selectedVariant.label : null, leadSource: 'organic_catalog' }
            : {}),
          quantity: effectiveQuantity,
          region: normalizedRegion,
          fbp,
          fbc,
          ...(otpToken ? { otpToken } : {}),
          formFillMs: Date.now() - formOpenedAtRef.current,
          ...utm,
          ...affParams,
        }),
      });

      const confirmedTotal = response.totalAmount ?? totalAmount;
      const confirmedQty = response.quantity ?? effectiveQuantity;

      if (!response.isDuplicate) {
        trackPixelEvent(
          'Lead',
          {
            content_name: product.title,
            content_category: product.slug,
            content_ids: [String(product.id)],
            content_type: 'product',
            num_items: confirmedQty,
            value: confirmedTotal,
            currency: 'UZS',
          },
          response.eventId,
          { skipServerTrack: Boolean(response.eventId) }
        );
      }

      setSuccessData({
        leadUuid: response.leadUuid,
        customerName: customerName.trim(),
        phoneNumber,
        productTitle: product.title,
        price: confirmedTotal,
        currency: product.currency,
        selectedSize: isCatalog
          ? [selectedVariant?.label, response.selectedSize ?? (selectedSize || null)].filter(Boolean).join(' / ') || null
          : response.selectedSize ?? (selectedSize || null),
        quantity: confirmedQty,
        region: response.region ?? normalizedRegion,
        sourceType: response.sourceType ?? 'direct',
        ownerStreamCta: response.ownerStreamCta ?? null,
      });

      // External CPA network (redirect mode): give the Pixel "Lead" a moment to leave, then redirect
      const cpaRedirect = safeHttpUrl(response.cpaRedirectUrl);
      if (cpaRedirect) {
        window.setTimeout(() => window.location.assign(cpaRedirect), CPA_REDIRECT_DELAY_MS);
      }
    } catch (err: any) {
      const rawMessage = err?.message || '';
      setErrorMessage(
        (kaaActive && rawMessage ? translateServerErrorToKaa(rawMessage) : rawMessage) || t.public.errOrderFailed
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const headerBlock = (
    <>
        {/* Sticky Brand Header (the order button lives only in the order form) */}
        <header className="sticky top-0 z-40 select-none w-full">
          <div className="relative z-30 bg-white/95 dark:bg-[#19191F]/95 backdrop-blur-md border-b border-slate-200 dark:border-white/[0.08] px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 overflow-hidden">
              <BrandLogo size="sm" />
            </div>

            {previewMode && (
              <div className="flex items-center gap-1.5 shrink-0 relative z-40">
                <LanguageSwitcher compact />
                <ThemeSwitcher compact iconOnlyOnMobile />
              </div>
            )}
          </div>

        </header>
    </>
  );
  const galleryBlock = (
    <>
          {/* Gallery: main frame + thumbnails. Nothing auto-advances or auto-plays. */}
          <div data-testid="landing-gallery">
            {/* Main frame: tap opens the full-screen viewer (a video starts only there, on that tap);
                on phones a left / right swipe switches to the next / previous photo or video */}
            <div
              data-testid="gallery-swipe-area"
              onTouchStart={handleGalleryTouchStart}
              onTouchEnd={handleGalleryTouchEnd}
              onTouchCancel={() => (swipeRef.current = null)}
              style={{ touchAction: 'pan-y' }}
              className={`relative aspect-square overflow-hidden bg-slate-100 dark:bg-[#19191F] group ${
                isCatalog
                  ? 'w-full rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-white/[0.08] shadow-xl'
                  : // Ad landing on phones / in-app browsers: edge-to-edge, starts right under the sticky order bar
                    '-mx-3.5 w-[calc(100%+1.75rem)] sm:mx-0 sm:w-full rounded-none sm:rounded-3xl border-y sm:border border-slate-200 dark:border-white/[0.08] sm:shadow-xl'
              }`}
            >
              {activeMedia === 'video' && parsedVideo ? (
                <button
                  type="button"
                  onClick={() => openLightbox(safeGalleryIndex)}
                  aria-label={t.video.playAria}
                  data-testid="video-facade"
                  className="relative block w-full h-full cursor-pointer"
                >
                  {directVideoFrame('w-full h-full object-cover') ?? (videoThumbSrc ? (
                    <img
                      src={videoThumbSrc}
                      alt={`${product.title} ${t.video.coverAltSuffix}`}
                      width={800}
                      height={800}
                      loading="eager"
                      fetchPriority={safeGalleryIndex === 0 ? 'high' : 'auto'}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-950" />
                  ))}
                  <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                    <span className="w-16 h-16 rounded-full bg-brand-700 text-white flex items-center justify-center shadow-2xl transition-transform group-hover:scale-105">
                      <Play className="w-7 h-7 fill-black ml-0.5" />
                    </span>
                  </span>
                  <span
                    data-testid="video-badge"
                    className={`absolute left-3 ${isCatalog ? 'bottom-3' : 'top-3'} px-2.5 py-1 rounded-full bg-black/60 text-white text-[11px] font-bold`}
                  >
                    {t.video.productVideoLabel}
                  </span>
                </button>
              ) : selectedImage ? (
                <button
                  type="button"
                  onClick={() => openLightbox(safeGalleryIndex)}
                  aria-label={t.video.openLarge}
                  data-testid="gallery-main"
                  className="relative block w-full h-full cursor-zoom-in"
                >
                  {/* Soft shimmer (same square frame) until the photo paints over it */}
                  {!heroReady && (
                    <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-gradient-to-br from-slate-200 to-slate-100 dark:from-white/[0.06] dark:to-white/[0.02]" />
                  )}
                  <img
                    key={selectedImage}
                    src={selectedImage}
                    alt={product.title || t.productEditor.namePlaceholder}
                    width={800}
                    height={800}
                    // Hero (LCP) image: eager + high priority; later gallery slides load normally
                    loading="eager"
                    fetchPriority={safeGalleryIndex === 0 ? 'high' : 'auto'}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onLoad={markHeroReady}
                    onError={markHeroReady}
                    className="relative w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </button>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-zinc-500 p-6 text-center">
                  <ImageIcon className="w-10 h-10 opacity-60" />
                  <span className="text-xs font-medium">{t.productEditor.previewNoImage}</span>
                </div>
              )}
              {gallerySlides.length > 1 && (
                <span
                  data-testid="gallery-counter"
                  className={`absolute right-3 ${isCatalog ? 'bottom-3 px-2.5 py-1 text-xs' : 'top-3 px-2 py-0.5 text-[11px]'} rounded-full bg-black/55 text-white font-bold tabular-nums pointer-events-none`}
                >
                  {isCatalog ? `${safeGalleryIndex + 1} / ${gallerySlides.length}` : `${safeGalleryIndex + 1}/${gallerySlides.length}`}
                </span>
              )}
            </div>

            {/* Unified Gallery Strip (Photos + Video as one item in the strip) */}
            {gallerySlides.length > 1 && (
              <div
                ref={galleryStripRef}
                className="flex gap-2.5 mt-3 overflow-x-auto pb-1 scrollbar-none"
              >
                {allImages.map((img, idx) => {
                  const isActiveImg = activeMedia === 'image' && safeGalleryIndex === idx;
                  return (
                    <button
                      key={`img-${idx}`}
                      type="button"
                      onClick={() => handleSelectGalleryIndex(idx)}
                      className={`w-16 h-16 rounded-xl overflow-hidden shrink-0 border-2 transition cursor-pointer ${
                        isActiveImg
                          ? 'border-brand-700 scale-95 shadow-md shadow-brand-700/20'
                          : 'border-slate-200 dark:border-white/[0.08] opacity-75 hover:opacity-100'
                      }`}
                    >
                      {heroReady ? (
                        <img
                          src={img}
                          alt={`${product.title} ${idx + 1}`}
                          width={64}
                          height={64}
                          loading="lazy"
                          fetchPriority="low"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span aria-hidden="true" className="block w-full h-full animate-pulse bg-slate-200 dark:bg-white/[0.06]" />
                      )}
                    </button>
                  );
                })}

                {parsedVideo && (
                  <button
                    type="button"
                    onClick={() => handleSelectGalleryIndex(allImages.length)}
                    aria-label={t.video.playAria}
                    className={`relative w-16 h-16 rounded-xl overflow-hidden shrink-0 border-2 transition cursor-pointer bg-slate-900 dark:bg-[#141417] ${
                      activeMedia === 'video'
                        ? 'border-brand-700 scale-95 shadow-md shadow-brand-700/25'
                        : 'border-slate-200 dark:border-white/[0.08] opacity-85 hover:opacity-100'
                    }`}
                  >
                    {directVideoFrame('w-full h-full object-cover opacity-70') ?? (videoThumbSrc ? (
                      <img
                        src={videoThumbSrc}
                        alt={`${product.title} ${t.video.coverAltSuffix}`}
                        width={64}
                        height={64}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-70"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-950 dark:from-[#2E3138] dark:to-[#141417]" />
                    ))}
                    <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center gap-0.5">
                      <span className="w-7 h-7 rounded-full bg-brand-700 text-white flex items-center justify-center shadow">
                        <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
                      </span>
                      <span className="text-[9px] font-black tracking-wider text-white uppercase drop-shadow">
                        VIDEO
                      </span>
                    </div>
                  </button>
                )}
              </div>
            )}
            {gallerySlides.length > 0 && (selectedImage || parsedVideo) && (
              <p data-testid="gallery-hint" className="mt-2 text-left text-sm sm:text-[15px] font-semibold text-brand-700 dark:text-brand-300 leading-snug">
                {t.video.galleryHint}
              </p>
            )}
          </div>
    </>
  );
  const priceBlock = (
    <>
          {/* Price Area */}
          <div className="mt-4 p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-[#19191F] border border-slate-200 dark:border-white/[0.08] shadow-sm dark:shadow-lg">
            <div className="flex items-start justify-between gap-3">
              {/* Promo Price Column */}
              <div className="min-w-0">
                <span className="text-xs sm:text-sm text-brand-700 dark:text-brand-300 uppercase font-extrabold tracking-wider block mb-1">
                  {t.public.promoPriceLabel}
                </span>
                <div className="text-[26px] sm:text-[34px] font-black text-brand-700 dark:text-brand-300 tracking-normal tabular-nums flex items-baseline gap-1.5 flex-wrap leading-none">
                  <span>{product.discountPrice.toLocaleString(dateLocale)}</span>
                  <span className="text-xs sm:text-sm font-bold text-brand-700/80 dark:text-brand-300/80">
                    {displayCurrency}
                  </span>
                </div>
              </div>

              {/* Old Price & Discount Badge Column */}
              <div className="text-right shrink-0 flex flex-col items-end">
                <div className="flex items-center justify-end gap-2 mb-1">
                  {product.originalPrice > product.discountPrice && (
                    <span className="text-xs sm:text-sm text-slate-600 dark:text-[#E5E7EB] uppercase font-extrabold tracking-wider">
                      {t.public.oldPriceLabel}
                    </span>
                  )}
                  {discountBadge && (
                    <span
                      data-testid="discount-badge"
                      className="inline-flex items-center px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-xl bg-gradient-to-r from-brand-700 to-brand-600 text-white text-sm sm:text-base font-black tracking-wider shadow-md shadow-brand-800/30 border border-brand-300/40 tabular-nums whitespace-nowrap"
                    >
                      {discountBadge}
                    </span>
                  )}
                </div>

                {product.originalPrice > product.discountPrice && (
                  <div className="text-base sm:text-xl font-semibold text-slate-500 dark:text-[#F4F4F6] tracking-wide tabular-nums whitespace-nowrap mt-0.5">
                    <span className="relative inline-block px-0.5">
                      <span>
                        {product.originalPrice.toLocaleString(dateLocale)} {displayCurrency}
                      </span>
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -left-0.5 -right-0.5 top-1/2 -translate-y-1/2 h-[2px] bg-brand-600 dark:bg-brand-400 rounded-full -rotate-[2deg]"
                      />
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
    </>
  );
  const timerBlock = (
    <>
          {/* Countdown Timer (Real Date or Optional 24h Evergreen Cyclic Mode) */}
          <CountdownTimer
            expiryDate={product.countdownExpiry}
            enabled={Boolean(product.timerEnabled) && (isCatalog ? Boolean(product.catalogTimerEnabled) : true)}
            evergreenEnabled={Boolean(product.evergreenTimerEnabled)}
            expiredMessage={kaaActive ? translateStandardLineToKaa(product.expiredMessage || '') : product.expiredMessage}
            productKey={product.slug || product.id}
            useContextLanguage={Boolean(previewMode)}
            translations={kaaTranslations}
            timerStyle={product.timerStyle}
            timerMode={product.timerMode}
            timerAccent={product.timerAccent}
          />
    </>
  );
  const descriptionBlock = (
    <>
          {/* Product Description */}
          <div className="my-5 bg-slate-50 dark:bg-[#19191F] border border-slate-200 dark:border-white/[0.08] rounded-2xl p-3.5 sm:p-4">
            <h2 className="text-xs uppercase font-bold text-brand-700 dark:text-brand-400 tracking-wider mb-2 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-brand-700 dark:text-brand-400 shrink-0" />
              <span>{t.public.productDetailsHeading}</span>
            </h2>
            {/* The product title now sits above the media (h1); this block shows only the description,
                with the editor's **bold** / regular parts preserved. */}
            <p data-testid="product-description" className="text-slate-700 dark:text-[#E5E7EB] text-sm leading-relaxed whitespace-pre-line font-normal break-words">
              {renderRichText((product.description || '').trim() || t.productEditor.previewDescFallback, 'font-bold text-slate-900 dark:text-white')}
            </p>
          </div>
    </>
  );
  const trustBlock = (
    <>
          {/* Trust Badges (hidden completely if empty/unconfigured) */}
          {trustBadgesList.length > 0 && (
            <div className="space-y-2 mb-6">
              {trustBadgesList.map((badge, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#19191F]/85 border border-slate-200 dark:border-white/[0.08] text-xs sm:text-sm text-slate-700 dark:text-[#E5E7EB]"
                >
                  <div className="w-6 h-6 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 flex items-center justify-center shrink-0">
                    <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <span className="font-medium break-words min-w-0">{badge}</span>
                </div>
              ))}
            </div>
          )}
    </>
  );
  const orderFormBlock = (
    <>
          {/* ORDER FORM SECTION — dark textured backdrop separates it from the rest of the page */}
          <section
            data-testid="order-form-backdrop"
            className="order-form-backdrop mt-6 -mx-3.5 sm:-mx-5 px-3.5 sm:px-5 py-6 sm:py-8"
          >
          <div
            ref={formRef}
            className="scroll-mt-20 rounded-3xl bg-slate-50 dark:bg-[#19191F] border-2 border-brand-700/50 dark:border-brand-500/45 p-4 sm:p-6 shadow-md dark:shadow-xl relative"
          >
            <div className="text-center mb-5">
              <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">{isCatalog ? CATALOG_TEXT.quickOrder : t.public.orderFormTitle}</h3>
              <p className="text-sm sm:text-base text-slate-600 dark:text-[#D1D5DB] mt-1.5 leading-snug">
                {t.public.orderFormSubtitle}
              </p>
            </div>

            {errorMessage && (
              <div role="alert" data-testid="order-error" className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/70 border border-red-200 dark:border-red-500/50 text-red-700 dark:text-red-200 text-xs sm:text-sm text-center font-medium">
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleSubmitOrder} className="space-y-4">
              {/* Honeypot field */}
              <input
                type="text"
                name="website_url"
                value={honeypot}
                onChange={e => setHoneypot(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                className="hidden"
              />

              {/* Full Name */}
              {showNameField && (
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-[#E5E7EB] uppercase tracking-wide mb-1.5 flex-wrap">
                    <User className="w-3.5 h-3.5 text-brand-700 dark:text-brand-400 shrink-0" />
                    <span>{t.public.nameLabel}</span>
                    <span className="text-[11px] font-semibold lowercase tracking-normal text-emerald-600 dark:text-emerald-400">
                      {t.public.requiredBadge}
                    </span>
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={e => setCustomerName(e.target.value)}
                    placeholder={t.public.namePlaceholder}
                    className="w-full min-h-[44px] bg-white dark:bg-[#18181c] border border-slate-300 dark:border-[#383a44] rounded-xl px-4 py-3 text-base sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-[#d4d4d8] placeholder:opacity-100 focus:outline-none focus:border-brand-700 focus:ring-1 focus:ring-brand-700 transition"
                  />
                </div>
              )}

              {/* Phone Number with Uzbekistan +998 Mask */}
              {showPhoneField && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="order-phone"
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-[#E5E7EB] uppercase tracking-wide flex-wrap"
                    >
                      <Phone className="w-3.5 h-3.5 text-brand-700 dark:text-brand-400 shrink-0" />
                      <span>{t.public.phoneLabel}</span>
                      <span className="text-[11px] font-semibold lowercase tracking-normal text-emerald-600 dark:text-emerald-400">
                        {t.public.requiredBadge}
                      </span>
                    </label>
                    {phoneReady && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>{t.public.phoneReadyLabel}</span>
                      </span>
                    )}
                  </div>
                  <input
                    id="order-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    maxLength={17}
                    value={phoneNumber}
                    onChange={handlePhoneChange}
                    onFocus={handlePhoneFocus}
                    onKeyDown={handlePhoneKeyDown}
                    placeholder="+998 90 123 45 67"
                    className={`w-full min-h-[44px] bg-white dark:bg-[#18181c] border rounded-xl px-4 py-3 text-base sm:text-sm font-mono tracking-wide placeholder:text-slate-500 dark:placeholder:text-[#d4d4d8] placeholder:opacity-100 focus:outline-none focus:ring-1 transition ${
                      phoneNumber.trim() === '+998' ? 'text-slate-500 dark:text-[#d4d4d8]' : 'text-slate-900 dark:text-white'
                    } ${
                      phoneReady
                        ? 'border-emerald-500/70 focus:border-emerald-500 focus:ring-emerald-500/40'
                        : 'border-slate-300 dark:border-[#383a44] focus:border-brand-700 focus:ring-brand-700'
                    }`}
                  />
                  {hasInvalidOperatorPrefix(phoneNumber) && (
                    <p data-testid="phone-operator-hint" className="mt-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400 leading-snug">
                      {phoneOperatorError}
                    </p>
                  )}
                </div>
              )}

              {/* Uzbekistan Region / Viloyat Select (Optional; can be hidden per product or globally) */}
              {showRegionField && (
              <div>
                <label
                  htmlFor="order-region"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-[#E5E7EB] uppercase tracking-wide mb-1.5 flex-wrap"
                >
                  <MapPin className="w-3.5 h-3.5 text-brand-700 dark:text-brand-400 shrink-0" />
                  <span>{t.public.regionLabel}</span>
                  <span className="text-[11px] font-semibold lowercase tracking-normal text-emerald-600 dark:text-emerald-400">
                    {t.public.optionalBadge}
                  </span>
                </label>
                <select
                  id="order-region"
                  value={region}
                  onChange={e => {
                    setRegion(e.target.value);
                  }}
                  className="w-full min-h-[44px] bg-white dark:bg-[#18181c] border border-slate-300 dark:border-[#383a44] rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-brand-700 focus:ring-1 focus:ring-brand-700 transition cursor-pointer"
                >
                  <option value="" className="bg-white dark:bg-[#19191F] text-slate-400 dark:text-zinc-400">
                    {t.public.regionPlaceholder}
                  </option>
                  {kaaActive
                    ? KARAKALPAKSTAN_DISTRICTS.map(district => (
                        <option
                          key={district}
                          value={formatKarakalpakstanRegion(district)}
                          className="bg-white dark:bg-[#19191F] text-slate-900 dark:text-white"
                        >
                          {district}
                        </option>
                      ))
                    : UZBEKISTAN_REGIONS.map(reg => (
                        <option key={reg} value={reg} className="bg-white dark:bg-[#19191F] text-slate-900 dark:text-white">
                          {reg}
                        </option>
                      ))}
                </select>
              </div>
              )}

              {/* Size Selection (only when enabled & sizes configured) */}
              {showSizeSelector && (
                <div
                  className={`p-3 rounded-2xl border transition ${
                    sizeError
                      ? 'bg-red-50 dark:bg-red-950/30 border-red-300 dark:border-red-500/70'
                      : 'bg-white dark:bg-[#282930]/75 border-slate-200 dark:border-[#383a44]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-[#E5E7EB] uppercase tracking-wide">
                      <Ruler className="w-3.5 h-3.5 text-brand-700 dark:text-brand-400 shrink-0" />
                      <span>
                        {t.public.sizeLabel}
                        {product.sizeRequired !== false ? ' *' : ''}
                      </span>
                    </label>
                    {selectedSize && (
                      <span className="text-xs font-bold text-brand-700 dark:text-brand-300">{selectedSize}</span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {parsedSizes.map(size => {
                      const isSelected = selectedSize === size;
                      return (
                        <button
                          key={size}
                          type="button"
                          onClick={() => {
                            setSelectedSize(size);
                            setSizeError(false);
                            if (errorMessage === t.public.errSizeRequired) {
                              setErrorMessage(null);
                            }
                          }}
                          className={`min-h-[44px] min-w-[48px] px-4 py-2 rounded-xl text-sm font-bold border transition cursor-pointer select-none ${
                            isSelected
                              ? 'bg-brand-700 text-white border-brand-700 dark:border-brand-400 shadow-md shadow-brand-700/20'
                              : 'bg-slate-100 dark:bg-[#2c2e36] text-slate-800 dark:text-[#F4F4F6] border-slate-300 dark:border-[#424550] hover:border-brand-700/60'
                          }`}
                        >
                          {size}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity Stepper (only when allowQuantitySelection is enabled) */}
              {showQtySelector && (
                <div>
                <p data-testid="quantity-prompt" className="text-sm font-semibold text-slate-700 dark:text-[#E5E7EB] mb-1.5 leading-snug">
                  {t.public.quantityPrompt}
                </p>
                <div className="p-3 rounded-2xl bg-white dark:bg-[#282930]/75 border border-slate-200 dark:border-[#383a44] space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-slate-700 dark:text-[#E5E7EB] uppercase tracking-wide">
                      {t.public.quantityLabel}
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Kamaytirish"
                        disabled={quantity <= 1}
                        onClick={() => setQuantity(q => Math.max(1, q - 1))}
                        className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#2c2e36] dark:hover:bg-[#383b45] border border-slate-300 dark:border-[#424550] text-slate-900 dark:text-white flex items-center justify-center transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Minus className="w-4 h-4" />
                      </button>

                      <span className="min-w-[48px] text-center font-black text-base text-slate-900 dark:text-white tabular-nums">
                        {quantity}
                      </span>

                      <button
                        type="button"
                        aria-label="Ko'paytirish"
                        disabled={quantity >= maxAllowedQty}
                        onClick={() => setQuantity(q => Math.min(maxAllowedQty, q + 1))}
                        className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#2c2e36] dark:hover:bg-[#383b45] border border-slate-300 dark:border-[#424550] text-slate-900 dark:text-white flex items-center justify-center transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-[#383a44] text-sm">
                    <span className="text-slate-600 dark:text-[#D1D5DB] font-medium">{t.public.totalLabel}</span>
                    <span className="font-black text-brand-700 dark:text-brand-300 tabular-nums">
                      {totalAmount.toLocaleString(dateLocale)} {displayCurrency}
                    </span>
                  </div>
                </div>
                </div>
              )}

              {/* Submit Order Button (High-Contrast Red for clear white text) */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[52px] py-3.5 px-5 rounded-2xl bg-gradient-to-r from-brand-600 via-brand-700 to-brand-800 hover:from-brand-500 hover:to-brand-700 text-white font-black text-sm sm:text-base uppercase tracking-wider shadow-xl shadow-brand-800/30 border border-brand-500/30 active:scale-[0.98] transition flex items-center justify-center gap-2 group cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? (
                  <span className="animate-pulse">{t.public.submitting}</span>
                ) : (
                  <>
                    <span className="truncate">{displayOrderBtn}</span>
                    <ArrowRight className="w-4 h-4 shrink-0 transition-transform group-hover:translate-x-1" />
                  </>
                )}
              </button>

              {requiresOtp && (
                <p
                  data-testid="otp-age-notice"
                  className="text-[11px] sm:text-xs text-center font-semibold text-brand-700 dark:text-brand-300 leading-snug px-2"
                >
                  {t.public.otpAgeNotice}
                </p>
              )}

              {/* Delivery & Payment Guarantee Lines */}
              <div className="text-center space-y-2 pt-1.5">
                <div className="flex items-center justify-center px-1">
                  <div className="inline-flex items-center justify-center gap-2 max-w-full text-[13px] sm:text-base text-brand-700 dark:text-brand-300 font-semibold leading-snug">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className="w-[18px] h-[18px] text-brand-700 dark:text-brand-400 shrink-0"
                    >
                      <path d="M3 6h11v10H3z" />
                      <path d="M14 9h4l3 3v4h-7V9z" />
                      <circle cx="7.5" cy="17.5" r="2" />
                      <circle cx="17.5" cy="17.5" r="2" />
                    </svg>
                    <span className="break-words">{t.public.deliveryNote}</span>
                  </div>
                </div>
                <p className="text-[13px] sm:text-base text-slate-600 dark:text-[#D1D5DB] font-medium leading-snug break-words px-1">
                  {displaySubBtn}
                </p>
              </div>
            </form>
          </div>
          </section>
    </>
  );
  const footerBlock = (
    <>
          {/* Footer Text (5x rapid tap opens secret admin login modal) */}
          <footer className="mt-8 text-center text-xs text-slate-500 dark:text-zinc-400 border-t border-slate-200 dark:border-white/[0.08] pt-5">
            <p
              onClick={handleSecretClick}
              className="select-none py-2 px-3 inline-block cursor-default"
            >
              {displayFooterText}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 mt-1 text-[11px] text-slate-400 dark:text-zinc-500">
              <span>{t.public.privacyPolicy}</span>
              <span aria-hidden="true">•</span>
              <span>{t.public.termsOfUse}</span>
              <span aria-hidden="true">•</span>
              <span>{t.public.guarantee}</span>
              {SHOW_PUBLIC_RECRUITMENT_LINKS && (
                <>
                  <span aria-hidden="true">•</span>
                  <a
                    href="/partner?apply=1"
                    className="text-brand-700 dark:text-brand-400 hover:underline font-semibold"
                  >
                    {t.public.becomePartnerLink}
                  </a>
                  <span aria-hidden="true">•</span>
                  <a
                    href="/vendor-apply"
                    className="text-brand-700 dark:text-brand-400 hover:underline font-semibold"
                  >
                    {t.public.becomeVendorLink}
                  </a>
                </>
              )}
            </div>
          </footer>
    </>
  );
  const successBlock = (
    <>
      {/* Success Modal */}
      {otpModalOpen && !previewMode && (
        <OrderOtpModal
          productId={product.id}
          productSlug={product.slug}
          otpChannel={product.otpChannel}
          phoneNumber={phoneNumber}
          texts={t.public}
          translateServerMessage={kaaActive ? translateServerErrorToKaa : undefined}
          onClose={() => setOtpModalOpen(false)}
          onVerified={token => {
            setOtpModalOpen(false);
            void submitLead(token);
          }}
        />
      )}

      {lightboxIndex !== null && (
        <Suspense fallback={<div className="fixed inset-0 z-[100] bg-black/90" />}>
          <GalleryLightbox
            slides={gallerySlides}
            index={lightboxIndex}
            onIndexChange={idx => {
              setLightboxIndex(idx);
              setGalleryIndex(idx);
            }}
            onClose={() => setLightboxIndex(null)}
            videoUrl={product.videoUrl}
            title={product.title || t.productEditor.namePlaceholder}
            t={t}
            translations={kaaTranslations}
          />
        </Suspense>
      )}

      {successData && (() => {
        const modalOwnerCta =
            isCatalog && !product.catalogPromoEnabled
              ? null
              : isCatalog && successData.ownerStreamCta
                ? // Catalog orders never auto-redirect
                  { ...successData.ownerStreamCta, autoRedirectSeconds: null }
              : kaaActive && successData.ownerStreamCta
                ? {
                    ...successData.ownerStreamCta,
                    ctaButtonText: translateStandardLineToKaa(successData.ownerStreamCta.ctaButtonText),
                  }
                : successData.ownerStreamCta;
        // Site-owner stream (social CTA / redirect timer) keeps its own behaviour; only the plain
        // confirmation modal on the ad landing finishes the order (clear form, leave / lock).
        const isPlainConfirmation = !resolveSuccessModalActions(successData.sourceType, modalOwnerCta).showOwnerStreamCta;
        const handleClose = isCatalog
          ? resetCatalogOrderForm
          : isPlainConfirmation && !previewMode
            ? finishPlainOrder
            : () => setSuccessData(null);
        return (
        <OrderModalSuccess
          leadUuid={successData.leadUuid}
          customerName={successData.customerName}
          phoneNumber={successData.phoneNumber}
          productTitle={successData.productTitle}
          price={successData.price}
          currency={successData.currency}
          selectedSize={successData.selectedSize}
          quantity={successData.quantity}
          region={successData.region}
          sourceType={successData.sourceType}
          ownerStreamCta={modalOwnerCta}
          translations={kaaTranslations}
          onClose={handleClose}
        />
        );
      })()}
    </>
  );

  if (isCatalog) {
    return (
      <div className="min-h-screen w-full bg-[#F8F9FA] dark:bg-[#0F0F12] text-slate-900 dark:text-[#F4F4F6] flex flex-col overflow-x-clip selection:bg-brand-700 selection:text-white">
        <Suspense fallback={<div className="h-14 w-full bg-white dark:bg-[#141418] border-b border-slate-200 dark:border-white/[0.08]" />}>
          <SiteHeader onVendorLogin={onVendorLogin} />
        </Suspense>
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 pt-4 pb-24 md:pb-10">
          <nav className="text-xs text-slate-500 dark:text-zinc-400 mb-3 flex items-center gap-1.5 min-w-0">
            <a href="/" onClick={e => handleSpaLinkClick(e, '/')} className="hover:text-brand-700 shrink-0">
              {CATALOG_TEXT.home}
            </a>
            <span aria-hidden="true">/</span>
            <span className="truncate">{product.title}</span>
          </nav>
          <div className="grid gap-5 md:gap-8 md:grid-cols-2 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-start">
            <div className="md:sticky md:top-20 min-w-0" data-testid="catalog-media">{galleryBlock}</div>
            <Suspense fallback={<div className="h-[520px] rounded-2xl bg-slate-100 dark:bg-[#141418] animate-pulse" />}>
              <CatalogOrderPanel
                title={(product.title || '').trim() || t.productEditor.namePlaceholder}
                currency={displayCurrency === "so'm" ? 'so‘m' : displayCurrency}
                unitPrice={unitPrice}
                unitOriginalPrice={unitOriginalPrice}
                discountBadge={
                  unitOriginalPrice > unitPrice ? `-${calculateDiscountPercent(unitOriginalPrice, unitPrice)}%` : ''
                }
                moreInfo={(product.description || '').trim()}
                timer={timerBlock}
                variants={catalogVariants}
                selectedVariantLabel={selectedVariantLabel}
                onSelectVariant={label => {
                  setSelectedVariantLabel(label);
                  if (errorMessage === CATALOG_TEXT.chooseVariant) setErrorMessage(null);
                }}
                sizes={showSizeSelector ? parsedSizes : []}
                unavailableSizes={unavailableSizes}
                selectedSize={selectedSize}
                sizeRequired={product.sizeRequired !== false}
                sizeError={sizeError}
                onSelectSize={size => {
                  setSelectedSize(size);
                  setSizeError(false);
                  if (errorMessage === t.public.errSizeRequired || errorMessage === CATALOG_TEXT.sizeSoldOut) {
                    setErrorMessage(null);
                  }
                }}
                customerName={customerName}
                onNameChange={setCustomerName}
                phoneNumber={phoneNumber}
                phoneReady={phoneReady}
                phoneHint={hasInvalidOperatorPrefix(phoneNumber) ? phoneOperatorError : null}
                onPhoneChange={handlePhoneChange}
                onPhoneFocus={handlePhoneFocus}
                onPhoneKeyDown={handlePhoneKeyDown}
                honeypot={honeypot}
                onHoneypotChange={setHoneypot}
                deliveryFee={deliveryFee}
                deliveryTime={catalogDelivery.time}
                errorMessage={errorMessage}
                isSubmitting={isSubmitting}
                soldOut={allVariantsSoldOut}
                outOfStock={catalogOutOfStock}
                onMoreInfo={() =>
                  document.getElementById('catalog-description')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                onSubmit={handleSubmitOrder}
                formRef={attachCatalogForm}
              />
            </Suspense>
          </div>

          <Suspense fallback={<div className="mt-10 h-64 rounded-2xl bg-slate-100 dark:bg-[#141418] animate-pulse" />}>
            <CatalogProductExtras
              title={(product.title || '').trim()}
              description={product.description || ''}
              excludeSlug={product.slug}
              productId={product.id}
              category={product.category ?? null}
              support={catalogSupport}
              deliveryFeeText={
                catalogDelivery.fee > 0
                  ? `${Math.round(catalogDelivery.fee).toLocaleString('en-US').replace(/,/g, ' ')} ${displayCurrency === "so'm" ? 'so‘m' : displayCurrency}`
                  : CATALOG_TEXT.deliveryFree
              }
              deliveryTime={catalogDelivery.time}
            />
          </Suspense>
        </main>

        {/* Optional promo extra: sticky mobile order bar (enabled per product in admin) */}
        {product.catalogPromoEnabled && (
          <div
            className={`md:hidden fixed bottom-0 inset-x-0 z-40 p-3 bg-white/95 dark:bg-[#141418]/95 backdrop-blur border-t border-slate-200 dark:border-white/[0.07] transition-all duration-300 ${
              isOrderFormVisible ? 'opacity-0 translate-y-full pointer-events-none' : 'opacity-100 translate-y-0'
            }`}
          >
            <button
              type="button"
              onClick={scrollToOrderForm}
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-brand-600 to-brand-800 text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-1.5"
            >
              <span className="truncate">{displayOrderBtn}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        )}

        <Suspense fallback={null}>
          <SiteFooter onSecretAdminOpen={onSecretAdminOpen} onVendorLogin={onVendorLogin} />
        </Suspense>
        {successBlock}
      </div>
    );
  }

  // Page template chosen for this CPA product (Organic = the original layout below). A Karakalpak
  // owner-stream landing keeps the organic layout, whose texts are fully translated.
  const landingTemplate = getLandingTemplate(product.landingTemplate);
  if (landingTemplate.id !== ORGANIC_TEMPLATE_ID && !kaaActive) {
    const subscriberDigits = phoneNumber.replace(/^\+998/, '').replace(/\D/g, '').slice(0, 9);
    return (
      <>
        <Suspense fallback={<div className="min-h-screen w-full" style={{ background: landingTemplate.palette.page }} />}>
          <TemplateLanding
            tpl={landingTemplate}
            previewMode={previewMode}
            brandName={brandName}
            title={(product.title || '').trim() || t.productEditor.namePlaceholder}
            description={renderRichText(
              (product.description || '').trim() || t.productEditor.previewDescFallback,
              'font-bold'
            )}
            slides={gallerySlides}
            activeIndex={safeGalleryIndex}
            heroReady={heroReady}
            onHeroLoad={markHeroReady}
            onSelectSlide={handleSelectGalleryIndex}
            onOpenSlide={openLightbox}
            onTouchStart={handleGalleryTouchStart}
            onTouchEnd={handleGalleryTouchEnd}
            onTouchCancel={() => (swipeRef.current = null)}
            videoFrame={directVideoFrame}
            videoThumbSrc={videoThumbSrc ?? null}
            videoLabel={t.video.productVideoLabel}
            playAria={t.video.playAria}
            price={unitPrice}
            oldPrice={unitOriginalPrice}
            currency={displayCurrency}
            locale={dateLocale}
            discountBadge={discountBadge}
            renderTimer={render => (
              <CountdownTimer
                expiryDate={product.countdownExpiry}
                enabled={Boolean(product.timerEnabled)}
                evergreenEnabled={Boolean(product.evergreenTimerEnabled)}
                expiredMessage={product.expiredMessage}
                productKey={product.slug || product.id}
                useContextLanguage={Boolean(previewMode)}
                timerMode={product.timerMode}
                render={render}
              />
            )}
            form={{
              showName: showNameField,
              showPhone: showPhoneField,
              showRegion: showRegionField,
              regions: UZBEKISTAN_REGIONS.map(reg => ({ value: reg, label: reg })),
              showSizes: showSizeSelector,
              sizes: parsedSizes,
              sizeRequired: product.sizeRequired !== false,
              showQuantity: showQtySelector,
              maxQuantity: maxAllowedQty,
              customerName,
              onNameChange: setCustomerName,
              phoneNumber,
              phoneDigits: subscriberDigits,
              onPhoneDigits: digits => applyPhoneValue(`+998${digits}`),
              onPhoneChange: handlePhoneChange,
              onPhoneFocus: handlePhoneFocus,
              onPhoneKeyDown: handlePhoneKeyDown,
              phoneReady,
              phoneHint: hasInvalidOperatorPrefix(phoneNumber) ? phoneOperatorError : null,
              region,
              onRegionChange: setRegion,
              selectedSize,
              onSizeChange: size => {
                setSelectedSize(size);
                setSizeError(false);
                if (errorMessage === t.public.errSizeRequired) setErrorMessage(null);
              },
              sizeError,
              quantity,
              onQuantityChange: setQuantity,
              total: totalAmount,
              honeypot,
              onHoneypotChange: setHoneypot,
              errorMessage,
              isSubmitting,
              onSubmit: handleSubmitOrder,
              customButtonText: displayOrderBtn === t.public.defaultOrderButton ? null : displayOrderBtn,
              subText: displaySubBtn,
              deliveryNote: t.public.deliveryNote.replace(/\.$/, ''),
              otpNotice: requiresOtp ? t.public.otpAgeNotice : null,
              labels: {
                name: t.public.nameLabel,
                namePlaceholder: t.public.namePlaceholder,
                phone: t.public.phoneLabel,
                region: t.public.regionLabel,
                regionPlaceholder: t.public.regionPlaceholder,
                size: t.public.sizeLabel,
                quantityPrompt: t.public.quantityPrompt,
                quantity: t.public.quantityLabel,
                total: t.public.totalLabel,
                submitting: t.public.submitting,
                phoneReady: t.public.phoneReadyLabel,
              },
            }}
            formRef={attachCatalogForm}
            isFormVisible={isOrderFormVisible}
            onScrollToForm={scrollToOrderForm}
            ctaAutoHide={resolveCtaAutoHide(landingTemplate.id, product.ctaAutoHide)}
            footerText={displayFooterText}
            onSecretClick={handleSecretClick}
          />
        </Suspense>
        {successBlock}
      </>
    );
  }

  return (
    <div
      className={`${
        previewMode ? 'min-h-full' : 'min-h-screen min-h-dvh'
      } w-full m-0 p-0 bg-[#F8F9FA] dark:bg-[#0F0F12] text-slate-900 dark:text-[#F4F4F6] flex flex-col items-center justify-start relative overflow-x-clip selection:bg-brand-700 selection:text-white`}
    >
      {/* Soft ambient depth */}
      <div className={`${previewMode ? 'absolute' : 'fixed'} inset-0 pointer-events-none z-0 overflow-hidden`}>
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[500px] sm:w-[700px] h-[480px] sm:h-[650px] bg-brand-700/[0.06] dark:bg-brand-500/[0.04] rounded-full blur-[150px]" />
        <div className="absolute bottom-1/4 left-1/3 w-[380px] sm:w-[500px] h-[380px] sm:h-[500px] bg-slate-400/[0.08] dark:bg-zinc-400/[0.04] rounded-full blur-[160px]" />
      </div>

      {/* 9:16 mobile-first centered container */}
      <main
        className={`relative z-10 w-full max-w-[480px] bg-white dark:bg-[#141418] ${
          previewMode ? 'min-h-full pb-4' : 'sm:border-x border-slate-200 dark:border-white/[0.07] sm:shadow-2xl min-h-screen min-h-dvh mt-0 pt-0 pb-8 sm:pb-10'
        } flex flex-col`}
      >
        {headerBlock}

        {/* Product Visual Presentation (hero image starts right under the sticky header) */}
        <div className="px-3.5 sm:px-5 pb-3.5 sm:pb-5 pt-0 sm:pt-5">
          <h1
            data-testid="landing-product-title"
            className="pt-4 sm:pt-0 pb-3 sm:pb-4 text-[22px] sm:text-[28px] font-black leading-[1.15] tracking-tight text-slate-900 dark:text-white break-words"
          >
            {(product.title || '').trim() || t.productEditor.namePlaceholder}
          </h1>

          {galleryBlock}
          {priceBlock}
          {timerBlock}
          {descriptionBlock}
          {trustBlock}
          {orderFormBlock}
          {footerBlock}
        </div>
      </main>

      {successBlock}
    </div>
  );
};
