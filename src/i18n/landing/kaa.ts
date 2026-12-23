/**
 * Qaraqalpaqsha (Karakalpak, Latin script) texts for the BUYER-FACING target landing only.
 *
 * Used exclusively on "Sayt egasi oqimlari" (site-owner stream) landings whose language is set
 * to "Qaraqalpaqsha". It is deliberately NOT registered in LanguageContext, so the catalog,
 * CPA products, the partner cabinet and the admin panel can never switch to it.
 * Keys that are not overridden here fall back to Uzbek.
 */
import type { TranslationDictionary } from '../types';
import { uz } from '../translations/uz.ts';
import { fillOperatorCodes } from '../../lib/phoneSecurity.ts';

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

const kaaOverrides: DeepPartial<TranslationDictionary> = {
  common: {
    currency: 'swm',
    close: 'Jabıw',
  },
  public: {
    loadingProduct: 'Júklenbekte...',
    notFoundTitle: 'Ónim tabılmadı',
    notFoundDesc: 'Bul bet házirshe joq yamasa járiyalanbaǵan.',
    promoPriceLabel: 'AKSIYA BAHASI',
    oldPriceLabel: 'ESKI BAHASI',
    productDetailsHeading: 'Ónim haqqında maǵlıwmat',
    quickOrderBadge: 'Tez buyırtpa',
    orderFormTitle: 'Buyırtpa beriw forması',
    orderFormSubtitle: 'Maǵlıwmatlarıńızdı qaldırıń, operatorlarımız tez arada siz benen baylanısadı',
    nameLabel: 'Atıńız',
    namePlaceholder: 'Mısalı: Aydos',
    phoneLabel: 'Telefon nomerińiz',
    phoneHint: 'Operatorımız buyırtpanı tastıyıqlaw ushın siz benen baylanısadı',
    consentLabel: 'Jeke maǵlıwmatlarımdı qayta islewge hám men menen baylanısıwǵa razıman.',
    deliveryNote: 'Qaraqalpaqstan boyınsha jetkerip beremiz.',
    defaultOrderButton: '🛒 BUYIRTPA BERIW',
    defaultSubButton: '💰 Tólemdi ónim qolıńızǵa jetkennen keyin ámelge asırasız',
    submitting: 'JIBERILMEKTE...',
    priceLabel: 'Bahası:',
    privacyPolicy: 'Qupıyalılıq siyasatı',
    termsOfUse: 'Paydalanıw shártleri',
    guarantee: 'Kepillik',
    footerDefaultNote: 'Online Market Shop © 2026. Barlıq huqıqlar qorǵalǵan.',
    trustCashOnDelivery: 'Ónim jetip barǵannan keyin tólew.',
    trustFastDelivery: 'Qaraqalpaqstan boyınsha tez jetkerip beriw.',
    trustOriginal: '100% sapa hám original ónim kepilligi.',
    errNameRequired: 'Iltimas, atıńızdı kiritiń.',
    errNameSuspicious: 'Iltimas, haqıyqıy atıńızdı kiritiń (tosınnan terilgen háripler qabıl etilmeydi).',
    errPhoneInvalid: 'Iltimas, telefon nomerińizdi durıs kiritiń (mısalı: +998 90 123 45 67).',
    errConsentRequired: 'Iltimas, jeke maǵlıwmatlardı qayta islewge razılıq beriń.',
    errOrderFailed: 'Buyırtpanı jiberiwde qátelik júz berdi.',
    sizeLabel: 'Ólshemdi tańlań',
    errSizeRequired: 'Iltimas, ónim ólshemin tańlań.',
    quantityLabel: 'Sanı',
    quantityPrompt: 'Neshewin almaqshısız, belgileń:',
    errPhoneOperator: 'Mobil operator kodı qáte. +998 den keyin tómendegi kodlardıń biri bolıwı kerek: {codes}.',
    errPhonePattern: 'Iltimas, haqıyqıy telefon nomerińizdi kiritiń (birdey yamasa izbe-iz sanlar qabıl etilmeydi).',
    errTooFast: 'Buyırtpa júdá tez jiberildi. Iltimas, maǵlıwmatlardı tekserip, qaytadan jiberiń.',
    errTooManyOrders: 'Bul nomer yamasa qurılmadan qısqa waqıtta júdá kóp buyırtpa jiberildi. Iltimas, 15 minuttan keyin qaytadan urınıp kóriń.',
    otpTitle: 'Telefon nomerin tastıyıqlań',
    otpSentTo: '{phone} nomerine {channel} arqalı 4 xanalı kod jiberildi.',
    otpChannelSms: 'SMS',
    otpChannelTelegram: 'Telegram',
    otpChannelHybrid: 'Telegram yamasa SMS',
    otpCodeLabel: 'Tastıyıqlaw kodı',
    otpConfirm: 'Tastıyıqlaw hám buyırtpa beriw',
    otpVerifying: 'Tekserilmekte...',
    otpSending: 'Kod jiberilmekte...',
    otpResend: 'Kodtı qaytadan jiberiw',
    otpResendIn: 'Qaytadan jiberiw: {N}s',
    otpCancel: 'Biykar etiw',
    otpTestModeNotice: 'Test rejimi: kodıńız {code}',
    otpErrInvalid: 'Kod qáte. Qaytadan kiritiń.',
    otpErrInvalidLeft: 'Kod qáte. Qalǵan urınıwlar: {N}.',
    otpErrExpired: 'Kodtıń múddeti pitti. Jańa kod sorań.',
    otpErrTooMany: 'Urınıwlar sanı tawsıldı. Jańa kod sorań.',
    otpErrLimit: 'Júdá kóp urınıw. {N}s den keyin qaytadan urınıp kóriń.',
    otpErrCodeFormat: '4 xanalı kodtı kiritiń.',
    otpAgeNotice: 'Bul ónim ushın telefon nomerin tastıyıqlaw talap etiledi (18+).',
    unitLabel: 'dana',
    totalLabel: 'Jámi summa:',
    regionLabel: 'Qala / Rayon',
    regionPlaceholder: 'Qala yamasa rayondı tańlań',
    errRegionRequired: 'Iltimas, jetkerip beriw qalası yamasa rayonın tańlań.',
    consentMicroText:
      '"Buyırtpa beriw" túymesin basıw arqalı siz Qupıyalılıq siyasatına hám jeke maǵlıwmatlarıńızdı qayta islewge razılıq bildiresiz.',
    regionQuickSelectLabel: 'Tez tańlaw:',
    phoneReadyLabel: 'Nomer tolıq',
    requiredBadge: '(majburiy)',
    optionalBadge: '(qálewińizshe)',
  },
  video: {
    sectionTitle: 'Ónimniń video sholıwı',
    watchVideo: 'Videonı kóriw',
    playAria: 'Videonı qosıw',
    coverAltSuffix: 'video muqabası',
    unmute: 'Dawıstı qosıw',
    galleryHint: 'Súwret yamasa videonı úlken kóriw ushın basıń',
    productVideoLabel: 'Ónim videosı',
    prevSlide: 'Aldınǵı',
    nextSlide: 'Keyingi',
    openLarge: 'Úlken kóriw',
  },
  timer: {
    heading: 'Arnawlı aksiya tamamlanıwına qaldı:',
    endingBadge: 'Shegirme tawsılıwına az waqıt qaldı!',
    expired: 'Bul usınıstıń múddeti tawsıldı!',
    days: 'Kún',
    hours: 'Saat',
    minutes: 'Minut',
    seconds: 'Sekund',
  },
  successModal: {
    title: 'Buyırtpańız qabıl etildi!',
    thankYouPrefix: 'Raxmet,',
    thankYouSuffix: '! Buyırtpańız tabıslı dizimge alındı.',
    orderNumber: 'Buyırtpa nomeri:',
    product: 'Ónim:',
    phone: 'Telefon:',
    regionLabel: 'Rayon:',
    sizeLabel: 'Ólshem:',
    quantityLabel: 'Sanı:',
    totalAmount: 'Tólem summası:',
    operatorNote:
      'Operatorımız buyırtpanı tastıyıqlaw ushın tez arada siz benen baylanısadı. Telefon qońırawlarına itibarlı bolıń.',
    paymentNote: 'Tólem ónim jetkerip berilgennen keyin naq aqsha yamasa karta arqalı alınadı.',
    confirmButton: 'TÚSINDIM, RAXMET',
    ownerStreamExtraPrefix: 'Basqa ónimlerimizdi de kóriw ushın tómendegi ',
    ownerStreamExtraSuffix: ' kanalımızǵa aǵza bolıń!',
    autoRedirectSent: 'Jiberildi',
    autoRedirectCountdown: '{N}s dan keyin {network}ǵa baǵdarlanasız...',
    siteRedirectCountdown: '{N}s dan keyin saytımızǵa baǵdarlanasız...',
    siteRedirectNote: 'Basqa ónimlerimizdi de kóriw ushın tómendegi Saytımızǵa ótiń!',
  },
};

