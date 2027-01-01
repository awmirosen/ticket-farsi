# TICKETFARSI

سامانه مدیریت تیکت و پشتیبانی دوزبانه (فارسی / انگلیسی).

> وضعیت: **فاز ۱۰ — تنظیمات مدیر** (اولویت پیش‌فرض تیکت، محدودیت‌های پیوست و کلیدهای اعلان درون‌برنامه‌ای)، همراه با **فاز ۹ (اعلان‌ها و گزارش رویداد)**، **فاز ۸ (داشبوردها)**، **فاز ۷ (مکالمه و پیوست)**، **فاز ۶ (هسته تیکت)**، **فاز ۵ (RBAC و مدیریت کاربران)** و **داکر‌سازی کامل (Docker Compose)**.

## مستندات

- [راهنمای کاربر (فارسی)](docs/USER_GUIDE.fa.md) — معرفی، نصب با Docker، رابط کاربری، ورود و عیب‌یابی.
- [راهنمای توسعه‌دهنده (فارسی)](docs/DEVELOPER_GUIDE.fa.md) — معماری، دیتابیس، متغیرهای محیطی، Docker، APIها و تست.

## پیش‌نیازها

برای اجرای تولیدی فقط این موارد لازم است:

- Docker Engine یا Kiri، همراه با Docker Compose.
- Git (برای دریافت پروژه).
- یک مرورگر مدرن.

Node.js، npm و PostgreSQL روی میزبان لازم نیستند؛ همه‌چیز داخل کانتینر اجرا می‌شود.

برای توسعه محلی و اجرای اسکریپت‌های `npm`، Node.js 24 LTS (مطابق `.nvmrc` و `engines`) نیز لازم است. روی Windows دستورات npm را با `npm.cmd` اجرا کنید.

## نصب و اجرا با Docker

```powershell
Copy-Item .env.example .env
# AUTH_SECRET و OTP_PEPPER را در .env وارد کنید و POSTGRES_PASSWORD را تغییر دهید.
docker compose up -d --build
docker compose ps
```

سپس باز کنید:

- برنامه: <http://localhost:3000>
- صفحه ورود: <http://localhost:3000/login>
- تیکت‌ها: <http://localhost:3000/tickets>
- اعلان‌ها: <http://localhost:3000/notifications>
- گزارش رویداد (فقط مدیر): <http://localhost:3000/admin/audit>
- تنظیمات سامانه (فقط مدیر): <http://localhost:3000/admin/settings>
- بررسی سلامت: <http://localhost:3000/api/health>

در اولین اجرا، سرویس یک‌باره‌ی `migrate` پس از healthy شدن PostgreSQL، migrationها را اعمال و seed را اجرا می‌کند و تنها پس از موفقیت آن، سرویس `app` شروع می‌شود. داده‌های PostgreSQL در volume نام‌دار `ticketfarsi_pgdata` و فایل‌های خام پیوست‌ها در volume خصوصی `ticketfarsi_uploads` (فقط داخل کانتینر `app` و برای کاربر non-root) باقی می‌مانند. هیچ مسیر عمومی برای دسترسی مستقیم به فایل‌ها وجود ندارد و دانلود فقط از Route Handler احراز هویت‌شده انجام می‌شود.

> برای ساخت secret:
>
> ```bash
> node -e "console.log(require('node:crypto').randomBytes(48).toString('base64'))"
> ```
>
> این دستور را دو بار اجرا کنید و هر خروجی را در یکی از `AUTH_SECRET` یا `OTP_PEPPER` قرار دهید.

دستورهای اصلی:

| دستور                             | کار                                                  |
| --------------------------------- | ---------------------------------------------------- |
| `docker compose up -d --build`    | ساخت imageها و اجرای برنامه و دیتابیس                |
| `docker compose ps`               | وضعیت و health سرویس‌ها                              |
| `docker compose logs -f app`      | مشاهده زنده لاگ برنامه                               |
| `docker compose logs migrate`     | نتیجه migration و seed                               |
| `docker compose stop`             | توقف کانتینرها بدون حذف داده                         |
| `docker compose down`             | حذف کانتینرها و شبکه، بدون حذف volume                |
| `docker compose down -v`          | **حذف volume و همه داده‌ها؛ فقط با پشتیبان و اجازه** |
| `docker compose up -d --build`    | به‌روزرسانی پس از `git pull`                         |
| `docker compose run --rm migrate` | اجرای دستی migrationها و seed                        |

