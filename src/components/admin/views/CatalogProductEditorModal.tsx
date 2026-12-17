/**
 * Admin → Katalog mahsulotlari: a separate, clean add / edit form for catalog products
 * (/shop/product/:slug). It has no CPA stream_id, external CPA, partner commission or landing settings —
 * those stay in the CPA product form. A PUT keeps every field this form does not send.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Film,
  ImagePlus,
  Link2,
  Loader2,
  Package,
  Plus,
  Star,
  Trash2,
  Truck,
  Headset,
  Upload,
  X,
} from 'lucide-react';
import type { Product, VendorOption } from '../../../types/index.ts';
import { apiRequest } from '../../../lib/api.ts';
import { useLanguage } from '../../../i18n/LanguageContext.tsx';
import { getCatalogEditorTexts } from '../../../i18n/catalogEditorTexts.ts';
import { calculateDiscountPercent, parseProductSizes } from '../../../lib/leadValidation.ts';
import { normalizeProductVariants, normalizeSizeOptions } from '../../../lib/productCatalog.ts';
import { DEFAULT_CATALOG_DELIVERY_TIME, parseOptionalDeliveryFee } from '../../../lib/catalogDelivery.ts';
import { blobToDataUrl, optimizeImageBlob } from '../../../lib/imageOptimize.ts';

interface CatalogProductEditorModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved: (errorMessage?: string) => void;
  /** Categories already used by other products (datalist suggestions) */
  categorySuggestions?: string[];
}

/** Chip state: `price` / `oldPrice` are kept only for variants that had their own price before. */
interface VariantChip {
  label: string;
  available: boolean;
  price: number;
  oldPrice: number;
  sku?: string;
}

function toSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/o['‘’`ʻ]/g, 'o')
    .replace(/g['‘’`ʻ]/g, 'g')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function parseImageList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((u): u is string => typeof u === 'string' && u.trim() !== '') : [];
  } catch {
    return [];
  }
}

const money = (v: number) => Math.round(v).toLocaleString('en-US').replace(/,/g, ' ');

function uploadWithProgress(
  url: string,
  body: XMLHttpRequestBodyInit,
  contentType: string,
  onProgress: (pct: number) => void,
  fallbackError: string,
  networkError: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', contentType);
    const token = localStorage.getItem('admin_token');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = evt => {
      if (evt.lengthComputable && evt.total > 0) onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && data.url) {
          onProgress(100);
          resolve(String(data.url));
        } else reject(new Error(data.error || fallbackError));
      } catch {
        reject(new Error(fallbackError));
      }
    };
    xhr.onerror = () => reject(new Error(networkError));
    xhr.onabort = () => reject(new Error(fallbackError));
    xhr.send(body);
  });
}

