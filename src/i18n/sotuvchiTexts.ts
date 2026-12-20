/** Admin texts for the Sotuvchi.com network (Tashqi CPA tarmoqlar). */
import type { Language } from './types';

const uz = {
  title: 'Sotuvchi.com — API v2',
  intro:
    'Buyurtmalar https://sotuvchi.com/api/v2/order ga, ulanish/sinxronlash https://apiv3.sotuvchi.com/api/v2 ga yuboriladi. API kalit faqat server tomonidan “Authorization: Bearer …” headerida yuboriladi va brauzerga chiqmaydi.',
  apiKey: 'API kalit (Bearer token)',
  webhookSecret: 'Webhook Secret',
  webhookSecretHint:
    'Sotuvchi.com → Webhooklar bo‘limidagi secret. Har bir webhook X-Sotuvchi-Signature (HMAC-SHA256) bilan tekshiriladi; secret bo‘lmasa yoki imzo mos kelmasa 401 qaytariladi.',
  secretStored: 'Saqlangan: {hint} (o‘zgartirish uchun yangisini kiriting)',
  webhookUrl: 'Webhook URL',
  webhookUrlHint:
    'Bu manzilni Sotuvchi.com → Webhooklar bo‘limiga qo‘ying. Hodisalar: order.status_changed, offer.status_changed, offer.price_changed, ad.video_requested, webhook.test.',
  webhookAfterSave: 'Webhook URL tarmoq saqlangandan keyin chiqadi.',
  signatureOn: 'Imzo tekshiruvi yoqilgan (secret: {hint}).',
  signatureOff: 'Webhook Secret kiritilmagan — webhooklar 401 bilan rad etiladi. Tahrirlash oynasida secretni kiriting.',
  bindingHint: 'Sotuvchi.com: “Offer ID” = offer_id (raqam, majburiy), “Oqim kodi” = stream (ixtiyoriy).',
  offerIdLabel: 'Offer ID (offer_id)',
  streamLabel: 'Oqim kodi (stream)',
  checkBtn: 'Ulanishni tekshirish',
  checking: 'Tekshirilmoqda…',
  checkOk: 'Ulanish ishlayapti (GET /me, HTTP {status}).',
  checkFail: 'Ulanish xatosi',
  syncBtn: 'Buyurtmalarni sinxronlash',
  syncing: 'Sinxronlanmoqda…',
  syncDone: '{received} ta buyurtma o‘qildi, {updated} ta yangilandi, {unmatched} tasi bizning saytda yo‘q ({pages} sahifa).',
  lastSync: 'Oxirgi sinxronlash: {at}',
  neverSynced: 'Hali sinxronlanmagan (har 15 daqiqada avtomatik).',
  offersBtn: 'Offerlarni yangilash',
  offersLoading: 'Yuklanmoqda…',
  offersTitle: 'Offerlar',
  offersCached: 'Kesh: {at}',
  offersEmpty: 'Offerlar topilmadi.',
  offerStatus: { open: 'Ochiq', out_of_stock: 'Zaxirada yo‘q', stopped: 'To‘xtatilgan' } as Record<string, string>,
  price: 'Narx',
  payFor: 'To‘lov (pay_for)',
  alertsTitle: 'Ogohlantirishlar',
  clearAlerts: 'Tozalash',
  hide: 'Yopish',
  copy: 'Nusxa olish',
  copied: 'Nusxalandi',
  account: 'Hisob',
};

export type SotuvchiTexts = typeof uz;