توقف کانتینرها داده را پاک نمی‌کند. فقط `down -v` (یا حذف دستی volume) هم دیتابیس و هم پیوست‌ها را از بین می‌برد؛ برای پشتیبان‌گیری از هر دو volume به بخش پشتیبان‌گیری در راهنمای کاربر مراجعه کنید.

## ساخت اولین مدیر

برنامه هیچ مدیر پیش‌فرضی نمی‌سازد و Docker، migration یا seed هرگز کاربر `ADMIN` ایجاد نمی‌کند. پس از بالا آمدن سرویس‌ها، اولین مدیر را با اعتبارنامه صریح خودتان بسازید:

```powershell
$env:ADMIN_NAME="Site Administrator"
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="یک-رمز-قوی-حداقل-۱۲-کاراکتر"
docker compose run --rm -e ADMIN_NAME -e ADMIN_EMAIL -e ADMIN_PASSWORD migrate npm run admin:create
Remove-Item Env:ADMIN_NAME, Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
```

- رمز عبور باید بین ۱۲ تا ۱۲۸ کاراکتر باشد.
- اگر حسابی با همان ایمیل از قبل وجود داشته باشد، اسکریپت بدون تغییر آن متوقف می‌شود؛ حساب موجود به‌صورت خودکار به مدیر ارتقا داده نمی‌شود.
- رمز عبور در لاگ‌ها چاپ نمی‌شود.
- برای اجرای محلی بدون Docker: `npm.cmd run admin:create` پس از تنظیم `ADMIN_NAME`، `ADMIN_EMAIL`، `ADMIN_PASSWORD` و `DATABASE_URL`.

## اجرای محیط توسعه (اختیاری)

```bash
npm install
npm run dev
```

این روش برای توسعه است و به Node.js و در دسترس بودن دیتابیس روی `localhost:5432` نیاز دارد. اجرای تولیدی از Docker استفاده می‌کند.

## اسکریپت‌ها

| دستور                   | کار                                                                         |
| ----------------------- | --------------------------------------------------------------------------- |
| `npm run dev`           | اجرای محیط توسعه                                                            |
| `npm run build`         | build تولیدی                                                                |
| `npm run start`         | اجرای build تولیدی                                                          |
| `npm run lint`          | ESLint                                                                      |
| `npm run typecheck`     | بررسی TypeScript بدون تولید خروجی                                           |
| `npm run format`        | فرمت با Prettier                                                            |
| `npm run format:check`  | بررسی فرمت                                                                  |
| `npm run test`          | تست‌های احراز هویت، RBAC، تیکت، مکالمه/پیوست، اعلان، گزارش رویداد و تنظیمات |
| `npm run test:auth`     | تست‌های احراز هویت و OTP                                                    |
| `npm run test:rbac`     | تست‌های RBAC و مدیریت کاربران                                               |
| `npm run test:tickets`  | تست‌های هسته تیکت                                                           |
| `npm run test:messages` | تست‌های مکالمه، دسترسی و پیوست‌ها                                           |
| `npm run test:settings` | تست‌های تنظیمات مدیر                                                        |
| `npm run admin:create`  | ساخت اولین مدیر با اعتبارنامه                                               |

## متغیرهای محیطی

برای Docker فایل `.env.example` را به `.env` و برای توسعه محلی به `.env.local` کپی کنید. اعتبارسنجی با Zod در `src/lib/env.ts` انجام می‌شود و برنامه با مقدار نامعتبر بالا نمی‌آید.

