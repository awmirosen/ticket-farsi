# TICKETFARSI

سیستم مدیریت تیکت و پشتیبانی دوزبانه (فارسی / انگلیسی).

> وضعیت: **فاز ۴ — احراز هویت با رمز عبور و OTP**. RBAC، مدیریت کاربران و تیکتینگ در فازهای بعدی اضافه می‌شوند.

## مستندات

- [راهنمای کاربر (فارسی)](docs/USER_GUIDE.fa.md) — معرفی، نصب، رابط کاربری، ورود و عیب‌یابی.
- [راهنمای توسعه‌دهنده (فارسی)](docs/DEVELOPER_GUIDE.fa.md) — معماری، دیتابیس، متغیرهای محیطی، APIها و تست.

## پیش‌نیازها

- Node.js 24 LTS (استاندارد پروژه در `.nvmrc` و `engines`). نسخه نصب‌شده فعلی باید `>= 24` باشد.
- npm

روی Windows دستورات را با `npm.cmd` اجرا کنید (اجرای `npm.ps1` ممکن است توسط ExecutionPolicy بلاک شود).

## نصب و اجرا

```bash
npm install
npm run dev
```

سپس <http://localhost:3000> و <http://localhost:3000/api/health>.

## اسکریپت‌ها

| دستور                  | کار                               |
| ---------------------- | --------------------------------- |
| `npm run dev`          | اجرای محیط توسعه                  |
| `npm run build`        | build تولیدی                      |
| `npm run start`        | اجرای build تولیدی                |
| `npm run lint`         | ESLint                            |
| `npm run typecheck`    | بررسی TypeScript بدون تولید خروجی |
| `npm run format`       | فرمت با Prettier                  |
| `npm run format:check` | بررسی فرمت                        |
| `npm run test:auth`    | تست‌های احراز هویت و OTP          |

## متغیرهای محیطی

فایل `.env.example` را به `.env.local` کپی کنید. اعتبارسنجی با Zod در `src/lib/env.ts` انجام می‌شود و برنامه با مقدار نامعتبر بالا نمی‌آید.

| متغیر                 | ضروری | توضیح                                              |
| --------------------- | ----- | -------------------------------------------------- |
| `DATABASE_URL`        | بله   | رشته اتصال PostgreSQL                              |
| `AUTH_SECRET`         | بله   | امضای JWT نشست Auth.js (حداقل ۳۲ کاراکتر)          |
| `OTP_PEPPER`          | بله   | کلید سمت سرور برای hash کردن کدهای OTP             |
| `NEXTAUTH_URL`        | خیر   | آدرس پایه Auth.js، پیش‌فرض `http://localhost:3000` |
| `NEXT_PUBLIC_APP_URL` | خیر   | آدرس پایه برنامه، پیش‌فرض `http://localhost:3000`  |

برای تولید هر secret: `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64'))"`.
ارسال OTP (SMTP/SMS) در فاز ۴ پیکربندی نشده است؛ شروع جریان OTP با پاسخ `503` بسته می‌شود و کد خام هرگز log نمی‌شود.

## دیتابیس

PostgreSQL 17 با Docker Compose اجرا می‌شود؛ PostgreSQL بومی نصب نمی‌شود. Docker Desktop باید نصب و در حال اجرا باشد.

```bash
docker compose up -d db
cp .env.example .env.local   # روی Windows: Copy-Item .env.example .env.local
npm run db:deploy            # اعمال migrationها
npm run db:seed              # دسته‌بندی‌های اولیه
```

| دستور                                 | کار                      |
| ------------------------------------- | ------------------------ |
| `npm run db:generate`                 | تولید Prisma Client      |
| `npm run db:validate`                 | اعتبارسنجی schema        |
| `npm run db:migrate -- --name <name>` | migration جدید           |
| `npm run db:deploy`                   | اعمال migrationهای موجود |
| `npm run db:seed`                     | داده اولیه               |
| `npm run db:studio`                   | Prisma Studio            |

جزئیات: [`docs/database.md`](docs/database.md).

## زبان، جهت متن و تم

- زبان پیش‌فرض فارسی است و رابط در حالت RTL نمایش داده می‌شود؛ انگلیسی با چیدمان LTR پشتیبانی می‌شود.
- زبان در کوکی `ticketfarsi_locale` نگه داشته می‌شود و از سوییچر سربرگ تغییر می‌کند؛ تغییر مسیر یا prefix در URL وجود ندارد.
- واژه‌نامه‌های فارسی/انگلیسی در `src/i18n` هستند. رشته‌های رابط نباید در کامپوننت‌ها hardcode شوند.
- تم با `next-themes` مدیریت می‌شود: پیش‌فرض سیستم، قابل تغییر دستی، و کلاس `.dark` روی `<html>`.
- فونت Vazirmatn با `next/font/google` و توکن‌های رنگ semantic در `src/app/globals.css` تعریف شده‌اند.

## ساختار

```
src/app          مسیرها، layout، route handlerها
src/actions      Server Actionها
src/components   کامپوننت‌های UI و layout
src/i18n         واژه‌نامه‌ها، locale و جهت متن
src/lib          زیرساخت مشترک (env، auth، otp، repositories، validation)
docs             مستندات معماری و تصمیم‌ها
```

جزئیات در [`docs/architecture.md`](docs/architecture.md).

## نسخه‌های ثابت

همه وابستگی‌ها با نسخه دقیق در `package.json` پین شده‌اند و `package-lock.json` commit می‌شود. ارتقای نسخه بدون تایید انجام نمی‌شود.

- Next.js `16.5.0`
- React `19.3.1`
- TypeScript `5.9.3` (نه ۷؛ `eslint-config-next` حداکثر `<6.1.0` را پشتیبانی می‌کند)
- Tailwind CSS `4.3.5`
- Zod `4.6.7`

## فازها

0. بازرسی و طرح ✅
1. پایه پروژه ✅
2. دیتابیس (Prisma + PostgreSQL) ✅
3. دوزبانگی، RTL/LTR، تم ✅
4. احراز هویت (Auth.js v4 + OTP) ✅
5. RBAC و مدیریت کاربران
6. هسته تیکتینگ
7. مکالمه و پیوست
8. داشبوردها
9. اعلان‌ها و Audit Log
10. تنظیمات ادمین
11. تست و بازبینی امنیتی
12. داکر
13. مستندات نهایی
