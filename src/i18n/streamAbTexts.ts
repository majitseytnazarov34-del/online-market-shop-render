/** "Sayt egasi oqimlari" A/B overrides (landing template, cover image, stream_id, delivery channel). */
const uz = {
  title: 'A/B test sozlamalari (ixtiyoriy)',
  hint: 'Bir mahsulotni klonlamasdan har bir oqimga alohida shablon, rasm, stream_id va yuborish kanali. Bo‘sh qolsa — mahsulotning o‘z sozlamasi ishlatiladi.',
  template: 'Landing shabloni',
  templateDefault: 'Mahsulot shabloni (default)',
  cover: 'Oqim uchun maxsus landing rasmi',
  coverHint: 'Faqat shu oqim havolasida asosiy mahsulot rasmi o‘rniga ko‘rinadi.',
  coverPh: 'https://… yoki rasm yuklang',
  upload: 'Rasm yuklash',
  uploading: 'Yuklanmoqda…',
  clear: 'Tozalash',
  streamId: 'Oqimga xos Oqim ID (stream_id)',
  streamIdHint: 'Shu oqimdan tushgan lid shu stream_id bilan CPA / webhook’ga yuboriladi. Bo‘sh — mahsulotdagi stream_id.',
  streamIdErr: 'Oqim ID faqat lotin harf, raqam va _ . : - belgilaridan iborat bo‘lsin.',
  channel: 'Oqimga xos yuborish kanali',
  channelDefault: 'Mahsulot sozlamasidan foydalanish (Default)',
  channelSite: 'Sayt CPA',
  channelYuboraman: 'Yuboraman.uz',
  channelTargenix: 'Targenix',
  channelHint: 'Faqat bitta kanal ishlaydi (dublikat ketmaydi). Kanal “Tashqi CPA” ulangan mahsulotlarda ishlaydi; Targenix URL mahsulot sozlamasidan olinadi.',
  badgeAb: 'A/B',
  uploadErr: 'Rasmni yuklab bo‘lmadi.',
};

export type StreamAbTexts = typeof uz;

const ru: StreamAbTexts = {
  ...uz,
  title: 'Настройки A/B теста (необязательно)',
  hint: 'Для каждого потока без клонирования товара: свой шаблон, картинка, stream_id и канал отправки. Пусто — используется настройка товара.',
  template: 'Шаблон лендинга',
  templateDefault: 'Шаблон товара (по умолчанию)',
  cover: 'Своя картинка лендинга для потока',
  coverHint: 'Показывается вместо главного фото товара только по ссылке этого потока.',
  coverPh: 'https://… или загрузите картинку',
  upload: 'Загрузить',
  uploading: 'Загрузка…',
  clear: 'Очистить',
  streamId: 'Свой ID потока (stream_id)',
  streamIdHint: 'Лиды этого потока уходят в CPA / webhook с этим stream_id. Пусто — stream_id товара.',
  streamIdErr: 'ID потока: только латиница, цифры и _ . : -',
  channel: 'Свой канал отправки',
  channelDefault: 'Как в настройке товара (по умолчанию)',
  channelSite: 'CPA сайта',
  channelHint: 'Работает только один канал (без дублей). Канал работает для товаров с «Внешним CPA»; URL Targenix берётся из настроек товара.',
  uploadErr: 'Не удалось загрузить картинку.',
};

const en: StreamAbTexts = {
  ...uz,
  title: 'A/B test settings (optional)',
  hint: 'Per stream, without cloning the product: its own template, image, stream_id and delivery channel. Empty — the product setting is used.',
  template: 'Landing template',
  templateDefault: 'Product template (default)',
  cover: 'Custom landing image for this stream',
  coverHint: 'Shown instead of the product’s main image only on this stream’s link.',
  coverPh: 'https://… or upload an image',
  upload: 'Upload',
  uploading: 'Uploading…',
  clear: 'Clear',
  streamId: 'Stream-specific stream_id',
  streamIdHint: 'Leads of this stream are sent to the CPA / webhook with this stream_id. Empty — the product’s stream_id.',
  streamIdErr: 'stream_id: Latin letters, digits and _ . : - only.',
  channel: 'Stream-specific delivery channel',
  channelDefault: 'Use the product setting (Default)',
  channelSite: 'Site CPA',
  channelHint: 'Only one channel works (no duplicates). Channels apply to products with “External CPA”; the Targenix URL comes from the product.',
  uploadErr: 'Could not upload the image.',
};

export function getStreamAbTexts(language: string): StreamAbTexts {
  if (language === 'ru') return ru;
  if (language === 'en') return en;
  return uz;
}
