# Internetga joylash: Render.com + Supabase

Bu loyiha **Render.com** (server) va **Supabase** (PostgreSQL bazasi va rasm/video saqlash) yordamida bepul ishlaydi.

> Neon.tech bazasini ham ishlatish mumkin. Lekin rasmlar uchun baribir Supabase Storage kerak bo'ladi, shuning uchun eng oson yo'li ikkalasi uchun ham Supabase.

---

## 1-qadam. Supabase loyihasini ochish

1. https://supabase.com saytida ro'yxatdan o'ting va **New project** tugmasini bosing.
2. Nom kiriting, **Database Password** yarating (uni saqlab qo'ying!), Region sifatida **Central EU (Frankfurt)** ni tanlang.
3. Loyiha tayyor bo'lgach, yuqoridagi **Connect** tugmasini bosing, **Session pooler** ni tanlang va URI'ni nusxalang:
   ```
   postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-0-eu-central-1.pooler.supabase.com:5432/postgres
   ```
   `[YOUR-PASSWORD]` o'rniga 2-bandda yaratgan parolingizni yozing. Bu sizning **DATABASE_URL** qiymatingiz.
   > ⚠️ "Direct connection" emas, aynan **Session pooler** ni oling: Render IPv6'ni qo'llamaydi.
4. **Project Settings → API Keys** bo'limidan quyidagilarni oling:
   - **Project URL** (`https://abcdefgh.supabase.co`): bu **SUPABASE_URL**
   - **service_role** (secret) kaliti: bu **SUPABASE_SERVICE_ROLE_KEY**
   > ⚠️ `service_role` kaliti maxfiy. Uni hech kimga bermang va GitHub'ga yuklamang.

`uploads` nomli bucket'ni (rasmlar papkasi) yaratish shart emas: server birinchi rasm yuklanganda uni o'zi yaratadi.

## 2-qadam. Bazada jadvallarni yaratish

Bu bir martalik ish. Kompyuteringizda Node.js 20+ o'rnatilgan bo'lishi kerak.

```bash
npm install
```

Loyiha papkasida `.env` faylini yarating (`.env.example` dan nusxa oling) va unga `DATABASE_URL` ni yozing. Keyin:

```bash
npm run db:push
```

Agar "Changes applied" yozuvi chiqsa, jadvallar tayyor.

**Ixtiyoriy:** namuna mahsulotlar va do'konlarni qo'shish uchun:

```bash
npm run db:seed
```

> Kompyuterda bu buyruqlarni ishlatish imkoni bo'lmasa, ularni Render'da bir marta ishga tushirish ham mumkin. Buning uchun Render'dagi **Build Command** ni vaqtincha `npm install --include=dev && npm run db:push && npm run build` qilib qo'ying.

## 3-qadam. Loyihani GitHub'ga yuklash

1. https://github.com/new sahifasida yangi repozitoriy oching (**Private** tavsiya etiladi).
2. Shu papkadagi barcha fayllarni yuklang. `.env` fayli `.gitignore` ichida bo'lgani uchun avtomatik ravishda yuklanmaydi. Bu to'g'ri, shunday bo'lishi kerak.

## 4-qadam. Render.com'da deploy qilish

1. https://render.com saytida GitHub orqali ro'yxatdan o'ting.
2. **New → Blueprint** ni tanlang va repozitoriyingizni ulang. Render `render.yaml` faylini o'zi topadi va barcha sozlamalarni qo'yadi.
   *Yoki qo'lda* **New → Web Service** ni tanlab, quyidagilarni kiriting:
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Instance type:** Free
3. **Environment** bo'limiga quyidagilarni kiriting:

| Kalit | Qiymat |
|---|---|
| `DATABASE_URL` | Supabase'dan olingan Session pooler URI |
| `SUPER_ADMIN_EMAIL` | sizning emailingiz |
| `SUPER_ADMIN_USERNAME` | masalan `superadmin` |
| `SUPER_ADMIN_PASSWORD` | **kuchli** parol (kamida 12 belgi) |
| `SUPABASE_URL` | `https://xxxx.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role kaliti |
| `APP_URL` | `https://<servis-nomi>.onrender.com` |
| `META_PIXEL_ID`, `META_CAPI_TOKEN` | ixtiyoriy — `/admin` → "Meta integratsiyasi" maydoni bo‘sh bo‘lsa ishlatiladi; server CAPI "Jonli rejim" yoqilganda yuboriladi |
| `META_TEST_EVENT_CODE` | ixtiyoriy — faqat Events Manager → Test Events orqali tekshirish paytida |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | ixtiyoriy |

4. **Deploy** tugmasini bosing. 3–5 daqiqadan keyin sayt `https://<servis-nomi>.onrender.com` manzilida ochiladi.

## 5-qadam. Tekshirish

- `https://<sayt>/api/health` manzili `{"status":"ok"}` qaytarishi kerak.
- Bosh sahifada **Ctrl + Shift + A** ni bosing (yoki footerni 5 marta bosing). Login oynasi ochiladi: unga `SUPER_ADMIN_USERNAME` va `SUPER_ADMIN_PASSWORD` ni kiriting.
- Admin paneldan mahsulot yarating, rasm yuklang va **e'lon qiling**. Bosh sahifa (`https://<sayt>/`) katalog bo'lib ochiladi. Mahsulotning katalog sahifasi `https://<sayt>/shop/product/<slug>`, target reklama landingi esa `https://<sayt>/promo/<slug>` manzilida. Eski `/p/<slug>` va `/?p=<slug>` havolalari avtomatik `/promo/<slug>` ga o'tadi.
- Sayt nomi, logotip va brauzer sarlavhasi: **Admin → Sozlamalar → Sayt nomi va brend**. Barcha havolalar sayt ochilgan domendan avtomatik yasaladi.

---

## Muhim eslatmalar

- **Render'ning bepul serveri** 15 daqiqa so'rov kelmasa uxlab qoladi. Undan keyin birinchi ochilish 30–60 soniya oladi. Buning oldini olish uchun https://uptimerobot.com saytida har 10 daqiqada `/api/health` manzilini tekshiradigan bepul monitor qo'yish mumkin.
- **Supabase'ning bepul loyihasi** 7 kun umuman ishlatilmasa pauza qilinadi. Supabase panelidan uni qayta yoqish mumkin.
- **Admin paneldagi Telegram sozlamalari** `.env` fayliga yoziladi va Render qayta ishga tushganda o'chib ketadi. Telegram token va chat ID'ni Render'ning **Environment** bo'limiga kiriting.
- **Subdomenlar** (`smart-soat.domen.uz`) faqat o'z domeningiz bo'lsa ishlaydi. Buning uchun Cloudflare'da `*` CNAME yozuvini `<servis>.onrender.com` ga yo'naltirasiz va Render'da Custom Domain sifatida `*.domen.uz` ni qo'shasiz. Bepul domenda `/promo/<slug>` ko'rinishidagi manzillar ishlaydi.
- Demo operator (`operator1`) hisobi production rejimida yaratilmaydi, chunki uning paroli ochiq. Uni ataylab yaratish kerak bo'lsa, `SEED_DEMO_OPERATOR=true` qiymatini qo'ying.
