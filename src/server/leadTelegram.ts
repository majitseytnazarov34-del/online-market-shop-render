/**
 * One Telegram order alert per lead and chat.
 *
 * The main order alert (TELEGRAM_CHAT_ID, @Lid_yubor_bot) and the Telegram copies of a CPA binding or a
 * "Sayt" integration all use the same text (formatUnifiedLeadMessage) and the same dedup lock
 * (telegram_lead_notifications, unique lead_id + chat_key). When a binding / integration points at the
 * same chat as the main alert, only the first sender posts; the others are logged "skipped_duplicate".
 * A failed send removes its lock row, so the admin "retry" can still deliver it. Never throws.
 */
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { affiliateStreams, cpaNetworks, externalCpaProducts, leads, ownerStreams, telegramLeadNotifications } from '../db/schema.ts';
import { resolveDeliveryChannel } from '../lib/deliveryChannel.ts';
import { formatUnifiedLeadMessage, leadSourceLabel, telegramChatKey } from '../lib/leadTelegramFormat.ts';
import { maskWebhookUrl, webhookChannelUrl } from './cpaNetworkService.ts';
import { YUBORAMAN_WEBHOOK_URL } from './yuboramanService.ts';
import { isCpaOutboundDisabled } from './cpaOutbound.ts';
import { NotificationService, sendTelegramToChat, type TelegramChatSendResult } from './telegramService.ts';

export const DUPLICATE_STATUS = 'skipped_duplicate';

type LeadRow = typeof leads.$inferSelect;

