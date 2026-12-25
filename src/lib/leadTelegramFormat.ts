/**
 * One Telegram order alert per lead: pure formatting rules (no DB / network), shared by the main
 * order alert (TELEGRAM_CHAT_ID) and the Telegram copies of CPA bindings / site integrations.
 */

export type AdsPlatform = 'Facebook' | 'Instagram' | 'Audience Network' | 'WhatsApp' | 'Threads';

export interface LeadSourceInput {
  isTest?: boolean | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  utmTerm?: string | null;
  fbclid?: string | null;
  referrer?: string | null;
  landingPage?: string | null;
}

const TEST_WORDS = /^(test|sinov|testing|test[_-]?lead)$/i;

/**
 * Meta Ads Manager placement / platform name of a value such as "ig", "Instagram_Stories",
 * "facebook_mobile_feed", "an", "audience_network", "wa", "threads_feed", "msg" (Messenger → Facebook).
 */
export function adsPlatformOf(raw: string | null | undefined): AdsPlatform | null {
  const v = String(raw ?? '').trim().toLowerCase();
  if (!v) return null;
  const t = v.replace(/[\s.-]+/g, '_');
  if (/^(ig|insta)$/.test(t) || t.includes('instagram')) return 'Instagram';
  if (/^(an)$/.test(t) || /^an_/.test(t) || t.includes('audience_network') || t.includes('audiencenetwork')) return 'Audience Network';
  if (/^(wa)$/.test(t) || t.includes('whatsapp')) return 'WhatsApp';
  if (/^(th)$/.test(t) || t.includes('threads')) return 'Threads';
  if (/^(fb|meta|msg|messenger)$/.test(t) || /^fb_/.test(t) || t.includes('facebook') || t.includes('messenger')) return 'Facebook';
  return null;
}

function hostOf(url: string | null | undefined): string {
  try {
    return new URL(String(url ?? '')).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

function adsPlatformOfHost(host: string): AdsPlatform | null {
  if (!host) return null;
  if (/(^|\.)instagram\.com$/.test(host)) return 'Instagram';
  if (/(^|\.)threads\.(net|com)$/.test(host)) return 'Threads';
  if (/(^|\.)(whatsapp\.com|wa\.me)$/.test(host)) return 'WhatsApp';
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/.test(host)) return 'Facebook';
  return null;
}

/**
 * "🌐 Kelgan manbasi" value: "Test lid" for a test order, otherwise the Ads Manager platform
 * (Facebook / Instagram / Audience Network / WhatsApp / Threads) from publisher_platform /
 * site_source_name / UTM / referrer / fbclid. Other UTM sources and referrers are named as they are;
 * "To'g'ridan-to'g'ri (Direct)" only when there is no sign of any source at all.
 */
export function leadSourceLabel(input: LeadSourceInput): string {
  const utm = [input.utmSource, input.utmMedium, input.utmCampaign].map(v => String(v ?? '').trim());
  if (input.isTest || utm.some(v => TEST_WORDS.test(v))) return 'Test lid';

  let params: URLSearchParams | null = null;
  try {
    params = input.landingPage ? new URL(String(input.landingPage), 'https://x.invalid').searchParams : null;
  } catch {
    params = null;
  }
  const p = (k: string) => (params ? params.get(k) : null);
  const candidates = [
    p('publisher_platform'),
    p('site_source_name'),
    p('platform'),
    input.utmSource ?? p('utm_source'),
    input.utmMedium ?? p('utm_medium'),
    p('placement'),
    input.utmTerm ?? p('utm_term'),
    input.utmContent ?? p('utm_content'),
  ];
  for (const c of candidates) {
    const platform = adsPlatformOf(c);
    if (platform) return platform;
  }
  const refPlatform = adsPlatformOfHost(hostOf(input.referrer));
  if (refPlatform) return refPlatform;
  // fbclid is set by Meta on ad clicks: without a placement hint it is a Facebook click
  if (String(input.fbclid ?? '').trim() || p('fbclid')) return 'Facebook';

  const utmSource = String(input.utmSource ?? p('utm_source') ?? '').trim();
  if (utmSource) return utmSource.slice(0, 60);
  const refHost = hostOf(input.referrer);
  if (refHost) return `Havola orqali (${refHost})`;
  return "To'g'ridan-to'g'ri (Direct)";
}

export interface UnifiedLeadMessage {
  networkName?: string | null;
  productTitle: string;
  variant?: string | null;
  size?: string | null;
  quantity: number;
  totalAmount: number;
  deliveryFee?: number | null;
  customerName: string;
  phone: string;
  region?: string | null;
  phoneVerified?: boolean;
  streamLabel: string;
  streamTitle?: string | null;
  streamCode?: string | null;
  cpaStreamId?: string | null;
  sourceLabel: string;
  landingUrl?: string | null;
  leadUuid: string;
  deliveryPath: string;
}

function esc(value: unknown): string {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function formatSum(value: number): string {
  return Math.round(Number(value) || 0).toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
}

/** The single order alert text (Telegram HTML). */
export function formatUnifiedLeadMessage(m: UnifiedLeadMessage): string {
  const qty = Math.max(1, Math.round(Number(m.quantity) || 1));
  const product = [m.productTitle, m.variant ? `(${m.variant})` : '', m.size ? `— o‘lcham: ${m.size}` : ''].filter(Boolean).join(' ');
  const fee = Math.max(0, Math.round(Number(m.deliveryFee) || 0));
  const total = `${formatSum(m.totalAmount)} so'm${fee > 0 ? ` (+ yetkazib berish ${formatSum(fee)} so'm)` : ''}`;
  const streamParts = [m.streamTitle ? esc(m.streamTitle) : '', m.streamCode ? `(${esc(m.streamCode)})` : ''].filter(Boolean).join(' ');
  const streamLine =
    `🎯 <b>${esc(m.streamLabel)}:</b> ${streamParts || '—'}` + (m.cpaStreamId ? ` • Oqim ID: <code>${esc(m.cpaStreamId)}</code>` : '');
  const network = String(m.networkName ?? '').trim();
  return [
    `🔔 <b>YANGI BUYURTMA KELDI!</b>${network ? ` ${esc(network)}` : ''}`,
    '',
    `🛍️ <b>Mahsulot:</b> ${esc(product)}`,
    `🔢 <b>Soni:</b> ${qty} dona`,
    `💰 <b>Jami summa:</b> <b>${esc(total)}</b>`,
    `👤 <b>Mijozning ismi:</b> ${esc(m.customerName)}`,
    `📞 <b>Telefon raqami:</b> ${esc(m.phone)}${m.phoneVerified ? ' ✅' : ''}`,
    m.region ? `📍 <b>Viloyat:</b> ${esc(m.region)}` : '',
    streamLine,
    `🌐 <b>Kelgan manbasi (UTM / Reklama):</b> ${esc(m.sourceLabel)}`,
    `🔗 <b>Mahsulot sahifasi:</b> ${esc(m.landingUrl || '—')}`,
    `🆔 <b>Buyurtma:</b> <code>${esc(m.leadUuid)}</code>`,
    `🛣️ <b>Lid yuborilgan yo'l:</b> ${esc(m.deliveryPath)}`,
  ]
    .filter((l, i) => l !== '' || i === 1)
    .join('\n')
    .slice(0, 3900);
}

/**
 * Dedup key of a Telegram destination: the chat id only — a forum topic of the same group is the same
 * chat, so one lead never shows up twice in one group.
 */
export function telegramChatKey(chatId: string | null | undefined): string {
  return String(chatId ?? '').trim();
}