function deepMerge<T>(base: T, patch: DeepPartial<T> | undefined): T {
  if (!patch) return base;
  const out: any = Array.isArray(base) ? [...(base as any)] : { ...(base as any) };
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    const current = (base as any)?.[key];
    out[key] =
      value && typeof value === 'object' && !Array.isArray(value) && current && typeof current === 'object'
        ? deepMerge(current, value as any)
        : value;
  }
  return out as T;
}

/** Full dictionary for the Karakalpak landing (Uzbek fallback for untouched keys). */
export const kaaLanding: TranslationDictionary = deepMerge(uz, kaaOverrides);

/** Normalizes apostrophe variants so admin-entered Uzbek defaults match reliably. */
function normalizeUz(text: string): string {
  return text.replace(/[‘’ʻʼ`´]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Standard Uzbek lines that admins usually keep as-is (trust badges / guarantees, expired text).
 * On a Karakalpak landing they are shown in Karakalpak; any custom text is shown unchanged.
 */
const STANDARD_LINE_MAP: Array<[string, string]> = [
  ["O'zbekiston bo'ylab tezkor yetkazib berish.", 'Qaraqalpaqstan boyınsha tez jetkerip beriw.'],
  ["100% Sifat va original mahsulot kafolati.", '100% sapa hám original ónim kepilligi.'],
  ["Mahsulot yetib borgach to'lov qilish.", 'Ónim jetip barǵannan keyin tólew.'],
  ["O'zbekiston bo'ylab yetkazib beramiz.", 'Qaraqalpaqstan boyınsha jetkerip beremiz.'],
  ['Ushbu taklif muddati tugadi!', 'Bul usınıstıń múddeti tawsıldı!'],
  ['Ushbu aksiya muddati tugadi!', 'Bul aksiyanıń múddeti tawsıldı!'],
  // Standard social CTA presets of site-owner streams
  ['Telegram kanalga o‘tish', 'Telegram kanalǵa ótiw'],
  ['Instagram sahifamizga o‘tish', 'Instagram betimizge ótiw'],
  ['YouTube kanalimizga o‘tish', 'YouTube kanalımızǵa ótiw'],
  ['TikTok sahifamizga o‘tish', 'TikTok betimizge ótiw'],
];
const STANDARD_LINES = new Map(STANDARD_LINE_MAP.map(([u, k]) => [normalizeUz(u), k]));

export function translateStandardLineToKaa(text: string): string {
  return STANDARD_LINES.get(normalizeUz(text)) ?? text;
}

/** Order-submission errors returned by the server (Uzbek) → Karakalpak. Unknown messages pass through. */
const kaaPublicErrors = kaaLanding.public;
const SERVER_ERROR_MAP: Array<[string, string]> = [
  ['Iltimos, ismingizni to‘liq kiriting (kamida 2 ta harf).', 'Iltimas, atıńızdı tolıq kiritiń (keminde 2 hárip).'],
  [
    'Iltimos, haqiqiy ismingizni kiriting (tasodifiy harflar yoki test so‘zlari qabul qilinmaydi).',
    'Iltimas, haqıyqıy atıńızdı kiritiń (tosınnan terilgen háripler yamasa test sózleri qabıl etilmeydi).',
  ],
  [
    'Telefon raqami +998 va 9 ta raqamdan iborat bo‘lishi kerak. Masalan: +998 90 123 45 67',
    'Telefon nomeri +998 hám 9 sannan ibarat bolıwı kerek. Mısalı: +998 90 123 45 67',
  ],
  ['Mahsulot topilmadi.', 'Ónim tabılmadı.'],
  ['Iltimos, mahsulot o‘lchamini tanlang.', 'Iltimas, ónim ólshemin tańlań.'],
  ['Tanlangan o‘lcham mavjud emas.', 'Tańlanǵan ólshem joq.'],
  [
    'Buyurtmani qabul qilishda texnik xatolik yuz berdi. Iltimos, qayta urinib ko‘ring.',
    'Buyırtpanı qabıllawda texnikalıq qátelik júz berdi. Iltimas, qaytadan urınıp kóriń.',
  ],
  [
    'Biroz kuting! Qayta buyurtma yuborish uchun kamida 15 soniya tanaffus kerak.',
    'Azǵana kútiń! Qaytadan buyırtpa jiberiw ushın keminde 15 sekund kútiw kerek.',
  ],
  [
    'Juda ko‘p buyurtma yuborildi. Iltimos, bir oz kutib qayta urinib ko‘ring.',
    'Júdá kóp buyırtpa jiberildi. Iltimas, azǵana kútip qaytadan urınıp kóriń.',
  ],
  ['Serverda xatolik yuz berdi.', 'Serverde qátelik júz berdi.'],
  [fillOperatorCodes(uz.public.errPhoneOperator), fillOperatorCodes(kaaPublicErrors.errPhoneOperator)],
  [uz.public.errTooFast, kaaPublicErrors.errTooFast],
  [uz.public.errTooManyOrders, kaaPublicErrors.errTooManyOrders],
  ['Iltimos, haqiqiy telefon raqamingizni kiriting (bir xil yoki ketma-ket raqamlar qabul qilinmaydi).', 'Iltimas, haqıyqıy telefon nomerińizdi kiritiń (birdey yamasa izbe-iz sanlar qabıl etilmeydi).'],
  ['Buyurtmani yuborish uchun telefon raqamingizni tasdiqlash kodi bilan tasdiqlang.', 'Buyırtpanı jiberiw ushın telefon nomerińizdi tastıyıqlaw kodı menen tastıyıqlań.'],
  ['Juda ko‘p urinish. Iltimos, biroz kutib qayta urinib ko‘ring.', 'Júdá kóp urınıw. Iltimas, azǵana kútip qaytadan urınıp kóriń.'],
  ['Kod noto‘g‘ri.', 'Kod qáte.'],
  ['Kod muddati tugagan. Yangi kod so‘rang.', 'Kodtıń múddeti pitti. Jańa kod sorań.'],
  ['Urinishlar soni tugadi. Yangi kod so‘rang.', 'Urınıwlar sanı tawsıldı. Jańa kod sorań.'],
];
const SERVER_ERRORS = new Map(SERVER_ERROR_MAP.map(([u, k]) => [normalizeUz(u), k]));

export function translateServerErrorToKaa(message: string): string {
  return SERVER_ERRORS.get(normalizeUz(message)) ?? message;
}

/** Letters-only form of a button text (drops emojis, arrows, punctuation) for loose matching. */
function lettersOnly(text: string): string {
  return normalizeUz(text).replace(/[^a-z'ʻ\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Order button on a Karakalpak landing: any standard Uzbek "BUYURTMA ..." label (with or without
 * emoji / arrow, "chegirma", "bepul yetkazish" variants) becomes the Karakalpak default.
 * A custom non-Uzbek text is kept as entered.
 */
export function translateOrderButtonToKaa(text: string): string {
  const raw = (text || '').trim();
  if (!raw) return kaaLanding.public.defaultOrderButton;
  return /\bbuyurtma\b/.test(lettersOnly(raw)) ? kaaLanding.public.defaultOrderButton : raw;
}

/** Sub-text under the order button: standard Uzbek payment notes become the Karakalpak default. */
export function translateSubButtonToKaa(text: string): string {
  const raw = (text || '').trim();
  if (!raw) return kaaLanding.public.defaultSubButton;
  const letters = lettersOnly(raw);
  return /\bto'lov/.test(letters) || /oldindan/.test(letters) ? kaaLanding.public.defaultSubButton : raw;
}
