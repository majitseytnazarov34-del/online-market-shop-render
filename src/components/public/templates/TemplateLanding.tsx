import React, { useState } from 'react';
import {
  ArrowRight,
  BadgeDollarSign,
  Clock,
  CreditCard,
  Lock,
  MapPin,
  MessageCircle,
  Package,
  Tag,
  CheckCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Delete,
  Flame,
  Image as ImageIcon,
  Minus,
  Phone,
  Play,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Truck,
  User,
  Headphones,
} from 'lucide-react';
import type { LandingTemplateConfig, TemplateTile } from '../../../lib/landingTemplates.ts';
import type { TimerUnit } from '../../../lib/timerStyles.ts';
import { padTimerValue } from '../../../lib/timerStyles.ts';

/** Everything the template needs from ProductLandingPage (state, handlers and product data). */
export interface TemplateLandingProps {
  tpl: LandingTemplateConfig;
  previewMode: boolean;
  brandName: string;
  title: string;
  description: React.ReactNode;
  slides: ReadonlyArray<{ type: 'image' | 'video'; src?: string }>;
  activeIndex: number;
  /** Hero photo painted (or fallback delay passed): thumbnails may start loading */
  heroReady: boolean;
  onHeroLoad: () => void;
  onSelectSlide: (idx: number) => void;
  onOpenSlide: (idx: number) => void;
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchEnd: (e: React.TouchEvent) => void;
  onTouchCancel: () => void;
  /** First frame of a direct video (null for YouTube / no video) */
  videoFrame: (className: string) => React.ReactNode;
  videoThumbSrc: string | null;
  videoLabel: string;
  playAria: string;
  price: number;
  oldPrice: number;
  currency: string;
  locale: string;
  discountBadge: string;
  /** Renders the shared CountdownTimer (end date / 24h cycle / expired message) with the template's look */
  renderTimer: (render: {
    running: (units: TimerUnit[], labelOf: (u: TimerUnit) => string, heading: string) => React.ReactNode;
    expired: (message: string) => React.ReactNode;
  }) => React.ReactNode;
  form: TemplateFormModel;
  formRef: (el: HTMLDivElement | null) => void;
  isFormVisible: boolean;
  onScrollToForm: () => void;
  ctaAutoHide: boolean;
  footerText: string;
  onSecretClick: () => void;
}

export interface TemplateFormModel {
  showName: boolean;
  showPhone: boolean;
  showRegion: boolean;
  regions: ReadonlyArray<{ value: string; label: string }>;
  showSizes: boolean;
  sizes: string[];
  sizeRequired: boolean;
  showQuantity: boolean;
  maxQuantity: number;
  customerName: string;
  onNameChange: (v: string) => void;
  phoneNumber: string;
  /** Subscriber digits after +998 (0–9 digits) */
  phoneDigits: string;
  onPhoneDigits: (digits: string) => void;
  onPhoneChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onPhoneFocus: (e: React.FocusEvent<HTMLInputElement>) => void;
  onPhoneKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  phoneReady: boolean;
  phoneHint: string | null;
  region: string;
  onRegionChange: (v: string) => void;
  selectedSize: string;
  onSizeChange: (v: string) => void;
  sizeError: boolean;
  quantity: number;
  onQuantityChange: (q: number) => void;
  total: number;
  honeypot: string;
  onHoneypotChange: (v: string) => void;
  errorMessage: string | null;
  isSubmitting: boolean;
  onSubmit: (e: React.FormEvent) => void;
  /** Product's own button text, or null to use the template's */
  customButtonText: string | null;
  subText: string;
  deliveryNote: string;
  otpNotice: string | null;
  labels: {
    name: string;
    namePlaceholder: string;
    phone: string;
    region: string;
    regionPlaceholder: string;
    size: string;
    quantityPrompt: string;
    quantity: string;
    total: string;
    submitting: string;
    phoneReady: string;
  };
}

const TILE_ICONS: Record<TemplateTile['icon'], React.FC<{ className?: string; style?: React.CSSProperties }>> = {
  truck: Truck,
  shield: ShieldCheck,
  check: CheckCircle,
  phone: Phone,
  price: BadgeDollarSign,
  box: Package,
  chat: MessageCircle,
  card: CreditCard,
  tag: Tag,
  clock: Clock,
  pin: MapPin,
};

const PAYMENT_METHODS: Array<{ label: string; color: string }> = [
  { label: 'Naqd', color: '#059669' },
  { label: 'Click', color: '#0ea5e9' },
  { label: 'Payme', color: '#14b8a6' },
  { label: 'Uzum', color: '#7c3aed' },
];

const FAQ: Array<{ q: string; a: string }> = [
  { q: 'Pulni qachon to‘layman?', a: 'Kuryer mahsulotni yetkazib beradi, siz ochib ko‘rasiz — va faqat shundan keyin to‘laysiz. Oldindan hech qanday pul o‘tkazish talab qilinmaydi.' },
  { q: 'Buyurtmadan keyin nima bo‘ladi?', a: 'Operatorimiz siz qoldirgan raqamga qo‘ng‘iroq qiladi, manzil va yetkazish vaqtini aniqlaydi. Tasdiqlamaguningizcha buyurtma jo‘natilmaydi.' },
  { q: 'Necha kunda yetib keladi?', a: 'Toshkent shahri bo‘ylab odatda 1–2 kun, viloyatlarga 2–4 kun. Aniq muddatni operator qo‘ng‘iroq paytida aytadi.' },
  { q: 'Yoqmasa olmasam bo‘ladimi?', a: 'Ha. Kuryer oldida ko‘rib chiqasiz — yoqmasa olmaysiz va hech narsa to‘lamaysiz.' },
  { q: 'Ma’lumotlarim qayerga ketadi?', a: 'Ism va telefon raqamingiz faqat shu buyurtmani rasmiylashtirish uchun ishlatiladi. Uchinchi shaxslarga berilmaydi.' },
];

const NO_PREPAY = 'Oldindan to‘lov yo‘q — qo‘lingizga olganingizda to‘laysiz';

/** "90 123 45 67" with dots for the digits still missing */
function dialDisplay(digits: string): { typed: string; rest: string } {
  const groups = [2, 3, 2, 2];
  let i = 0;
  const typed: string[] = [];
  const rest: string[] = [];
  for (const g of groups) {
    const part = digits.slice(i, i + g);
    i += g;
    if (part.length === g) typed.push(part);
    else {
      if (part) typed.push(part);
      rest.push('•'.repeat(g - part.length));
    }
  }
  return { typed: typed.join(' '), rest: rest.join(' ') };
}

