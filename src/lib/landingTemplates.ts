/**
 * Ad landing ("/promo/:slug", owner and partner streams) page templates.
 *
 * Stored per CPA product in products.landing_template. "organik" is the site's original landing
 * (ProductLandingPage blocks); it is always first in the list, can never be removed and is the
 * fallback for any unknown / empty value, so choosing another template never loses it.
 *
 * Adding a template: append one entry to LANDING_TEMPLATES (id, name, palette and layout flags).
 * The renderer (src/components/public/templates/TemplateLanding.tsx) reads only this config.
 */

export const ORGANIC_TEMPLATE_ID = 'organik';

export type GalleryLayout = 'thumbs-below' | 'thumbs-left' | 'arrows';
export type PriceLayout = 'card' | 'dashed-box' | 'aksiya-center' | 'old-and-sale' | 'inline';
export type TimerLayout = 'boxes' | 'tiles' | 'colon';
export type FormLayout = 'standard' | 'prefix' | 'dial';
export type TopBar = 'none' | 'static' | 'marquee';
export type TileIcon = 'truck' | 'shield' | 'check' | 'phone' | 'price';
export interface TemplateTile {
  icon: TileIcon;
  text: string;
}

export interface TemplatePalette {
  /** Page background */
  page: string;
  /** Main card / surface */
  surface: string;
  /** Inner blocks (description, tiles) */
  surfaceAlt: string;
  border: string;
  text: string;
  muted: string;
  /** Headings / icons accent */
  accent: string;
  price: string;
  oldPrice: string;
  timerBg: string;
  timerText: string;
  timerLabel: string;
  inputBg: string;
  inputBorder: string;
  inputText: string;
  placeholder: string;
  button: string;
  buttonText: string;
  topBar: string;
  topBarText: string;
  /** Green "no prepayment" box */
  okBg: string;
  okBorder: string;
  okText: string;
  /** Footer text on the page background (outside the card) */
  footerText: string;
}

export interface LandingTemplateConfig {
  id: string;
  /** Shown in the admin list ("1) Blue Pro") */
  name: string;
  /** One-line admin hint */
  description: string;
  dark: boolean;
  palette: TemplatePalette;
  topBar: TopBar;
  topBarText: string;
  /** Gradient strip at the top of the product card ("SIFATLI MAHSULOT — TEZKOR YETKAZISH") */
  cardHeaderText: string;
  /** Store header with name + tagline (Sobrevenniy dizayn) */
  storeHeader: boolean;
  titleAboveMedia: boolean;
  gallery: GalleryLayout;
  price: PriceLayout;
  timer: TimerLayout;
  timerHeading: string;
  form: FormLayout;
  formTitle: string;
  formSubtitle: string;
  /** Floating "order" button that scrolls to the form */
  stickyCta: boolean;
  stickyCtaText: string;
  /** 'top' = pinned bar at the very top of the page; 'after-title' = under the product title, sticks while scrolling */
  stickyCtaPlacement: 'top' | 'after-title';
  /** Default of the per-product "hide the floating button near the form" setting */
  autoHideCtaNearForm: boolean;
  /** Three small cards under the title (delivery / guarantee / price) */
  tiles: TemplateTile[];
  urgencyPill: boolean;
  trustChips: boolean;
  paymentMethods: boolean;
  faq: boolean;
  noPrepayBox: boolean;
  footerIcons: boolean;
  uppercaseButton: boolean;
}

const DARK_NAVY: TemplatePalette = {
  page: '#0b1424',
  surface: '#111c30',
  surfaceAlt: '#16233b',
  border: 'rgba(148,163,184,0.18)',
  text: '#f1f5f9',
  muted: '#9fb0c8',
  accent: '#f59e0b',
  price: '#f59e0b',
  oldPrice: '#94a3b8',
  timerBg: 'transparent',
  timerText: '#f59e0b',
  timerLabel: '#9fb0c8',
  inputBg: '#0b1424',
  inputBorder: 'rgba(148,163,184,0.28)',
  inputText: '#f8fafc',
  placeholder: '#8495ad',
  button: 'linear-gradient(90deg,#ea580c,#f59e0b)',
  buttonText: '#ffffff',
  topBar: 'linear-gradient(90deg,#ea580c,#f59e0b)',
  topBarText: '#ffffff',
  okBg: 'rgba(16,185,129,0.10)',
  okBorder: 'rgba(16,185,129,0.45)',
  okText: '#34d399',
  footerText: '#9fb0c8',
};

