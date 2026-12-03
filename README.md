# ONLINE MARKET SHOP

> 🚀 **Internetga joylash (Render.com + Supabase):** [DEPLOY.md](./DEPLOY.md) faylini o'qing.

Ko'p mahsulotli savdo va Meta reklama boshqaruv platformasi (Multi-product Sales & Meta Ads Management Platform).

Barcha foydalanuvchi interfeysi **O'zbek tili (Lotin alifbosi)** da yaratilgan.

---

## 1. Loyiha Haqida

**ONLINE MARKET SHOP** — bu bir sahifali oddiy lending emas, balki to'liq ko'p mahsulotli tijorat va reklama boshqaruv ekotizimi hisoblanadi:
1. **Har bir mahsulot uchun alohida unikal subdomen** (masalan: `smart-soat.market.uz`, `simsiz-quloqchin.market.uz`, `mebel.market.uz`).
2. **9:16 Mobil-birinchi (Mobile-First) yuqori konversiyali xarid sahifalari**:
   - To'q qora fakturali fon (`#07080b`), oltinrang sariq va to'q sariq aksentlar.
   - Yashil chegirma maydoni va qizil chizilgan eski narx.
   - Haqiqiy vaqt taymeri (Countdown) — sahifa yangilanganda qayta boshlanmaydi.
   - O'zbekiston `+998` maskali va serverda tekshiriluvchi buyurtma shakli.
   - Spamdan himoya (Honeypot) va IP cheklov (Rate limiting).
3. **Markaziy Xavfsiz Admin Paneli (`admin.market.uz`)**:
   - 10 ta to'liq boshqaruv bo'limi.
   - Ko'p darajali ma'murlar va **Granulyar RBAC** ruxsatlar tizimi (Mahsulotlar, Buyurtmalar, Adminlar, Reklama, Sozlamalar, Audit).
   - SUPER_ADMIN hisobini o'chirish yoki huquqini pasaytirishdan qat'iy himoya.
4. **Meta Ads & Conversions API (CAPI) Integratsiyasi**:
   - 11 bosqichli xavfsiz reklama yaratish ustasi (Wizard).
   - Byudjet xavfsizligi: Tasdiqsiz hech qachon pul sarflanmaydi, barcha yangi kampaniyalar `PAUSED` holatida ochiladi.
   - Meta Pixel va Conversions API yordamida `event_id` orqali konversiyalarni brauzer va server darajasida deduplikatsiya qilish.
5. **Markaziy PostgreSQL Ma'lumotlar Bazasi va Audit Tarixi**:
   - Drizzle ORM va Cloud SQL (PostgreSQL).
   - Tarixiy buyurtmalarda mahsulot narxi va nomining doimiy snapshotlari (mahsulot o'chirilsa ham buyurtma o'chmaydi).

---

## 2. Texnologik Stek

- **Frontend**: React 19, TypeScript, Tailwind CSS, Lucide Icons, Canvas Confetti.
- **Backend**: Node.js, Express, tsx.
- **Ma'lumotlar Bazasi**: PostgreSQL (Cloud SQL Developer Edition) va Drizzle ORM.
- **Tahliliy Grafika**: Recharts (kunlik lidlar dinamikasi va reklama xarajatlari).
- **Reklama API**: Meta Marketing API v19.0, Meta Pixel, Meta Conversions API (CAPI).
- **Xavfsizlik**: Bcrypt parol heshlash, HTTP-only xavfsiz sessiyalar, Granulyar RBAC, CSRF/Honeypot spam filtrlash.

---

## 3. Subdomenlar va Wildcard DNS Infratuzilmasi

Loyiha to'liq **hostname-based routing** asosida ishlaydi:
- `admin.domen.uz` → Admin boshqaruv paneli.
- `{slug}.domen.uz` → Mahsulot landing sahifasi (masalan, `smart-soat.domen.uz`).
- Zaxiralangan tizim subdomenlari: `admin`, `api`, `www`, `app`, `mail`, `auth`, `cdn`.

### Wildcard SSL/DNS Tavsiyalari:
1. **Cloudflare DNS**: `*.domen.uz` CNAME yozuvini ilova URL manziliga yo'naltiring. Cloudflare avtomatik bepul Wildcard SSL sertifikatini beradi.
2. **Nginx Reverse Proxy**: Barcha `*.domen.uz` so'rovlarini 3000-portga proksilaydi:
   ```nginx
   server {
       server_name *.onlinemarket.uz;
       location / {
           proxy_pass http://localhost:3000;
           proxy_set_header Host $host;
           proxy_set_header X-Forwarded-For $remote_addr;
       }
   }
   ```
3. **Sinov / Fallback rejimi**: Agar tashqi Wildcard DNS sozlanmagan bo'lsa, platforma avtomatik ravishda `/promo/{slug}` (target landing) va `/shop/product/{slug}` (katalog) manzillarini ishlatadi; eski `/?p={slug}` va `/p/{slug}` havolalari ham ishlaydi.

---

## 4. Boshlang'ich Kirish Ma'lumotlari (Seed Data)

`npm run db:seed` buyrug'i bilan dastlabki hisoblar yaratiladi. Bosh administrator login/paroli `SUPER_ADMIN_*` environment o'zgaruvchilaridan olinadi (quyidagi jadval faqat namuna). `operator1` faqat lokal rejimda yaratiladi:

| Foydalanuvchi | Login | Parol | Roli |
|---|---|---|---|
| **Bosh Administrator** | `superadmin` | `Admin2026!Pass` | `SUPER_ADMIN` (To'liq huquq) |
| **Operator** | `operator1` | `Operator2026!Pass` | `OPERATOR` (Faqat buyurtmalar) |

---

## 5. Avtomatlashtirilgan Testlarni Ishga Tushirish

Barcha 13 ta xavfsizlik, RBAC, mahsulot va buyurtma testlarini tekshirish uchun:
```bash
npx tsx src/server/tests/platform.test.ts
```

Natija:
- Super Admin autentifikatsiyasi va bcrypt heshlash: **PASS**
- Granulyar RBAC ruxsatlari: **PASS**
- Operator cheklovlari: **PASS**
- Mahsulotlar va unikal subdomenlar: **PASS**
- Narx va snapshot muzlatilishi: **PASS**
- UTM parametrlarining to'liq saqlanishi: **PASS**
- Meta reklama byudjeti xavfsizlik tasdig'i: **PASS**
- Yangi kampaniyalarning PAUSED holatida ochilishi: **PASS**

---

## 6. Kelgusi Telegram Bot Integratsiyasi

Tizimda `NotificationService` moduli mavjud (`src/server/telegramService.ts`). Telegram bot tokeni va chat ID `.env` fayliga kiritilganda, buyurtmalar avtomatik Telegram guruhiga yuboriladi. Agar Telegram sozlanmagan bo'lsa ham, barcha buyurtmalar PostgreSQL bazasida mustaqil va uzluksiz saqlanadi.