| متغیر                    | ضروری        | توضیح                                                                                                                                                    |
| ------------------------ | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`           | بله (توسعه)  | رشته اتصال PostgreSQL برای ابزارهای میزبان                                                                                                               |
| `AUTH_SECRET`            | بله          | امضای JWT نشست Auth.js (حداقل ۳۲ کاراکتر)                                                                                                                |
| `OTP_PEPPER`             | بله          | کلید سمت سرور برای hash کردن کدهای OTP                                                                                                                   |
| `POSTGRES_PASSWORD`      | بله (Docker) | رمز دیتابیس؛ باید با volume فعلی هماهنگ باشد                                                                                                             |
| `POSTGRES_DB`            | خیر          | نام دیتابیس، پیش‌فرض `ticketfarsi`                                                                                                                       |
| `POSTGRES_USER`          | خیر          | کاربر دیتابیس، پیش‌فرض `ticketfarsi`                                                                                                                     |
| `APP_PORT`               | خیر          | پورت میزبان برنامه، پیش‌فرض `3000`                                                                                                                       |
| `NEXTAUTH_URL`           | خیر          | آدرس پایه Auth.js، پیش‌فرض `http://localhost:3000`                                                                                                       |
| `NEXT_PUBLIC_APP_URL`    | خیر          | آدرس پایه برنامه، پیش‌فرض `http://localhost:3000`                                                                                                        |
| `ATTACHMENT_STORAGE_DIR` | خیر          | پوشه خصوصی فایل‌های پیوست در اجرای محلی بدون Docker، پیش‌فرض `./uploads`؛ در Docker Compose روی volume برابر `/var/lib/ticketfarsi/uploads` تنظیم می‌شود |

`ATTACHMENT_STORAGE_DIR` هرگز نباید داخل `public/` یا مسیر سروشده توسط وب باشد. در Docker مقدار آن با volume نام‌دار `uploads` و مالکیت کاربر `nextjs` مدیریت می‌شود و نباید از بیرون کانتینر روی وب منتشر شود.

برای تولید هر secret: `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64'))"`.
ارسال OTP (SMTP/SMS) هنوز پیکربندی نشده است؛ شروع جریان OTP با پاسخ `503` بسته می‌شود و کد خام هرگز log نمی‌شود.

`ADMIN_NAME`، `ADMIN_EMAIL` و `ADMIN_PASSWORD` فقط برای اجرای یک‌باره‌ی `admin:create` هستند و بخشی از پیکربندی دائمی برنامه نیستند. آن‌ها را در `.env` ذخیره نکنید.

### تنظیمات قابل تغییر از پنل مدیر و متغیرهای محیطی

تنظیمات عملیاتی زیر در صفحه `/admin/settings` (فقط برای نقش `ADMIN` با مجوزهای `settings.read` و `settings.update`) قابل مشاهده و ویرایش هستند و در جدول `SystemSetting` با کلید `helpdesk.settings` ذخیره می‌شوند. این مقادیر در فایل `.env` نیستند و نباید برای تغییر آن‌ها برنامه را دوباره راه‌اندازی کرد:

- **اولویت پیش‌فرض تیکت‌های جدید:** `LOW`، `MEDIUM`، `HIGH` یا `URGENT`؛ پیش‌فرض `MEDIUM`. فقط روی تیکت‌های تازه اثر دارد.
- **حداکثر حجم هر پیوست:** عدد صحیح بین ۱ تا ۲۰ مگابایت؛ پیش‌فرض ۱۰ مگابایت.
- **حداکثر تعداد پیوست در هر پیام:** عدد صحیح بین ۱ تا ۱۰؛ پیش‌فرض ۵.
- **اعلان‌های درون‌برنامه‌ای:** چهار کلید مستقل `ticketAssigned`، `publicReply`، `statusChanged` و `priorityChanged`؛ همه به‌صورت پیش‌فرض فعال‌اند. خاموش‌کردن هر کلید فقط ساخت اعلان‌های جدید همان رویداد را متوقف می‌کند و عملیات تیکت، تاریخچه و گزارش رویداد ادامه پیدا می‌کنند.

مقادیر نامعتبر ذخیره‌شده در دیتابیس به‌صورت امن به پیش‌فرض برمی‌گردند و هر ذخیره‌ی موفق یک رکورد `SETTINGS_UPDATED` در گزارش رویداد می‌سازد. سقف‌های سخت ۲۰ مگابایت برای هر فایل و ۱۰ پیوست برای هر پیام هرگز از این تنظیمات فراتر نمی‌روند و مسیر ذخیره‌سازی فایل‌ها را تغییر نمی‌دهند.

