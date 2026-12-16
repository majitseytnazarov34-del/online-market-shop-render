/** Texts of the manual landing light/dark mode (product editor + site-owner streams). */
const uz = {
  title: 'Landing va forma rejimi',
  hint:
    "Sahifa va buyurtma formasi shu rejimda ochiladi. Mijoz telefonining tungi/kunduzgi sozlamasi sahifani o'zgartirmaydi.",
  dark: 'Tun rejimi',
  light: "Yorug' rejim",
  streamTitle: 'Sahifa rejimi',
  streamDefault: 'Standart / Mahsulotniki',
  streamHint: "Bo'sh qoldirilsa, mahsulotda tanlangan rejim (yoki tun rejimi) ishlatiladi.",
  templateNote: "Tayyor shablonlar o'z ranglarini saqlaydi; rejim asosan Organik landing va formaga ta'sir qiladi.",
};

export type LandingThemeTexts = typeof uz;

const ru: LandingThemeTexts = {
  ...uz,
  title: 'Режим лендинга и формы',
  hint: 'Страница и форма заказа открываются в этом режиме. Тёмная/светлая тема телефона клиента не меняет страницу.',
  dark: 'Тёмный режим',
  light: 'Светлый режим',
  streamTitle: 'Режим страницы',
  streamDefault: 'Стандарт / как у товара',
  streamHint: 'Если не выбрано, используется режим товара (или тёмный).',
  templateNote: 'Готовые шаблоны сохраняют свои цвета; режим в основном влияет на органический лендинг и форму.',
};

const en: LandingThemeTexts = {
  ...uz,
  title: 'Landing & form mode',
  hint: "The page and order form open in this mode. The visitor's phone dark/light setting does not change the page.",
  dark: 'Dark mode',
  light: 'Light mode',
  streamTitle: 'Page mode',
  streamDefault: "Default / product's",
  streamHint: "When empty, the product's mode (or dark) is used.",
  templateNote: 'Ready-made templates keep their own colours; the mode mainly affects the organic landing and form.',
};

export function getLandingThemeTexts(language: string): LandingThemeTexts {
  return language === 'ru' ? ru : language === 'en' ? en : uz;
}
