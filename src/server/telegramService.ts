/**
 * Telegram Bot Notification Service
 * Dispatches instant order alerts via TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID
 * and verifies live connection status via Telegram Bot API (getMe).
 */

export interface NotificationPayload {
  leadUuid: string;
  customerName: string;
  phoneNumber: string;
  productTitle: string;
  discountPrice: number;
  quantity?: number;
  totalAmount?: number;
  selectedSize?: string | null;
  region?: string | null;
  /** Buyer confirmed the order with the 4-digit code (OTP products) */
  phoneVerified?: boolean;
  currency: string;
  subdomain: string;
  /** Absolute product page URL on the site's current domain (optional) */
  productUrl?: string | null;
  sourceType?: 'direct' | 'affiliate';
  /** Catalog: chosen variant ("Tur") label; its price is `discountPrice` */
  selectedVariant?: string | null;
  /** 'organic_catalog' for organic catalog orders */
  leadSource?: string | null;
  /** Catalog delivery fee shown to the buyer (so'm) */
  deliveryFee?: number | null;
  affiliateCode?: string | null;
  affiliateName?: string | null;
  streamCode?: string | null;
  streamName?: string | null;
  subId1?: string | null;
  subId2?: string | null;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  fbclid?: string;
  referrer?: string;
}

export interface TelegramBotStatus {
  configured: boolean;
  connected: boolean;
  botUsername: string | null;
  botName: string | null;
  chatIdConfigured: boolean;
  message: string;
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatNewLeadTelegramMessage(payload: NotificationPayload): string {
  const utmParts = [payload.utmSource, payload.utmMedium, payload.utmCampaign].filter(Boolean);
  const utmExtraParts = [
    payload.utmContent ? `content: ${payload.utmContent}` : null,
    payload.fbclid ? 'fbclid' : null,
  ].filter(Boolean);

  const sourceLabel =
    utmParts.length > 0
      ? `${utmParts.join(' / ')}${utmExtraParts.length > 0 ? ` (${utmExtraParts.join(', ')})` : ''}`
      : payload.referrer
      ? `Havola orqali (${payload.referrer})`
      : "To'g'ridan-to'g'ri (Direct)";

  let streamLine = '';
  if (payload.sourceType === 'affiliate') {
    const parts: string[] = ['Hamkorlik (CPA)'];
    if (payload.affiliateCode) parts.push(`Kod: ${payload.affiliateCode}`);
    if (payload.streamName || payload.streamCode) {
      const label = [payload.streamName, payload.streamCode ? `(${payload.streamCode})` : '']
        .filter(Boolean)
        .join(' ');
      parts.push(`Oqim: ${label}`);
    }
    if (payload.subId1 || payload.subId2) {
      parts.push(`Sub: ${[payload.subId1, payload.subId2].filter(Boolean).join(' / ')}`);
    }
    streamLine = `🤝 <b>Yo‘nalish / Oqim:</b> ${escapeHtml(parts.join(' • '))}\n`;
  } else if (payload.streamCode || payload.streamName) {
    const label = [payload.streamName, payload.streamCode ? `(${payload.streamCode})` : '']
      .filter(Boolean)
      .join(' ');
    streamLine = `🎯 <b>Sayt egasi oqimi:</b> ${escapeHtml(label)}\n`;
  } else if (payload.leadSource === 'organic_catalog') {
    streamLine = `🌿 <b>Yo‘nalish:</b> Organik katalog (sayt)\n`;
  } else {
    streamLine = `🏪 <b>Yo‘nalish:</b> To‘g‘ridan-to‘g‘ri (O‘z do‘kon)\n`;
  }

  const qty = Math.max(1, payload.quantity || 1);
  const total =
    payload.totalAmount && payload.totalAmount > 0 ? payload.totalAmount : payload.discountPrice * qty;
  const priceFormatted = `${total.toLocaleString('uz-UZ')} ${payload.currency}`;
  const unitLine =
    qty > 1 ? `💵 <b>Narxi:</b> ${escapeHtml(`${Number(payload.discountPrice || 0).toLocaleString('uz-UZ')} ${payload.currency}`)} × ${qty}\n` : '';
  const variantLine = payload.selectedVariant
    ? `🎨 <b>Tur / variant:</b> ${escapeHtml(payload.selectedVariant)} — ${escapeHtml(
        `${Number(payload.discountPrice || 0).toLocaleString('uz-UZ')} ${payload.currency}`
      )}\n`
    : '';
  const deliveryFee = Math.max(0, Math.round(Number(payload.deliveryFee) || 0));
  const deliveryLines =
    payload.leadSource === 'organic_catalog'
      ? `🚚 <b>Yetkazib berish:</b> ${
          deliveryFee > 0 ? escapeHtml(`${deliveryFee.toLocaleString('uz-UZ')} ${payload.currency}`) : 'Bepul'
        }\n` +
        (deliveryFee > 0
          ? `🧾 <b>Yetkazib berish bilan jami:</b> ${escapeHtml(
              `${(total + deliveryFee).toLocaleString('uz-UZ')} ${payload.currency}`
            )}\n`
          : '')
      : '';
  const sizeLine = payload.selectedSize ? `📏 <b>O‘lcham:</b> ${escapeHtml(payload.selectedSize)}\n` : '';
  const qtyLine = `🔢 <b>Soni:</b> ${qty} dona\n`;
  const regionLine = payload.region ? `📍 <b>Viloyat:</b> ${escapeHtml(payload.region)}\n` : '';

  return (
    `🔔 <b>YANGI BUYURTMA KELDI!</b>\n\n` +
    `🛍️ <b>Mahsulot:</b> ${escapeHtml(payload.productTitle)}\n` +
    variantLine +
    sizeLine +
    qtyLine +
    unitLine +
    `💰 <b>Jami summa:</b> <b>${escapeHtml(priceFormatted)}</b>\n` +
    deliveryLines +
    `👤 <b>Mijozning ismi:</b> ${escapeHtml(payload.customerName)}\n` +
    `📞 <b>Telefon raqami:</b> ${escapeHtml(payload.phoneNumber)}\n` +
    (payload.phoneVerified ? `✅ <b>Telefon tasdiqlangan</b> (kod bilan)\n` : '') +
    regionLine +
    streamLine +
    `🌐 <b>Kelgan manbasi (UTM / Reklama):</b> ${escapeHtml(sourceLabel)}\n` +
    (payload.productUrl
      ? `🔗 <b>Mahsulot sahifasi:</b> ${escapeHtml(payload.productUrl)}\n`
      : `🔗 <b>Mahsulot (slug):</b> ${escapeHtml(payload.subdomain)}\n`) +
    `🆔 <b>Buyurtma:</b> <code>${escapeHtml(payload.leadUuid)}</code>`
  );
}

export class NotificationService {
  private static getCredentials(): { botToken: string | null; chatId: string | null } {
    const rawToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const rawChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();

    const invalidPlaceholders = ['your_telegram_bot_token', 'your_telegram_chat_id', 'MY_TELEGRAM_BOT_TOKEN', ''];

    const botToken = !invalidPlaceholders.includes(rawToken) ? rawToken : null;
    const chatId = !invalidPlaceholders.includes(rawChatId) ? rawChatId : null;

    return { botToken, chatId };
  }