export const TemplateLanding: React.FC<TemplateLandingProps> = props => {
  const { tpl, form } = props;
  const p = tpl.palette;
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const fmt = (n: number) => `${Math.round(n).toLocaleString(props.locale)} ${props.currency}`;
  const hasOldPrice = props.oldPrice > props.price;
  const buttonText = form.customButtonText ?? tpl.stickyCtaText;
  const ctaHidden = props.ctaAutoHide && props.isFormVisible;

  const rootStyle = {
    background: p.page,
    color: p.text,
    '--tp-placeholder': p.placeholder,
  } as React.CSSProperties;
  const card: React.CSSProperties = { background: p.surface, border: `1px solid ${p.border}` };
  const alt: React.CSSProperties = { background: p.surfaceAlt, border: `1px solid ${p.border}` };
  const input: React.CSSProperties = { background: p.inputBg, border: `1px solid ${p.inputBorder}`, color: p.inputText };

  // ───────── header bits ─────────
  const topBar =
    tpl.topBar === 'none' ? null : (
      <div
        data-testid="tpl-top-bar"
        className="w-full overflow-hidden text-[11px] sm:text-xs font-extrabold tracking-wide py-2"
        style={{ background: p.topBar, color: p.topBarText }}
      >
        {tpl.topBar === 'marquee' ? (
          <div className="animate-marquee-rtl whitespace-nowrap" aria-hidden="true">
            {[0, 1].map(k => (
              <span key={k} className="px-6">
                {`${tpl.topBarText}  ●  ${tpl.topBarText}  ●  `}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-center px-3 flex items-center justify-center gap-1.5">
            <CheckCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{tpl.topBarText}</span>
          </p>
        )}
      </div>
    );

  const storeHeader = tpl.storeHeader ? (
    <div className="mx-3 sm:mx-0 mt-3 rounded-2xl px-4 py-3 flex items-center gap-3" style={{ border: `2px solid ${p.border}`, background: p.surface }}>
      <ShoppingCart className="w-9 h-9 shrink-0" style={{ color: p.accent }} />
      <div className="min-w-0">
        <p className="font-serif font-bold text-lg leading-tight truncate">{props.brandName}</p>
        <p className="text-xs italic truncate" style={{ color: p.muted }}>
          Sifat • Ishonch • Tezkor yetkazib berish
        </p>
      </div>
    </div>
  ) : null;

  const titleEl = (
    <h1
      data-testid="landing-product-title"
      className={`font-black leading-tight break-words ${
        tpl.storeHeader
          ? 'text-center font-serif text-2xl sm:text-3xl'
          : tpl.titleStyle === 'hero'
            ? 'text-3xl sm:text-4xl tracking-tight'
            : tpl.titleStyle === 'center'
              ? 'text-center text-2xl sm:text-3xl'
              : 'text-xl sm:text-2xl'
      }`}
      style={tpl.titleStyle === 'hero' ? { color: p.accent } : undefined}
    >
      {tpl.storeHeader ? <span aria-hidden="true">⭐ </span> : null}
      {props.title}
      {tpl.storeHeader ? <span aria-hidden="true"> ⭐</span> : null}
    </h1>
  );

  // ───────── gallery ─────────
  const n = props.slides.length;
  const active = props.slides[props.activeIndex];
  const imageSlides = props.slides.map((s, idx) => ({ ...s, idx }));

  const mainMedia = (
    <div
      data-testid="gallery-swipe-area"
      onTouchStart={props.onTouchStart}
      onTouchEnd={props.onTouchEnd}
      onTouchCancel={props.onTouchCancel}
      style={{ touchAction: 'pan-y', background: p.surfaceAlt }}
      className={`relative w-full aspect-square overflow-hidden ${tpl.galleryBleed ? 'rounded-none sm:rounded-2xl' : 'rounded-2xl'}`}
    >
      {active?.type === 'video' ? (
        <button
          type="button"
          onClick={() => props.onOpenSlide(props.activeIndex)}
          aria-label={props.playAria}
          data-testid="video-facade"
          className="relative block w-full h-full cursor-pointer"
        >
          {props.videoFrame('w-full h-full object-cover') ??
            (props.videoThumbSrc ? (
              <img src={props.videoThumbSrc} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-950" />
            ))}
          <span className="absolute inset-0 flex items-center justify-center bg-black/30">
            <span className="w-16 h-16 rounded-full flex items-center justify-center shadow-2xl" style={{ background: p.accent }}>
              <Play className="w-7 h-7 ml-0.5" style={{ color: '#fff', fill: '#fff' }} />
            </span>
          </span>
          <span className="absolute left-3 top-3 px-2.5 py-1 rounded-full bg-black/60 text-white text-[11px] font-bold">
            {props.videoLabel}
          </span>
        </button>
      ) : active?.src ? (
        <button
          type="button"
          onClick={() => props.onOpenSlide(props.activeIndex)}
          data-testid="gallery-main"
          className="relative block w-full h-full cursor-zoom-in"
        >
          {!props.heroReady && <span aria-hidden="true" className="absolute inset-0 animate-pulse" style={{ background: p.surfaceAlt }} />}
          {/* Blurred copy fills the frame behind a non-square photo (same URL: no extra download) */}
          <img src={active.src} alt="" aria-hidden="true" referrerPolicy="no-referrer" decoding="async" className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-60" />
          <img
            key={active.src}
            src={active.src}
            alt={props.title}
            loading="eager"
            fetchPriority={props.activeIndex === 0 ? 'high' : 'auto'}
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={props.onHeroLoad}
            onError={props.onHeroLoad}
            className="relative w-full h-full object-contain tpl-slide-in"
          />
        </button>
      ) : (
        <div className="w-full h-full flex items-center justify-center" style={{ color: p.muted }}>
          <ImageIcon className="w-10 h-10 opacity-60" />
        </div>
      )}

      {/* No price / discount stickers on the photo: they live next to the price (see the price block) */}
      {n > 1 && tpl.gallery !== 'arrows' && !tpl.storeHeader && (
        <span className="absolute right-3 bottom-3 px-2 py-0.5 rounded-full bg-black/55 text-white text-[11px] font-bold tabular-nums pointer-events-none">
          {props.activeIndex + 1}/{n}
        </span>
      )}

      {tpl.gallery === 'arrows' && n > 1 && (
        <>
          {[-1, 1].map(dir => (
            <button
              key={dir}
              type="button"
              aria-label={dir < 0 ? 'Oldingi' : 'Keyingi'}
              onClick={() => props.onSelectSlide((props.activeIndex + dir + n) % n)}
              className={`absolute top-1/2 -translate-y-1/2 ${dir < 0 ? 'left-2' : 'right-2'} w-10 h-10 rounded-full flex items-center justify-center shadow-lg cursor-pointer`}
              style={{ background: tpl.dark ? 'rgba(15,23,42,0.75)' : 'rgba(255,255,255,0.92)', color: tpl.dark ? '#fff' : p.accent, border: `1px solid ${p.border}` }}
            >
              {dir < 0 ? <ChevronLeft className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
            </button>
          ))}
          <div className="absolute bottom-2 inset-x-0 flex justify-center gap-1.5 pointer-events-none">
            {props.slides.map((_, idx) => (
              <span key={idx} className={`h-1.5 rounded-full transition-all ${idx === props.activeIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/55'}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );

  const thumb = (s: { type: 'image' | 'video'; src?: string; idx: number }, size: string) => {
    const isActive = s.idx === props.activeIndex;
    return (
      <button
        key={s.idx}
        type="button"
        onClick={() => props.onSelectSlide(s.idx)}
        aria-label={s.type === 'video' ? props.playAria : `${props.title} ${s.idx + 1}`}
        className={`relative ${size} shrink-0 rounded-xl overflow-hidden cursor-pointer transition ${isActive ? '' : 'opacity-70 hover:opacity-100'}`}
        style={{ border: `2px solid ${isActive ? p.accent : p.border}` }}
      >
        {s.type === 'video' ? (
          <>
            {props.videoFrame('w-full h-full object-cover') ??
              (props.videoThumbSrc ? (
                <img src={props.videoThumbSrc} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-slate-800" />
              ))}
            <span className="absolute inset-0 flex items-center justify-center bg-black/35">
              <Play className="w-4 h-4 text-white fill-white" />
            </span>
          </>
        ) : props.heroReady ? (
          <img src={s.src} alt="" loading="lazy" fetchPriority="low" decoding="async" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
        ) : (
          <span aria-hidden="true" className="block w-full h-full animate-pulse" style={{ background: p.surfaceAlt }} />
        )}
      </button>
    );
  };

  const gallery =
    tpl.gallery === 'thumbs-left' && n > 1 ? (
      <div data-testid="landing-gallery" className="grid gap-2" style={{ gridTemplateColumns: 'minmax(52px, 72px) minmax(0, 1fr)' }}>
        {/* Thumbnails never make the row taller than the main photo; extra ones scroll */}
        <div className="relative min-w-0">
          <div className="absolute inset-0 flex flex-col gap-2 overflow-y-auto scrollbar-none">
            {imageSlides.map(s => thumb(s, 'w-full aspect-square'))}
          </div>
        </div>
        <div className="min-w-0">{mainMedia}</div>
      </div>
    ) : (
      <div data-testid="landing-gallery" className={tpl.galleryBleed ? '-mx-3 sm:mx-0' : undefined}>
        {mainMedia}
        {n > 1 && tpl.gallery === 'thumbs-below' && (
          <div className="flex gap-2 mt-2.5 overflow-x-auto scrollbar-none justify-center">
            {imageSlides.map(s => thumb(s, 'w-14 h-14 sm:w-16 sm:h-16'))}
          </div>
        )}
      </div>
    );

  // ───────── price ─────────
  const priceDigits = Math.round(props.price).toLocaleString(props.locale);
  const discountSticker =
    hasOldPrice && props.discountBadge ? (
      <span data-testid="discount-badge" className="px-2 py-0.5 rounded-lg text-xs sm:text-sm font-black text-white bg-red-600 whitespace-nowrap">
        {props.discountBadge}
      </span>
    ) : null;
  const price = (() => {
    switch (tpl.price) {
      case 'dashed-box':
        return (
          <div className="text-center space-y-2" data-testid="tpl-price">
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-red-600 text-white text-sm font-black">
              <Flame className="w-4 h-4" /> Aksiya
            </span>
            {hasOldPrice && (
              <p className="font-serif font-bold text-xl sm:text-2xl line-through decoration-2" style={{ color: p.oldPrice }}>
                Eski narxi: {fmt(props.oldPrice)}
              </p>
            )}
            <div
              className="mx-auto max-w-full inline-flex flex-wrap items-baseline justify-center gap-x-2 px-4 py-2.5 rounded-2xl font-serif"
              style={{ background: '#166534', border: '3px dashed #4ade80', color: '#fff' }}
            >
              <span className="text-base sm:text-lg font-bold">Chegirma narxi:</span>
              <span className="text-2xl sm:text-3xl font-black tabular-nums">{fmt(props.price)}</span>
            </div>
          </div>
        );
      case 'aksiya-center':
        return (
          <div className="text-center" data-testid="tpl-price">
            <p className="text-sm font-extrabold tracking-wider" style={{ color: p.accent === '#2563eb' ? '#16a34a' : p.accent }}>
              ❗ AKSIYA NARXIDA ❗
            </p>
            {hasOldPrice && (
              <p className="text-sm font-semibold line-through tabular-nums" style={{ color: p.oldPrice }}>
                {fmt(props.oldPrice)}
              </p>
            )}
            <p className="text-3xl sm:text-4xl font-black tabular-nums uppercase" style={{ color: p.price }}>
              <span aria-hidden="true">💸 </span>
              {fmt(props.price)}
            </p>
          </div>
        );
      case 'old-and-sale':
        return (
          <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1" data-testid="tpl-price">
            {hasOldPrice ? (
              <span className="text-sm font-semibold line-through tabular-nums" style={{ color: p.oldPrice }}>
                ESKI narxi: {Math.round(props.oldPrice).toLocaleString(props.locale)}
              </span>
            ) : (
              <span />
            )}
            <span className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-sm font-semibold" style={{ color: p.muted }}>
              <span>
                Aksiyada:{' '}
                <span className="text-2xl sm:text-3xl font-black tabular-nums" style={{ color: p.price }}>
                  {fmt(props.price)}
                </span>
              </span>
              {discountSticker}
            </span>
          </div>
        );
      case 'sticker-pill':
        return (
          <div className="flex flex-col items-center gap-1.5 text-center" data-testid="tpl-price" data-price-sticker="pill">
            <div
              className="max-w-full inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 px-5 py-2.5 rounded-2xl shadow-lg"
              style={{ background: p.button, color: p.buttonText }}
            >
              <span className="text-xs sm:text-sm font-bold">Hozir buyurtma qiling!</span>
              <span className="text-xl sm:text-2xl font-black tabular-nums uppercase whitespace-nowrap">{fmt(props.price)}</span>
            </div>
            {hasOldPrice && (
              <span className="flex items-center gap-2">
                <span className="text-sm line-through tabular-nums" style={{ color: p.oldPrice }}>
                  {fmt(props.oldPrice)}
                </span>
                {discountSticker}
              </span>
            )}
          </div>
        );
      case 'sticker-bar':
        return (
          <div className="flex flex-col items-center gap-1.5 text-center" data-testid="tpl-price" data-price-sticker="bar">
            {hasOldPrice && (
              <span className="flex items-center gap-2">
                <span className="text-sm line-through tabular-nums" style={{ color: p.oldPrice }}>
                  {fmt(props.oldPrice)}
                </span>
                {discountSticker}
              </span>
            )}
            <span
              className="max-w-full px-5 py-2.5 rounded-xl text-lg sm:text-xl font-black uppercase tabular-nums tracking-wide shadow-md break-words"
              style={{ background: p.button, color: p.buttonText }}
            >
              Narxi: {fmt(props.price)}
            </span>
          </div>
        );
      case 'sticker-circle':
        return (
          <div
            className="w-[92px] h-[92px] sm:w-[100px] sm:h-[100px] shrink-0 rounded-full flex flex-col items-center justify-center text-center shadow-xl px-1.5"
            style={{ background: p.button, color: p.buttonText, border: '3px solid #ffffff' }}
            data-testid="tpl-price"
            data-price-sticker="circle"
          >
            {hasOldPrice && (
              <span className="text-[10px] line-through tabular-nums opacity-80 leading-none">{Math.round(props.oldPrice).toLocaleString(props.locale)}</span>
            )}
            <span className={`${priceDigits.length > 9 ? 'text-xs' : priceDigits.length > 7 ? 'text-sm' : 'text-lg'} font-black tabular-nums leading-tight`}>
              {priceDigits}
            </span>
            <span className="text-[10px] font-bold leading-none">{props.currency}</span>
          </div>
        );
      case 'flash':
        return (
          <div data-testid="tpl-price" data-price-sticker="flash">
            {hasOldPrice && (
              <p className="text-base sm:text-lg font-bold line-through decoration-2 tabular-nums" style={{ color: p.oldPrice }}>
                {fmt(props.oldPrice)}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="text-3xl sm:text-4xl font-black tabular-nums" style={{ color: p.price }}>
                {fmt(props.price)}
              </span>
              {discountSticker}
            </div>
          </div>
        );
      case 'card':
        return (
          <div className="rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2" style={alt} data-testid="tpl-price">
            <span className="text-2xl sm:text-3xl font-black tabular-nums" style={{ color: p.price }}>
              {fmt(props.price)}
            </span>
            {hasOldPrice && (
              <span className="flex items-center gap-2">
                <span className="text-sm line-through tabular-nums" style={{ color: p.oldPrice }}>
                  {fmt(props.oldPrice)}
                </span>
                {discountSticker}
              </span>
            )}
          </div>
        );
      default:
        return (
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1" data-testid="tpl-price">
            <span className="text-2xl sm:text-3xl font-black tabular-nums" style={{ color: p.price }}>
              {fmt(props.price)}
            </span>
            {hasOldPrice && (
              <span className="text-sm line-through tabular-nums" style={{ color: p.oldPrice }}>
                {fmt(props.oldPrice)}
              </span>
            )}
          </div>
        );
    }
  })();

  // ───────── timer (shared countdown, template look) ─────────
  const timer = props.renderTimer({
    expired: message => (
      <div
        data-testid="tpl-timer-expired"
        className="rounded-2xl px-4 py-3 text-center text-sm font-semibold"
        style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.45)', color: tpl.dark ? '#fca5a5' : '#b91c1c' }}
      >
        {message}
      </div>
    ),
    running: (units, labelOf) => {
      const heading = tpl.timerHeading;
      if (tpl.timer === 'boxes') {
        return (
          <div data-testid="countdown-timer" data-template-timer="boxes" className="text-center">
            <p className="font-serif italic font-bold text-lg sm:text-xl mb-2" style={{ color: p.accent }}>
              <span aria-hidden="true">↙ </span>
              {heading}
            </p>
            <div className="flex items-start justify-center gap-1.5 sm:gap-2">
              {units.map((u, i) => (
                <React.Fragment key={u.key}>
                  {i > 0 && (
                    <span className="text-3xl font-black pt-2" style={{ color: p.accent }}>
                      :
                    </span>
                  )}
                  <div className="flex flex-col items-center min-w-0">
                    <span
                      className="min-w-[56px] sm:min-w-[72px] px-2 py-1.5 rounded-xl text-3xl sm:text-4xl font-black tabular-nums shadow-[0_0_18px_rgba(250,204,21,0.45)]"
                      style={{ background: p.timerBg, color: p.timerText }}
                    >
                      {padTimerValue(u.value)}
                    </span>
                    <span className="mt-1 text-xs sm:text-sm font-semibold" style={{ color: p.timerLabel }}>
                      {labelOf(u)}
                    </span>
                  </div>
                </React.Fragment>
              ))}
            </div>
          </div>
        );
      }
      if (tpl.timer === 'colon') {
        return (
          <div data-testid="countdown-timer" data-template-timer="colon" className="text-center">
            {tpl.timerHeadingStrong ? (
              <p className="text-base sm:text-lg font-black uppercase tracking-wider mb-2" style={{ color: p.accent }}>
                {heading}
              </p>
            ) : (
              <p className="text-sm mb-1" style={{ color: p.muted }}>
                <span aria-hidden="true">👇 </span>
                {heading}
              </p>
            )}
            <div className="flex items-start justify-center gap-1">
              {units.map((u, i) => (
                <React.Fragment key={u.key}>
                  {i > 0 && (
                    <span className="text-3xl font-black opacity-60" style={{ color: p.timerText }}>
                      :
                    </span>
                  )}
                  <div className="flex flex-col items-center min-w-[44px]">
                    <span className="text-3xl sm:text-4xl font-black tabular-nums leading-none" style={{ color: p.timerText }}>
                      {padTimerValue(u.value)}
                    </span>
                    <span className="mt-1 text-[10px] uppercase tracking-wider" style={{ color: p.timerLabel }}>
                      {labelOf(u)}
                    </span>
                  </div>
                </React.Fragment>
              ))}
            </div>
          </div>
        );
      }
      const solid = p.timerBg !== 'transparent';
      return (
        <div data-testid="countdown-timer" data-template-timer="tiles">
          <p className="text-center text-xs font-bold uppercase tracking-wider mb-2" style={{ color: p.muted }}>
            <span aria-hidden="true">⏳ </span>
            {heading}
          </p>
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${units.length}, minmax(0, 1fr))` }}>
            {units.map(u => (
              <div
                key={u.key}
                className="rounded-xl py-2 flex flex-col items-center min-w-0 shadow-md"
                style={solid ? { background: p.timerBg } : alt}
              >
                <span className="text-2xl sm:text-3xl font-black tabular-nums leading-none" style={{ color: p.timerText }}>
                  {padTimerValue(u.value)}
                </span>
                <span className="mt-1 text-[10px] font-bold uppercase tracking-wider truncate max-w-full px-1" style={{ color: p.timerLabel }}>
                  {labelOf(u)}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    },
  });

  // ───────── trust / info parts ─────────
  const chips = tpl.trustChips ? (
    <div className="flex flex-wrap gap-2">
      {['Tezkor yetkazish', 'Sifat kafolati', 'Qulay narx'].map((c, i) => {
        const Icon = [Truck, ShieldCheck, BadgeDollarSign][i];
        return (
          <span key={c} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold" style={alt}>
            <Icon className="w-3.5 h-3.5" style={{ color: p.accent }} />
            {c}
          </span>
        );
      })}
    </div>
  ) : null;

  const tiles =
    tpl.tiles.length > 0 ? (
      <div className="grid grid-cols-3 gap-2" data-testid="tpl-tiles">
        {tpl.tiles.map(tile => {
          const Icon = TILE_ICONS[tile.icon];
          return (
            <div key={tile.text} className="rounded-xl px-1.5 py-3 flex flex-col items-center text-center gap-1.5 min-w-0" style={alt}>
              <Icon className="w-5 h-5" style={{ color: p.accent }} />
              <span className="text-[11px] sm:text-xs font-semibold leading-snug whitespace-pre-line break-words" style={{ color: p.muted }}>
                {tile.text}
              </span>
            </div>
          );
        })}
      </div>
    ) : null;

  const payments = tpl.paymentMethods ? (
    <div className="rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-center gap-2" style={{ border: `1px dashed ${p.border}` }}>
      <span className="text-xs" style={{ color: p.muted }}>
        To‘lov usullari:
      </span>
      {PAYMENT_METHODS.map(m => (
        <span key={m.label} className="px-2 py-0.5 rounded-md text-xs font-extrabold" style={{ color: m.color, background: `${m.color}1f` }}>
          {m.label}
        </span>
      ))}
    </div>
  ) : null;

  const noPrepay = tpl.noPrepayBox ? (
    <div className="rounded-xl px-3 py-2.5 flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-center" style={{ background: p.okBg, border: `1px solid ${p.okBorder}`, color: p.okText }}>
      <ShieldCheck className="w-4 h-4 shrink-0" />
      <span className="break-words min-w-0">{NO_PREPAY}</span>
    </div>
  ) : null;

  const descriptionText = (
    <div data-testid="product-description" className="text-sm leading-relaxed whitespace-pre-line break-words" style={{ color: p.muted }}>
      {props.description}
    </div>
  );
  const description =
    tpl.descriptionStyle === 'plain' ? (
      descriptionText
    ) : tpl.descriptionStyle === 'boxed-center' ? (
      <div className="rounded-2xl p-4 space-y-3" style={{ border: `1px solid ${p.border}`, background: p.surface }}>
        <h2 className="mx-auto w-fit max-w-full px-4 py-1.5 rounded-xl text-center text-sm sm:text-base font-black uppercase tracking-wide break-words" style={{ background: p.surfaceAlt, color: p.accent }}>
          {tpl.descriptionHeading}
        </h2>
        {descriptionText}
      </div>
    ) : (
      <div className="rounded-2xl p-4" style={alt}>
        <h2 className="font-extrabold text-base mb-2 flex items-center gap-2">
          <span aria-hidden="true">📦</span> {tpl.descriptionHeading}
        </h2>
        {descriptionText}
      </div>
    );

  const infoCards =
    tpl.infoCards.length > 0 ? (
      <div className="grid grid-cols-2 gap-2.5" data-testid="tpl-info-cards">
        {tpl.infoCards.map(c => {
          const Icon = TILE_ICONS[c.icon];
          return (
            <div key={c.title} className="rounded-2xl px-2.5 py-3.5 sm:p-4 flex flex-col items-center text-center gap-1.5 min-w-0 shadow-sm" style={alt}>
              <span className="w-10 h-10 rounded-full flex items-center justify-center" style={{ background: tpl.dark ? 'rgba(255,255,255,0.08)' : p.surface }}>
                <Icon className="w-5 h-5" style={{ color: p.accent }} />
              </span>
              <p className="text-sm font-extrabold leading-tight break-words">{c.title}</p>
              <p className="text-[11px] sm:text-xs leading-snug break-words" style={{ color: p.muted }}>
                {c.text}
              </p>
            </div>
          );
        })}
      </div>
    ) : null;

  const checks =
    tpl.checks.length > 0 ? (
      <ul className="space-y-1.5" data-testid="tpl-checks">
        {tpl.checks.map(c => (
          <li key={c} className="flex items-center gap-2 text-sm font-semibold">
            <CheckCircle className="w-4 h-4 shrink-0 text-emerald-500" />
            <span className="min-w-0 break-words">{c}</span>
          </li>
        ))}
      </ul>
    ) : null;

  const trustLine = tpl.trustLine ? (
    <p className="flex items-center justify-center gap-1.5 text-xs text-center font-semibold" style={{ color: p.okText }} data-testid="tpl-trust-line">
      <Lock className="w-3.5 h-3.5 shrink-0" />
      <span className="min-w-0 break-words">{tpl.trustLine}</span>
    </p>
  ) : null;

  const faq = tpl.faq ? (
    <div>
      <h2 className="font-extrabold text-base mb-1">Ko‘p so‘raladigan savollar</h2>
      <div>
        {FAQ.map((item, idx) => {
          const open = openFaq === idx;
          return (
            <div key={item.q} style={{ borderBottom: `1px solid ${p.border}` }}>
              <button
                type="button"
                onClick={() => setOpenFaq(open ? null : idx)}
                aria-expanded={open}
                className="w-full flex items-center justify-between gap-3 py-3 text-left text-sm font-bold cursor-pointer"
              >
                <span className="min-w-0 break-words">{item.q}</span>
                <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} style={{ color: p.accent }} />
              </button>
              {open && (
                <p className="pb-3 text-xs sm:text-sm leading-relaxed" style={{ color: p.muted }}>
                  {item.a}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  ) : null;

  const urgency = tpl.urgencyPill ? (
    <div className="flex justify-center">
      <span className="tpl-pulse inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold" style={{ background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca' }}>
        <span className="w-2 h-2 rounded-full bg-red-600" /> Shoshiling, soni chegaralangan!
      </span>
    </div>
  ) : null;

  const footerIcons = tpl.footerIcons ? (
    <div className="grid grid-cols-3 gap-2 text-center" data-testid="tpl-footer-icons">
      {[
        { Icon: ShieldCheck, a: '100%', b: 'Sifat kafolati' },
        { Icon: Truck, a: 'Tezkor', b: 'yetkazib berish' },
        { Icon: Headphones, a: 'Operator', b: 'qo‘llab-quvvatlash' },
      ].map(({ Icon, a, b }) => (
        <div key={b} className="flex flex-col items-center gap-1 min-w-0">
          <Icon className="w-7 h-7" style={{ color: p.accent }} />
          <span className="text-xs font-extrabold leading-tight">{a}</span>
          <span className="text-[11px] leading-tight break-words" style={{ color: p.muted }}>
            {b}
          </span>
        </div>
      ))}
    </div>
  ) : null;

  // ───────── order form ─────────
  const labelCls = 'block text-xs font-bold mb-1.5';
  const fieldCls = 'w-full min-h-[48px] rounded-xl px-4 py-3 text-base outline-none focus:ring-2 transition';
  const submitBtn = (label: string, extraCls = '') => (
    <button
      type="submit"
      disabled={form.isSubmitting}
      data-testid="tpl-submit"
      className={`w-full min-h-[52px] rounded-2xl px-4 py-3 font-black text-base sm:text-lg flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition cursor-pointer disabled:opacity-60 ${
        tpl.uppercaseButton ? 'uppercase tracking-wide' : ''
      } ${extraCls}`}
      style={{ background: p.button, color: p.buttonText }}
    >
      {form.isSubmitting ? (
        <span className="animate-pulse">{form.labels.submitting}</span>
      ) : (
        <>
          <ShoppingCart className="w-5 h-5 shrink-0" />
          <span className="truncate">{label}</span>
        </>
      )}
    </button>
  );

  const honeypotInput = (
    <input
      type="text"
      name="website_url"
      value={form.honeypot}
      onChange={e => form.onHoneypotChange(e.target.value)}
      tabIndex={-1}
      autoComplete="off"
      className="hidden"
    />
  );

  const errorBox = form.errorMessage ? (
    <div role="alert" data-testid="order-error" className="p-3 rounded-xl text-xs sm:text-sm text-center font-medium" style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.5)', color: tpl.dark ? '#fecaca' : '#b91c1c' }}>
      {form.errorMessage}
    </div>
  ) : null;

  const nameField = form.showName ? (
    <div>
      <label htmlFor="tpl-name" className={labelCls}>
        {form.labels.name} <span className="text-red-500">*</span>
      </label>
      <div className="relative">
      {tpl.inputIcons && <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style={{ color: p.placeholder }} />}
      <input
        id="tpl-name"
        type="text"
        required
        value={form.customerName}
        onChange={e => form.onNameChange(e.target.value)}
        placeholder="Ismingizni kiriting"
        autoComplete="name"
        className={`${fieldCls} ${tpl.inputIcons ? 'pl-11' : ''}`}
        style={input}
      />
      </div>
    </div>
  ) : null;

  const extras = (
    <>
      {form.showRegion && (
        <div>
          <label htmlFor="order-region" className={labelCls}>
            {form.labels.region}
          </label>
          <select id="order-region" value={form.region} onChange={e => form.onRegionChange(e.target.value)} className={`${fieldCls} cursor-pointer`} style={input}>
            <option value="">{form.labels.regionPlaceholder}</option>
            {form.regions.map(r => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {form.showSizes && (
        <div className="rounded-xl p-3" style={{ ...alt, borderColor: form.sizeError ? '#ef4444' : p.border }}>
          <p className={labelCls}>
            {form.labels.size}
            {form.sizeRequired ? ' *' : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            {form.sizes.map(size => {
              const sel = form.selectedSize === size;
              return (
                <button
                  key={size}
                  type="button"
                  onClick={() => form.onSizeChange(size)}
                  className="min-w-[44px] min-h-[40px] px-3 rounded-lg text-sm font-bold cursor-pointer"
                  style={sel ? { background: p.button, color: p.buttonText, border: '1px solid transparent' } : input}
                >
                  {size}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {form.showQuantity && (
        <div>
          <p data-testid="quantity-prompt" className={labelCls}>
            {form.labels.quantityPrompt}
          </p>
          <div className="rounded-xl p-3 space-y-2" style={alt}>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold uppercase">{form.labels.quantity}</span>
              <div className="flex items-center gap-2">
                <button type="button" aria-label="-" onClick={() => form.onQuantityChange(Math.max(1, form.quantity - 1))} className="w-10 h-10 rounded-lg flex items-center justify-center cursor-pointer" style={input}>
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center font-black tabular-nums">{form.quantity}</span>
                <button type="button" aria-label="+" onClick={() => form.onQuantityChange(Math.min(form.maxQuantity, form.quantity + 1))} className="w-10 h-10 rounded-lg flex items-center justify-center cursor-pointer" style={input}>
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 text-sm" style={{ borderTop: `1px solid ${p.border}` }}>
              <span style={{ color: p.muted }}>{form.labels.total}</span>
              <span className="font-black tabular-nums" style={{ color: p.price }}>
                {fmt(form.total)}
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );

  const notes = (
    <>
      {form.otpNotice && (
        <p data-testid="otp-age-notice" className="text-[11px] text-center font-semibold" style={{ color: p.accent }}>
          {form.otpNotice}
        </p>
      )}
      <p className="text-xs text-center leading-snug" style={{ color: p.muted }}>
        <span aria-hidden="true">📦 </span>
        {form.deliveryNote} · {form.subText}
      </p>
    </>
  );

  const phoneHint = form.phoneHint ? (
    <p data-testid="phone-operator-hint" className="mt-1.5 text-[11px] font-semibold text-red-500">
      {form.phoneHint}
    </p>
  ) : null;

  let formBody: React.ReactNode;
  if (tpl.form === 'dial') {
    const { typed, rest } = dialDisplay(form.phoneDigits);
    const press = (d: string) => form.onPhoneDigits((form.phoneDigits + d).slice(0, 9));
    const back = () => form.onPhoneDigits(form.phoneDigits.slice(0, -1));
    const keys: Array<[string, string]> = [
      ['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
    ];
    formBody = (
      <form onSubmit={form.onSubmit} className="space-y-4" data-testid="tpl-dial">
        {honeypotInput}
        <div className="flex justify-center">
          <span className="px-4 py-1.5 rounded-full text-sm font-black tabular-nums" style={{ background: p.surfaceAlt }}>
            {fmt(props.price)}
          </span>
        </div>
        {nameField}
        <div className="text-center py-2">
          {/* Real input (desktop keyboard / paste); on phones the keypad below types the number */}
          <label htmlFor="order-phone" className="sr-only">
            {form.labels.phone}
          </label>
          <input
            id="order-phone"
            type="tel"
            inputMode="none"
            autoComplete="tel"
            value={form.phoneNumber}
            onChange={form.onPhoneChange}
            className="sr-only"
          />
          <p aria-hidden="true" className="text-3xl sm:text-4xl font-light tabular-nums tracking-wide break-all">
            +998 <span style={{ color: p.text }}>{typed}</span>
            <span className="inline-block w-[2px] h-8 align-middle mx-0.5" style={{ background: p.accent }} />
            <span style={{ color: '#71717a' }} className="text-xl">
              {rest}
            </span>
          </p>
          <p className="mt-3 text-sm" style={{ color: p.muted }}>
            {form.phoneReady ? form.labels.phoneReady : 'Raqamingizni kiriting'}
          </p>
          {phoneHint}
        </div>
        <div className="grid grid-cols-3 gap-3 sm:gap-4 max-w-[300px] mx-auto">
          {keys.map(([d, letters]) => (
            <button
              key={d}
              type="button"
              onClick={() => press(d)}
              data-testid={`dial-${d}`}
              className="aspect-square rounded-full flex flex-col items-center justify-center active:scale-95 transition cursor-pointer select-none"
              style={{ background: p.surfaceAlt }}
            >
              <span className="text-3xl font-normal leading-none">{d}</span>
              {letters && <span className="text-[9px] font-bold tracking-widest mt-0.5" style={{ color: p.muted }}>{letters}</span>}
            </button>
          ))}
          <span />
          <button type="button" onClick={() => press('0')} data-testid="dial-0" className="aspect-square rounded-full flex flex-col items-center justify-center active:scale-95 transition cursor-pointer select-none" style={{ background: p.surfaceAlt }}>
            <span className="text-3xl leading-none">0</span>
            <span className="text-[10px]" style={{ color: p.muted }}>+</span>
          </button>
          <button type="button" onClick={back} aria-label="O‘chirish" data-testid="dial-back" className="aspect-square rounded-full flex items-center justify-center active:scale-95 transition cursor-pointer" style={{ background: '#111113' }}>
            <Delete className="w-7 h-7" style={{ color: p.muted }} />
          </button>
        </div>
        {extras}
        {errorBox}
        {submitBtn(form.customButtonText ?? 'Buyurtma berish', form.phoneReady ? '' : 'opacity-70')}
        {notes}
      </form>
    );
  } else {
    formBody = (
      <form onSubmit={form.onSubmit} className="space-y-3.5">
        {honeypotInput}
        {(tpl.formTitle || tpl.formSubtitle) && (
          <div className="text-center">
            {tpl.formTitle && <h2 className="text-lg sm:text-xl font-black">{tpl.formTitle}</h2>}
            {tpl.formSubtitle && (
              <p className="text-xs sm:text-sm mt-1" style={{ color: p.muted }}>
                {tpl.formSubtitle}
              </p>
            )}
          </div>
        )}
        {tpl.form === 'prefix' && (
          <p className="text-center text-sm font-bold" style={{ color: p.muted }}>
            Ma’lumotlaringizni yozib qoldiring <span aria-hidden="true">⬇️</span>
          </p>
        )}
        {nameField}
        {form.showPhone && (
          <div>
            <label htmlFor="order-phone" className={labelCls}>
              {form.labels.phone} <span className="text-red-500">*</span>
              {form.phoneReady && <CheckCircle className="inline w-3.5 h-3.5 ml-1.5 text-emerald-500 align-[-2px]" />}
            </label>
            {tpl.form === 'prefix' ? (
              <div className="flex items-stretch rounded-xl overflow-hidden" style={input}>
                <span className="flex items-center pl-4 pr-2 font-bold">+998</span>
                <input
                  id="order-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  value={form.phoneNumber.replace(/^\+998\s?/, '')}
                  onChange={e => {
                    const raw = e.target.value.replace(/\D/g, '');
                    form.onPhoneDigits(raw.length > 9 && raw.startsWith('998') ? raw.slice(3, 12) : raw.slice(0, 9));
                  }}
                  placeholder="90 000 00 00"
                  className="flex-1 min-w-0 min-h-[48px] bg-transparent pr-4 py-3 text-base outline-none"
                  style={{ color: p.inputText }}
                />
              </div>
            ) : (
              <div className="relative">
              {tpl.inputIcons && <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style={{ color: p.placeholder }} />}
              <input
                id="order-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                maxLength={17}
                value={form.phoneNumber}
                onChange={form.onPhoneChange}
                onFocus={form.onPhoneFocus}
                onKeyDown={form.onPhoneKeyDown}
                placeholder="+998 90 123 45 67"
                className={`${fieldCls} tracking-wide ${tpl.inputIcons ? 'pl-11' : ''}`}
                style={{ ...input, borderColor: form.phoneReady ? '#10b981' : p.inputBorder }}
              />
              </div>
            )}
            {phoneHint}
          </div>
        )}
        {extras}
        {errorBox}
        {submitBtn(form.customButtonText ?? 'Buyurtma berish')}
        {notes}
        {tpl.id !== 'blue-pro' && noPrepay}
      </form>
    );
  }

  // ───────── sticky CTA ─────────
  const stickyCta = tpl.stickyCta ? (
    <div
      data-testid="tpl-sticky-cta"
      data-hidden={ctaHidden ? 'true' : 'false'}
      className={`tpl-cta-bar sticky top-0 z-30 py-2.5 -mx-3 sm:-mx-4 px-3 sm:px-4 ${ctaHidden ? 'tpl-cta-hidden' : ''}`}
      style={{ background: tpl.stickyCtaPlacement === 'top' ? p.page : 'transparent' }}
      aria-hidden={ctaHidden}
    >
      <button
        type="button"
        onClick={props.onScrollToForm}
        tabIndex={ctaHidden ? -1 : 0}
        className={`tpl-cta-glow w-full min-h-[48px] rounded-xl px-4 font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-xl cursor-pointer ${
          tpl.uppercaseButton ? 'uppercase tracking-wide' : ''
        }`}
        style={{ background: p.button, color: p.buttonText }}
      >
        <ShoppingCart className="w-4 h-4 shrink-0" />
        <span className="truncate">{buttonText}</span>
        <ChevronDown className="w-4 h-4 shrink-0" />
      </button>
    </div>
  ) : null;

  // In-page button that scrolls to the form; the round price sticker sits next to it, not on the photo
  const inlineCta = (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={props.onScrollToForm}
        data-testid="tpl-inline-cta"
        className="flex-1 min-w-0 min-h-[52px] rounded-full px-4 py-2 font-black text-sm sm:text-base flex items-center justify-center gap-1.5 shadow-lg active:scale-[0.98] transition cursor-pointer"
        style={{ background: p.button, color: p.buttonText }}
      >
        <span className="min-w-0 text-center leading-tight break-words">{form.customButtonText ?? tpl.inlineCtaText}</span>
        <ArrowRight className="w-4 h-4 shrink-0" />
      </button>
      {tpl.price === 'sticker-circle' && price}
    </div>
  );

  // ───────── flat (card-less) page ─────────
  if (tpl.sections) {
    const formSection = (
      <div ref={props.formRef} className="scroll-mt-24 rounded-3xl p-4 sm:p-5 shadow-lg" style={card} data-testid="tpl-form-card">
        {formBody}
      </div>
    );
    const sectionEl = (key: string): React.ReactNode => {
      switch (key) {
        case 'stickyCta':
          return stickyCta;
        case 'timer':
          return timer;
        case 'gallery':
          return gallery;
        case 'title':
          return titleEl;
        case 'description':
          return description;
        case 'price':
          return tpl.price === 'sticker-circle' && tpl.sections?.includes('cta') ? null : price;
        case 'cta':
          return inlineCta;
        case 'chips':
          return chips;
        case 'checks':
          return checks;
        case 'infoCards':
          return infoCards;
        case 'tiles':
          return tiles;
        case 'form':
          return formSection;
        case 'trustLine':
          return trustLine;
        case 'noPrepay':
          return noPrepay;
        case 'footerIcons':
          return footerIcons;
        case 'urgency':
          return urgency;
        default:
          return null;
      }
    };
    return (
      <div
        data-testid="template-landing"
        data-template={tpl.id}
        className={`tpl-root ${props.previewMode ? 'min-h-full' : 'min-h-screen min-h-dvh'} w-full overflow-x-clip flex flex-col`}
        style={rootStyle}
      >
        {topBar}
        <main
          className={`w-full max-w-[560px] mx-auto px-3 sm:px-4 pb-10 flex-1 min-w-0 space-y-5 ${
            tpl.galleryBleed && tpl.sections[0] === 'gallery' ? 'pt-0 sm:pt-5' : tpl.sections[0] === 'stickyCta' ? 'pt-0' : 'pt-5'
          }`}
        >
          {tpl.sections.map((entry, idx) => {
            if (Array.isArray(entry)) {
              const parts = entry.map(k => ({ k, el: sectionEl(k) })).filter(x => x.el);
              if (parts.length === 0) return null;
              return (
                <div key={idx} className="rounded-3xl p-3 sm:p-4 space-y-4 shadow-xl" style={card}>
                  {parts.map(x => (
                    <React.Fragment key={x.k}>{x.el}</React.Fragment>
                  ))}
                </div>
              );
            }
            const el = sectionEl(entry as string);
            return el ? <React.Fragment key={idx}>{el}</React.Fragment> : null;
          })}
          <footer className="text-center text-xs" style={{ color: p.footerText }}>
            <p onClick={props.onSecretClick} className="select-none py-2 px-3 inline-block cursor-default">
              {props.footerText}
            </p>
          </footer>
        </main>
      </div>
    );
  }

  // ───────── page ─────────
  return (
    <div
      data-testid="template-landing"
      data-template={tpl.id}
      className={`tpl-root ${props.previewMode ? 'min-h-full' : 'min-h-screen min-h-dvh'} w-full overflow-x-clip flex flex-col`}
      style={rootStyle}
    >
      {topBar}
      <main className="w-full max-w-[560px] mx-auto px-3 sm:px-4 pb-10 flex-1 min-w-0">
        {tpl.stickyCtaPlacement === 'top' && stickyCta}
        {storeHeader}
        {tpl.storeHeader ? (
          <div className="pt-4 space-y-4">
            {titleEl}
            <div className="rounded-2xl p-1" style={{ border: '3px solid #ffffff' }}>
              {gallery}
            </div>
            {price}
            {timer}
            <div ref={props.formRef} className="scroll-mt-20 rounded-2xl p-4 sm:p-5" style={{ ...card, border: '2px solid rgba(255,255,255,0.75)' }}>
              {formBody}
            </div>
            {footerIcons}
            {description}
          </div>
        ) : (
          <div className={`mt-3 sm:mt-5 rounded-3xl overflow-hidden shadow-2xl`} style={card}>
            {tpl.cardHeaderText && (
              <div className="px-3 py-2 text-center text-[11px] sm:text-xs font-extrabold tracking-wide" style={{ background: p.topBar, color: p.topBarText }}>
                {tpl.cardHeaderText}
              </div>
            )}
            <div className="p-3 sm:p-4 space-y-4">
              {tpl.titleAboveMedia && titleEl}
              {gallery}
              {!tpl.titleAboveMedia && titleEl}
              {tpl.stickyCtaPlacement === 'after-title' && stickyCta}
              {chips}
              {tpl.price !== 'aksiya-center' && tpl.form !== 'dial' && price}
              {urgency}
              {tpl.price === 'aksiya-center' && price}
              {timer}
              {tiles}
              {payments}
              {tpl.id === 'blue-pro' && noPrepay}
              {tpl.form !== 'prefix' && description}
              {faq}
              <div ref={props.formRef} className="scroll-mt-24 pt-2" style={{ borderTop: `1px solid ${p.border}` }}>
                <div className="pt-3">{formBody}</div>
              </div>
              {tpl.form === 'prefix' && description}
              {footerIcons}
            </div>
          </div>
        )}
        <footer className="mt-6 text-center text-xs" style={{ color: p.footerText }}>
          <p onClick={props.onSecretClick} className="select-none py-2 px-3 inline-block cursor-default">
            {props.footerText}
          </p>
        </footer>
      </main>
    </div>
  );
};

export default TemplateLanding;