export const CatalogProductEditorModal: React.FC<CatalogProductEditorModalProps> = ({
  product,
  isOpen,
  onClose,
  onSaved,
  categorySuggestions = [],
}) => {
  const { language } = useLanguage();
  const tx = getCatalogEditorTexts(language);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('');
  const [oldPrice, setOldPrice] = useState('');
  const [inStock, setInStock] = useState(true);
  const [isPublished, setIsPublished] = useState(true);
  const [stockManual, setStockManual] = useState('');
  const [description, setDescription] = useState('');
  const [vendorOptions, setVendorOptions] = useState<VendorOption[]>([]);
  const [vendorId, setVendorId] = useState('');
  const [deliveryFee, setDeliveryFee] = useState('');
  const [deliveryTime, setDeliveryTime] = useState('');
  const [variants, setVariants] = useState<VariantChip[]>([]);
  const [variantInput, setVariantInput] = useState('');
  const [legacySizes, setLegacySizes] = useState<string[]>([]);
  const [legacySizesTouched, setLegacySizesTouched] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [supportTelegram, setSupportTelegram] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [supportHours, setSupportHours] = useState('');
  const [defaults, setDefaults] = useState<{ fee: number; time: string }>({ fee: 0, time: DEFAULT_CATALOG_DELIVERY_TIME });
  const [imageProgress, setImageProgress] = useState<number | null>(null);
  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  // Fill the form from the product (or reset for a new one)
  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setVariantInput('');
    setImageUrlInput('');
    setLegacySizesTouched(false);
    if (product) {
      const base = { originalPrice: Number(product.originalPrice) || 0, discountPrice: Number(product.discountPrice) || 0 };
      setTitle(product.title || '');
      setSlug(product.slug || '');
      setSlugEdited(true);
      setCategory(product.category || '');
      setPrice(base.discountPrice > 0 ? String(base.discountPrice) : '');
      setOldPrice(base.originalPrice > base.discountPrice ? String(base.originalPrice) : '');
      setInStock(product.inStock !== false);
      setIsPublished(product.isPublished !== false);
      setStockManual(product.stockManual === null || product.stockManual === undefined ? '' : String(product.stockManual));
      setDescription(product.description || '');
      setVendorId(product.vendorId ? String(product.vendorId) : '');
      setDeliveryFee(
        product.deliveryFeeOverride === null || product.deliveryFeeOverride === undefined ? '' : String(product.deliveryFeeOverride)
      );
      setDeliveryTime(product.deliveryTime || '');
      // Variants with the product's own price lose nothing; price-less ones follow the base price on save
      setVariants(
        normalizeProductVariants(product.variants ?? product.variantsJson, base).map(v => {
          const ownPrice = v.discountPrice !== base.discountPrice;
          return {
            label: v.label,
            sku: v.sku,
            available: v.available !== false,
            price: ownPrice ? v.discountPrice : 0,
            oldPrice: ownPrice && v.originalPrice > v.discountPrice ? v.originalPrice : 0,
          };
        })
      );
      setLegacySizes(product.allowSizeSelection ? parseProductSizes(product.sizes) : []);
      const main = (product.mainImage || '').trim();
      const extras = parseImageList(product.additionalImages);
      setImages([...(main ? [main] : []), ...extras.filter(u => u !== main)]);
      setVideoUrl(product.videoUrl || '');
      setSupportTelegram(product.supportTelegram || '');
      setSupportPhone(product.supportPhone || '');
      setSupportHours(product.supportHours || '');
    } else {
      setTitle('');
      setSlug('');
      setSlugEdited(false);
      setCategory('');
      setPrice('');
      setOldPrice('');
      setInStock(true);
      setIsPublished(true);
      setStockManual('');
      setDescription('');
      setVendorId('');
      setDeliveryFee('');
      setDeliveryTime('');
      setVariants([]);
      setLegacySizes([]);
      setImages([]);
      setVideoUrl('');
      setSupportTelegram('');
      setSupportPhone('');
      setSupportHours('');
    }
  }, [isOpen, product]);

  // Settings defaults (placeholders) and store owners
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    apiRequest<{ settings: { catalogDeliveryFee?: number; catalogDeliveryTime?: string } }>('/api/system/site-settings')
      .then(res => {
        if (cancelled || !res?.settings) return;
        setDefaults({
          fee: Math.max(0, Number(res.settings.catalogDeliveryFee) || 0),
          time: (res.settings.catalogDeliveryTime || '').trim() || DEFAULT_CATALOG_DELIVERY_TIME,
        });
      })
      .catch(() => {});
    apiRequest<{ vendors: VendorOption[] }>('/api/vendors/options')
      .then(res => !cancelled && setVendorOptions(res.vendors || []))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const priceNum = Number(price.replace(/\s+/g, ''));
  const oldPriceNum = Number(oldPrice.replace(/\s+/g, ''));
  const discount = useMemo(
    () => (oldPrice.trim() && oldPriceNum > priceNum && priceNum > 0 ? calculateDiscountPercent(oldPriceNum, priceNum) : 0),
    [oldPrice, oldPriceNum, priceNum]
  );
  const suggestions = useMemo(
    () => Array.from(new Set(categorySuggestions.map(c => c.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [categorySuggestions]
  );

  if (!isOpen) return null;

  const showError = (msg: string) => {
    setError(msg);
    requestAnimationFrame(() => errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };

  const addVariants = (raw: string) => {
    const labels = raw
      .split(/[,\n]/)
      .map(s => s.replace(/\s+/g, ' ').trim().slice(0, 120))
      .filter(Boolean);
    if (labels.length === 0) return;
    setVariants(prev => {
      const next = [...prev];
      for (const label of labels) {
        if (!next.some(v => v.label.toLowerCase() === label.toLowerCase())) {
          next.push({ label, available: true, price: 0, oldPrice: 0 });
        }
      }
      return next;
    });
    setVariantInput('');
  };

  const uploadImages = async (files: FileList | null) => {
    if (!files || files.length === 0 || imageProgress !== null) return;
    setError(null);
    const list = Array.from(files);
    try {
      for (let i = 0; i < list.length; i++) {
        const file = list[i];
        const okType = /^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type) || /\.(jpe?g|png|webp|gif)$/i.test(file.name);
        if (!okType) throw new Error(tx.errImageType);
        if (file.size > 25 * 1024 * 1024) throw new Error(tx.errImageSize);
        const base = Math.round((i / list.length) * 100);
        setImageProgress(Math.max(1, base));
        const optimized = await optimizeImageBlob(file);
        if (optimized.blob.size > 5 * 1024 * 1024) throw new Error(tx.errImageSize);
        const dataUrl = await blobToDataUrl(optimized.blob);
        const url = await uploadWithProgress(
          '/api/products/upload-image',
          JSON.stringify({ dataUrl }),
          'application/json',
          pct => setImageProgress(Math.max(1, Math.round(base + pct / list.length))),
          tx.errUpload,
          tx.networkError
        );
        setImages(prev => (prev.includes(url) ? prev : [...prev, url]));
      }
    } catch (err: any) {
      showError(err?.message || tx.errUpload);
    } finally {
      setImageProgress(null);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const uploadVideo = async (file: File | undefined) => {
    if (!file || videoProgress !== null) return;
    setError(null);
    const okType = ['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type) || /\.(mp4|webm|mov)$/i.test(file.name);
    if (!okType) return showError(tx.errVideoType);
    if (file.size > 50 * 1024 * 1024) return showError(tx.errVideoSize);
    setVideoProgress(1);
    try {
      const url = await uploadWithProgress(
        '/api/products/upload-video',
        file,
        file.type || 'video/mp4',
        setVideoProgress,
        tx.errUpload,
        tx.networkError
      );
      setVideoUrl(url);
    } catch (err: any) {
      showError(err?.message || tx.errUpload);
    } finally {
      setVideoProgress(null);
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    const cleanTitle = title.trim();
    const cleanSlug = toSlug(slug || title);
    if (cleanTitle.length < 2) return showError(tx.errName);
    if (!cleanSlug || cleanSlug.length < 2) return showError(tx.errSlug);
    if (!Number.isFinite(priceNum) || priceNum <= 0) return showError(tx.errPrice);
    if (oldPrice.trim() && (!Number.isFinite(oldPriceNum) || oldPriceNum < 0)) return showError(tx.errOldPrice);
    if (images.length === 0) return showError(tx.errImage);
    const fee = parseOptionalDeliveryFee(deliveryFee);
    if (fee === undefined) return showError(tx.errDeliveryFee);

    const discPrice = Math.round(priceNum);
    // No old price (or not higher) → old = price: the card and the page show no discount
    const origPrice = oldPrice.trim() && oldPriceNum > discPrice ? Math.round(oldPriceNum) : discPrice;

    const payload: Record<string, unknown> = {
      productType: 'catalog',
      title: cleanTitle,
      slug: cleanSlug,
      category: category.trim(),
      description,
      originalPrice: origPrice,
      discountPrice: discPrice,
      discountPercent: calculateDiscountPercent(origPrice, discPrice),
      inStock,
      isPublished,
      stockManual: stockManual.trim() === '' ? null : Math.max(0, Math.round(Number(stockManual) || 0)),
      vendorId: vendorId ? Number(vendorId) : null,
      deliveryFeeOverride: fee,
      deliveryTime: deliveryTime.trim(),
      variants: variants.map(v => ({
        label: v.label,
        sku: v.sku || undefined,
        // 0 = the product's price (resolved by the server)
        originalPrice: v.price > 0 ? Math.max(v.oldPrice, v.price) : 0,
        discountPrice: v.price > 0 ? v.price : 0,
        available: v.available,
        stock: v.available ? null : 0,
      })),
      mainImage: images[0],
      additionalImages: JSON.stringify(images.slice(1)),
      videoUrl: videoUrl.trim(),
      supportTelegram: supportTelegram.trim(),
      supportPhone: supportPhone.trim(),
      supportHours: supportHours.trim(),
      cpaEnabled: false,
    };
    if (!product) {
      payload.seoTitle = cleanTitle;
      payload.seoDescription = description.slice(0, 160);
    }
    if (legacySizesTouched) {
      const existingOptions = product
        ? normalizeSizeOptions(product.sizeOptions, parseProductSizes(product.sizes), product.unavailableSizes)
        : [];
      payload.allowSizeSelection = legacySizes.length > 0;
      payload.sizes = legacySizes;
      payload.sizeOptions = existingOptions.filter(o => legacySizes.includes(o.label));
      if (legacySizes.length === 0) payload.sizeRequired = false;
    }

    setSaving(true);
    try {
      if (product) {
        await apiRequest(`/api/products/${product.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await apiRequest('/api/products', { method: 'POST', body: JSON.stringify(payload) });
      }
      onSaved();
      onClose();
    } catch (err: any) {
      showError(err?.message || tx.errSave);
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full bg-white dark:bg-[#141417] border border-slate-300 dark:border-[#32343d] rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-emerald-500';
  const labelCls = 'block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1';
  const hintCls = 'text-[11px] text-slate-500 dark:text-zinc-400 mt-1';
  const sectionCls = 'rounded-2xl border border-slate-200 dark:border-[#2e2f36] bg-slate-50/60 dark:bg-[#18181c] p-4 space-y-4';
  const SectionHead: React.FC<{ icon: React.ElementType; title: string; hint?: string }> = ({ icon: Icon, title: head, hint }) => (
    <div className="flex items-start gap-2.5">
      <span className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-600 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-400 flex items-center justify-center shrink-0">
        <Icon className="w-4 h-4" />
      </span>
      <div className="min-w-0">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">{head}</h4>
        {hint && <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">{hint}</p>}
      </div>
    </div>
  );
  const feeDefaultText = defaults.fee > 0 ? `${money(defaults.fee)} so‘m` : tx.free;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-md overflow-y-auto">
      <div
        data-testid="catalog-product-editor"
        className="relative w-full max-w-3xl bg-white dark:bg-[#1c1c20] border border-slate-200 dark:border-[#2e2f36] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-[#2e2f36] flex items-start justify-between gap-3 bg-slate-50/90 dark:bg-[#222227]/90">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
              <span>{product ? tx.editTitle : tx.createTitle}</span>
              <span
                data-testid="editor-product-type"
                className="text-[11px] px-2 py-0.5 rounded-full font-bold border bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35"
              >
                {tx.badge}
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">{tx.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx.cancel}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form id="catalog-product-form" noValidate onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {error && (
            <div
              ref={errorRef}
              role="alert"
              data-testid="catalog-editor-error"
              className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-200 text-sm font-medium"
            >
              {error}
            </div>
          )}

          {/* 1. Basics */}
          <section className={sectionCls}>
            <SectionHead icon={Package} title={tx.sectionBasic} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="catalog-title" className={labelCls}>{tx.name} *</label>
                <input
                  id="catalog-title"
                  data-testid="catalog-title"
                  value={title}
                  maxLength={200}
                  onChange={e => {
                    setTitle(e.target.value);
                    if (!slugEdited) setSlug(toSlug(e.target.value));
                  }}
                  placeholder={tx.namePlaceholder}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="catalog-slug" className={labelCls}>{tx.slug} *</label>
                <input
                  id="catalog-slug"
                  data-testid="catalog-slug"
                  value={slug}
                  maxLength={80}
                  onChange={e => {
                    setSlugEdited(true);
                    setSlug(toSlug(e.target.value));
                  }}
                  className={`${inputCls} font-mono`}
                />
                <p className={`${hintCls} truncate`}>/shop/product/{slug || '...'}</p>
              </div>
              <div>
                <label htmlFor="catalog-category" className={labelCls}>{tx.category}</label>
                <input
                  id="catalog-category"
                  data-testid="catalog-category"
                  list="catalog-category-options"
                  value={category}
                  maxLength={60}
                  onChange={e => setCategory(e.target.value)}
                  placeholder={tx.categoryPlaceholder}
                  className={inputCls}
                />
                <datalist id="catalog-category-options">
                  {suggestions.map(c => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <p className={hintCls}>{tx.categoryHint}</p>
              </div>
              <div>
                <label htmlFor="catalog-price" className={labelCls}>{tx.price} *</label>
                <input
                  id="catalog-price"
                  data-testid="catalog-price-input"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={price}
                  onChange={e => setPrice(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </div>
              <div>
                <label htmlFor="catalog-old-price" className={labelCls}>{tx.oldPrice}</label>
                <input
                  id="catalog-old-price"
                  data-testid="catalog-old-price-input"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={oldPrice}
                  onChange={e => setOldPrice(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
                <p className={hintCls} data-testid="catalog-discount-preview">
                  {discount > 0 ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-zinc-200">
                      {tx.discountPreview}:
                      <span className="line-through text-slate-400">{money(oldPriceNum)}</span>
                      <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white font-black">-{discount}%</span>
                    </span>
                  ) : (
                    tx.noDiscount
                  )}
                </p>
              </div>
              <div>
                <span className={labelCls}>{tx.availability}</span>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={tx.availability}>
                  {[
                    { value: true, label: tx.inStock, icon: CheckCircle2, testid: 'catalog-instock-yes' },
                    { value: false, label: tx.outOfStock, icon: Ban, testid: 'catalog-instock-no' },
                  ].map(opt => {
                    const active = inStock === opt.value;
                    return (
                      <button
                        key={opt.testid}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        data-testid={opt.testid}
                        onClick={() => setInStock(opt.value)}
                        className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                          active
                            ? opt.value
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-slate-800 border-slate-800 text-white dark:bg-zinc-200 dark:border-zinc-200 dark:text-black'
                            : 'bg-white dark:bg-[#141417] border-slate-300 dark:border-[#32343d] text-slate-700 dark:text-zinc-300'
                        }`}
                      >
                        <opt.icon className="w-4 h-4 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="catalog-stock" className={labelCls}>{tx.stock}</label>
                  <input
                    id="catalog-stock"
                    data-testid="product-stock-manual"
                    type="number"
                    min={0}
                    value={stockManual}
                    onChange={e => setStockManual(e.target.value)}
                    className={`${inputCls} tabular-nums`}
                  />
                  <p className={hintCls}>{tx.stockHint}</p>
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-zinc-300 mt-6 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="catalog-published"
                    checked={isPublished}
                    onChange={e => setIsPublished(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  {tx.published}
                </label>
              </div>
              {vendorOptions.length > 0 && (
                <div className="sm:col-span-2">
                  <label htmlFor="catalog-vendor" className={labelCls}>Do‘kon</label>
                  <select id="catalog-vendor" value={vendorId} onChange={e => setVendorId(e.target.value)} className={inputCls}>
                    <option value="">—</option>
                    {vendorOptions.map(v => (
                      <option key={v.id} value={v.id}>
                        {v.storeName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="sm:col-span-2">
                <label htmlFor="catalog-description" className={labelCls}>{tx.description}</label>
                <textarea
                  id="catalog-description"
                  data-testid="catalog-description-input"
                  rows={5}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className={`${inputCls} resize-y`}
                />
                <p className={hintCls}>{tx.descriptionHint}</p>
              </div>
            </div>
          </section>

          {/* 2. Delivery */}
          <section className={sectionCls}>
            <SectionHead icon={Truck} title={tx.sectionDelivery} />
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="catalog-delivery-fee-override" className={labelCls}>{tx.deliveryFee}</label>
                <input
                  id="catalog-delivery-fee-override"
                  data-testid="catalog-delivery-fee-override"
                  type="number"
                  min={0}
                  max={1000000}
                  inputMode="numeric"
                  value={deliveryFee}
                  onChange={e => setDeliveryFee(e.target.value)}
                  placeholder={feeDefaultText}
                  className={`${inputCls} tabular-nums`}
                />
                <p className={hintCls}>{tx.deliveryFeeHint.replace('{value}', feeDefaultText)}</p>
              </div>
              <div>
                <label htmlFor="catalog-delivery-time-override" className={labelCls}>{tx.deliveryTime}</label>
                <input
                  id="catalog-delivery-time-override"
                  data-testid="catalog-delivery-time-override"
                  value={deliveryTime}
                  maxLength={80}
                  onChange={e => setDeliveryTime(e.target.value)}
                  placeholder={defaults.time}
                  className={inputCls}
                />
                <p className={hintCls}>{tx.deliveryTimeHint.replace('{value}', defaults.time)}</p>
              </div>
            </div>
          </section>

          {/* 3. Variants */}
          <section className={sectionCls}>
            <SectionHead icon={Plus} title={tx.sectionVariants} hint={tx.variantsHint} />
            <div className="flex gap-2">
              <input
                data-testid="catalog-variant-input"
                value={variantInput}
                maxLength={120}
                onChange={e => setVariantInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addVariants(variantInput);
                  }
                }}
                placeholder={tx.variantPlaceholder}
                className={inputCls}
              />
              <button
                type="button"
                data-testid="catalog-variant-add"
                onClick={() => addVariants(variantInput)}
                className="px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold shrink-0"
              >
                {tx.addVariant}
              </button>
            </div>
            {variants.length > 0 && (
              <div className="flex flex-wrap gap-2" data-testid="catalog-variant-chips">
                {variants.map(v => (
                  <span
                    key={v.label}
                    data-testid="catalog-variant-chip"
                    className={`inline-flex items-center gap-1 pl-3 pr-1 py-1 rounded-full border text-xs font-bold ${
                      v.available
                        ? 'bg-white dark:bg-[#141417] border-slate-300 dark:border-[#32343d] text-slate-800 dark:text-zinc-100'
                        : 'bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-400 line-through'
                    }`}
                  >
                    <span className="max-w-[180px] truncate">{v.label}</span>
                    {v.price > 0 && (
                      <span className="no-underline text-[10px] font-semibold text-emerald-700 dark:text-emerald-300" title={tx.variantOwnPrice}>
                        · {money(v.price)}
                      </span>
                    )}
                    {!v.available && <span className="no-underline text-[10px] font-semibold">({tx.variantSoldOut})</span>}
                    <button
                      type="button"
                      title={tx.toggleSoldOut}
                      aria-label={`${v.label}: ${tx.toggleSoldOut}`}
                      onClick={() =>
                        setVariants(prev => prev.map(x => (x.label === v.label ? { ...x, available: !x.available } : x)))
                      }
                      className="p-1 rounded-full hover:bg-slate-200 dark:hover:bg-white/10"
                    >
                      <Ban className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title={tx.removeVariant}
                      aria-label={`${v.label}: ${tx.removeVariant}`}
                      data-testid="catalog-variant-remove"
                      onClick={() => setVariants(prev => prev.filter(x => x.label !== v.label))}
                      className="p-1 rounded-full hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-500/20"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {legacySizes.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-[#2e2f36]">
                <p className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{tx.legacySizes}</p>
                <p className={hintCls}>{tx.legacySizesHint}</p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {legacySizes.map(size => (
                    <span
                      key={size}
                      className="inline-flex items-center gap-1 pl-3 pr-1 py-1 rounded-full border text-xs font-bold bg-white dark:bg-[#141417] border-slate-300 dark:border-[#32343d] text-slate-800 dark:text-zinc-100"
                    >
                      {size}
                      <button
                        type="button"
                        aria-label={`${size}: ${tx.removeVariant}`}
                        onClick={() => {
                          setLegacySizes(prev => prev.filter(s => s !== size));
                          setLegacySizesTouched(true);
                        }}
                        className="p-1 rounded-full hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-500/20"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* 4. Media */}
          <section className={sectionCls}>
            <SectionHead icon={ImagePlus} title={tx.sectionMedia} hint={tx.mediaHint} />
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2" data-testid="catalog-image-grid">
              {images.map((url, idx) => (
                <div
                  key={url}
                  data-testid="catalog-image-thumb"
                  className={`relative aspect-square rounded-xl overflow-hidden border ${
                    idx === 0 ? 'border-emerald-500 ring-2 ring-emerald-500/40' : 'border-slate-200 dark:border-[#32343d]'
                  } bg-slate-100 dark:bg-[#141417]`}
                >
                  <img src={url} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md bg-black/60 text-white text-[10px] font-bold tabular-nums">
                    {idx === 0 ? tx.mainBadge : `${idx + 1}/${images.length}`}
                  </span>
                  <div className="absolute bottom-1 right-1 flex gap-1">
                    {idx > 0 && (
                      <button
                        type="button"
                        title={tx.makeMain}
                        aria-label={tx.makeMain}
                        onClick={() => setImages(prev => [url, ...prev.filter(u => u !== url)])}
                        className="p-1 rounded-md bg-white/90 text-amber-600 hover:bg-white"
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      title={tx.removeImage}
                      aria-label={tx.removeImage}
                      onClick={() => setImages(prev => prev.filter(u => u !== url))}
                      className="p-1 rounded-md bg-white/90 text-red-600 hover:bg-white"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                data-testid="catalog-image-upload"
                disabled={imageProgress !== null}
                onClick={() => imageInputRef.current?.click()}
                className="aspect-square rounded-xl border-2 border-dashed border-slate-300 dark:border-[#3a3b44] text-slate-500 dark:text-zinc-400 hover:border-emerald-500 hover:text-emerald-600 flex flex-col items-center justify-center gap-1 text-[11px] font-bold disabled:opacity-60"
              >
                {imageProgress !== null ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    {tx.uploading} {imageProgress}%
                  </>
                ) : (
                  <>
                    <Upload className="w-5 h-5" />
                    {tx.uploadImages}
                  </>
                )}
              </button>
            </div>
            <input
              ref={imageInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              className="hidden"
              data-testid="catalog-image-file"
              onChange={e => uploadImages(e.target.files)}
            />
            <div className="flex gap-2">
              <span className="relative flex-1">
                <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  data-testid="catalog-image-url"
                  value={imageUrlInput}
                  onChange={e => setImageUrlInput(e.target.value)}
                  placeholder={tx.imageUrlPlaceholder}
                  aria-label={tx.addImageUrl}
                  className={`${inputCls} pl-9`}
                />
              </span>
              <button
                type="button"
                data-testid="catalog-image-url-add"
                onClick={() => {
                  const url = imageUrlInput.trim();
                  if (!/^(https?:\/\/|\/)/i.test(url)) return;
                  setImages(prev => (prev.includes(url) ? prev : [...prev, url]));
                  setImageUrlInput('');
                }}
                className="px-4 rounded-xl border border-slate-300 dark:border-[#32343d] text-sm font-bold text-slate-700 dark:text-zinc-200 hover:border-emerald-500 shrink-0"
              >
                {tx.add}
              </button>
            </div>
            <div>
              <label htmlFor="catalog-video" className={`${labelCls} flex items-center gap-1.5`}>
                <Film className="w-3.5 h-3.5 shrink-0" />
                {tx.video}
              </label>
              <div className="flex gap-2">
                <input
                  id="catalog-video"
                  data-testid="catalog-video-url"
                  value={videoUrl}
                  onChange={e => setVideoUrl(e.target.value)}
                  placeholder={tx.videoPlaceholder}
                  className={inputCls}
                />
                <button
                  type="button"
                  disabled={videoProgress !== null}
                  onClick={() => videoInputRef.current?.click()}
                  className="px-3 rounded-xl border border-slate-300 dark:border-[#32343d] text-xs font-bold text-slate-700 dark:text-zinc-200 hover:border-emerald-500 shrink-0 flex items-center gap-1.5 disabled:opacity-60"
                >
                  {videoProgress !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  <span className="hidden sm:inline">{videoProgress !== null ? `${videoProgress}%` : tx.uploadVideo}</span>
                </button>
                {videoUrl && (
                  <button
                    type="button"
                    title={tx.removeVideo}
                    aria-label={tx.removeVideo}
                    onClick={() => setVideoUrl('')}
                    className="px-3 rounded-xl border border-slate-300 dark:border-[#32343d] text-red-600 hover:border-red-400 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              <input
                ref={videoInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                className="hidden"
                onChange={e => uploadVideo(e.target.files?.[0])}
              />
            </div>
          </section>

          {/* 5. Customer support */}
          <section className={sectionCls}>
            <SectionHead icon={Headset} title={tx.sectionSupport} hint={tx.supportHint} />
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="catalog-support-tg" className={labelCls}>{tx.supportTelegram}</label>
                <input
                  id="catalog-support-tg"
                  data-testid="catalog-support-telegram"
                  value={supportTelegram}
                  onChange={e => setSupportTelegram(e.target.value)}
                  placeholder="@support_bot"
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="catalog-support-phone-override" className={labelCls}>{tx.supportPhone}</label>
                <input
                  id="catalog-support-phone-override"
                  data-testid="catalog-support-phone"
                  type="tel"
                  maxLength={24}
                  value={supportPhone}
                  onChange={e => setSupportPhone(e.target.value)}
                  placeholder="+998 90 123 45 67"
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="catalog-support-hours-override" className={labelCls}>{tx.supportHours}</label>
                <input
                  id="catalog-support-hours-override"
                  data-testid="catalog-support-hours"
                  value={supportHours}
                  maxLength={60}
                  onChange={e => setSupportHours(e.target.value)}
                  placeholder="09:00 – 21:00"
                  className={inputCls}
                />
              </div>
            </div>
          </section>
        </form>

        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-[#2e2f36] flex items-center justify-end gap-2 bg-slate-50/90 dark:bg-[#222227]/90">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            {tx.cancel}
          </button>
          <button
            type="submit"
            form="catalog-product-form"
            data-testid="catalog-editor-save"
            disabled={saving || imageProgress !== null || videoProgress !== null}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center gap-1.5 disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? tx.saving : tx.save}
          </button>
        </div>
      </div>
    </div>
  );
};
