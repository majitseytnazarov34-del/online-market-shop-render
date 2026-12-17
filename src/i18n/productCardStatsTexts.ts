/** Admin product card real stats + optional stock field. */
const uz = {
  noData: "Ma'lumot yo'q",
  noStreamIdHint: "Tashqi CPA mahsuloti: stream_id (oqim ID) kiritilmagan — sotuv ma'lumoti yo'q.",
  noCpaDataHint: "Tarmoqqa hali buyurtma yuborilmagan — sotuv ma'lumoti yo'q.",
  salesCpaHint: "Haqiqiy sotuv: tarmoq (postback) tasdiqlagan yoki saytda tasdiqlangan buyurtmalar.",
  salesSiteHint: 'Haqiqiy sotuv: saytda tasdiqlangan buyurtmalar.',
  stockHint: "Qo'lda kiritilgan zaxira.",
  stockOptionalLabel: 'Zaxira (ixtiyoriy, dona)',
  stockOptionalHint: "Bo'sh qoldirilsa, kartochkada zaxira ko'rsatilmaydi.",
};
export type ProductCardStatsTexts = typeof uz;
const ru: ProductCardStatsTexts = {
  ...uz,
  noData: 'Нет данных',
  noStreamIdHint: 'Внешний CPA-товар: stream_id не указан — данных о продажах нет.',
  noCpaDataHint: 'В сеть ещё не отправлено ни одного заказа — данных о продажах нет.',
  salesCpaHint: 'Реальные продажи: заказы, подтверждённые сетью (postback) или на сайте.',
  salesSiteHint: 'Реальные продажи: заказы, подтверждённые на сайте.',
  stockHint: 'Остаток, введённый вручную.',
  stockOptionalLabel: 'Остаток (необязательно, шт.)',
  stockOptionalHint: 'Если оставить пустым, остаток на карточке не показывается.',
};
const en: ProductCardStatsTexts = {
  ...uz,
  noData: 'No data',
  noStreamIdHint: 'External CPA product: no stream_id set — no sales data.',
  noCpaDataHint: 'No order has been sent to the network yet — no sales data.',
  salesCpaHint: 'Real sales: orders approved by the network (postback) or confirmed on the site.',
  salesSiteHint: 'Real sales: orders confirmed on the site.',
  stockHint: 'Manually entered stock.',
  stockOptionalLabel: 'Stock (optional, pcs)',
  stockOptionalHint: 'Leave empty to hide stock on the card.',
};
export function getProductCardStatsTexts(language: string): ProductCardStatsTexts {
  return language === 'ru' ? ru : language === 'en' ? en : uz;
}