  /** TELEGRAM_CHAT_ID of the main order alerts (null when not configured) */
  static mainChatId(): string | null {
    return this.getCredentials().chatId;
  }

  static isTelegramEnabled(): boolean {
    const { botToken, chatId } = this.getCredentials();
    return Boolean(botToken && chatId);
  }

  /**
   * Verify Telegram Bot connection status using Telegram Bot API getMe
   */
  static async checkBotStatus(): Promise<TelegramBotStatus> {
    const { botToken, chatId } = this.getCredentials();

    if (!botToken || !chatId) {
      return {
        configured: false,
        connected: false,
        botUsername: null,
        botName: null,
        chatIdConfigured: Boolean(chatId),
        message: !botToken && !chatId
          ? '.env faylida TELEGRAM_BOT_TOKEN va TELEGRAM_CHAT_ID sozlanmagan'
          : !botToken
          ? '.env faylida TELEGRAM_BOT_TOKEN sozlanmagan'
          : '.env faylida TELEGRAM_CHAT_ID sozlanmagan',
      };
    }

    try {
      const response = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
        method: 'GET',
        signal: AbortSignal.timeout(4500),
      });

      const data = await response.json() as any;

      if (!response.ok || !data?.ok || !data?.result) {
        return {
          configured: true,
          connected: false,
          botUsername: null,
          botName: null,
          chatIdConfigured: true,
          message: data?.description || 'Telegram Bot tokeni yaroqsiz yoki ulanish rad etildi',
        };
      }