در مقابل، رازها و پیکربندی زیرساختی فقط از طریق متغیرهای محیطی مدیریت می‌شوند و از پنل قابل مشاهده یا تغییر نیستند: `AUTH_SECRET`، `OTP_PEPPER`، `POSTGRES_PASSWORD`، `DATABASE_URL`، `ATTACHMENT_STORAGE_DIR` و تنظیمات آینده‌ی SMTP/SMS. پیکربندی ارائه‌دهنده‌های ایمیل/پیامک، رمزنگاری اعتبارنامه‌ها، برندینگ، زبان/منطقه زمانی پیش‌فرض، مدیریت دسته‌بندی/وضعیت سفارشی، ترجیحات اعلان هر کاربر و شماره‌گذاری تیکت جزو فاز ۱۰ نیستند.

## دیتابیس

PostgreSQL 17 داخل Docker Compose (سرویس `db`) اجرا می‌شود؛ PostgreSQL بومی نصب نمی‌شود. در اجرای تولیدی، داده در volume ماندگار `ticketfarsi_pgdata` ذخیره می‌شود و پورت دیتابیس فقط روی loopback میزبان (`127.0.0.1:5432`) باز است تا ابزارهای توسعه و تست میزبان بتوانند وصل شوند.

فقط **متادیتای** پیوست‌ها (نام نمایشی، نوع، حجم، نام ذخیره‌سازی مات و ارجاع به پیام) در PostgreSQL ذخیره می‌شود. بایت‌های فایل در `ATTACHMENT_STORAGE_DIR` داخل volume خصوصی `ticketfarsi_uploads` نگهداری می‌شوند و از طریق `/api/attachments/[id]` با احراز هویت و مجوز تیکت/پیام سرو می‌شوند. پیوست‌های یادداشت داخلی هرگز برای `USER` قابل مشاهده یا دانلود نیستند. پیش‌فرض سقف هر فایل ۱۰ مگابایت و سقف هر پیام ۵ پیوست است؛ این دو مقدار از `/admin/settings` در محدوده‌ی مجاز ۱ تا ۲۰ مگابایت و ۱ تا ۱۰ پیوست قابل تنظیم‌اند (سقف سخت ۲۰ مگابایت و ۱۰ پیوست) و در سرور و رابط کاربری اعمال می‌شوند. انواع مجاز PDF، PNG/JPEG/WEBP و متن ساده است؛ نوع واقعی محتوا در سرور بررسی می‌شود و تنظیمات هرگز مسیر ذخیره‌سازی را تغییر نمی‌دهند.

در اجرای Docker، migration و seed به‌صورت خودکار توسط سرویس `migrate` انجام می‌شوند. برای اجرای دستی:

```bash
docker compose run --rm migrate
```

برای توسعه‌ی schema روی میزبان (نیازمند Node.js):

```bash
npm run db:migrate -- --name <name>
npm run db:deploy
npm run db:seed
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
src/app          مسیرها، layout، route handlerها (شامل /admin/users، /admin/settings، /admin/audit، /notifications، /tickets و API پیوست‌ها)
src/actions      Server Actionها (از جمله ایجاد پاسخ عمومی، یادداشت داخلی، خواندن اعلان‌ها و ذخیره تنظیمات)
src/components   کامپوننت‌های UI، layout، فرم‌های تیکت، مکالمه، تنظیمات و اعلان‌ها
src/i18n         واژه‌نامه‌ها، locale و جهت متن
src/lib          زیرساخت مشترک (env، auth، RBAC، tickets، messages، notifications، attachments، settings، services، repositories، validation)
scripts          اسکریپت یک‌باره‌ی ساخت اولین مدیر
prisma           schema، migrationها و seed
docs             مستندات معماری و تصمیم‌ها
Dockerfile       build چندمرحله‌ای تولیدی با پوشه private uploads برای کاربر non-root
docker-compose.yml  سرویس‌های db، migrate و app به‌همراه volumeهای pgdata و uploads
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
5. RBAC و مدیریت کاربران ✅
6. هسته تیکت ✅
7. مکالمه و پیوست ✅
8. داشبوردها ✅
9. اعلان‌ها و Audit Log ✅
10. تنظیمات مدیر ✅
11. تست و بازبینی امنیتی
12. داکر ✅ (به‌صورت مستقل و پیش از فاز ۵ انجام شد)
13. مستندات نهایی