const LIGHT: TemplatePalette = {
  page: '#f1f5f9',
  surface: '#ffffff',
  surfaceAlt: '#f8fafc',
  border: '#e2e8f0',
  text: '#0f172a',
  muted: '#64748b',
  accent: '#2563eb',
  price: '#16a34a',
  oldPrice: '#94a3b8',
  timerBg: 'transparent',
  timerText: '#2563eb',
  timerLabel: '#64748b',
  inputBg: '#ffffff',
  inputBorder: '#cbd5e1',
  inputText: '#0f172a',
  placeholder: '#94a3b8',
  button: 'linear-gradient(90deg,#2563eb,#0ea5e9)',
  buttonText: '#ffffff',
  topBar: '#1e3a5f',
  topBarText: '#ffffff',
  okBg: '#ecfdf5',
  okBorder: '#6ee7b7',
  okText: '#047857',
  footerText: '#64748b',
};

const BASE_FLAGS = {
  topBar: 'none' as TopBar,
  topBarText: '',
  cardHeaderText: '',
  storeHeader: false,
  titleAboveMedia: false,
  gallery: 'thumbs-below' as GalleryLayout,
  price: 'inline' as PriceLayout,
  timer: 'tiles' as TimerLayout,
  timerHeading: 'Bugungi aksiya tugashiga qoldi',
  form: 'standard' as FormLayout,
  formTitle: 'Buyurtma berish',
  formSubtitle: '',
  stickyCta: false,
  stickyCtaText: 'Buyurtma berish',
  stickyCtaPlacement: 'after-title' as 'top' | 'after-title',
  autoHideCtaNearForm: false,
  tiles: [] as TemplateTile[],
  urgencyPill: false,
  trustChips: false,
  paymentMethods: false,
  faq: false,
  noPrepayBox: false,
  footerIcons: false,
  uppercaseButton: false,
};

/** Organic entry: rendered by the original landing blocks, the palette is unused. */
const ORGANIC_TEMPLATE: LandingTemplateConfig = {
  ...BASE_FLAGS,
  id: ORGANIC_TEMPLATE_ID,
  name: 'Organik shablon',
  description: 'Saytning asl landingi: brend sarlavhasi, galereya, narx + taymer, tavsif, «Buyurtma Berish Shakli».',
  dark: false,
  palette: LIGHT,
};