      return {
        configured: true,
        connected: true,
        botUsername: data.result.username || null,
        botName: data.result.first_name || null,
        chatIdConfigured: true,
        message: `@${data.result.username} boti muvaffaqiyatli ulangan`,
      };
    } catch (error: any) {
      return {
        configured: true,
        connected: false,
        botUsername: null,
        botName: null,
        chatIdConfigured: true,
        message: error?.message || 'Telegram serveriga ulanishda tarmoq xatoligi',
      };
    }
  }

  /**
   * Send a test notification to verify chat delivery
   */
  static async sendTestMessage(requestedBy: string): Promise<{ ok: boolean; error?: string }> {
    const { botToken, chatId } = this.getCredentials();
    if (!botToken || !chatId) {
      return {
        ok: false,
        error: 'TELEGRAM_BOT_TOKEN yoki TELEGRAM_CHAT_ID .env faylida sozlanmagan.',
      };
    }

    try {
      const text =
        `✅ <b>Sinov xabari</b>\n\n` +
        `Telegram bot integratsiyasi muvaffaqiyatli ishlamoqda.\n` +
        `👤 <b>Tekshirgan admin:</b> ${escapeHtml(requestedBy)}\n` +
        `🕒 <b>Vaqt:</b> ${escapeHtml(new Date().toLocaleString('uz-UZ'))}`;

      const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
        }),
        signal: AbortSignal.timeout(5000),
      });

      const data = await response.json() as any;
      if (!response.ok || !data?.ok) {
        return {
          ok: false,
          error: data?.description || 'Telegram xabarini yuborishda xatolik yuz berdi.',
        };
      }

      return { ok: true };
    } catch (error: any) {
      return { ok: false, error: error?.message || 'Telegram serveriga ulanib bo‘lmadi.' };
    }
  }

  /**
   * Dispatch order notification asynchronously upon checkout submission
   */
  static async notifyNewLead(payload: NotificationPayload): Promise<void> {
    try {
      const { botToken, chatId } = this.getCredentials();
      if (!botToken || !chatId) {
        return;
      }

      const messageText = formatNewLeadTelegramMessage(payload);

      const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: messageText,
          parse_mode: 'HTML',
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        console.warn('Telegram notification response not ok:', await response.text());
      }
    } catch (error) {
      console.warn('Telegram notification failed non-critically:', error);
    }
  }
}

export interface TelegramChatSendResult {
  ok: boolean;
  httpStatus: number | null;
  error: string;
  response: string;
}

/**
 * Integrations: sends one HTML message to a chosen chat (and forum topic) with the site bot
 * (TELEGRAM_BOT_TOKEN). The default order alerts (TELEGRAM_CHAT_ID) are not affected.
 */
export async function sendTelegramToChat(
  chatId: string,
  topicId: string | null | undefined,
  text: string,
  fetchImpl: typeof fetch = fetch
): Promise<TelegramChatSendResult> {
  const rawToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const botToken = rawToken && !['your_telegram_bot_token', 'MY_TELEGRAM_BOT_TOKEN'].includes(rawToken) ? rawToken : '';
  if (!botToken) return { ok: false, httpStatus: null, error: 'TELEGRAM_BOT_TOKEN serverda sozlanmagan — Telegram xabar yuborilmadi.', response: '' };
  if (!chatId) return { ok: false, httpStatus: null, error: 'Telegram Chat ID kiritilmagan.', response: '' };
  const body: Record<string, unknown> = { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true };
  const topic = Number(topicId);
  if (topicId && Number.isInteger(topic) && topic > 0) body.message_thread_id = topic;
  try {
    const res = await fetchImpl(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const raw = (await res.text().catch(() => '')).slice(0, 2000);
    let data: any = null;
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
    if (!res.ok || !data?.ok) {
      const desc = String(data?.description || `HTTP ${res.status}`);
      const hint = /chat not found/i.test(desc)
        ? ' — Chat ID noto‘g‘ri yoki bot guruhga qo‘shilmagan.'
        : /thread not found|topic/i.test(desc)
        ? ' — Forum mavzusi (Topic ID) topilmadi.'
        : /bot was kicked|not a member|forbidden/i.test(desc)
        ? ' — Bot guruhdan chiqarilgan yoki yozishga ruxsati yo‘q.'
        : '';
      return { ok: false, httpStatus: res.status, error: `Telegram: ${desc}${hint}`.slice(0, 400), response: raw.split(botToken).join('***') };
    }
    return { ok: true, httpStatus: res.status, error: '', response: raw.slice(0, 600) };
  } catch (err: any) {
    const reason = err?.name === 'TimeoutError' ? 'Telegram 8 soniyada javob bermadi.' : `Telegram serveriga ulanib bo‘lmadi: ${err?.message || err}`;
    return { ok: false, httpStatus: null, error: reason, response: '' };
  }
}
