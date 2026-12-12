/**
 * Rule-based Uzbek (Latin) → Karakalpak (Latin, 2016 alphabet) translator for product texts
 * (title, description, advantages, composition, usage, delivery notes).
 *
 * No external service: a phrase table, an e-commerce vocabulary (nouns/adjectives/verbs), Karakalpak
 * suffix generation with vowel harmony and consonant assimilation, and orthographic fallbacks for
 * unknown words. The admin can review / edit the result before it is saved on the owner stream.
 */

const APOSTROPHES = /[‘’ʻʼ`´]/g;

/** Multi-word expressions (Uzbek, lower case, ASCII apostrophe) → Karakalpak. Longest first. */
const PHRASES: Array<[string, string]> = [
  ["qo'lingizga yetib borgach", 'qolıńızǵa jetip barǵannan keyin'],
  ["mahsulot yetib borgach", 'ónim jetip barǵannan keyin'],
  ["mahsulotni qo'lingizga olgach", 'ónimdi qolıńızǵa alǵannan keyin'],
  ["mahsulotni tekshirib olgach", 'ónimdi tekserip alǵannan keyin'],
  ["qo'lingizga olgach", 'qolıńızǵa alǵannan keyin'],
  ["qo'lingizga olib", 'qolıńızǵa alıp'],
  ['yetib borgach', 'jetip barǵannan keyin'],
  ['tekshirib olgach', 'tekserip alǵannan keyin'],
  ["o'zbekiston bo'ylab", 'Ózbekstan boyınsha'],
  ["respublika bo'ylab", 'respublika boyınsha'],
  ['bepul yetkazib berish', 'biypul jetkerip beriw'],
  ['bepul yetkazib beramiz', 'biypul jetkerip beremiz'],
  ['yetkazib berish', 'jetkerip beriw'],
  ['yetkazib beramiz', 'jetkerip beremiz'],
  ['yetkazib beriladi', 'jetkerip beriledi'],
  ['yetkazib beradi', 'jetkerip beredi'],
  ['yetkazib', 'jetkerip'],
  ['asosiy afzalliklari', 'tiykarǵı abzallıqları'],
  ['asosiy xususiyatlari', 'tiykarǵı ózgeshelikleri'],
  ['texnik xususiyatlari', 'texnikalıq ózgeshelikleri'],
  ['ikki tomonlama', 'eki tárepleme'],
  ['sotib olish', 'satıp alıw'],
  ['sotib oling', 'satıp alıń'],
  ['sotib olishingiz', 'satıp alıwıńız'],
  ['ishlab chiqarilgan', 'islep shıǵarılǵan'],
  ['ishlab chiqarish', 'islep shıǵarıw'],
  ['ishlab chiqaruvchi', 'islep shıǵarıwshı'],
  ['shuning uchun', 'sonıń ushın'],
  ['har kuni', 'hár kúni'],
  ['har doim', 'hár dayım'],
  ['buyurtma bering', 'buyırtpa beriń'],
  ['buyurtma berish', 'buyırtpa beriw'],
  ['buyurtma qiling', 'buyırtpa beriń'],
  ["u bilan bog'lanish", 'onıń menen baylanısıw'],
  ["siz bilan bog'lanadi", 'siz benen baylanısadı'],
  ["bilan bog'lanish", 'menen baylanısıw'],
  ['u bilan', 'onıń menen'],
  ['siz bilan', 'siz benen'],
  ['qayerda ekanini', 'qay jerde ekenin'],
  ['ilova orqali', 'qosımsha arqalı'],
  ['suvga chidamli', 'suwǵa shıdamlı'],
  ['uzoq vaqt', 'uzaq waqıt'],
  ['uzoq muddat', 'uzaq múddet'],
  ['xizmat qiladi', 'xızmet etedi'],
  ['yordam beradi', 'járdem beredi'],
  ["e'tibor bering", 'itibar beriń'],
  ["to'lov qilish", 'tólew'],
  ["to'lov qilasiz", 'tóleysiz'],
  ['naqd pul', 'naq aqsha'],
  ['plastik karta', 'plastik karta'],
  ['ota-onalar', 'ata-analar'],
  ['ota-ona', 'ata-ana'],
  ['oshxona', 'as úy'],
  ['favqulodda holat', 'tótenshe jaǵday'],
  ['katta hajmli', 'úlken kólemli'],
  ['yuqori sifatli', 'joqarı sapalı'],
  ['yuqori sifat', 'joqarı sapa'],
  ['tez orada', 'tez arada'],
  ['bekor qiluvchi', 'joq etiwshi'],
  ["suv o'tkazmaydigan", 'suw ótkermeytuǵın'],
  ["suv o'tkazmaydi", 'suw ótkermeydi'],
  ['musiqa tinglash', 'muzıka tıńlaw'],
  ['bir necha', 'bir neshe'],
  ["eng yaxshi", 'eń jaqsı'],
  ["o'z vaqtida", 'óz waqtında'],
];

/** Function words and fixed forms (no suffix analysis). */
const FIXED: Record<string, string> = {
  va: 'hám', yoki: 'yamasa', uchun: 'ushın', bilan: 'menen', "bo'ylab": 'boyınsha', orqali: 'arqalı',
  kabi: 'sıyaqlı', singari: 'sıyaqlı', ham: 'de', emas: 'emes', bor: 'bar', mavjud: 'bar', "yo'q": 'joq',
  juda: 'júdá', eng: 'eń', "ko'p": 'kóp', oz: 'az', barcha: 'barlıq', hamma: 'hámme', butun: 'pútkil',
  faqat: 'tek', yana: 'jáne', endi: 'endi', hozir: 'házir', bugun: 'búgin', ertaga: 'erteń', har: 'hár',
  siz: 'siz', sizning: 'siziń', sizga: 'sizge', sizni: 'sizdi', biz: 'biz', bizning: 'biziń', bizga: 'bizge',
  u: 'ol', uning: 'onıń', unga: 'oǵan', uni: 'onı', ular: 'olar', ularning: 'olardıń', men: 'men',
  bu: 'bul', bunda: 'bunda', shu: 'usı', shunday: 'usınday', "o'sha": 'sol', qanday: 'qanday', nima: 'ne',
  nega: 'nege', qachon: 'qashan', necha: 'neshe', nechta: 'neshe', agar: 'eger', lekin: 'biraq', ammo: 'biraq',
  chunki: 'sebebi', "bo'lsa": 'bolsa', "bo'ladi": 'boladı', "bo'lib": 'bolıp', "bo'lgan": 'bolǵan',
  "bo'lishi": 'bolıwı', "bo'ling": 'bolıń', "bo'lsin": 'bolsın', qiladi: 'etedi', qiling: 'etiń',
  qilish: 'etiw', qilib: 'etip', qilingan: 'etilgen', qilinadi: 'etiledi', ekan: 'eken', ekanini: 'ekenin',
  qayerda: 'qay jerde', qayerga: 'qay jerge', keyin: 'keyin', oldin: 'aldın', avval: 'áwel', "so'ng": 'soń',
  doimo: 'hámme waqıt', doim: 'dayım', tez: 'tez', tezda: 'tezde', darhol: 'dárhal', hatto: 'hátte',
  "ya'ni": 'yaǵnıy', masalan: 'mısalı', albatta: 'álbette', shoshiling: 'asıǵıń', "shoshiling!": 'asıǵıń!',
  dona: 'dana', "so'm": 'swm', sum: 'swm', ta: 'dana', kerak: 'kerek', mumkin: 'múmkin', yaxshi: 'jaqsı',
  hamda: 'hám', "so'nggi": 'sońǵı', quvvatlash: 'zaryadlaw', "o'lchaydi": 'ólsheydi', ajoyib: 'ájayıp', "a'lo": 'ájayıp', "zo'r": 'ájayıp', mukammal: 'kámil', qulay: 'qolaylı', oson: 'ańsat',
  ichida: 'ishinde', ichiga: 'ishine', ustida: 'ústinde', ostida: 'astında', yonida: 'janında', bir: 'bir',
  ikki: 'eki', uch: 'úsh', "to'rt": 'tórt', besh: 'bes', olti: 'altı', yetti: 'jeti', sakkiz: 'segiz',
  "to'qqiz": 'toǵız', "o'n": 'on', yigirma: 'jigirma', "o'ttiz": 'otız', qirq: 'qırıq', ellik: 'eliw',
  yuz: 'júz', ming: 'mıń', million: 'million', birinchi: 'birinshi', ikkinchi: 'ekinshi', faqatgina: 'tek ǵana',
  respublika: 'respublika', "o'zbekiston": 'Ózbekstan', "qoraqalpog'iston": 'Qaraqalpaqstan',
  toshkent: 'Tashkent', nukus: 'Nókis', xorazm: 'Xorezm', samarqand: 'Samarqand', buxoro: 'Buxara',
  bepul: 'biypul', arzon: 'arzan', qimmat: 'qımbat', kafolatlangan: 'kepillengen', original: 'original', "qo'llanilishi": 'qollanılıwı', "qo'llash": 'qollanıw',
  "qo'llaniladi": 'qollanıladı', cheklangan: 'sheklengen',
  favqulodda: 'tótenshe', zamonaviy: 'zamanagóy', tabiiy: 'tábiyiy', ekologik: 'ekologiyalıq',
  universal: 'universal', professional: 'professional', avtomatik: 'avtomatlıq', elektron: 'elektron',
  smart: 'smart', mini: 'mini', maksimal: 'maksimal', minimal: 'minimal', optimal: 'optimal',
};

/** Noun / adjective stems (Uzbek → Karakalpak); suffixes are generated with Karakalpak harmony. */
const STEMS: Record<string, string> = {
  mahsulot: 'ónim', tovar: 'tawar', sifat: 'sapa', sifatli: 'sapalı', kafolat: 'kepillik', narx: 'baha',
  baho: 'baha', chegirma: 'shegirme', chegirmali: 'shegirmeli', aksiya: 'aksiya', buyurtma: 'buyırtpa',
  "to'lov": 'tólem', pul: 'pul', karta: 'karta', uy: 'úy', ofis: 'ofis', bola: 'bala', farzand: 'perzent',
  ona: 'ana', ota: 'ata', ayol: 'hayal', erkak: 'erkek', qiz: 'qız', "o'g'il": 'ul', yosh: 'jas',
  kichik: 'kishi', katta: 'úlken', yangi: 'jańa', yengil: 'jeńil', "og'ir": 'awır', kuch: 'kúsh',
  kuchli: 'kúshli', mustahkam: 'bekkem', chiroyli: 'shıraylı', "go'zal": 'gózzal', "sog'liq": 'densawlıq',
  salomatlik: 'salamatlıq', xavfsiz: 'qáwipsiz', xavf: 'qáwip', ishonchli: 'isenimli', ishonch: 'isenim',
  foyda: 'payda', foydali: 'paydalı', afzallik: 'abzallıq', asosiy: 'tiykarǵı', asos: 'tiykar',
  tarkib: 'quram', xususiyat: 'ózgeshelik', imkoniyat: 'múmkinshilik', kun: 'kún', kunlik: 'kúndelik',
  kundalik: 'kúndelik', hafta: 'hápte', oy: 'ay', yil: 'jıl', soat: 'saat', daqiqa: 'minut', minut: 'minut',
  soniya: 'sekund', vaqt: 'waqıt', muddat: 'múddet', joy: 'orın', joylashuv: 'jaylasıw', ilova: 'qosımsha',
  telefon: 'telefon', "qo'ng'iroq": 'qońıraw', xabar: 'xabar', ovoz: 'dawıs', ovozli: 'dawıslı',
  tomon: 'tárep', tomonlama: 'tárepleme', tugma: 'túyme', holat: 'jaǵday', dizayn: 'dizayn', kiyim: 'kiyim',
  poyabzal: 'ayaq kiyim', rang: 'reń', rangli: 'reńli', "o'lcham": 'ólshem', hajm: 'kólem', hajmli: 'kólemli',
  "og'irlik": 'salmaq', batareya: 'batareya', akkumulyator: 'akkumulyator', quvvat: 'quwat', zaryad: 'zaryad',
  ekran: 'ekran', displey: 'displey', suv: 'suw', chidamli: 'shıdamlı', issiq: 'ıssı', sovuq: 'suwıq',
  qish: 'qıs', yoz: 'jaz', bahor: 'báhár', kuz: 'gúz', teri: 'teri', soch: 'shash', tish: 'tis',
  "ko'z": 'kóz', "qo'l": 'qol', oyoq: 'ayaq', bosh: 'bas', tana: 'dene', inson: 'adam', odam: 'adam',
  mijoz: 'klient', xaridor: 'xarıydar', "do'kon": 'dúkan', operator: 'operator', manzil: 'mánzil',
  viloyat: 'wálayat', shahar: 'qala', tuman: 'rayon', material: 'material', metall: 'metall',
  plastik: 'plastik', "yog'och": 'aǵash', charm: 'bılǵarı', mato: 'gezleme', paxta: 'paxta', toza: 'taza',
  tozalik: 'tazalıq', xona: 'bólme', mebel: 'mebel', stol: 'stol', stul: 'stul', kreslo: 'kreslo',
  ish: 'jumıs', "o'quvchi": 'oqıwshı', maktab: 'mektep', sport: 'sport', sayohat: 'sayaxat',
  avtomobil: 'avtomobil', mashina: 'mashina', "yo'l": 'jol', aqlli: 'aqıllı', aql: 'aqıl', quloqchin: 'qulaqshın',
  quloq: 'qulaq', shovqin: 'shawqım', shovqinsiz: 'shawqımsız', simsiz: 'sımsız', sim: 'sım', kamera: 'kamera',
  rasm: 'súwret', surat: 'súwret', video: 'video', "sovg'a": 'sıylıq', bayram: 'bayram', model: 'model',
  "to'plam": 'toplam', komplekt: 'komplekt', qadoq: 'qaptama', quti: 'qutı', son: 'san', miqdor: 'muǵdar',
  yuqori: 'joqarı', past: 'tómen', tashqi: 'sırtqı', ichki: 'ishki', uzoq: 'uzaq', yaqin: 'jaqın',
  keng: 'keń', tor: 'tar', qalin: 'qalıń', yupqa: 'juqa', yumshoq: 'jumsaq', qattiq: 'qattı', issiqlik: 'ıssılıq',
  xizmat: 'xızmet', yordam: 'járdem', sabab: 'sebep', natija: 'nátiyje', usul: 'usıl', tur: 'túr', xil: 'túr',
  narsa: 'zat', buyum: 'buyım', jihoz: 'úskene', qurilma: 'úskene', moslama: 'úskene', asbob: 'ásbap',
  "o'yinchoq": 'oyınshıq', "o'yin": 'oyın', kitob: 'kitap', daftar: 'dápter', "qog'oz": 'qaǵaz', ruchka: 'ruchka',
  sumka: 'sumka', hamyon: 'hamyan', kosmetika: 'kosmetika', krem: 'krem', atir: 'atır', parfyum: 'parfyum',
  vitamin: 'vitamin', dori: 'dári', choy: 'shay', qahva: 'kofe', ovqat: 'awqat', taom: 'tamaq', non: 'nan',
  meva: 'miywe', sabzavot: 'palız ónimi', "go'sht": 'gósht', shakar: 'qant', tuz: 'duz', "yog'": 'may',
  oila: 'shańaraq', "do'st": 'dos', "sovg'alar": 'sıylıqlar', mehmon: 'miyman', bozor: 'bazar', savdo: 'sawda',
  kompaniya: 'kompaniya', brend: 'brend', sertifikat: 'sertifikat', standart: 'standart', texnologiya: 'texnologiya',
  quyosh: 'quyash', "yorug'lik": 'jaqtılıq', chiroq: 'shıraq', fonar: 'fonar', lampa: 'lampa', "o'tkir": 'ótkir',
  pichoq: 'pıshaq', idish: 'ıdıs', qozon: 'qazan', choynak: 'shaynek', stakan: 'stakan', piyola: 'kese',
  "ko'ylak": 'kóylek', shim: 'shalbar', kurtka: 'kurtka', palto: 'palto', shapka: 'shapka', "qo'lqop": 'qolǵap',
  "ko'zoynak": 'kózáynek', soatlar: 'saatlar', kafolatli: 'kepilli', bepul: 'biypul',
  maxsus: 'arnawlı', alohida: 'ayrıqsha', umumiy: 'ulıwma', oddiy: 'ápiwayı', murakkab: 'quramalı', kuchsiz: 'kúshsiz',
  yorqin: 'jarqın', qora: 'qara', oq: 'aq', qizil: 'qızıl', "ko'k": 'kók', yashil: 'jasıl', sariq: 'sarı',
  jigarrang: 'qońır', kulrang: 'sur', pushti: 'qızǵılt', binafsha: 'kúlgin', oltin: 'altın', kumush: 'gúmis',
  hayot: 'ómir', dunyo: 'dúnya', vatan: 'watan', til: 'til', ism: 'at', familiya: 'familiya', 
  ehtiyoj: 'mútájlik', talab: 'talap', taklif: 'usınıs', kafil: 'kepil', foydalanuvchi: 'paydalanıwshı',
  sozlama: 'sazlaw', funksiya: 'funkciya', rejim: 'rejim', daraja: 'dáreje', harorat: 'temperatura',
  bosim: 'basım', yurak: 'júrek', uyqu: 'uyqı', qadam: 'qádem', kaloriya: 'kaloriya', masofa: 'aralıq',
  tezlik: 'tezlik', "sig'im": 'sıyımlılıq', mustaqil: 'ǵárezsiz', sovutish: 'suwıtıw', isitish: 'jılıtıw',
  kuzatuv: 'baqlaw', stil: 'stil', uslub: 'stil', qulaylik: 'qolaylıq', nafis: 'názik', nafislik: 'náziklik',
  moy: 'may', marta: 'márte', "o'simlik": 'ósimlik', karkas: 'karkas', ekstrakt: 'ekstrakt', namlik: 'ıǵallıq',
  faol: 'aktiv', chuqur: 'tereń', tiniq: 'anıq', "to'xtovsiz": 'toqtawsız', musiqa: 'muzıka', himoya: 'qorǵaw',
  ergonomik: 'ergonomikalıq', texnologik: 'texnologiyalıq', qon: 'qan', zarba: 'soqqı', avlod: 'áwlad', korpus: 'korpus', yurak_urishi: 'júrek soǵıwı',
  kuniga: 'kúnine', haftasiga: 'háptesine', oyiga: 'ayına', yiliga: 'jılına', yangilik: 'jańalıq',
};

/** Verb stems (Uzbek → Karakalpak) used with verbal suffixes. */
const VERBS: Record<string, string> = {
  bil: 'bil', "ko'r": 'kór', ol: 'al', ber: 'ber', qil: 'et', ishla: 'isle', yetkaz: 'jetker', tanla: 'tańla',
  "bog'lan": 'baylanıs', taq: 'taq', kiy: 'kiy', yuv: 'juw', tozala: 'tazala', foydalan: 'paydalan',
  saqla: 'saqla', "o'rgan": 'úyren', sot: 'sat', tekshir: 'tekser', ishlat: 'islet', kut: 'kút', yoz: 'jaz',
  "o'qi": 'oqı', yur: 'júr', kel: 'kel', ket: 'ket', chiq: 'shıq', kir: 'kir', "qo'y": 'qoy', ishon: 'isen',
  kuzat: 'baqla', boshqar: 'basqar', "o'zgartir": 'ózgert', "o'rnat": 'ornat', ulan: 'jalǵan', ula: 'jalǵa',
  zaryadla: 'zaryadla', isit: 'jılıt', sovut: 'suwıt', yorit: 'jaqtılandır', himoyala: 'qorǵa',
  "ta'minla": 'támiyinle', oshir: 'asır', kamaytir: 'kemeyt', yaxshila: 'jaqsıla', yarat: 'jarat',
  "to'la": 'tóle', "to'lan": 'tólen', "qo'llan": 'qollan', "qo'lla": 'qollan', bajar: 'orınla', yop: 'jap',
  och: 'ash', "o't": 'ót', boshla: 'basla', tugat: 'tawsıl', tuga: 'tawsıl', qoldir: 'qaldır', qol: 'qal',
  tayyorla: 'tayarla', pishir: 'pisir', ich: 'ish', ye: 'je', uxla: 'uyıqla', "o'yna": 'oyna', yoq: 'unaw',
  yoqtir: 'jaqsı kór', tavsiya_et: 'usın', ayt: 'ayt', "so'ra": 'sora', tushun: 'túsin', top: 'tap',
  ishlab_chiqar: 'islep shıǵar', kuzatil: 'baqlan', yetkazil: 'jetkeril', beril: 'beril', qilin: 'etil',
  "bo'l": 'bol', tur: 'tur', yashir: 'jasır', "yig'": 'jıy', sana: 'sana', "o'lcha": 'ólshe', surt: 'súrt', tingla: 'tıńla', "o'tkaz": 'ótker', himoyala_: 'qorǵa', sep: 'sep', aralashtir: 'aralastır',
};

const BACK_VOWELS = 'aıou';
const FRONT_VOWELS = 'áeióú';
const VOWELS = BACK_VOWELS + FRONT_VOWELS;
const VOICELESS_END = /(p|t|k|q|s|f|x|h|sh|ch|c)$/;

function isFront(word: string): boolean {
  for (let i = word.length - 1; i >= 0; i--) {
    const ch = word[i];
    if (FRONT_VOWELS.includes(ch)) return true;
    if (BACK_VOWELS.includes(ch)) return false;
  }
  return false;
}
const endsWithVowel = (w: string) => VOWELS.includes(w[w.length - 1] ?? '');
const endsVoiceless = (w: string) => VOICELESS_END.test(w);
const endsNasal = (w: string) => /[mnń]$/.test(w);
const pick = (w: string, back: string, front: string) => (isFront(w) ? front : back);

/** Intervocalic voicing before a vowel-initial suffix: taq+ıw → taǵıw, kitap+ı → kitabı. */
function voiceBeforeVowel(w: string): string {
  if (/[^aıouáeióú]q$/.test(w) || /[aıouáeióú]q$/.test(w)) return w.slice(0, -1) + 'ǵ';
  if (/k$/.test(w) && !/kk$/.test(w)) return w.slice(0, -1) + 'g';
  if (/p$/.test(w)) return w.slice(0, -1) + 'b';
  return w;
}

type Tag =
  | 'PL' | 'P1SG' | 'P2SG' | 'P3' | 'P1PL' | 'P2PL' | 'GEN' | 'ACC' | 'DAT' | 'LOC' | 'ABL' | 'LOCADJ'
  | 'LIK' | 'LI' | 'SIZ' | 'CHA' | 'TERM';

function addNominal(w: string, tag: Tag, prev: Tag | null): string {
  const afterP3 = prev === 'P3';
  switch (tag) {
    case 'PL':
      return w + pick(w, 'lar', 'ler');
    case 'P1SG':
      return endsWithVowel(w) ? w + 'm' : voiceBeforeVowel(w) + pick(w, 'ım', 'im');
    case 'P2SG':
      return endsWithVowel(w) ? w + 'ń' : voiceBeforeVowel(w) + pick(w, 'ıń', 'iń');
    case 'P3':
      return endsWithVowel(w) ? w + pick(w, 'sı', 'si') : voiceBeforeVowel(w) + pick(w, 'ı', 'i');
    case 'P1PL':
      return endsWithVowel(w) ? w + pick(w, 'mız', 'miz') : voiceBeforeVowel(w) + pick(w, 'ımız', 'imiz');
    case 'P2PL':
      return endsWithVowel(w) ? w + pick(w, 'ńız', 'ńiz') : voiceBeforeVowel(w) + pick(w, 'ıńız', 'ińiz');
    case 'GEN':
      if (afterP3 || endsWithVowel(w)) return w + pick(w, 'nıń', 'niń');
      return w + (endsVoiceless(w) ? pick(w, 'tıń', 'tiń') : pick(w, 'dıń', 'diń'));
    case 'ACC':
      if (afterP3) return w + 'n';
      if (endsWithVowel(w)) return w + pick(w, 'nı', 'ni');
      return w + (endsVoiceless(w) ? pick(w, 'tı', 'ti') : pick(w, 'dı', 'di'));
    case 'DAT':
      if (afterP3) return w + pick(w, 'na', 'ne');
      return w + (endsVoiceless(w) ? pick(w, 'qa', 'ke') : pick(w, 'ǵa', 'ge'));
    case 'LOC':
      if (afterP3) return w + pick(w, 'nda', 'nde');
      return w + (endsVoiceless(w) ? pick(w, 'ta', 'te') : pick(w, 'da', 'de'));
    case 'LOCADJ':
      if (afterP3) return w + pick(w, 'ndaǵı', 'ndegi');
      return w + (endsVoiceless(w) ? pick(w, 'taǵı', 'tegi') : pick(w, 'daǵı', 'degi'));
    case 'ABL':
      if (afterP3) return w + pick(w, 'nan', 'nen');
      if (endsNasal(w)) return w + pick(w, 'nan', 'nen');
      return w + (endsVoiceless(w) ? pick(w, 'tan', 'ten') : pick(w, 'dan', 'den'));
    case 'LIK':
      return w + pick(w, 'lıq', 'lik');
    case 'LI':
      return w + pick(w, 'lı', 'li');
    case 'SIZ':
      return w + pick(w, 'sız', 'siz');
    case 'CHA':
      return w + pick(w, 'sha', 'she');
    case 'TERM':
      return addNominal(w, 'DAT', prev) + ' shekem';
  }
}

/** Uzbek nominal suffixes → tag sequences (longest first). */
const UZ_NOMINAL_SUFFIXES: Array<[string, Tag[]]> = [
  ['larimizni', ['PL', 'P1PL', 'ACC']], ['larimizga', ['PL', 'P1PL', 'DAT']], ['larimizdan', ['PL', 'P1PL', 'ABL']],
  ['laringizni', ['PL', 'P2PL', 'ACC']], ['laringizga', ['PL', 'P2PL', 'DAT']], ['larimiz', ['PL', 'P1PL']],
  ['laringiz', ['PL', 'P2PL']], ['larini', ['PL', 'P3', 'ACC']], ['lariga', ['PL', 'P3', 'DAT']],
  ['larida', ['PL', 'P3', 'LOC']], ['laridan', ['PL', 'P3', 'ABL']], ['larining', ['PL', 'P3', 'GEN']],
  ['lari', ['PL', 'P3']], ['larning', ['PL', 'GEN']], ['larni', ['PL', 'ACC']], ['larga', ['PL', 'DAT']],
  ['larda', ['PL', 'LOC']], ['lardan', ['PL', 'ABL']], ['lardagi', ['PL', 'LOCADJ']], ['lar', ['PL']],
  ['imizni', ['P1PL', 'ACC']], ['imizga', ['P1PL', 'DAT']], ['imizda', ['P1PL', 'LOC']], ['imizdan', ['P1PL', 'ABL']],
  ['imiz', ['P1PL']], ['mizni', ['P1PL', 'ACC']], ['mizga', ['P1PL', 'DAT']], ['miz', ['P1PL']],
  ['ingizni', ['P2PL', 'ACC']], ['ingizga', ['P2PL', 'DAT']], ['ingizda', ['P2PL', 'LOC']], ['ingizdan', ['P2PL', 'ABL']],
  ['ingizning', ['P2PL', 'GEN']], ['ingiz', ['P2PL']], ['ngizni', ['P2PL', 'ACC']], ['ngizga', ['P2PL', 'DAT']],
  ['ngiz', ['P2PL']], ['ining', ['P3', 'GEN']], ['ini', ['P3', 'ACC']], ['iga', ['P3', 'DAT']], ['ida', ['P3', 'LOC']],
  ['idagi', ['P3', 'LOCADJ']], ['idan', ['P3', 'ABL']], ['sining', ['P3', 'GEN']], ['sini', ['P3', 'ACC']],
  ['siga', ['P3', 'DAT']], ['sida', ['P3', 'LOC']], ['sidan', ['P3', 'ABL']], ['si', ['P3']],
  ['likni', ['LIK', 'ACC']], ['likka', ['LIK', 'DAT']], ['likda', ['LIK', 'LOC']], ['likdan', ['LIK', 'ABL']],
  ['liklari', ['LIK', 'PL', 'P3']], ['liklar', ['LIK', 'PL']], ['ligi', ['LIK', 'P3']], ['ligini', ['LIK', 'P3', 'ACC']],
  ['gacha', ['TERM']], ['kacha', ['TERM']], ['qacha', ['TERM']], ['larigacha', ['PL', 'P3', 'TERM']],
  ['lik', ['LIK']], ['siz', ['SIZ']], ['li', ['LI']], ['cha', ['CHA']],
  ['ning', ['GEN']], ['dagi', ['LOCADJ']], ['dan', ['ABL']], ['tan', ['ABL']], ['ni', ['ACC']],
  ['ga', ['DAT']], ['ka', ['DAT']], ['qa', ['DAT']], ['da', ['LOC']], ['ta', ['LOC']],
  ['im', ['P1SG']], ['ing', ['P2SG']], ['m', ['P1SG']], ['i', ['P3']],
];

function applyTags(stem: string, tags: Tag[]): string {
  let w = stem;
  let prev: Tag | null = null;
  for (const tag of tags) {
    w = addNominal(w, tag, prev);
    prev = tag;
  }
  return w;
}

/** Verbal forms: -ish (verbal noun, + cases/possessives), -adi/-ydi, -ing, -ib, -gan, -gach, -sa, -masdan. */
function translateVerb(word: string): string | null {
  const forms: Array<[RegExp, (k: string) => string]> = [
    [/^(.+?)(i)?shingiz$/, k => verbNoun(k) + pick(k, 'ıńız', 'ińiz')],
    [/^(.+?)(i)?shga$/, k => verbNoun(k) + pick(k, 'ǵa', 'ge')],
    [/^(.+?)(i)?shni$/, k => verbNoun(k) + pick(k, 'dı', 'di')],
    [/^(.+?)(i)?shda$/, k => verbNoun(k) + pick(k, 'da', 'de')],
    [/^(.+?)(i)?shdan$/, k => verbNoun(k) + pick(k, 'dan', 'den')],
    [/^(.+?)(i)?shi$/, k => verbNoun(k) + pick(k, 'ı', 'i')],
    [/^(.+?)(i)?sh$/, k => verbNoun(k)],
    [/^(.+?)(a|y)dilar$/, k => present(k) + pick(k, 'lar', 'ler')],
    [/^(.+?)(a|y)di$/, k => present(k)],
    [/^(.+?)(a|y)miz$/, k => presentStem(k) + pick(k, 'mız', 'miz')],
    [/^(.+?)(a|y)siz$/, k => presentStem(k) + pick(k, 'sız', 'siz')],
    [/^(.+?)(i)?ng$/, k => (endsWithVowel(k) ? k + 'ń' : voiceBeforeVowel(k) + pick(k, 'ıń', 'iń'))],
    [/^(.+?)(i)?b$/, k => (endsWithVowel(k) ? k + 'p' : voiceBeforeVowel(k) + pick(k, 'ıp', 'ip'))],
    [/^(.+?)(g|k|q)an$/, k => k + (endsVoiceless(k) ? pick(k, 'qan', 'ken') : pick(k, 'ǵan', 'gen'))],
    [/^(.+?)(g|k|q)ach$/, k => k + (endsVoiceless(k) ? pick(k, 'qannan keyin', 'kennen keyin') : pick(k, 'ǵannan keyin', 'gennen keyin'))],
    [/^(.+?)sa$/, k => k + pick(k, 'sa', 'se')],
    [/^(.+?)masdan$/, k => k + pick(k, 'mastan', 'mesten')],
    [/^(.+?)maydi$/, k => k + pick(k, 'maydı', 'meydi')],
  ];
  for (const [re, build] of forms) {
    const m = word.match(re);
    if (!m) continue;
    const kaa = VERBS[m[1]];
    if (kaa) return build(kaa);
  }
  return null;
}
function verbNoun(k: string): string {
  return endsWithVowel(k) ? k + 'w' : voiceBeforeVowel(k) + pick(k, 'ıw', 'iw');
}
function presentStem(k: string): string {
  return endsWithVowel(k) ? k + 'y' : voiceBeforeVowel(k) + pick(k, 'a', 'e');
}
function present(k: string): string {
  return endsWithVowel(k) ? k + pick(k, 'ydı', 'ydi') : voiceBeforeVowel(k) + pick(k, 'adı', 'edi');
}

/** Orthographic fallback for words the vocabulary does not know. */
const LOANWORD_HINT = /(f|v|c|ts|ion|izm|ent|ator|tor|al|ik|ika|ura|or|er)$|^(foto|tele|avto|elektr|mikro|super|ultra|pro)/;
function orthographicFallback(word: string): string {
  let w = word.replace(/o'/g, 'ó').replace(/g'/g, 'ǵ').replace(/u'/g, 'ú');
  w = w.replace(/ng(?=$|[^aeiouóúıá])/g, 'ń');
  const hasFront = /[eóúá]/.test(w);
  // Participles: -langan / -lgan / -gan  →  -lanǵan / -lengen
  if (/gan$/.test(w)) w = isFront(w) ? w.replace(/lan(gan)$/, 'lengen').replace(/gan$/, 'gen') : w.replace(/gan$/, 'ǵan');
  const nativeLooking = /[qxǵó]|sh|ch|ń/.test(w);
  if (!hasFront && nativeLooking && /[aou]/.test(w) && !LOANWORD_HINT.test(w) && !/[fvcy]/.test(w)) {
    w = w.replace(/i/g, 'ı');
  }
  return w;
}

function translateStemmed(lower: string): string | null {
  if (FIXED[lower]) return FIXED[lower];
  if (STEMS[lower]) return STEMS[lower];
  const verb = translateVerb(lower);
  if (verb) return verb;
  // Longest known stem + a fully recognised Uzbek suffix chain
  for (let cut = lower.length - 1; cut >= 2; cut--) {
    const stem = lower.slice(0, cut);
    const rest = lower.slice(cut);
    const kaaStem = STEMS[stem];
    if (!kaaStem) continue;
    const suffix = UZ_NOMINAL_SUFFIXES.find(([s]) => s === rest);
    if (suffix) return applyTags(kaaStem, suffix[1]);
  }
  return null;
}

function matchCase(source: string, target: string): string {
  if (!target) return target;
  const letters = source.replace(/[^A-Za-zÀ-ÿ']/g, '');
  if (letters.length > 1 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) {
    return target.toLocaleUpperCase('tr').replace(/İ/g, 'I');
  }
  if (/^[A-ZÀ-Ý]/.test(source)) return target.charAt(0).toUpperCase() + target.slice(1);
  return target;
}

function translateWord(token: string): string {
  const lower = token.toLowerCase();
  if (!/[a-z]/.test(lower)) return token;
  // Keep codes, models and latin brand words with digits (4G, GPS, iPhone 15)
  if (/\d/.test(lower) || (token.length > 1 && token === token.toUpperCase() && token.length <= 5)) return token;
  if (/^[A-Za-z]+$/.test(token) && /[a-z][A-Z]/.test(token)) return token; // AirSound, iPhone
  const hyphenParts = lower.split('-');
  if (hyphenParts.length > 1) {
    return token
      .split('-')
      .map(part => translateWord(part))
      .join('-');
  }
  const known = translateStemmed(lower);
  return matchCase(token, known ?? orthographicFallback(lower));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
const WORD_CHARS = "A-Za-z'À-ÿĀ-ž";
const PHRASE_REGEXES = PHRASES.map(([uz, kaa]) => ({
  re: new RegExp(`(^|[^${WORD_CHARS}])(${escapeRegExp(uz)})(?=$|[^${WORD_CHARS}])`, 'gi'),
  kaa,
}));

const PROTECT_OPEN = '\u0001';
const PROTECT_CLOSE = '\u0002';

/**
 * Translates an Uzbek (Latin) product text into Karakalpak (Latin).
 * Line breaks, bullets, punctuation, numbers and brand/model codes are preserved.
 */
export function translateUzToKaa(input: string | null | undefined): string {
  if (!input) return '';
  let text = String(input).replace(APOSTROPHES, "'");
  // Phrases first; translated chunks are protected from the word pass
  const protectedChunks: string[] = [];
  for (const { re, kaa } of PHRASE_REGEXES) {
    text = text.replace(re, (_m, pre: string, src: string) => {
      protectedChunks.push(matchCase(src, kaa));
      return `${pre}${PROTECT_OPEN}${protectedChunks.length - 1}${PROTECT_CLOSE}`;
    });
  }
  // Word pass on everything that is not a protected chunk
  text = text.replace(new RegExp(`[${WORD_CHARS}]+`, 'g'), token => {
    const cleaned = token.replace(/^'+|'+$/g, '');
    if (!cleaned) return token;
    const lead = token.slice(0, token.indexOf(cleaned));
    const trail = token.slice(token.indexOf(cleaned) + cleaned.length);
    return lead + translateWord(cleaned) + trail;
  });
  return text.replace(new RegExp(`${PROTECT_OPEN}(\\d+)${PROTECT_CLOSE}`, 'g'), (_m, i: string) => protectedChunks[Number(i)] ?? '');
}

/** Source fingerprint: a stored translation stays valid only while the Uzbek product text is unchanged. */
export function kaaSourceKey(title: string | null | undefined, description: string | null | undefined): string {
  const src = `${(title || '').trim()}\n${(description || '').trim()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < src.length; i++) {
    const c = src.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 + c, 0x5bd1e995) >>> 0;
  }
  return `${src.length.toString(36)}-${h1.toString(36)}-${h2.toString(36)}`;
}

/**
 * Karakalpak product texts for an owner-stream landing: the stored (possibly admin-edited) translation
 * while the Uzbek product text is unchanged, otherwise a fresh automatic translation.
 */
export function resolveKaaProductTexts(
  stream: { kaaTitle?: string | null; kaaDescription?: string | null; kaaSourceKey?: string | null },
  product: { title?: string | null; description?: string | null }
): { title: string; description: string } {
  const key = kaaSourceKey(product.title, product.description);
  if (stream.kaaSourceKey === key && (stream.kaaTitle || '').trim()) {
    return { title: stream.kaaTitle!.trim(), description: (stream.kaaDescription || '').trim() };
  }
  return { title: translateUzToKaa(product.title), description: translateUzToKaa(product.description) };
}
