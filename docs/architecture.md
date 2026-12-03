# معماری TICKETFARSI

نسخه ۱ — پایان فاز ۱.

## ۱. نمای کلی

یک اپلیکیشن full-stack مبتنی بر Next.js App Router. بک‌اند جداگانه وجود ندارد.

```
UI (Server / Client Components)
        ↓
Server Actions / Route Handlers     ورودی، auth، validation
        ↓
Service Layer                       قوانین کسب‌وکار، transaction
        ↓
Repository Layer                    کوئری‌های Prisma
        ↓
PostgreSQL
```

- **Server Component پیش‌فرض.** Client Component فقط برای تعامل مرورگری.
- **Server Action** برای mutation فرم‌ها. **Route Handler** فقط برای دانلود/آپلود فایل، health check و webhook آینده.
- اعتبارسنجی با Zod؛ همان اسکیما سمت کلاینت و سرور. اعتبار نهایی همیشه سرور است.
- دسترسی به دیتابیس فقط در Repository. سرویس‌ها با Prisma مستقیم حرف نمی‌زنند.
- خطاهای قابل نمایش با یک نوع مرکزی و کلید ترجمه؛ جزئیات داخلی به کاربر نمی‌رسد.

## ۲. مرزهای فاز ۱

پیاده‌سازی‌شده:

- Next.js 16.5.0، React 19، TypeScript strict
- Tailwind CSS v4 با توکن‌های semantic در `src/app/globals.css`
- ESLint + Prettier
- اعتبارسنجی متغیرهای محیطی با Zod
- `/api/health`

پیاده‌سازی‌نشده (عمداً): دیتابیس، i18n، احراز هویت، RBAC، تیکت، آپلود، اعلان، داکر.

## ۳. تصمیم احراز هویت (قطعی)

- **Auth.js v4 (`next-auth@4.24.15`)** انتخاب شده است. نسخه ۵ در زمان تصمیم همچنان beta بود و طبق قواعد پروژه استفاده نمی‌شود.
- Auth.js v4 در حالت نگهداری (maintenance) است؛ این یک انتخاب آگاهانه برای پایداری است، نه غفلت. ارتقا به v5 یا جایگزینی کتابخانه بدون تایید صریح انجام نمی‌شود.
- پرووایدر `Credentials` فقط با `session.strategy: "jwt"` کار می‌کند؛ پس session مدیریت‌شده Auth.js به‌صورت JWT رمزنگاری‌شده در کوکی `httpOnly` است. session اختصاصی ساخته نمی‌شود.
- Prisma Adapter فعلاً استفاده نمی‌شود: با Credentials + JWT بی‌استفاده است و سازگاری رسمی آن با Prisma 7 اعلام نشده. هنگام افزودن OAuth اضافه می‌شود.
- دو پرووایدر جدا: `password` و `otp`. جریان OTP (تولید، هش، انقضا، تلاش، cooldown، ارسال) در `src/lib/otp` و خارج از Auth.js می‌ماند؛ پرووایدر OTP فقط `OtpService.verify` را صدا می‌زند.
- Email Provider خود Auth.js فعال نمی‌شود؛ با Credentials + JWT ترکیب نمی‌شود و کنترل لازم برای OTP دوزبانه را نمی‌دهد.

## ۴. تصمیم‌های نسخه

| مورد            | نسخه    | دلیل                                           |
| --------------- | ------- | ---------------------------------------------- |
| Next.js         | 16.5.0  | نسخه پایدار App Router                         |
| TypeScript      | 5.9.3   | `eslint-config-next` نسخه `<6.1.0` را می‌پذیرد |
| ESLint          | 9.39.5  | سازگاری با flat config موجود                   |
| Tailwind        | 4.3.5   | نسخه پایدار v4، پیکربندی CSS-first             |
| Prisma (فاز ۲)  | 7.10.1  | تگ `latest` نسخه ۸ است ولی RC                  |
| Auth.js (فاز ۴) | 4.24.15 | تنها نسخه پایدار                               |

## ۵. طراحی بصری

- توکن‌های رنگ semantic: `background`, `surface`, `surface-muted`, `foreground`, `muted`, `border`, `primary`, `danger`, `success`, `warning`, `ring`.
- کامپوننت‌ها از utilityهای تولیدشده استفاده می‌کنند (`bg-surface`, `text-muted`, ...)؛ رنگ خام در کامپوننت hardcode نمی‌شود.
- dark mode فعلاً بر اساس `prefers-color-scheme`؛ سوییچ کاربر در فاز ۳ با `next-themes` اضافه می‌شود.
- جهت RTL/LTR و locale در فاز ۳.

## ۶. قالب لایه‌ها (فازهای بعد)

```
src/
  app/            مسیرها و route handlerها
  actions/        Server Actionهای نازک
  components/     ui، layout، tickets، forms، charts
  lib/
    auth/         پیکربندی Auth.js، guardها، permissions
    otp/          production, hashing, channels, providers
    repositories/ دسترسی داده
    services/     قوانین کسب‌وکار
    validation/   اسکیماهای Zod
    db.ts         Prisma client
```

پوشه‌ها فقط وقتی ساخته می‌شوند که کد واقعی داشته باشند.