export const LANDING_TEMPLATES: readonly LandingTemplateConfig[] = [
  ORGANIC_TEMPLATE,
  {
    ...BASE_FLAGS,
    id: 'blue-pro',
    name: '1) Blue Pro',
    description: 'To‘q ko‘k, suzuvchi «Buyurtma berish» tugmasi, ishonch bloklari, to‘lov usullari va savol-javoblar.',
    dark: true,
    palette: {
      ...DARK_NAVY,
      page: '#0a1222',
      surface: '#0f1a2e',
      surfaceAlt: '#132038',
      accent: '#60a5fa',
      price: '#60a5fa',
      timerText: '#93c5fd',
      button: 'linear-gradient(90deg,#3b82f6,#60a5fa)',
      topBar: 'linear-gradient(90deg,#1d4ed8,#1e3a8a)',
    },
    topBar: 'static',
    topBarText: 'Oldindan to‘lovsiz · O‘zbekiston bo‘ylab',
    price: 'card',
    timer: 'tiles',
    formSubtitle: 'Maydonlarni to‘ldiring — qolganini operator aniqlaydi',
    stickyCta: true,
    autoHideCtaNearForm: true,
    trustChips: true,
    tiles: [
      { icon: 'truck', text: 'Toshkent 1–2 kun\nViloyat 2–4 kun' },
      { icon: 'check', text: 'Ko‘rib olasiz\nkeyin to‘laysiz' },
      { icon: 'phone', text: 'Operator\nqo‘ng‘iroq qiladi' },
    ],
    paymentMethods: true,
    faq: true,
    noPrepayBox: true,
  },
  {
    ...BASE_FLAGS,
    id: 'sobrevenniy',
    name: '2) Sobrevenniy dizayn',
    description: 'Qora fon, do‘kon sarlavhasi, «Aksiya» belgisi, sariq taymer qutilari va sariq tugma.',
    dark: true,
    palette: {
      ...DARK_NAVY,
      page: '#0d0d0f',
      surface: '#141416',
      surfaceAlt: '#1b1b1f',
      border: 'rgba(255,255,255,0.22)',
      accent: '#facc15',
      price: '#ffffff',
      oldPrice: '#ef4444',
      timerBg: 'linear-gradient(180deg,#fde047,#f59e0b)',
      timerText: '#111111',
      timerLabel: '#f4f4f5',
      inputBg: '#ffffff',
      inputBorder: '#ffffff',
      inputText: '#111111',
      placeholder: '#71717a',
      button: 'linear-gradient(180deg,#fbbf24,#f59e0b)',
      buttonText: '#111111',
    },
    storeHeader: true,
    titleAboveMedia: true,
    gallery: 'thumbs-below',
    price: 'dashed-box',
    timer: 'boxes',
    timerHeading: 'Chegirma tugash vaqti!',
    formTitle: '',
    footerIcons: true,
    uppercaseButton: true,
  },
  {
    ...BASE_FLAGS,
    id: 'emerald-aksiya',
    name: '3) Emerald Aksiya',
    description: 'Yorug‘ fon, yashil yuguruvchi lenta, chapda kichik rasmlar, «Shoshiling» belgisi va yashil taymer.',
    dark: false,
    palette: {
      ...LIGHT,
      page: '#eef3f0',
      accent: '#047857',
      price: '#dc2626',
      timerBg: 'linear-gradient(180deg,#047857,#065f46)',
      timerText: '#ffffff',
      timerLabel: '#d1fae5',
      button: 'linear-gradient(90deg,#047857,#059669)',
      topBar: 'linear-gradient(90deg,#064e3b,#047857)',
    },
    topBar: 'marquee',
    topBarText: 'CHEGIRMA ● OLGANDA TO‘LOV ● KURYERDA TEKSHIRIB OLASIZ',
    gallery: 'thumbs-left',
    price: 'old-and-sale',
    timer: 'tiles',
    formSubtitle: 'Ma’lumotlaringizni qoldiring — tez orada bog‘lanamiz',
    urgencyPill: true,
    footerIcons: true,
  },
  {
    ...BASE_FLAGS,
    id: 'iphone-dial',
    name: '4) iPhone Dial',
    description: 'Qora ekran, telefon terish klaviaturasi: raqam tugmalar bilan teriladi.',
    dark: true,
    palette: {
      ...DARK_NAVY,
      page: '#000000',
      surface: '#000000',
      surfaceAlt: '#1c1c1e',
      border: 'rgba(255,255,255,0.12)',
      text: '#ffffff',
      muted: '#a1a1aa',
      accent: '#22c55e',
      price: '#ffffff',
      inputBg: '#1c1c1e',
      inputBorder: 'rgba(255,255,255,0.12)',
      button: '#2c2c2e',
      buttonText: '#ffffff',
    },
    form: 'dial',
    formTitle: '',
    price: 'inline',
  },
  {
    ...BASE_FLAGS,
    id: 'tez-buyurtma-dark',
    name: '5) TezBuyurtmaDark',
    description: 'To‘q ko‘k, strelkali karusel, «AKSIYA NARXIDA» katta narx, oddiy taymer, +998 alohida.',
    dark: true,
    palette: { ...DARK_NAVY, page: '#0b1730', surface: '#10203e', surfaceAlt: '#0b1730' },
    cardHeaderText: '⭐ SIFATLI MAHSULOT — TEZKOR YETKAZISH ⭐',
    gallery: 'arrows',
    price: 'aksiya-center',
    timer: 'colon',
    form: 'prefix',
    formTitle: '',
    uppercaseButton: true,
    noPrepayBox: true,
  },
  {
    ...BASE_FLAGS,
    id: 'tez-buyurtma',
    name: '6) TezBuyurtma',
    description: 'TezBuyurtma’ning yorug‘ varianti: ko‘k fon, yashil narx, ko‘k tugma.',
    dark: false,
    palette: {
      ...LIGHT,
      page: '#5b8bd6',
      footerText: 'rgba(255,255,255,0.85)',
      timerText: '#3b6fc4',
      topBar: 'linear-gradient(90deg,#7d9cc7,#6a8fc4)',
      button: '#2563eb',
    },
    cardHeaderText: '⚡ ARZON VA SIFATLI NARXDA BUYURTMA QILING',
    gallery: 'arrows',
    price: 'aksiya-center',
    timer: 'colon',
    form: 'prefix',
    formTitle: '',
    noPrepayBox: true,
  },
  {
    ...BASE_FLAGS,
    id: 'pulse-dark',
    name: '7) Pulse Dark',
    description: 'To‘q fon, tepada suzuvchi «Hoziroq Buyurtma Bering» tugmasi, to‘q sariq narx va ishonch belgilari.',
    dark: true,
    palette: {
      ...DARK_NAVY,
      page: '#0f172a',
      surface: '#1e293b',
      surfaceAlt: '#1e293b',
      accent: '#f97316',
      price: '#f97316',
      timerText: '#fb923c',
      inputBg: '#1e293b',
      button: 'linear-gradient(90deg,#f97316,#ea580c)',
      topBar: 'linear-gradient(90deg,#f97316,#ef4444)',
    },
    cardHeaderText: '⭐ SIFATLI MAHSULOT — TEZKOR YETKAZISH ⭐',
    stickyCta: true,
    stickyCtaText: 'Hoziroq Buyurtma Bering',
    stickyCtaPlacement: 'top',
    autoHideCtaNearForm: true,
    trustChips: true,
    noPrepayBox: true,
    footerIcons: true,
  },
  {
    ...BASE_FLAGS,
    id: 'trust-modern',
    name: '8) Trust Modern',
    description: 'Yorug‘ va ishonchli: yetkazish lentasi, suzuvchi ko‘k tugma, 3 ta ishonch kartasi va to‘lov usullari.',
    dark: false,
    palette: { ...LIGHT, price: '#2563eb', topBar: '#1e3a5f' },
    topBar: 'static',
    topBarText: 'Butun O‘zbekiston bo‘ylab yetkazib beramiz',
    stickyCta: true,
    autoHideCtaNearForm: true,
    tiles: [
      { icon: 'truck', text: '1-3 kun ichida' },
      { icon: 'shield', text: 'Kafolat bor' },
      { icon: 'price', text: 'Qulay narx' },
    ],
    paymentMethods: true,
    noPrepayBox: true,
  },
  {
    ...BASE_FLAGS,
    id: 'chaqqon-light',
    name: '9) Chaqqon Light',
    description: 'Oq karta, sariq yuguruvchi lenta va suzuvchi sariq «HOZIROQ BUYURTMA BERING» tugmasi.',
    dark: false,
    palette: {
      ...LIGHT,
      page: '#0f1b33',
      footerText: 'rgba(255,255,255,0.75)',
      accent: '#f59e0b',
      price: '#d97706',
      timerText: '#d97706',
      button: 'linear-gradient(90deg,#f59e0b,#facc15)',
      buttonText: '#111827',
      topBar: 'linear-gradient(90deg,#f59e0b,#facc15)',
      topBarText: '#111827',
    },
    topBar: 'marquee',
    topBarText: '⭐ ENG SO‘NGI TREND ⭐ TEZKOR YETKAZISH ⭐ SIFAT KAFOLATI',
    stickyCta: true,
    stickyCtaText: 'Hoziroq buyurtma bering',
    autoHideCtaNearForm: true,
    tiles: [
      { icon: 'truck', text: 'Tezkor yetkazish' },
      { icon: 'shield', text: 'Sifat kafolati' },
      { icon: 'price', text: 'Qulay narx' },
    ],
    noPrepayBox: true,
    uppercaseButton: true,
  },
  {
    ...BASE_FLAGS,
    id: 'chaqqon-dark',
    name: '10) Chaqqon Dark',
    description: 'Chaqqon’ning to‘q varianti: to‘q ko‘k karta, sariq tugma va lenta.',
    dark: true,
    palette: {
      ...DARK_NAVY,
      page: '#0f1b33',
      surface: '#1a2b4a',
      surfaceAlt: '#1f3358',
      accent: '#f59e0b',
      price: '#fbbf24',
      inputBg: '#16243f',
      button: 'linear-gradient(90deg,#f59e0b,#facc15)',
      buttonText: '#111827',
      topBar: 'linear-gradient(90deg,#f59e0b,#facc15)',
      topBarText: '#111827',
    },
    topBar: 'marquee',
    topBarText: '⭐ ENG SO‘NGI TREND ⭐ TEZKOR YETKAZISH ⭐ SIFAT KAFOLATI',
    stickyCta: true,
    stickyCtaText: 'Hoziroq buyurtma bering',
    autoHideCtaNearForm: true,
    tiles: [
      { icon: 'truck', text: 'Tezkor yetkazish' },
      { icon: 'shield', text: 'Sifat kafolati' },
      { icon: 'price', text: 'Qulay narx' },
    ],
    noPrepayBox: true,
    uppercaseButton: true,
  },
];