const ru: SotuvchiTexts = {
  title: 'Sotuvchi.com — API v2',
  intro:
    'Заказы отправляются на https://sotuvchi.com/api/v2/order, проверка и синхронизация — на https://apiv3.sotuvchi.com/api/v2. API-ключ передаётся только сервером в заголовке “Authorization: Bearer …” и не попадает в браузер.',
  apiKey: 'API-ключ (Bearer token)',
  webhookSecret: 'Webhook Secret',
  webhookSecretHint:
    'Secret из раздела Sotuvchi.com → Вебхуки. Каждый вебхук проверяется по X-Sotuvchi-Signature (HMAC-SHA256); без secret или при неверной подписи возвращается 401.',
  secretStored: 'Сохранён: {hint} (введите новый, чтобы заменить)',
  webhookUrl: 'Webhook URL',
  webhookUrlHint:
    'Вставьте этот адрес в раздел Sotuvchi.com → Вебхуки. События: order.status_changed, offer.status_changed, offer.price_changed, ad.video_requested, webhook.test.',
  webhookAfterSave: 'Webhook URL появится после сохранения сети.',
  signatureOn: 'Проверка подписи включена (secret: {hint}).',
  signatureOff: 'Webhook Secret не задан — вебхуки отклоняются с 401. Укажите secret в окне редактирования.',
  bindingHint: 'Sotuvchi.com: «Offer ID» = offer_id (число, обязательно), «Код потока» = stream (необязательно).',
  offerIdLabel: 'Offer ID (offer_id)',
  streamLabel: 'Код потока (stream)',
  checkBtn: 'Проверить подключение',
  checking: 'Проверка…',
  checkOk: 'Подключение работает (GET /me, HTTP {status}).',
  checkFail: 'Ошибка подключения',
  syncBtn: 'Синхронизировать заказы',
  syncing: 'Синхронизация…',
  syncDone: 'Прочитано заказов: {received}, обновлено: {updated}, нет на сайте: {unmatched} (страниц: {pages}).',
  lastSync: 'Последняя синхронизация: {at}',
  neverSynced: 'Ещё не синхронизировано (автоматически каждые 15 минут).',
  offersBtn: 'Обновить офферы',
  offersLoading: 'Загрузка…',
  offersTitle: 'Офферы',
  offersCached: 'Кэш: {at}',
  offersEmpty: 'Офферы не найдены.',
  offerStatus: { open: 'Открыт', out_of_stock: 'Нет в наличии', stopped: 'Остановлен' },
  price: 'Цена',
  payFor: 'Выплата (pay_for)',
  alertsTitle: 'Предупреждения',
  clearAlerts: 'Очистить',
  hide: 'Скрыть',
  copy: 'Копировать',
  copied: 'Скопировано',
  account: 'Аккаунт',
};

const en: SotuvchiTexts = {
  title: 'Sotuvchi.com — API v2',
  intro:
    'Orders go to https://sotuvchi.com/api/v2/order; connection check and sync use https://apiv3.sotuvchi.com/api/v2. The API key is sent only by the server in the “Authorization: Bearer …” header and never reaches the browser.',
  apiKey: 'API key (Bearer token)',
  webhookSecret: 'Webhook Secret',
  webhookSecretHint:
    'The secret from Sotuvchi.com → Webhooks. Every webhook is verified with X-Sotuvchi-Signature (HMAC-SHA256); without a secret or with a wrong signature the answer is 401.',
  secretStored: 'Saved: {hint} (type a new one to replace it)',
  webhookUrl: 'Webhook URL',
  webhookUrlHint:
    'Paste this address into Sotuvchi.com → Webhooks. Events: order.status_changed, offer.status_changed, offer.price_changed, ad.video_requested, webhook.test.',
  webhookAfterSave: 'The webhook URL appears once the network is saved.',
  signatureOn: 'Signature check is on (secret: {hint}).',
  signatureOff: 'No Webhook Secret set — webhooks are rejected with 401. Enter the secret in the edit dialog.',
  bindingHint: 'Sotuvchi.com: “Offer ID” = offer_id (number, required), “Stream code” = stream (optional).',
  offerIdLabel: 'Offer ID (offer_id)',
  streamLabel: 'Stream code (stream)',
  checkBtn: 'Check connection',
  checking: 'Checking…',
  checkOk: 'Connection works (GET /me, HTTP {status}).',
  checkFail: 'Connection error',
  syncBtn: 'Sync orders',
  syncing: 'Syncing…',
  syncDone: '{received} orders read, {updated} updated, {unmatched} not on this site ({pages} pages).',
  lastSync: 'Last sync: {at}',
  neverSynced: 'Not synced yet (automatically every 15 minutes).',
  offersBtn: 'Refresh offers',
  offersLoading: 'Loading…',
  offersTitle: 'Offers',
  offersCached: 'Cached: {at}',
  offersEmpty: 'No offers found.',
  offerStatus: { open: 'Open', out_of_stock: 'Out of stock', stopped: 'Stopped' },
  price: 'Price',
  payFor: 'Payout (pay_for)',
  alertsTitle: 'Warnings',
  clearAlerts: 'Clear',
  hide: 'Hide',
  copy: 'Copy',
  copied: 'Copied',
  account: 'Account',
};

const TEXTS: Record<Language, SotuvchiTexts> = { uz, ru, en };

export function getSotuvchiTexts(language: Language): SotuvchiTexts {
  return TEXTS[language] || uz;
}

export function fillSotuvchi(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k) => (k in values ? String(values[k]) : m));
}