function landingUrlOf(lead: LeadRow): string {
  const raw = String(lead.landingPage || '').trim();
  if (raw) {
    try {
      const u = new URL(raw);
      return `${u.origin}${u.pathname}`;
    } catch {
      return raw.split(/[?#]/)[0];
    }
  }
  return lead.productSubdomain ? `/${lead.productSubdomain}` : '';
}

/** The full alert text of a saved lead (null if the lead does not exist). */
export async function buildLeadTelegramText(leadId: number, options: { productUrl?: string | null } = {}): Promise<string | null> {
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead) return null;
  const isCatalog = lead.leadSource === 'organic_catalog';

  const [binding] =
    lead.productId && !isCatalog
      ? await db
          .select({ link: externalCpaProducts, network: cpaNetworks })
          .from(externalCpaProducts)
          .innerJoin(cpaNetworks, eq(externalCpaProducts.networkId, cpaNetworks.id))
          .where(eq(externalCpaProducts.productId, lead.productId))
          .limit(1)
      : [];
  const [owner] = lead.ownerStreamId
    ? await db
        .select({ name: ownerStreams.name, streamCode: ownerStreams.streamCode, cpaStreamId: ownerStreams.cpaStreamId, deliveryChannel: ownerStreams.deliveryChannel })
        .from(ownerStreams)
        .where(eq(ownerStreams.id, lead.ownerStreamId))
        .limit(1)
    : [];
  const [affStream] =
    lead.sourceType === 'affiliate' && lead.streamId
      ? await db.select({ name: affiliateStreams.name, streamCode: affiliateStreams.streamCode }).from(affiliateStreams).where(eq(affiliateStreams.id, lead.streamId)).limit(1)
      : [];

  // Exactly one delivery path — the same decision as POST /api/leads/submit
  const governed = Boolean(binding && binding.link.isActive);
  let deliveryPath: string;
  if (isCatalog) {
    deliveryPath = 'Tashqi tarmoqqa yuborilmaydi (katalog buyurtmasi)';
  } else if (governed) {
    const channel = resolveDeliveryChannel(binding!.link.deliveryChannel, owner?.deliveryChannel);
    if (channel === 'site') deliveryPath = 'Saytning o‘zidagi CPA funksiya';
    else {
      const url = webhookChannelUrl(channel, binding!.link);
      const name = channel === 'yuboraman' ? 'Yuboraman.uz' : 'Targenix';
      deliveryPath = `${name} orqali (${url ? maskWebhookUrl(url) : 'webhook URL kiritilmagan'})`;
    }
  } else {
    deliveryPath = `Yuboraman.uz orqali (${maskWebhookUrl(YUBORAMAN_WEBHOOK_URL)})`;
  }
  if (!isCatalog && isCpaOutboundDisabled()) deliveryPath += ' — dry-run, haqiqiy so‘rov yuborilmadi';

  const cpaStreamId = governed ? String(owner?.cpaStreamId || binding!.link.externalFlowId || binding!.link.offerId || '').trim() : '';
  let streamLabel: string;
  let streamTitle: string | null;
  let streamCode: string | null;
  if (lead.sourceType === 'affiliate') {
    streamLabel = 'Hamkor oqimi (CPA)';
    streamTitle = affStream?.name || lead.affiliateCode || null;
    streamCode = lead.streamCode || affStream?.streamCode || null;
  } else if (owner) {
    streamLabel = 'Sayt egasi oqimi';
    streamTitle = owner.name;
    streamCode = lead.streamCode || owner.streamCode;
  } else if (isCatalog) {
    streamLabel = 'Katalog (organik)';
    streamTitle = 'Sayt katalogi';
    streamCode = null;
  } else {
    streamLabel = "O'z do'kon (Direct)";
    streamTitle = null;
    streamCode = lead.streamCode || null;
  }

  return formatUnifiedLeadMessage({
    networkName: governed ? binding!.network.name : null,
    productTitle: lead.productTitleSnapshot,
    variant: lead.selectedVariant,
    size: lead.selectedSize,
    quantity: lead.quantity,
    totalAmount: lead.totalAmount || lead.discountPriceSnapshot * Math.max(1, lead.quantity || 1),
    deliveryFee: isCatalog ? lead.deliveryFee : 0,
    customerName: lead.customerName,
    phone: lead.phoneNumber,
    region: lead.region,
    phoneVerified: lead.phoneVerified,
    streamLabel,
    streamTitle,
    streamCode,
    cpaStreamId: cpaStreamId || null,
    sourceLabel: leadSourceLabel(lead),
    landingUrl: options.productUrl || landingUrlOf(lead),
    leadUuid: lead.leadUuid,
    deliveryPath,
  });
}

/** Takes the (lead, chat) lock; false when this chat already got (or is getting) the alert. */
async function claim(leadId: number, chatKey: string): Promise<boolean> {
  const rows = await db.insert(telegramLeadNotifications).values({ leadId, chatKey }).onConflictDoNothing().returning({ id: telegramLeadNotifications.id });
  return rows.length > 0;
}

async function release(leadId: number, chatKey: string): Promise<void> {
  await db
    .delete(telegramLeadNotifications)
    .where(and(eq(telegramLeadNotifications.leadId, leadId), eq(telegramLeadNotifications.chatKey, chatKey)))
    .catch(() => undefined);
}

export interface LeadTelegramResult extends TelegramChatSendResult {
  /** Not sent: this chat already has the alert of this lead */
  duplicate?: boolean;
}

/** Sends the unified alert of a lead to one chat, at most once per (lead, chat). */
export async function sendLeadTelegramOnce(
  leadId: number,
  chatId: string,
  topicId: string | null | undefined,
  fetchImpl: typeof fetch = fetch,
  options: { productUrl?: string | null } = {}
): Promise<LeadTelegramResult> {
  const key = telegramChatKey(chatId);
  if (!String(chatId || '').trim()) return { ok: false, httpStatus: null, error: 'Telegram Chat ID kiritilmagan.', response: '' };
  let claimed = false;
  try {
    claimed = await claim(leadId, key);
  } catch (err) {
    // Lock table unavailable: still deliver (an alert is more important than a possible duplicate)
    console.warn('[Telegram] dedup lock unavailable:', (err as Error)?.message);
    claimed = true;
  }
  if (!claimed) {
    console.log(`[Telegram] lead=${leadId} chat=${key}: ${DUPLICATE_STATUS}`);
    return { ok: true, duplicate: true, httpStatus: null, error: 'Bu chatga shu buyurtma xabari allaqachon yuborilgan (dublikat yuborilmadi).', response: '' };
  }
  const text = await buildLeadTelegramText(leadId, options).catch(err => {
    console.error('[Telegram] message build failed:', err);
    return null;
  });
  if (!text) {
    await release(leadId, key);
    return { ok: false, httpStatus: null, error: 'Buyurtma topilmadi.', response: '' };
  }
  const r = await sendTelegramToChat(chatId, topicId, text, fetchImpl);
  if (!r.ok) await release(leadId, key);
  return r;
}

/** Main order alert to TELEGRAM_CHAT_ID (fire-and-forget from the order route). */
export async function notifyLeadMainChat(leadId: number, options: { productUrl?: string | null } = {}, fetchImpl: typeof fetch = fetch): Promise<void> {
  try {
    const chatId = NotificationService.mainChatId();
    if (!chatId || !NotificationService.isTelegramEnabled()) return;
    const r = await sendLeadTelegramOnce(leadId, chatId, null, fetchImpl, options);
    if (!r.ok) console.warn('[Telegram] order alert failed:', r.error);
  } catch (err) {
    console.warn('[Telegram] order alert failed non-critically:', err);
  }
}