export const LANDING_TEMPLATE_IDS = LANDING_TEMPLATES.map(tpl => tpl.id);

/** Unknown / empty / removed ids fall back to the organic landing. */
export function normalizeLandingTemplate(raw: unknown): string {
  const id = String(raw ?? '').trim().toLowerCase();
  return LANDING_TEMPLATE_IDS.includes(id) ? id : ORGANIC_TEMPLATE_ID;
}

export function getLandingTemplate(raw: unknown): LandingTemplateConfig {
  const id = normalizeLandingTemplate(raw);
  return LANDING_TEMPLATES.find(tpl => tpl.id === id) ?? ORGANIC_TEMPLATE;
}

export function templateHasStickyCta(raw: unknown): boolean {
  return getLandingTemplate(raw).stickyCta;
}

/** Product setting: 'default' = the template's own autoHideCtaNearForm; 'on' / 'off' override it. */
export const CTA_AUTO_HIDE_MODES = ['default', 'on', 'off'] as const;
export type CtaAutoHideMode = (typeof CTA_AUTO_HIDE_MODES)[number];
export function normalizeCtaAutoHide(raw: unknown): CtaAutoHideMode {
  return (CTA_AUTO_HIDE_MODES as readonly string[]).includes(String(raw)) ? (raw as CtaAutoHideMode) : 'default';
}
export function resolveCtaAutoHide(templateId: unknown, mode: unknown): boolean {
  const tpl = getLandingTemplate(templateId);
  if (!tpl.stickyCta) return false;
  const m = normalizeCtaAutoHide(mode);
  return m === 'default' ? tpl.autoHideCtaNearForm : m === 'on';
}

/** Gallery: 'manual' (buyer switches) or 'auto' (photos advance on a timer; a video never autoplays). */
export const GALLERY_MODES = ['manual', 'auto'] as const;
export type GalleryMode = (typeof GALLERY_MODES)[number];
export function normalizeGalleryMode(raw: unknown): GalleryMode {
  return raw === 'auto' ? 'auto' : 'manual';
}
export const GALLERY_INTERVAL_MIN = 2;
export const GALLERY_INTERVAL_MAX = 15;
export const GALLERY_INTERVAL_DEFAULT = 4;
export function normalizeGalleryInterval(raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n <= 0) return GALLERY_INTERVAL_DEFAULT;
  return Math.max(GALLERY_INTERVAL_MIN, Math.min(GALLERY_INTERVAL_MAX, n));
}

/**
 * Next slide for the automatic gallery: advances only between photos. A video slide is skipped, and
 * while a video slide is shown (the buyer picked it) the gallery stays put, so a video never starts or
 * gets interrupted by the timer. Returns null when there is nothing to advance to.
 */
export function nextAutoGalleryIndex(slides: ReadonlyArray<{ type: 'image' | 'video' }>, current: number): number | null {
  const n = slides.length;
  if (n < 2) return null;
  if (slides[current]?.type === 'video') return null;
  for (let step = 1; step < n; step++) {
    const idx = (current + step) % n;
    if (slides[idx].type === 'image') return idx === current ? null : idx;
  }
  return null;
}
