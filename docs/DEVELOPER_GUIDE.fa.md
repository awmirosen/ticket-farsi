# راهنمای توسعه‌دهنده TICKETFARSI

نسخه مستند: پایان فاز ۱۰ + داکر‌سازی مستقل
مخاطب: توسعه‌دهندگان، اپراتورها و نگهدارندگان پروژه
وضعیت: پایه پروژه، دیتابیس، رابط دوزبانه، احراز هویت، RBAC، مدیریت کاربران، هسته تیکت، مکالمه، پیوست خصوصی، داشبوردها، اعلان‌های درون‌برنامه‌ای، گزارش رویداد فقط‌خواندنی برای مدیران، تنظیمات مدیر (اولویت پیش‌فرض تیکت، محدودیت‌های پیوست و کلیدهای اعلان) و اجرای کامل با Docker Compose پیاده‌سازی شده‌اند.

این سند راهنمای فنی پروژه است. برای راهنمای کاربران و مراحل استفاده روزمره، [`USER_GUIDE.fa.md`](./USER_GUIDE.fa.md) را ببینید.

## فهرست

1. [نمای کلی](#۱-نمای-کلی)
2. [پشته فناوری](#۲-پشته-فناوری)
3. [معماری](#۳-معماری)
4. [ساختار پروژه](#۴-ساختار-پروژه)
5. [راه‌اندازی و اجرا](#۵-راهاندازی-و-اجرا)
6. [متغیرهای محیطی](#۶-متغیرهای-محیطی)
7. [دیتابیس](#۷-دیتابیس)
8. [احراز هویت](#۸-احراز-هویت)
9. [مسیرها و APIها](#۹-مسیرها-و-apiها)
10. [رابط کاربری، i18n و تم](#۱۰-رابط-کاربری-i18n-و-تم)
11. [اسکریپت‌ها و کنترل کیفیت](#۱۱-اسکریپتها-و-کنترل-کیفیت)
12. [تست‌ها](#۱۲-تستها)
13. [عیب‌یابی فنی](#۱۳-عیبیابی-فنی)
14. [محدودیت‌ها و فازهای بعدی](#۱۴-محدودیتها-و-فازهای-بعدی)
15. [منابع داخلی](#۱۵-منابع-داخلی)

---

## ۱. نمای کلی

TICKETFARSI یک اپلیکیشن full-stack مبتنی بر Next.js App Router است. بک‌اند جداگانه‌ای وجود ندارد؛ Route Handlerها و Server Componentها در همان پروژه Next.js اجرا می‌شوند.

در پایان فاز ۱۰ این بخش‌ها وجود دارند:

- رابط فارسی/انگلیسی با RTL/LTR و تم روشن/تاریک.
- صفحه اصلی، سربرگ، فوتر، صفحه ورود و صفحه ۴۰۳.
- PostgreSQL 17 در Docker و Prisma 7 با driver adapter.
- احراز هویت با Auth.js v4 و دو پرووایدر `password` و `otp`.
- نشست JWT رمزنگاری‌شده در کوکی HttpOnly.
- سرویس OTP مستقل با هش، انقضا، تلاش محدود، مصرف یک‌باره و rate limit.
- کاتالوگ مجوز، نقش‌ها، `can()`، `getViewer()` و guardهای سرور.
- فهرست، جست‌وجو، فیلتر، جزئیات، ویرایش هویت، تغییر نقش و فعال/غیر‌فعال‌سازی کاربر برای مدیران.
- محافظت از آخرین مدیر فعال و Audit Log تغییر نقش/وضعیت/هویت.
- ایجاد تیکت با شماره اتمیک `TF-YYYY-NNNNNN`، فهرست/جزئیات و فیلتر وضعیت/اولویت/دسته.
- داشبوردهای نقش‌محور برای `USER`، `SUPPORT_AGENT` و `ADMIN`.
- تغییر وضعیت، اولویت، دسته‌بندی و واگذاری تیکت با تاریخچه append-only.
- مکالمه تیکت: پاسخ عمومی، یادداشت داخلی و فهرست قطعی پیام‌ها با ترتیب `createdAt, id`.
- پیوست امن: اعتبارسنجی امضا/محتوای واقعی، پاک‌سازی نام، نام ذخیره‌سازی مات، حجم/تعداد محدود، ذخیره در `AttachmentStorage` خصوصی و دانلود فقط با مجوز.
- اعلان درون‌برنامه‌ای کاربرمحور با شمارنده خوانده‌نشده، صفحه `/notifications` و علامت‌گذاری خوانده‌شده idempotent.
- گزارش رویداد فقط‌خواندنی برای مدیران در `/admin/audit` با صفحه‌بندی ساده و مجوز صریح `audit.read`.
- صفحه `/admin/settings` برای مدیران با مجوزهای `settings.read` و `settings.update`: اولویت پیش‌فرض تیکت‌های جدید، محدودیت‌های پیوست و چهار کلید مستقل اعلان درون‌برنامه‌ای؛ ذخیره‌ی اتمیک و نسخه‌دار در `SystemSetting` با کلید `helpdesk.settings` و ثبت `SETTINGS_UPDATED` در گزارش رویداد.
- اسکریپت یک‌باره‌ی `admin:create` برای ساخت اولین مدیر.
- تست‌های خودکار احراز هویت، RBAC، تیکت، مکالمه/پیوست، داشبورد، اعلان، گزارش رویداد و تنظیمات مدیر.
- Dockerfile چندمرحله‌ای با اجرای non-root و image تولیدی standalone.
- Docker Compose با سرویس‌های `db`، `migrate` و `app`، healthcheck و volumeهای ماندگار `pgdata` و `uploads`.

در پایان فاز ۱۰ این بخش‌ها **وجود ندارند**:

- ثبت‌نام و ساخت کاربر توسط مدیر.
- بازیابی یا تغییر رمز عبور.
- جست‌وجوی متنی تیکت‌ها.
- ارسال واقعی OTP با ایمیل یا پیامک.
- ارسال اعلان با ایمیل/پوش/real-time، تنظیمات ارائه‌دهنده‌ی پیام و ترجیحات اعلان هر کاربر.
- ویرایش/حذف گزارش رویداد یا ثبت IP.
- نقش سفارشی یا جدول Permission دیتابیسی.
- پیکربندی SMTP/SMS، رمزنگاری اعتبارنامه‌ها، برندینگ، زبان/تم/منطقه زمانی پیش‌فرض، مدیریت دسته‌بندی/وضعیت سفارشی و شماره‌گذاری تیکت از پنل مدیر.

جداول `Notification`، `AuditLog`، `TicketMessage`، `TicketAttachment` و `SystemSetting` همگی استفاده می‌شوند.

---

## ۲. پشته فناوری

| مورد                 | نسخه                | توضیح                                               |
| -------------------- | ------------------- | --------------------------------------------------- |
| Node.js              | `>=24.0.0`          | در `.nvmrc` مقدار `24` و در `package.json` حداقل ۲۴ |
| Next.js              | `16.5.0`            | App Router و Turbopack                              |
| React                | `19.3.1`            | React و React DOM                                   |
| TypeScript           | `5.9.3`             | حالت strict                                         |
| Tailwind CSS         | `4.3.5`             | پیکربندی CSS-first                                  |
| Zod                  | `4.6.7`             | اعتبارسنجی ورودی و محیط                             |
| Prisma               | `7.10.1`            | ORM و migration                                     |
| `@prisma/adapter-pg` | `7.10.1`            | driver adapter برای PostgreSQL                      |
| PostgreSQL           | `17-alpine`         | سرویس Docker                                        |
| Auth.js              | `next-auth@4.24.15` | عمداً v4؛ v5 در زمان تصمیم beta بود                  |
| next-themes          | `0.4.6`             | مدیریت تم                                           |
| ESLint               | `9.39.5`            | flat config                                         |
| Prettier             | `3.10.2`            | فرمت‌بندی                                           |

نسخه‌ها در `package.json` پین شده‌اند. ارتقای نسخه بدون تصمیم و تأیید جداگانه انجام نمی‌شود.

---

## ۳. معماری

### ۳.۱. جریان کلی

```
مرورگر
  │
  ├─ Server Components / Client Components
  │
  ├─ Server Actions            (مثل تغییر زبان، مدیریت کاربر و ایجاد پیام)
  ├─ Route Handlers            (Health، Auth، OTP Request، آپلود/دانلود پیوست)
  │
  ├─ لایه Auth / OTP / Validation
  │
  ├─ Service Layer             (قوانین کسب‌وکار و تراکنش)
  │     └─ AttachmentStorage   (رابط انتزاعی؛ پیاده‌سازی محلی روی volume خصوصی)
  │
  ├─ Repository Layer          (کوئری‌های Prisma)
  │
  ├─ PostgreSQL 17 + volume خصوصی پیوست‌ها
```

### ۳.۲. قواعد لایه‌ها

- **Server Component پیش‌فرض است.** Client Component برای تعامل مرورگری استفاده می‌شود؛ مثل فرم ورود، فرم‌های مدیریت کاربر، تغییر تم، دکمه خروج و `AdminRouteError`.
- **Server Action** برای تغییر زبان، mutationهای مدیریت کاربر، تیکت و ایجاد پیام استفاده می‌شود.
- **Route Handler** برای Health، Auth.js، درخواست OTP و آپلود/دانلود پیوست استفاده می‌شود. ایجاد و دانلود پیوست به دلیل جریان فایل، `multipart/form-data` و پاسخ باینری در Route Handler است، نه Server Action.
- **اعتبارسنجی نهایی همیشه سمت سرور است.** Zod برای ایمیل، شماره موبایل، رمز و کد استفاده می‌شود.
- **دسترسی داده در Repositoryها** انجام می‌شود؛ سرویس‌ها مستقیماً از Prisma استفاده نمی‌کنند، مگر در نقاطی که منطق تراکنش ایجاب کند.
- **خطاهای عمومی** به کاربر نشان داده می‌شوند و جزئیات داخلی در پاسخ API یا رابط قرار نمی‌گیرد.
- **بک‌اند جداگانه وجود ندارد.** همه‌چیز در یک پروژه Next.js است.

### ۳.۳. تصمیم‌های معماری ثابت

- Auth.js v4 انتخاب شده است و در حالت maintenance قرار دارد؛ این یک انتخاب آگاهانه برای پایداری است.
- پرووایدر `Credentials` فقط با `session.strategy: "jwt"` کار می‌کند.
- Prisma Adapter برای Auth.js استفاده نمی‌شود؛ با Credentials + JWT ضرورتی ندارد و سازگاری رسمی آن با Prisma 7 اعلام نشده است.
- OTP از Auth.js جدا است. Auth.js فقط بررسی نهایی کد را انجام می‌دهد.
- Email Provider خود Auth.js فعال نیست.

---

## ۴. ساختار پروژه

```
.
├─ docs/
│  ├─ architecture.md          تصمیم‌های معماری
│  ├─ database.md              جزئیات دیتابیس
│  ├─ USER_GUIDE.fa.md         راهنمای کاربر
│  └─ DEVELOPER_GUIDE.fa.md    همین سند
├─ prisma/
│  ├─ schema.prisma            ۱۵ مدل و ۷ enum
│  ├─ migrations/              migrationهای PostgreSQL
│  └─ seed.ts                  داده اولیه دسته‌بندی‌ها
├─ src/
│  ├─ app/
│  │  ├─ layout.tsx            layout سراسری، locale، تم
│  │  ├─ page.tsx              صفحه اصلی
│  │  ├─ login/page.tsx        صفحه ورود
│  │  ├─ forbidden/page.tsx    صفحه ۴۰۳
│  │  ├─ admin/users/page.tsx  فهرست و جست‌وجوی کاربران
│  │  ├─ admin/users/loading.tsx / error.tsx  وضعیت بارگذاری و خطای مسیر
│  │  ├─ admin/users/[id]/page.tsx  جزئیات و ویرایش کاربر
│  │  ├─ admin/users/[id]/loading.tsx / error.tsx
│  │  ├─ admin/audit/page.tsx  گزارش رویداد فقط‌خواندنی (فقط مدیر)
│  │  ├─ admin/audit/loading.tsx / error.tsx
│  │  ├─ admin/settings/page.tsx  تنظیمات مدیر (فقط مدیر)
│  │  ├─ admin/settings/loading.tsx / error.tsx
│  │  ├─ notifications/page.tsx اعلان‌های درون‌برنامه‌ای کاربر
│  │  ├─ tickets/page.tsx      فهرست و فیلتر تیکت‌ها
│  │  ├─ tickets/new/page.tsx  ایجاد تیکت
│  │  ├─ tickets/[id]/page.tsx جزئیات، مکالمه، تاریخچه و مدیریت تیکت
│  │  ├─ tickets/loading.tsx / error.tsx
│  │  ├─ globals.css           توکن‌های رنگ و Tailwind
│  │  └─ api/
│  │     ├─ health/route.ts
│  │     ├─ auth/
│  │     │  ├─ [...nextauth]/route.ts
│  │     │  └─ otp/request/route.ts
│  │     ├─ messages/[id]/attachments/route.ts  آپلود پیوست
│  │     └─ attachments/[id]/route.ts           دانلود با مجوز
│  ├─ actions/
│  │  ├─ set-locale.ts
│  │  ├─ admin-users.ts        Server Actionهای مدیریت کاربر
│  │  ├─ tickets.ts            Server Actionهای ایجاد و مدیریت تیکت
│  │  ├─ messages.ts           Server Actionهای پاسخ عمومی و یادداشت داخلی
│  │  ├─ notifications.ts      Server Actionهای خواندن اعلان‌ها
│  │  └─ settings.ts           Server Action ذخیره تنظیمات مدیر
│  ├─ components/
│  │  ├─ admin/                فرم‌های کاربر و تنظیمات، خطای مسیر و وضعیت بارگذاری
│  │  ├─ auth/                 فرم ورود و منوی حساب
│  │  ├─ layout/               سربرگ، زبان، تم
│  │  ├─ notifications/        دکمه‌های خواندن اعلان
│  │  ├─ tickets/              فرم‌های تیکت، مکالمه/کامپوزر و خطای مسیر
│  │  └─ ui/button.tsx
│  ├─ i18n/                    واژه‌نامه، خواندن locale و hook سمت کلاینت
│  ├─ lib/
│  │  ├─ attachments/          اعتبارسنجی/پاک‌سازی فایل، storage انتزاعی، پارس multipart و خطاهای HTTP
│  │  ├─ auth/                 Auth.js، permissions، guard، viewer
│  │  ├─ db/                   helper تراکنش Serializable
│  │  ├─ notifications/        منطق گیرندگان اعلان
│  │  ├─ otp/                  سرویس OTP و لایه ارسال
│  │  ├─ settings/             قرارداد و پیش‌فرض‌های تنظیمات مدیر
│  │  ├─ repositories/         دسترسی داده (از جمله settings.ts برای خواندن/نوشتن امن SystemSetting)
│  │  ├─ services/             قوانین کاربر، تیکت، پیام/پیوست، تنظیمات و تراکنش
│  │  ├─ security/             rate limit
│  │  ├─ tickets/              شماره، وضعیت، تاریخچه و نمایش دسته‌بندی
│  │  ├─ validation/           اسکیماهای Zod
│  │  ├─ db.ts                 Prisma Client
│  │  ├─ env.ts                اعتبارسنجی محیط
│  │  └─ utils.ts
│  ├─ generated/prisma/        کد تولیدشده Prisma (gitignored)
│  └─ types/next-auth.d.ts     تایپ‌های Session و JWT
├─ scripts/
│  ├─ create-admin.ts          ساخت یک‌باره‌ی اولین مدیر
│  └─ run-tests.ts             اجراکننده تست با دیتابیس موقت ایزوله
├─ tests/
│  ├─ auth/auth.test.ts
│  ├─ rbac/rbac.test.ts
│  ├─ tickets/tickets.test.ts
│  ├─ messages/messages.test.ts
│  ├─ dashboard/dashboard.test.ts
│  ├─ notifications/notifications.test.ts
│  ├─ audit/audit.test.ts
│  ├─ settings/settings.test.ts
│  └─ support/test-database.ts محافظ ضد اجرای تست روی دیتابیس برنامه
├─ docker-compose.yml
├─ Dockerfile
├─ .dockerignore
├─ prisma.config.ts
├─ next.config.ts
├─ package.json
└─ .env.example
```

پوشه‌ها فقط زمانی ساخته می‌شوند که کد واقعی داشته باشند. منطق auth در `src/lib/auth`، منطق OTP در `src/lib/otp` و قوانین مدیریت کاربر در `src/lib/services` است.

---

## ۵. راه‌اندازی و اجرا

### ۵.۱. پیش‌نیازها

برای اجرای تولیدی:

- Docker Engine یا Kiri + Docker Compose.
- Git.

Node.js، npm و PostgreSQL روی میزبان لازم نیستند. برای توسعه‌ی محلی و اسکریپت‌های npm، Node.js 24 LTS و npm نیز لازم است.

بررسی:

```bash
docker --version
docker compose version
node --version   # فقط برای توسعه محلی
```

در Windows اگر `npm` با ExecutionPolicy مسدود شد، از `npm.cmd` استفاده کنید.

### ۵.۲. اجرای تولیدی با Docker

```bash
git clone <repository-url>
cd ticketfarsi
cp .env.example .env
# AUTH_SECRET، OTP_PEPPER و POSTGRES_PASSWORD را تنظیم کنید
docker compose up -d --build
```

در Windows PowerShell از `Copy-Item .env.example .env` استفاده کنید.

سرویس‌ها:

| سرویس     | نقش                                                                                                                                |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `db`      | PostgreSQL 17 Alpine با volume `ticketfarsi_pgdata` و healthcheck                                                                  |
| `migrate` | سرویس یک‌باره برای `prisma migrate deploy` و seed؛ فقط پس از healthy شدن db                                                        |
| `app`     | Next.js standalone، non-root، فقط پس از موفقیت `migrate`؛ volume خصوصی `uploads` را در `/var/lib/ticketfarsi/uploads` mount می‌کند |

`app` و `migrate` از همان image base ساخته می‌شوند اما targetهای جداگانه دارند. اتصال دیتابیس از طریق شبکه داخلی Compose و hostname `db` انجام می‌شود؛ `localhost` داخل کانتینر استفاده نمی‌شود.

دستورهای عملیاتی:

```bash
docker compose ps
docker compose logs -f app
docker compose logs migrate
docker compose stop
docker compose down
docker compose up -d --build
docker compose run --rm migrate
```

ساخت اولین مدیر پس از بالا آمدن سرویس‌ها:

```powershell
$env:ADMIN_NAME="مدیر سامانه"
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="یک-رمز-قوی-حداقل-۱۲-کاراکتر"
docker compose run --rm -e ADMIN_NAME -e ADMIN_EMAIL -e ADMIN_PASSWORD migrate npm run admin:create
Remove-Item Env:ADMIN_NAME, Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
```

target `migrator` فقط فایل‌های لازم برای Prisma و اسکریپت `admin:create` را دارد: `prisma/`، `scripts/` و سه ماژول `src/lib/auth` (`password.ts`، `authorization.ts`، `permissions.ts`). اگر ماژول جدیدی به این زنجیره اضافه شد، باید در Dockerfile هم کپی شود.

`docker compose stop` و `docker compose down` داده‌ها را حذف نمی‌کنند. فقط `docker compose down -v` هر دو volume `ticketfarsi_pgdata` و `ticketfarsi_uploads` را حذف می‌کند و نباید بدون پشتیبان اجرا شود. در Dockerfile پوشه `/var/lib/ticketfarsi/uploads` پیش از `USER nextjs` ساخته و به `nextjs:nodejs` (UID/GID 1001) با مجوز `700` واگذار می‌شود؛ Compose آن را با volume نام‌دار `uploads` جایگزین می‌کند تا داده بین بازسازی image و کانتینر پایدار بماند و از بیرون وب قابل سرو نیست. در اجرای محلی `ATTACHMENT_STORAGE_DIR` پیش‌فرض `./uploads` است و در `.gitignore` و `.dockerignore` قرار دارد. پشتیبان‌گیری و بازیابی هماهنگ دیتابیس و volume پیوست‌ها در راهنمای کاربر توضیح داده شده است.

### ۵.۳. محیط

```bash
cp .env.example .env
```

حداقل مقدارهای ضروری:

```dotenv
POSTGRES_PASSWORD=...
AUTH_SECRET=...
OTP_PEPPER=...
```

`POSTGRES_PASSWORD` باید با volume فعلی هماهنگ باشد. `DATABASE_URL` در `.env` فقط برای ابزارهای میزبان است؛ Compose خودش آدرس `db:5432` را می‌سازد.

برای تولید secret:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64'))"
```

این دستور را برای `AUTH_SECRET` و `OTP_PEPPER` جداگانه اجرا کنید. مقدارها باید حداقل ۳۲ کاراکتر باشند.

### ۵.۴. توسعه محلی

```bash
npm install
cp .env.example .env.local
npm run db:deploy
npm run db:seed
npm run dev
```

`postinstall` به‌صورت خودکار `prisma generate` را اجرا می‌کند. اگر کلاینت Prisma ساخته نشد:

```bash
npm run db:generate
```

برای توسعه schema:

```bash
npm run db:migrate -- --name <migration-name>
```

این دستور فقط در محیط توسعه استفاده شود. در production از migration سرویس `migrate` یا `db:deploy` استفاده کنید.

آدرس‌ها:

- <http://localhost:3000>
- <http://localhost:3000/login>
- <http://localhost:3000/api/health>

### ۵.۵. build تولیدی محلی

```bash
npm run build
npm run start
```

برای پورت دیگر:

```bash
npm run start -- --port 3001
```

`next.config.ts` مقدار `output: "standalone"` دارد تا image تولیدی فقط فایل‌های runtime لازم را داشته باشد. Dockerfile از همین خروجی استفاده می‌کند.

---

## ۶. متغیرهای محیطی

اعتبارسنجی متغیرهای سمت برنامه در `src/lib/env.ts` با Zod انجام می‌شود. برنامه با مقدار نامعتبر بالا نمی‌آید و خطای فیلدها را در لاگ نمایش می‌دهد.

| متغیر                    | ضروری              | پیش‌فرض                 | کاربرد                                                                                                                                          |
| ------------------------ | ------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`               | خیر                | `development`           | حالت اجرا؛ Next.js در build/start مقدار production را تنظیم می‌کند                                                                              |
| `NEXT_PUBLIC_APP_URL`    | خیر                | `http://localhost:3000` | آدرس پایه برای metadata و لینک‌ها؛ باید URL معتبر باشد                                                                                          |
| `DATABASE_URL`           | بله                | —                       | رشته اتصال Prisma؛ در Docker به‌صورت خودکار از `db` ساخته می‌شود                                                                                |
| `AUTH_SECRET`            | بله                | —                       | امضا و رمزنگاری JWT نشست Auth.js؛ حداقل ۳۲ کاراکتر                                                                                              |
| `OTP_PEPPER`             | بله                | —                       | کلید HMAC برای هش کردن کدهای OTP؛ حداقل ۳۲ کاراکتر                                                                                              |
| `ATTACHMENT_STORAGE_DIR` | خیر                | `./uploads`             | پوشه خصوصی بایت‌های پیوست در اجرای محلی؛ در Docker Compose برابر `/var/lib/ticketfarsi/uploads` روی volume `uploads`. هرگز داخل `public/` نباشد |
| `NEXTAUTH_URL`           | خیر*               | —                       | آدرس پایه Auth.js برای callbackها؛ در production توصیه می‌شود                                                                                   |
| `APP_PORT`               | خیر                | `3000`                  | پورت میزبان برای سرویس `app` در Docker Compose                                                                                                  |
| `POSTGRES_DB`            | خیر                | `ticketfarsi`           | نام دیتابیس در Docker Compose                                                                                                                   |
| `POSTGRES_USER`          | خیر                | `ticketfarsi`           | کاربر دیتابیس در Docker Compose                                                                                                                 |
| `POSTGRES_PASSWORD`      | بله                | `ticketfarsi`           | رمز دیتابیس؛ در production تغییر دهید و با volume هماهنگ نگه دارید                                                                              |
| `SMTP_*`                 | خیر                | —                       | فعلاً استفاده نمی‌شود؛ فقط placeholder در `.env.example`                                                                                         |
| `ADMIN_NAME`             | فقط `admin:create` | —                       | نام اولین مدیر؛ بخشی از پیکربندی دائمی نیست                                                                                                     |
| `ADMIN_EMAIL`            | فقط `admin:create` | —                       | ایمیل اولین مدیر؛ باید یکتا باشد                                                                                                                |
| `ADMIN_PASSWORD`         | فقط `admin:create` | —                       | رمز اولین مدیر؛ ۱۲ تا ۱۲۸ کاراکتر و در لاگ چاپ نمی‌شود                                                                                          |

\* `NEXTAUTH_URL` در `src/lib/env.ts` اعتبارسنجی نمی‌شود، اما Auth.js آن را می‌خواند. در محیط تولید باید با آدرس عمومی و `NEXT_PUBLIC_APP_URL` هماهنگ باشد.

`ADMIN_NAME`، `ADMIN_EMAIL` و `ADMIN_PASSWORD` را در `.env` ذخیره نکنید. آن‌ها فقط برای اجرای یک‌باره‌ی اسکریپت bootstrap هستند.

### ۶.۱. نکات امنیتی

- `AUTH_SECRET` و `OTP_PEPPER` را در Git، لاگ یا مستندات قرار ندهید.
- `ATTACHMENT_STORAGE_DIR` باید یک مسیر خصوصی خارج از `public/` و وب‌روت باشد؛ نام‌های ذخیره‌سازی مات از سرور تولید می‌شوند و هرگز از نام فایل کاربر یا مسیر کلاینت مشتق نمی‌شوند.
- در تولید، `ticketfarsi_uploads` را با مجوزهای محدود و در برنامه‌های پشتیبان‌گیری خود قرار دهید؛ دسترسی مستقیم وب یا سرو کردن فایل‌ها با وب‌سرور بدون عبور از Route Handler مجاز نیست.
- برای هر محیط (توسعه، staging، production) secret جداگانه بسازید.
- تغییر `AUTH_SECRET` همه نشست‌های فعلی را بی‌اعتبار می‌کند.
- تغییر `OTP_PEPPER` کدهای OTP فعال قبلی را بی‌اعتبار می‌کند.
- `.env` و `.env.local` در `.gitignore` هستند.
- `.env.example` فقط placeholder دارد و نباید secret واقعی در آن نوشته شود.
- `POSTGRES_PASSWORD` پیش‌فرض فقط برای توسعه محلی است.

### ۶.۲. تنظیمات مدیر در برابر متغیرهای محیطی (فاز ۱۰)

صفحه `/admin/settings` فقط برای نقش `ADMIN` (با مجوزهای صریح `settings.read` و `settings.update`) در دسترس است و این تنظیمات را در `SystemSetting` با کلید `helpdesk.settings` نگه می‌دارد:

- `ticketDefaultPriority`: یکی از `LOW`/`MEDIUM`/`HIGH`/`URGENT` با پیش‌فرض `MEDIUM`؛ فقط در ایجاد تیکت‌های جدید استفاده می‌شود.
- `attachmentMaxFileSizeMb`: عدد صحیح ۱ تا ۲۰ با پیش‌فرض ۱۰؛ سقف سخت ۲۰ مگابایت.
- `attachmentMaxPerMessage`: عدد صحیح ۱ تا ۱۰ با پیش‌فرض ۵؛ سقف سخت ۱۰ پیوست.
- `notifications.ticketAssigned`، `notifications.publicReply`، `notifications.statusChanged` و `notifications.priorityChanged`: همه boolean و پیش‌فرض `true`.

این مقادیر در `.env` نیستند، با برنامه اجرا نمی‌شوند و تغییرشان نیازی به restart ندارد. ذخیره‌سازی با Zod strict، مجوزگذاری، بازبینی actor دیتابیسی داخل تراکنش `Serializable`، توکن نسخه (`version`) برای رد ارسال کهنه، و ثبت یک `SETTINGS_UPDATED` با metadata فقط شامل نام فیلدهای تغییر‌یافته انجام می‌شود. در `CONFLICT`، آخرین نسخه‌ی ذخیره‌شده به فرم برگردانده می‌شود تا مدیر بدون تازه‌کردن دستی صفحه دوباره ذخیره کند. مقادیر ذخیره‌شده‌ی خراب/ناقص هنگام خواندن به پیش‌فرض امن برمی‌گردند و اولین ذخیره‌ی معتبر، حتی اگر مقادیر مؤثر برابر پیش‌فرض باشند، payload را با ساختار درست ترمیم می‌کند، `version` را افزایش می‌دهد و audit می‌سازد. no-op فقط وقتی رخ می‌دهد که payload ذخیره‌شده سالم باشد و هیچ فیلدی تغییر نکند. افزایش `version` در سقف `Number.MAX_SAFE_INTEGER` متوقف می‌شود و خطای `VERSION_EXHAUSTED` بدون هیچ نوشتن یا audit برمی‌گردد. هیچ کلید دلخواه یا مسیر ذخیره‌سازی از کلاینت پذیرفته نمی‌شود.

در مقابل، پیکربندی زیرساختی و رازها فقط از متغیرهای محیطی خوانده می‌شوند و در دیتابیس یا پنل مدیر قابل مشاهده/ویرایش نیستند: `AUTH_SECRET`، `OTP_PEPPER`، `POSTGRES_PASSWORD`، `DATABASE_URL`، `ATTACHMENT_STORAGE_DIR` و متغیرهای آینده‌ی SMTP/SMS. `ATTACHMENT_STORAGE_DIR` مسیر فیزیکی فایل‌ها را تعیین می‌کند و تنظیمات پیوست فقط سقف حجم/تعداد را تغییر می‌دهند، نه مسیر یا نام ذخیره‌سازی را.

### ۶.۳. متغیرهای SMTP

در `.env.example` این متغیرها به‌صورت کامنت وجود دارند:

```dotenv
# SMTP_HOST=
# SMTP_PORT=
# SMTP_USER=
# SMTP_PASSWORD=
# SMTP_FROM=
```

**این متغیرها در کد فاز ۵ خوانده نمی‌شوند.** تنظیم آن‌ها باعث فعال شدن OTP نمی‌شود. لایه ارسال در `src/lib/otp/delivery.ts` عمداً بسته است و `isOtpDeliveryConfigured()` مقدار `false` برمی‌گرداند.

---

## ۷. دیتابیس

### ۷.۱. PostgreSQL و Docker

`docker-compose.yml` سه سرویس دارد:

- `db`: PostgreSQL 17 Alpine با volume نام‌دار `pgdata` (نام واقعی `ticketfarsi_pgdata`)، healthcheck با `pg_isready` و پورت loopback `127.0.0.1:5432` برای ابزارهای میزبان.
- `migrate`: image جداگانه با Prisma CLI؛ `prisma migrate deploy` و seed را اجرا می‌کند و با کد `0` تمام می‌شود.
- `app`: image تولیدی Next.js؛ فقط پس از healthy شدن `db` و موفقیت `migrate` شروع می‌شود. volume نام‌دار `uploads` (نام واقعی `ticketfarsi_uploads`) فقط در مسیر `/var/lib/ticketfarsi/uploads` این کانتینر mount می‌شود و `ATTACHMENT_STORAGE_DIR` به همان مسیر اشاره دارد.

`app` و `migrate` از شبکه داخلی Compose و hostname `db` استفاده می‌کنند. پورت دیتابیس به اینترنت باز نیست و فقط روی loopback میزبان منتشر می‌شود. `uploads` هیچ پورت یا mount وبی ندارد و فایل‌های خام فقط از طریق `/api/attachments/[id]` و پس از بررسی مجوز در دسترس‌اند.

دستورهای اصلی:

```bash
docker compose up -d --build
docker compose ps
docker compose logs migrate
docker compose stop
docker compose down
```

> `docker compose down -v` هر دو حجم داده و پیوست‌ها (`ticketfarsi_pgdata` و `ticketfarsi_uploads`) را حذف می‌کند. بدون پشتیبان هماهنگ از هر دو و اجازه صریح اجرا نشود. پشتیبان‌گیری و بازیابی در راهنمای کاربر آمده است.

### ۷.۲. Prisma 7

- `prisma/schema.prisma` فقط `provider = "postgresql"` دارد؛ URL در `prisma.config.ts` تنظیم می‌شود.
- Prisma 7 فایل `.env` را خودکار نمی‌خواند. `prisma.config.ts` با `process.loadEnvFile` ابتدا `.env` و سپس `.env.local` را بارگذاری می‌کند. چون `process.loadEnvFile` متغیرهای از قبل تعیین‌شده را بازنویسی نمی‌کند، متغیرهای محیطی از پیش تنظیم‌شده بر هر دو فایل اولویت دارند و در صورت تکراری بودن یک کلید، مقدار `.env` بر `.env.local` اولویت دارد.
- کلاینت در `src/generated/prisma` تولید می‌شود و در Git نیست.
- `src/lib/db.ts` از `PrismaPg` استفاده می‌کند. Prisma 7 بدون driver adapter کار نمی‌کند.
- یک نمونه `PrismaClient` در development روی `globalThis` نگه داشته می‌شود تا hot reload اتصال‌ها را تمام نکند.

دستورها:

```bash
npm run db:generate
npm run db:validate
npm run db:deploy
npm run db:seed
npm run db:studio
npm run db:migrate -- --name <name>
```

### ۷.۳. مدل‌ها

Schema فعلی ۱۵ مدل و ۷ enum دارد:

| مدل                         | نقش فعلی                                                                          |
| --------------------------- | --------------------------------------------------------------------------------- |
| `User`                      | کاربر، ایمیل یکتا، موبایل اختیاری، `passwordHash` اختیاری، نقش، فعال/غیر‌فعال     |
| `PasswordResetToken`        | ساختار توکن بازیابی رمز؛ منطق و UI ندارد                                          |
| `OtpCode`                   | کد هش‌شده، کانال EMAIL/SMS، انقضا، تلاش، زمان مصرف                                |
| `RateLimitCounter`          | شمارنده پنجره زمانی برای ورود و OTP                                               |
| `TicketCategory`            | دسته‌بندی تیکت؛ انتخاب و تغییر در فاز ۶، بدون CRUD                                |
| `TicketCategoryTranslation` | نام دسته‌بندی به تفکیک زبان                                                       |
| `TicketNumberCounter`       | شمارنده اتمیک شماره تیکت برای هر سال `Asia/Tehran`؛ سقف ۹۹۹۹۹۹                    |
| `Ticket`                    | تیکت با وضعیت، اولویت، سازنده، کارشناس و زمان‌های حل/بستن                         |
| `TicketMessage`             | پیام عمومی یا یادداشت داخلی (`MessageType`)؛ فاز ۷: پاسخ عمومی و یادداشت داخلی    |
| `TicketAttachment`          | متادیتای پیوست متصل به پیام؛ فقط `storedName` مات در DB و بایت‌ها در volume خصوصی |
| `TicketHistory`             | تاریخچه append-only ایجاد، واگذاری، وضعیت، اولویت و دسته‌بندی                     |
| `Notification`              | اعلان درون‌برنامه‌ای کاربر با نوع رویداد، تیکت، payload کمینه و وضعیت خوانده‌شده  |
| `AuditLog`                  | گزارش فقط‌خواندنی رویدادهای کاربر/تیکت/پیام با actor، action و metadata امن       |
| `SystemSetting`             | تنظیمات کلید/مقدار JSON؛ فاز ۱۰: کلید `helpdesk.settings` با payload نسخه‌دار     |
| `AuthProviderSetting`       | تنظیمات provider پیامک؛ منطق ندارد                                                |

Enumها: `Role`، `TicketStatus`، `TicketPriority`، `MessageType`، `OtpChannel`، `OtpPurpose`، `NotificationType`.

نقش‌ها: `USER`، `SUPPORT_AGENT`، `ADMIN`. نقش در JWT و Session هم وجود دارد، اما مبنای مجوز نیست؛ `getViewer()` نقش و وضعیت را در هر درخواست از PostgreSQL می‌خواند.

### ۷.۴. Migrationها

سه migration وجود دارد:

1. `20261203143513_init` — ساخت enumها، ۱۴ جدول، indexها و foreign keyها.
2. `20261203152000_review_fixes` — افزودن `User.phone`، بازسازی پیوست‌ها، `Restrict` برای تاریخچه، index OTP و CHECK constraintها.
3. `20261205120000_phase6_ticket_core` — افزودن `TicketNumberCounter`، CHECKهای سقف شمارنده و backfill سال‌ها از شماره‌های معتبر موجود.

قیدهای سطح دیتابیس:

- `OtpCode.attempts >= 0`
- `RateLimitCounter.count >= 0`
- `TicketAttachment.size > 0`
- `TicketNumberCounter.lastNumber >= 0`
- `TicketNumberCounter.lastNumber <= 999999`

این قیدها در SQL هستند چون Prisma نوع CHECK را مدل نمی‌کند.

فاز ۱۰ migration جدیدی ندارد: جدول `SystemSetting` از migration اولیه موجود است و فقط کلید `helpdesk.settings` در آن استفاده می‌شود. مقادیر JSON در لایه اپلیکیشن اعتبارسنجی و در خواندن به‌صورت فیلد‌به‌فیلد به پیش‌فرض امن برمی‌گردند؛ محدودیت‌های پیوست (۱ تا ۲۰ مگابایت و ۱ تا ۱۰ پیوست) در اپلیکیشن اعمال می‌شوند، نه با CHECK دیتابیس.

### ۷.۵. Seed

`prisma/seed.ts` فقط چهار دسته‌بندی را می‌سازد:

- `technical` / مشکل فنی / Technical
- `billing` / مالی و پرداخت / Billing
- `account` / حساب کاربری / Account
- `other` / سایر / Other

Seed با `upsert` اجرا می‌شود و idempotent است. داده نمونه کاربر یا تیکت ساخته نمی‌شود.

---

## ۸. احراز هویت

### ۸.۱. پیکربندی Auth.js

فایل اصلی: `src/lib/auth/options.ts`

- `secret: env.AUTH_SECRET`
- `session.strategy: "jwt"`
- `session.maxAge: 7 روز`
- `session.updateAge: 24 ساعت`
- `pages.signIn: "/login"`
- دو Credentials Provider:
  - `password`
  - `otp`
- `debug: false`

مسیر Auth.js:

```
src/app/api/auth/[...nextauth]/route.ts
```

که `GET` و `POST` را به handler اختصاص می‌دهد.

### ۸.۲. ورود با رمز عبور

فایل‌ها:

- `src/lib/auth/password.ts` — هش و بررسی scrypt.
- `src/lib/auth/password-auth.ts` — منطق ورود.
- `src/lib/repositories/users.ts` — واکشی کاربر.
- `src/lib/validation/auth.ts` — اعتبارسنجی Zod.

جریان:

1. Auth.js پرووایدر `password` را صدا می‌زند.
2. `authenticateWithPassword` ورودی را با Zod بررسی می‌کند.
3. rate limit برای `password:login:<email>` بررسی می‌شود.
4. کاربر با ایمیل نرمال‌شده (lowercase) از دیتابیس خوانده می‌شود.
5. اگر کاربر نباشد، یک هش ساختگی برای هم‌سطح کردن زمان بررسی استفاده می‌شود.
6. رمز با scrypt بررسی می‌شود.
7. کاربر باید `isActive` و `passwordHash` داشته باشد.
8. در صورت موفقیت، `{ id, name, email, role }` برگردانده می‌شود.

مشخصات هش:

```
scrypt$N$r$p$salt$hash
```

- `N = 16384`
- `r = 8`
- `p = 1`
- طول کلید ۶۴ بایت
- salt تصادفی ۱۶ بایت
- مقایسه با `timingSafeEqual`

محدودیت ورود با رمز:

- ۱۰ تلاش در هر ۱۵ دقیقه برای هر ایمیل.
- پاسخ خطا عمومی است و وجود یا نبود کاربر را افشا نمی‌کند.

### ۸.۳. ورود با OTP

فایل‌ها:

- `src/lib/otp/service.ts` — تولید، هش، بررسی، انقضا و محدودیت‌ها.
- `src/lib/otp/delivery.ts` — لایه ارسال (فعلاً بسته).
- `src/lib/repositories/otp.ts` — دسترسی داده OTP.
- `src/lib/auth/otp-auth.ts` — اتصال OTP به Auth.js.
- `src/app/api/auth/otp/request/route.ts` — دریافت درخواست ارسال کد.

جریان صدور:

1. ورودی با Zod بررسی می‌شود؛ ایمیل یا شماره موبایل.
2. کانال از روی وجود `@` تشخیص داده می‌شود: `EMAIL` یا `SMS`.
3. rate limit درخواست بررسی می‌شود.
4. cooldown ۶۰ ثانیه‌ای بررسی می‌شود.
5. کاربر فعال (در صورت وجود) پیدا می‌شود.
6. کد ۶ رقمی با `randomInt` تولید می‌شود.
7. کد با HMAC-SHA256 و `OTP_PEPPER` هش می‌شود.
8. کد قبلی فعال در یک تراکنش مصرف و کد جدید ساخته می‌شود.
9. کد خام فقط به لایه ارسال برگردانده می‌شود؛ در دیتابیس ذخیره نمی‌شود.

جریان بررسی:

1. ورودی با Zod بررسی می‌شود.
2. rate limit بررسی می‌شود.
3. آخرین OTP فعال و منقضی‌نشده خوانده می‌شود.
4. اگر تلاش‌ها به ۵ برسد، کد قفل و مصرف می‌شود.
5. هش کد ورودی با هش ذخیره‌شده با `timingSafeEqual` مقایسه می‌شود.
6. کد اشتباه، شمارنده تلاش را زیاد می‌کند.
7. کد درست با یک `updateMany` شرطی مصرف می‌شود؛ بنابراین استفاده هم‌زمان و reuse ممکن نیست.
8. کاربر فعال دوباره از دیتابیس خوانده می‌شود.
9. در صورت موفقیت، کاربر به Auth.js برگردانده می‌شود.

### ۸.۴. محدودیت‌های OTP

| مورد                   | مقدار                        |
| ---------------------- | ---------------------------- |
| TTL                    | ۱۰ دقیقه                     |
| حداکثر تلاش برای هر کد | ۵                            |
| cooldown ارسال مجدد    | ۶۰ ثانیه                     |
| سقف درخواست            | ۵ در ۱۵ دقیقه برای هر شناسه  |
| سقف بررسی              | ۱۰ در ۱۵ دقیقه برای هر شناسه |
| طول کد                 | ۶ رقم                        |
| کانال‌ها               | EMAIL و SMS                  |

Rate limitها در جدول `RateLimitCounter` و به‌صورت پنجره زمانی ثابت ذخیره می‌شوند. کلیدها شامل شناسه و نوع عملیات هستند.

### ۸.۵. وضعیت ارسال OTP

`src/lib/otp/delivery.ts`:

```ts
export function isOtpDeliveryConfigured(): boolean {
  return false;
}
```

`deliverOtp` نیز عمداً خطا می‌دهد. دلیل: هیچ سرویس SMTP/SMS تأیید‌شده‌ای در فاز ۵ وجود ندارد و نمایش یا لاگ کردن کد خام مجاز نیست.

نتیجه:

- مسیر `POST /api/auth/otp/request` قبل از صدور کد، پاسخ `503` با `delivery_unavailable` می‌دهد.
- صفحه ورود پیام «ارسال کد در این محیط پیکربندی نشده است» را نمایش می‌دهد.
- منطق OTP در سطح سرویس تست شده است، اما جریان واقعی کاربر نهایی قابل استفاده نیست.

### ۸.۶. نشست و کوکی

- نشست JWT رمزنگاری‌شده است.
- کوکی پیش‌فرض Auth.js: `next-auth.session-token` روی HTTP و `__Secure-next-auth.session-token` روی HTTPS.
- `HttpOnly` فعال است.
- `SameSite=Lax` است.
- در HTTPS پرچم `Secure` فعال می‌شود؛ در `localhost` HTTP غیر‌فعال است.
- عمر ۷ روز با به‌روزرسانی ۲۴ ساعته.
- دستکاری یا رمزگشایی ناموفق JWT باعث بی‌اعتبار شدن نشست می‌شود.
- Auth.js ممکن است برای JWT نامعتبر خطای `JWT_SESSION_ERROR` در لاگ ثبت کند؛ این خطا محتوای حساس چاپ نمی‌کند.

### ۸.۷. تایپ‌ها

`src/types/next-auth.d.ts` فیلدهای `id` و `role` را به `Session` و `JWT` اضافه می‌کند. این فیلدها در callbackهای `jwt` و `session` پر می‌شوند.

### ۸.۸. محدودیت‌های امنیتی فعلی

- صفحات `/admin/users` و `/admin/users/[id]` با guard سرور محافظت می‌شوند؛ `/forbidden` برای کاربر وارد‌شده ولی بدون مجوز است.
- `isActive` و نقش در هر درخواست از PostgreSQL خوانده می‌شوند؛ نشست JWT قدیمی دسترسی اضافه نمی‌دهد.
- RBAC در کد تعریف شده است؛ نقش داخل JWT فقط نمایشی/سازگاری است.
- ثبت‌نام، دعوت کاربر، ساخت کاربر توسط مدیر و بازیابی رمز وجود ندارد.
- middleware یا proxy به‌عنوان مرز امنیتی استفاده نمی‌شود؛ بررسی در صفحه، Server Action و سرویس انجام می‌شود.
- Rate limitها پاک‌سازی خودکار ندارند.
- OTP ارسال نمی‌شود.
- گزارش رویداد در `/admin/audit` فقط‌خواندنی و مخصوص مدیران است؛ ویرایش/حذف، فیلتر پیشرفته و ثبت IP وجود ندارد.
- اعلان‌ها فقط درون‌برنامه‌ای‌اند؛ ارسال ایمیل/پوش/real-time و ترجیحات شخصی کاربر وجود ندارد. مدیر می‌تواند چهار کلید اعلان درون‌برنامه‌ای را در `/admin/settings` روشن یا خاموش کند.
- `/admin/settings` فقط تنظیمات تعریف‌شده‌ی فاز ۱۰ را مدیریت می‌کند؛ رازها، SMTP/SMS، رمزنگاری اعتبارنامه‌ها، برندینگ، زبان/منطقه زمانی، دسته‌بندی/وضعیت سفارشی و ترجیحات کاربر در آن نیستند.

### ۸.۹. RBAC و مدیریت کاربران (فاز ۵)

فایل‌ها:

- `src/lib/auth/permissions.ts` — کاتالوگ `PERMISSIONS`، نگاشت `ROLE_PERMISSIONS` و `can(role, permission)`.
- `src/lib/auth/viewer.ts` — `Viewer` و `loadViewerById` با select امن `id, name, email, role, isActive`.
- `src/lib/auth/session.ts` — `getViewer()` که شناسه را از نشست می‌گیرد و کاربر را از دیتابیس دوباره می‌خواند.
- `src/lib/auth/authorization.ts` — `assertCan` و خطاهای `AuthenticationRequiredError`/`PermissionDeniedError`.
- `src/lib/auth/guard.ts` — guardهای صفحه و Server Action.
- `src/lib/services/user-management.ts` — قوانین، تراکنش، محافظت آخرین مدیر و Audit Log.
- `src/lib/repositories/admin-users.ts` — کوئری‌های امن بدون `passwordHash`.
- `src/lib/repositories/audit-log.ts` — کاتالوگ typed، نوشتن Audit Log در تراکنش و خواندن صفحه‌بندی‌شده بدون IP.
- `src/lib/repositories/notifications.ts` و `src/lib/services/notifications.ts` — نوشتن اعلان در تراکنش و خواندن/شمارش/علامت‌گذاری کاربرمحور با بازبینی actor.
- `src/lib/services/audit.ts` — سرویس فقط‌خواندنی گزارش رویداد با مجوز `audit.read`.
- `src/lib/settings/defaults.ts` — کلید `helpdesk.settings`، پیش‌فرض‌ها و محدوده‌های معتبر.
- `src/lib/validation/settings.ts` — اسکیمای strict ذخیره‌سازی، خواننده‌ی FormData و کدهای خطای فیلد.
- `src/lib/repositories/settings.ts` — خواندن مقاوم JSON ذخیره‌شده، نوشتن `upsert` در تراکنش و خواندن actor دیتابیسی.
- `src/lib/services/settings.ts` — مجوزها، تراکنش `Serializable`، بررسی نسخه، no-op و ثبت یک audit اتمیک.
- `src/actions/settings.ts` — Server Action ذخیره‌ی تنظیمات با بازبینی مجوز و revalidatePath.
- `src/lib/validation/admin-users.ts` — اسکیماهای Zod با `.strict()` و پارس امن query.
- `src/actions/admin-users.ts` — Server Actionهای ویرایش هویت، نقش و وضعیت.
- `scripts/create-admin.ts` — Bootstrap اولین مدیر.

نقش‌ها و مجوزها:

| نقش             | مجوزها                                                                                                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `USER`          | `tickets.create`, `tickets.readOwn`, `messages.readPublic`, `messages.createPublic`؛ بدون دسترسی داخلی و مدیریتی                                                                                             |
| `SUPPORT_AGENT` | `tickets.create`, `tickets.readOwn`, `tickets.readAll`, `tickets.assign`, `tickets.changeStatus`, `tickets.changePriority`, `tickets.changeCategory` و چهار مجوز `messages.*`؛ بدون دسترسی به مدیریت کاربران |
| `ADMIN`         | همه مجوزهای صریح کاربران، تیکت‌ها، پیام‌ها و تنظیمات (`settings.read`، `settings.update`)                                                                                                                    |

هیچ wildcard یا مجوز `*` وجود ندارد. افزودن مجوز جدید یعنی تغییر کد، نگاشت نقش و تست.

جریان مجوز:

1. `getViewer()` شناسه کاربر را از `getServerSession` می‌گیرد.
2. `loadViewerById` کاربر را از PostgreSQL با فیلدهای امن می‌خواند.
3. کاربر ناموجود یا `isActive: false` به `null` تبدیل می‌شود.
4. صفحه با `requirePermissionForPage` به `/login` یا `/forbidden` هدایت می‌شود.
5. Server Action با `requirePermissionForAction` خطای typed برمی‌گرداند.
6. سرویس قبل از mutation، actor را داخل تراکنش دوباره بررسی می‌کند؛ بنابراین viewer قدیمی یا جعلی کافی نیست.

مدیریت کاربر:

- فهرست با جست‌وجوی نام/ایمیل/موبایل، فیلتر نقش و وضعیت و صفحه‌بندی.
- جزئیات شامل ویرایش نام/ایمیل/موبایل، تغییر نقش و فعال/غیر‌فعال‌سازی.
- مدیر نمی‌تواند نقش یا وضعیت حساب خودش را تغییر دهد.
- آخرین مدیر فعال قابل تنزل یا غیر‌فعال‌سازی نیست؛ تراکنش `Serializable` و retry خطای `TransactionWriteConflict` از حذف هم‌زمان همه مدیران جلوگیری می‌کند.
- Audit Log برای تغییر نقش/وضعیت/هویت و همچنین ایجاد/تغییرهای تیکت و پیام‌ها در تراکنش همان تغییر نوشته می‌شود و actor، action، entity و metadata امن دارد؛ رمز، هش، بدنه پیام، داده هویتی و IP در آن نیست. خواندن گزارش فقط با `audit.read` و نقش فعلی `ADMIN` از دیتابیس مجاز است.
- اعلان‌ها سمت سرور و در تراکنش همان mutation ساخته می‌شوند؛ گیرندگان از سازنده/کارشناس مسئول تعیین و actor حذف می‌شود. خواندن/شمارش/علامت‌گذاری با `userId` نشست و بازبینی actor از دیتابیس انجام می‌شود و payload فقط شماره تیکت دارد.
- مجوز صریح `audit.read` فقط به `ADMIN` داده شده است؛ `/admin/audit` و لینک آن برای سایر نقش‌ها در دسترس نیست.
- مجوزهای صریح `settings.read` و `settings.update` نیز فقط به `ADMIN` داده شده‌اند. صفحه `/admin/settings` با `requirePermissionForPage`، Server Action با `requirePermissionForAction` و سرویس‌ها با `assertCan` و بازبینی actor دیتابیسی داخل تراکنش محافظت می‌شوند؛ هیچ کلید/فیلد ناشناخته یا نقش/actor جعلی پذیرفته نمی‌شود.
- Bootstrap با `admin:create` انجام می‌شود؛ Docker، migration و seed هیچ مدیر پیش‌فرضی نمی‌سازند.

---

## ۹. مسیرها و APIها

### ۹.۱. صفحات

| مسیر                | نوع                            | وضعیت          | توضیح                                                                |
| ------------------- | ------------------------------ | -------------- | -------------------------------------------------------------------- |
| `/`                 | Server Component               | پیاده‌سازی شده | صفحه اصلی دوزبانه                                                    |
| `/login`            | Server Component + Client Form | پیاده‌سازی شده | فرم رمز عبور و OTP؛ اگر viewer فعال باشد به `/` هدایت می‌شود         |
| `/forbidden`        | Server Component               | پیاده‌سازی شده | صفحه ۴۰۳ برای کاربر وارد‌شده بدون مجوز                               |
| `/admin/users`      | Server Component               | پیاده‌سازی شده | فهرست، جست‌وجو، فیلتر و صفحه‌بندی کاربران؛ فقط `users.read`          |
| `/admin/users/[id]` | Server Component + Client Form | پیاده‌سازی شده | جزئیات، ویرایش هویت، تغییر نقش و وضعیت؛ فقط `users.read` برای مشاهده |
| `/tickets`          | Server Component               | پیاده‌سازی شده | فهرست و فیلتر وضعیت/اولویت/دسته؛ `USER` فقط تیکت خودش                |
| `/tickets/new`      | Server Component + Client Form | پیاده‌سازی شده | ایجاد تیکت با عنوان، توضیح و دسته فعال                               |
| `/tickets/[id]`     | Server Component + Client Form | پیاده‌سازی شده | جزئیات، تاریخچه و فرم‌های مدیریت؛ دسترسی غیرمجاز ۴۰۴                 |
| `/notifications`    | Server Component + Client Form | پیاده‌سازی شده | اعلان‌های کاربر با صفحه‌بندی، شمارنده خوانده‌نشده، خواندن یکی/همه    |
| `/admin/audit`      | Server Component               | پیاده‌سازی شده | گزارش رویداد فقط‌خواندنی و صفحه‌بندی‌شده؛ فقط `audit.read` (مدیر)    |
| `/admin/settings`   | Server Component + Client Form | پیاده‌سازی شده | تنظیمات مدیر با `settings.read`/`settings.update` (فقط مدیر)         |
| `/dashboard`        | Server Component               | پیاده‌سازی شده | داشبورد نقش‌محور با بازبینی actor دیتابیسی                           |
| `/_not-found`       | داخلی Next.js                  | پیش‌فرض        | صفحه ۴۰۴ سفارشی ندارد                                                |

### ۹.۲. APIها

| مسیر                             | متد      | وضعیت                       | توضیح                                                                                                                                                                                                                                     |
| -------------------------------- | -------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/health`                    | GET      | پیاده‌سازی شده              | فقط liveness؛ پاسخ `{"status":"ok"}`. دیتابیس را بررسی نمی‌کند                                                                                                                                                                            |
| `/api/auth/[...nextauth]`        | GET/POST | پیاده‌سازی شده              | csrf، session، signin، signout، callbackها                                                                                                                                                                                                |
| `/api/auth/otp/request`          | POST     | پیاده‌سازی شده اما غیر‌فعال | درخواست OTP؛ فعلاً `503 delivery_unavailable`                                                                                                                                                                                              |
| `/api/messages/[id]/attachments` | POST     | پیاده‌سازی شده              | آپلود ۱ تا سقف مؤثر پیوست (پیش‌فرض ۵، قابل تنظیم ۱ تا ۱۰) برای پیام قابل‌دسترس؛ فقط `multipart/form-data` با فیلد تکراری `files` و رعایت سقف مؤثر هر فایل (پیش‌فرض ۱۰MB، قابل تنظیم ۱ تا ۲۰MB)؛ پاسخ `201` با متادیتا (بدون `storedName`) |
| `/api/attachments/[id]`          | GET      | پیاده‌سازی شده              | دانلود با بررسی نشست، نقش/وضعیت actor، دسترسی تیکت و نوع پیام؛ `Content-Disposition: attachment`، `nosniff` و `Cache-Control: private, no-store`؛ پیوست داخلی/غیرقابل‌دسترس/ناموجود یکسان `404`                                           |

### ۹.۳. نکات API درخواست OTP

- فقط `POST` پذیرفته می‌شود.
- Origin باید با Host هم‌خوان باشد؛ در غیر این صورت `403`.
- بدنه حداکثر ۱۰۲۴ بایت است؛ بیشتر از آن `413`.
- بدنه باید JSON معتبر باشد؛ در غیر این صورت `400`.
- شناسه باید ایمیل یا شماره موبایل معتبر باشد؛ در غیر این صورت `400`.
- در وضعیت فعلی، پس از اعتبارسنجی، پاسخ `503` می‌آید.
- در صورت فعال بودن ارسال، موفقیت `202` و محدودیت نرخ `429` خواهد بود.

### ۹.۴. مسیرهای وجود نداشته

این مسیرها هنوز وجود ندارند:

- `/register`
- `/forgot-password`

درخواست به آن‌ها ۴۰۴ می‌دهد. مکالمه و پیوست از طریق Server Actionهای پیام و دو Route Handler بالا پیاده‌سازی شده‌اند؛ مسیر `/api/tickets` همچنان وجود ندارد.

---

## ۱۰. رابط کاربری، i18n و تم

### ۱۰.۱. Layout

`src/app/layout.tsx`:

- `lang` و `dir` را از locale می‌گیرد.
- فونت Vazirmatn را با `next/font/google` بارگذاری می‌کند.
- `AppThemeProvider` را دور کل صفحه می‌گذارد.
- `SiteHeader` و فوتر را نمایش می‌دهد.
- لینک «پرش به محتوای اصلی» برای دسترسی‌پذیری دارد.
- `generateMetadata` عنوان و توضیح را بر اساس locale می‌سازد.

### ۱۰.۲. i18n

فایل‌ها:

- `src/i18n/config.ts` — واژه‌نامه‌ها و `getDirection`.
- `src/i18n/server.ts` — خواندن locale از کوکی.
- `src/actions/set-locale.ts` — Server Action تغییر زبان.

نکات:

- زبان‌ها: `fa` (پیش‌فرض) و `en`.
- کوکی: `ticketfarsi_locale`.
- عمر کوکی: یک سال.
- `httpOnly` و `sameSite=lax`.
- هیچ prefix زبانی در URL وجود ندارد.
- واژه‌نامه انگلیسی باید ساختار کامل فارسی را داشته باشد؛ `Dictionary` از نوع فارسی استخراج می‌شود.
- متن رابط نباید در کامپوننت hardcode شود؛ به‌جز نام زبان‌ها («فارسی» و «English») که عمداً ترجمه نمی‌شوند.

### ۱۰.۳. تم

- `next-themes` با `attribute="class"`.
- `defaultTheme="system"`.
- `enableSystem` و `disableTransitionOnChange`.
- کلاس `.dark` روی `<html>`.
- توکن‌های رنگ در `src/app/globals.css`.
- کامپوننت‌ها از utilityهای semantic مثل `bg-surface` و `text-muted` استفاده می‌کنند.
- تغییر تم نیاز به جاوااسکریپت دارد.

### ۱۰.۴. کامپوننت‌ها

- `SiteHeader` — Server Component؛ نشست را می‌خواند و `AuthMenu` را نمایش می‌دهد.
- `LocaleSwitcher` — فرم Server Action.
- `ThemeToggle` — Client Component.
- `AuthMenu` — Client Component؛ ورود/خروج.
- `LoginForm` — Client Component؛ دو فرم و وضعیت pending/error/notice.
- `Button` — دکمه مشترک با variantهای `primary`، `subtle`، `ghost` و `danger`.
- `UserIdentityForm`، `UserRoleForm` و `UserStatusForm` — Client Component؛ سه فرم صفحه جزئیات کاربر.
- `AdminRouteError` — Client Component مشترک برای `error.tsx` مسیرهای مدیریت.
- `loading.tsx` — Server Component؛ اسکلت بارگذاری فهرست و جزئیات.

### ۱۰.۵. دسترسی‌پذیری

- لینک پرش به محتوا.
- `aria-label` برای انتخاب زبان و تغییر تم.
- `aria-pressed` برای دکمه زبان فعال.
- `role="alert"` برای خطاها.
- `aria-live="polite"` برای ناحیه پیام‌ها.
- `dir="ltr"` برای فیلدهای ایمیل، رمز و کد.
- `autoComplete` مناسب برای ایمیل، رمز و OTP.
- `inputMode="numeric"` برای کد OTP.
- `aria-busy="true"` و متن `role="status"` در حالت‌های بارگذاری.
- `disabled` همراه با توضیح متنی برای فرم‌های غیرقابل‌تغییر.

### ۱۰.۶. Design System

پروژه یک design system کوچک و درون‌کد دارد؛ کتابخانه کامپوننت یا CSS-in-JS اضافه نشده است.

- **توکن‌ها:** رنگ‌ها، شعاع گوشه و سایه‌ها در `src/app/globals.css` به‌صورت CSS variable تعریف شده‌اند و در Tailwind با نام‌های معنایی مثل `bg-surface`، `text-muted`، `border-border` و `rounded-card` استفاده می‌شوند.
- **تم:** کلاس `.dark` روی `<html>` مقدار متغیرها را عوض می‌کند. کامپوننت‌ها نباید رنگ خام (`bg-gray-100`) داشته باشند؛ استفاده از توکن معنایی اجباری است.
- **Button:** تنها کامپوننت مشترک در `src/components/ui/button.tsx` با variantهای `primary`، `subtle`، `ghost` و `danger` و sizeهای `sm`/`md`/`icon`. دکمه‌های لینک‌مانند از `next/link` با همان کلاس‌ها استفاده می‌کنند.
- **فاصله‌گذاری و چیدمان:** الگوی رایج `mx-auto w-full max-w-5xl px-6 py-12` برای صفحه و `rounded-card border border-border bg-surface p-6` برای کارت است.
- **RTL:** از logical propertyهای Tailwind (`ms-*`، `me-*`، `text-start`) و `dir` روی `<html>` استفاده می‌شود؛ استایل اختصاصی RTL نوشته نمی‌شود.

قاعده: اگر الگویی فقط یک‌بار استفاده می‌شود، انتزاعی برای آن ساخته نمی‌شود. انتزاع وقتی توجیه دارد که حداقل دو مصرف واقعی و رفتار مشترک وجود داشته باشد.

### ۱۰.۷. فرم‌ها و اعتبارسنجی

React Hook Form و کتابخانه فرم اضافه نشده است. معماری واقعی چنین است:

1. فرم یک Client Component است و با `useActionState` به Server Action وصل می‌شود.
2. Server Action با `FormData` کار می‌کند، فیلدهای غیرمنتظره را رد می‌کند و سپس با Zod parse می‌کند.
3. اسکیماها در `src/lib/validation/admin-users.ts` با `.strict()` تعریف شده‌اند؛ فیلدهایی مثل `role`، `isActive` یا `passwordHash` در فرم هویت پذیرفته نمی‌شوند (جلوگیری از mass assignment).
4. خروجی اکشن یک `AdminActionState` است: `idle`، `success` یا `error` همراه با `code` و `fieldErrors`.
5. خطاهای فیلد با `aria-invalid` و `aria-describedby` به ورودی وصل می‌شوند؛ خطای عمومی فقط وقتی نمایش داده می‌شود که خطای فیلد وجود نداشته باشد.
6. پس از موفقیت، `revalidatePath` داده صفحه را تازه می‌کند و پیام موفقیت نمایش داده می‌شود.

ترتیب امنیتی در Server Actionها:

1. احراز هویت (`requireAuthenticatedViewerForAction` یا `requirePermissionForAction`).
2. بررسی فیلدهای غیرمنتظره.
3. اعتبارسنجی ورودی.
4. بررسی مجوز وابسته به ورودی (`assertCan`).
5. فراخوانی سرویس؛ سرویس actor را داخل تراکنش دوباره بررسی می‌کند.

اعتبارسنجی سمت کلاینت فقط برای تجربه کاربری است؛ مرجع نهایی سرور است.

### ۱۰.۸. الگوهای React و Clean Code

- **Server Component پیش‌فرض:** صفحه‌ها داده را در سرور می‌خوانند. `"use client"` فقط برای فرم، منو، تم و error boundary استفاده می‌شود.
- **مرز کلاینت کوچک:** هر فرم فقط همان فرم را مدیریت می‌کند؛ state مشترک به بالاتر منتقل نمی‌شود.
- **`useActionState` به‌جای state دستی:** pending و نتیجه اکشن از React گرفته می‌شود و کد تکراری ندارد.
- **`useSyncExternalStore` برای locale در کلاینت:** هوک `useLocale` مقدار را از `document.documentElement.lang` می‌خواند؛ setState در effect استفاده نمی‌شود.
- **منطق کسب‌وکار در سرویس:** صفحه و اکشن فقط ورودی/خروجی و پیام هستند؛ قوانین در `src/lib/services` است.
- **دسترسی داده در repository:** کوئری Prisma در `src/lib/repositories` و با select صریح است؛ `passwordHash` انتخاب نمی‌شود.
- **خطاهای typed:** `UserManagementError`، `AuthenticationRequiredError` و `PermissionDeniedError` به کد قابل ترجمه تبدیل می‌شوند؛ متن خطای داخلی به کاربر نمی‌رسد.
- **نام‌گذاری:** توابع با فعل (`getUserDetail`، `changeUserRole`)، کامپوننت‌ها با PascalCase و ثابت‌ها با UPPER_SNAKE_CASE.
- **کامنت فقط برای «چرا»:** توضیح تصمیم‌های غیربدیهی مثل تراکنش Serializable یا شکل خطای driver adapter، نه تکرار نام تابع.

---

## ۱۱. اسکریپت‌ها و کنترل کیفیت

| دستور                                 | کار                                                                     |
| ------------------------------------- | ----------------------------------------------------------------------- |
| `npm run dev`                         | اجرای توسعه                                                             |
| `npm run build`                       | build تولیدی                                                            |
| `npm run start`                       | اجرای build                                                             |
| `npm run lint`                        | ESLint                                                                  |
| `npm run typecheck`                   | بررسی TypeScript                                                        |
| `npm run format`                      | فرمت با Prettier                                                        |
| `npm run format:check`                | بررسی فرمت                                                              |
| `npm run test`                        | تست احراز هویت، RBAC، تیکت، مکالمه/پیوست، اعلان، گزارش رویداد و تنظیمات |
| `npm run test:auth`                   | تست احراز هویت                                                          |
| `npm run test:rbac`                   | تست RBAC و مدیریت کاربران                                               |
| `npm run test:tickets`                | تست هسته تیکت                                                           |
| `npm run test:messages`               | تست مکالمه، دسترسی و پیوست‌ها                                           |
| `npm run test:settings`               | تست تنظیمات مدیر                                                        |
| `npm run admin:create`                | ساخت اولین مدیر                                                         |
| `npm run db:generate`                 | تولید Prisma Client                                                     |
| `npm run db:validate`                 | اعتبارسنجی schema                                                       |
| `npm run db:deploy`                   | اعمال migrationها                                                       |
| `npm run db:seed`                     | داده اولیه                                                              |
| `npm run db:studio`                   | Prisma Studio                                                           |
| `npm run db:migrate -- --name <name>` | migration جدید                                                          |
| `docker compose up -d --build`        | اجرای کامل تولیدی                                                       |
| `docker compose logs -f app`          | لاگ برنامه                                                              |
| `docker compose run --rm migrate`     | migration و seed                                                        |

قبل از commit یا تحویل، این ترتیب توصیه می‌شود:

```bash
npm run typecheck
npm run lint
npm run format:check
npm run test
npm run build
```

`test` به دیتابیس نیاز دارد و باید پس از `db:deploy` اجرا شود. تست‌ها را روی دیتابیس توسعه یا production اجرا نکنید؛ از یک دیتابیس دورریختنی استفاده کنید (بخش ۱۲.۲).

---

## ۱۲. تست‌ها

### ۱۲.۱. اجرا

```bash
npm run test
```

این اسکریپت از `node --test`، `tsx` و `scripts/run-tests.ts` استفاده می‌کند. اجراکننده ابتدا `.env` و سپس `.env.local` را بارگذاری می‌کند (متغیرهای از پیش تنظیم‌شده و کلیدهای `.env` بازنویسی نمی‌شوند)، با اعتبارنامه‌های `DATABASE_URL` به دیتابیس نگهدارنده `postgres` وصل می‌شود، یک دیتابیس موقت با نام `ticketfarsi_test_<timestamp>_<pid>` می‌سازد، migrationها را فقط روی همان دیتابیس اعمال می‌کند، تست‌ها را به‌صورت سری با `--test-concurrency=1` و `DATABASE_URL` موقت اجرا می‌کند و در پایان دیتابیس موقت را حذف می‌کند. دیتابیس اصلی برنامه هرگز تغییر نمی‌کند و همه تست‌های دیتابیسی (auth، RBAC، tickets و messages) با `assertIsolatedTestDatabase()` در صورت مشاهده نام دیتابیس غیر از `ticketfarsi_test*` اجرا را متوقف می‌کنند.

برای اجرای جداگانه:

```bash
npm run test:auth
npm run test:rbac
npm run test:tickets
npm run test:messages
npm run test:dashboard
npm run test:notifications
npm run test:audit
npm run test:settings
```

### ۱۲.۲. پیش‌نیاز

- PostgreSQL در حال اجرا.
- `.env.local` (یا `.env`) با `DATABASE_URL`، `AUTH_SECRET` و `OTP_PEPPER`.
- کاربر `DATABASE_URL` اجازه ساخت و حذف دیتابیس موقت را داشته باشد؛ کاربر پیش‌فرض Docker این دسترسی را دارد.

migrationهای دیتابیس موقت به‌صورت خودکار اعمال می‌شوند. اگر نمی‌خواهید دیتابیس موقت روی سرور اصلی ساخته شود، می‌توانید PostgreSQL را در یک کانتینر جدا اجرا کنید و `DATABASE_URL` را به آن اشاره دهید؛ اجراکننده همچنان دیتابیس موقت خودش را می‌سازد و حذف می‌کند:

```powershell
docker run -d --name ticketfarsi-test-db `
  -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=ticketfarsi_test `
  -p 127.0.0.1:55432:5432 postgres:17-alpine

$env:DATABASE_URL="postgresql://test:test@127.0.0.1:55432/ticketfarsi_test?schema=public"
npm.cmd run test
```

`process.loadEnvFile` متغیرهایی را که از قبل در محیط تنظیم شده‌اند بازنویسی نمی‌کند؛ بنابراین متغیر محیطی تست بر هر دو فایل اولویت دارد. همچنین چون `.env` پیش از `.env.local` بارگذاری می‌شود، در صورت تکراری بودن یک کلید میان این دو فایل، مقدار `.env` اولویت دارد. پس از پایان کار، کانتینر تست را با `docker rm -f ticketfarsi-test-db` حذف کنید.

### ۱۲.۳. پوشش فعلی

`tests/auth/auth.test.ts` این موارد را بررسی می‌کند:

1. هش و بررسی رمز عبور، شامل ورودی نادرست و هش نامعتبر.
2. ورود موفق با رمز عبور و عدم بازگشت `passwordHash`.
3. نرمال‌سازی ایمیل و رد رمز اشتباه و کاربر ناموجود.
4. رد کاربر غیر‌فعال.
5. محدودیت نرخ ورود با رمز.
6. هش شدن OTP، اتصال به کاربر و انقضا.
7. موفقیت یک‌باره OTP و جلوگیری از reuse.
8. قفل شدن OTP پس از ۵ تلاش.
9. رد OTP منقضی.
10. باطل شدن کد قبلی با صدور کد جدید.
11. محدودیت درخواست OTP.
12. محدودیت بررسی OTP.
13. ورود OTP برای کاربر فعال و رد reuse.
14. رد کد نامعتبر و منقضی در ورود OTP.
15. صحت فیلدهای JWT و رد توکن دستکاری‌شده یا secret اشتباه.

`tests/rbac/rbac.test.ts` این موارد را بررسی می‌کند:

1. کاتالوگ صریح مجوزها و نگاشت نقش‌ها؛ نبود wildcard.
2. `assertCan` برای viewer ناموجود، غیر‌فعال و بدون مجوز.
3. بازخوانی نقش و `isActive` از دیتابیس (اعمال فوری تغییر نقش و غیر‌فعال‌سازی).
4. از دست دادن دسترسی actor غیر‌فعال حتی با viewer قدیمی.
5. رد تلاش‌های privilege escalation و viewer جعلی در سرویس.
6. رد تغییر نقش و غیر‌فعال‌سازی حساب توسط خود مدیر.
7. نبود `passwordHash` در کوئری‌ها و Audit Log بدون رمز/هش.
8. Audit Log با actor و metadata قبل/بعد.
9. حفظ حداقل یک مدیر فعال در تغییر نقش و غیر‌فعال‌سازی هم‌زمان؛ فقط یک تغییر موفق می‌شود و Audit Log تراکنش رد‌شده باقی نمی‌ماند.
10. رد فیلدهای mass assignment (`role`، `isActive`، `passwordHash`، `actorId`) توسط اسکیماهای `.strict()`.
11. نرمال‌سازی و اعتبارسنجی نام، ایمیل و موبایل؛ رد ایمیل/موبایل نامعتبر.
12. پارس امن query فهرست؛ نادیده گرفتن مقدار نامعتبر و آرایه به‌جای خطا.
13. نگاشت پایدار خطاهای داخلی به کد قابل ترجمه.
14. اتمیک بودن ویرایش هویت هنگام تعارض ایمیل یکتا؛ نام تغییر نمی‌کند.
15. نبود Audit Log برای تغییر بی‌اثر (no-op) نقش یا وضعیت.
16. ثبت Audit Log تغییر هویت فقط با نام فیلدهای تغییریافته و بدون مقدار حساس، و نبود رکورد در no-op.
17. رد `audit.read` برای `USER` و `SUPPORT_AGENT` و اعطای آن فقط به `ADMIN`.

`tests/tickets/tickets.test.ts` این موارد را بررسی می‌کند:

1. قالب شماره `TF-YYYY-NNNNNN`، سال تهران و رد overflow.
2. جدول انتقال وضعیت، حفظ `resolvedAt` در بستن تیکت حل‌شده، پاک‌شدن هر دو زمان در بازگشایی و ثبت چرخه حل مجدد.
3. تشخیص خطای تعارض تراکنش در شکل‌های Prisma `P2034`، `TransactionWriteConflict` و `meta.driverAdapterError.cause` با SQLSTATE `40001`.
4. fallback نام دسته‌بندی: زبان درخواستی، زبان دیگر، slug.
5. رد mass assignment و مقادیر نامعتبر در اسکیمای ایجاد و mutation و اعتبارسنجی مستقل در لایه سرویس.
6. پارس امن query فیلترها.
7. ایجاد تیکت با مقادیر اولیه، شماره اتمیک و تاریخچه `TICKET_CREATED`.
8. شماره‌گذاری یکتا و پیوسته در پنج ایجاد هم‌زمان، یک تاریخچه ایجاد برای هر تیکت و rollback کامل شمارنده/تیکت/تاریخچه در خطا.
9. محدودیت خواندن `USER` به تیکت‌های خودش و دسترسی کامل کارشناس/مدیر.
10. اعتبارسنجی مجدد actor در سرویس‌های خواندن از دیتابیس و رد viewer جعلی یا غیرفعال.
11. تغییر وضعیت مجاز/غیرمجاز، no-op بدون تاریخچه و ترتیب تاریخچه.
12. تغییر اولویت و دسته‌بندی، الزام دسته فعال و حفظ دسته غیرفعال موجود.
13. واگذاری فقط به کارشناس فعال، پاک‌کردن واگذاری و عدم حذف خودکار واگذاری غیرفعال.
14. رد viewer جعلی یا غیرفعال در تراکنش.
15. کاتالوگ پایدار actionهای تاریخچه؛ نبود اعلان و ثبت دقیق رویداد Audit ایجاد تیکت.

`tests/messages/messages.test.ts` این موارد را بررسی می‌کند:

1. اسکیما و خواننده فرم پیام: trim، رد بدنه خالی/بیش از ۱۰۰۰۰ کاراکتر و رد فیلدهای اضافه مثل `authorId`، `type`، `uploaderId`، `storedName` و `messageId`.
2. اعتبارسنجی فایل: امضای واقعی PDF/PNG/JPEG/WEBP و متن UTF-8، رد فایل خالی/بزرگ‌تر از ۱۰MB/شبیه‌سازی پسوند، پاک‌سازی نام و جلوگیری از path traversal، طول نام و `Content-Disposition` امن.
3. پارس multipart: فقط فیلد `files`، رد فیلدهای اضافه/نوع اشتباه/تعداد بیش از ۵/حجم بیش از حد و بررسی سقف بدنه.
4. پاسخ عمومی و یادداشت داخلی: ترتیب قطعی `createdAt, id`، جداسازی `USER` از `INTERNAL`، محدودیت تیکت خودی، ۴۰۴ یکسان برای تیکت غیرقابل‌دسترس و خطاهای سرویس مستقل از UI.
5. پیوست: بررسی دسترسی پیام/تیکت، مخفی بودن پیوست یادداشت داخلی برای `USER` حتی با شناسه مستقیم، عدم افشای `storedName`، سقف ۵ فایل روی کل پیام، تراکنش و پاک‌سازی فایل‌ها در خطای دیسک/دیتابیس.
6. تیکت بسته: رد پاسخ/یادداشت/پیوست جدید و عدم بازگشایی خودکار؛ پس از بازگشایی مجاز بودن پاسخ.
7. actor غیرفعال/قدیمی/جعلی: بازخوانی نقش و وضعیت از دیتابیس در سرویس و تراکنش و رد دسترسی.
8. storage محلی: نام‌های مات و یکتا، عدم overwrite، محدود ماندن به ریشه و ایمن بودن حذف.
9. ثبت دقیق اعلان پاسخ عمومی و Audit پاسخ عمومی/یادداشت داخلی، بدون اعلان برای یادداشت داخلی و بدون داده حساس در payload/metadata.

`tests/notifications/notifications.test.ts` این موارد را بررسی می‌کند:

1. رد فیلدهای گیرنده/مالک در اسکیما و حذف actor و گیرندگان تکراری.
2. ماتریس گیرندگان: ایجاد تیکت بدون اعلان، واگذاری فقط کارشناس جدید، پاسخ عمومی سازنده/کارشناس مسئول بدون نویسنده، وضعیت/اولویت سازنده/کارشناس مسئول بدون انجام‌دهنده، دسته‌بندی و یادداشت داخلی بدون اعلان.
3. خواندن/شمارش/علامت‌گذاری کاربرمحور، صفحه‌بندی، عدم دسترسی/تغییر اعلان کاربر دیگر و idempotent بودن خواندن.
4. بازبینی actor از دیتابیس و عدم اعتماد به نقش/وضعیت viewer قدیمی یا جعلی.
5. نبود بدنه پیام، عنوان/توضیح تیکت یا ایمیل در payload و فیلتر اعلان تیکت‌های غیرقابل‌مشاهده.

`tests/audit/audit.test.ts` این موارد را بررسی می‌کند:

1. کاتالوگ typed رویدادها/موجودیت‌ها و محدود بودن `audit.read` به `ADMIN`.
2. پوشش رویدادهای کاربر (هویت/نقش/وضعیت)، تیکت (ایجاد/واگذاری/وضعیت/اولویت/دسته‌بندی) و پیام (پاسخ عمومی/یادداشت داخلی) با metadata دقیق و بدون داده حساس.
3. فقط‌خواندنی بودن گزارش، حذف `ipAddress` از select، صفحه‌بندی جدیدترین اول و اعتبارسنجی صفحه.
4. بازبینی actor فعال/مدیر از دیتابیس و رد دسترسی نقش‌های دیگر یا viewer جعلی.
5. نبود رکورد در عملیات ناموفق/no-op و rollback اتمیک تیکت/تاریخچه/اعلان/Audit در خطا.

`tests/settings/settings.test.ts` این موارد را بررسی می‌کند:

1. پیش‌فرض‌ها و بازگشت امن مقدارهای ذخیره‌شده‌ی ناقص/خراب/نامعتبر به پیش‌فرض.
2. دسترسی فقط برای `ADMIN` فعال دیتابیسی؛ رد `USER` و `SUPPORT_AGENT`، نقش جعلی در viewer و کاربر غیرفعال/حذف‌شده.
3. اسکیمای strict و خواننده‌ی فرم: رد فیلدهای اضافه، تکراری، غیرمتنی، checkbox نامعتبر و محدوده‌های خارج از مجاز.
4. ذخیره‌سازی اتمیک و audit: یک رکورد `SETTINGS_UPDATED` با `changedFields` امن، نبود رکورد در no-op، رد ارسال کهنه/داده‌ی نامعتبر بدون تغییر، و rollback هم‌زمان تنظیمات/Audit در خطای نوشتن audit.
5. هم‌زمانی و بهبود UI: دو ذخیره‌ی هم‌زمان با یک version فقط یکی موفق می‌شود و دیگری `CONFLICT` همراه `latestVersion` می‌گیرد؛ فقط یک audit ساخته می‌شود و تلاش مجدد با نسخه‌ی جدید بی‌درنگ موفق است.
6. ترمیم داده‌ی خراب: payload غیرشیء یا ناقص/دارای فیلد اضافه با اولین ذخیره‌ی معتبر ترمیم می‌شود، حتی وقتی مقادیر مؤثر برابر پیش‌فرض‌اند؛ بررسی نسخه و audit حفظ می‌شوند و no-op سالم همچنان بدون نوشتن است.
7. سقف نسخه: ذخیره در `Number.MAX_SAFE_INTEGER` با `VERSION_EXHAUSTED` رد می‌شود و داده/زمان/audit تغییر نمی‌کند.
8. اولویت پیش‌فرض: تیکت جدید با اولویت تنظیم‌شده ساخته می‌شود و ردیف تیکت/تاریخچه/Audit هماهنگ‌اند؛ تیکت‌های موجود تغییر نمی‌کنند.
9. محدودیت پیوست: تنظیمات مؤثر در سرویس و پارس multipart و کلاینت اعمال می‌شوند، سقف‌های سخت رعایت می‌شوند و در خطا فایلی/رکوردی باقی نمی‌ماند.
10. هر کلید اعلان جداگانه فقط رویداد خودش را خاموش می‌کند و تاریخچه/Audit و سایر اعلان‌ها ادامه دارند؛ حالت پیش‌فرض رفتار قبلی را حفظ می‌کند.

### ۱۲.۴. داده‌های تست

تست‌ها کاربر، دسته‌بندی و تیکت موقت با suffix یکتا می‌سازند و در پایان تاریخچه و تیکت‌ها، دسته‌بندی‌ها، کاربران، کدهای OTP و شمارنده‌های rate limit مربوط را حذف می‌کنند. تست سقف شمارنده سال ۹۸۷۶ ابتدا نبود آن سال را بررسی می‌کند و فقط رکوردی را حذف می‌کند که خودش ساخته است؛ هیچ `deleteMany` روی شمارنده‌ها انجام نمی‌شود. شمارنده سال جاری عمداً بازنشانی نمی‌شود و کل دیتابیس موقت پس از اجرا حذف می‌شود. با این حال:

- همه تست‌های دیتابیسی (auth، RBAC، tickets، messages، dashboard، notifications، audit و settings) فقط روی دیتابیس با نام `ticketfarsi_test*` اجرا می‌شوند؛ روی دیتابیس توسعه یا production اجرا نشوند. تست‌های پیوست از پوشه موقت سیستم استفاده می‌کنند و پس از پایان پاک می‌شوند و به `ATTACHMENT_STORAGE_DIR` برنامه دست نمی‌زنند. تست‌های تنظیمات ردیف `helpdesk.settings` را بین تست‌ها پاک می‌کنند و در پایان کاربران/تیکت‌ها/دسته‌ها و auditهای ساخته‌شده را حذف می‌کنند. تست rollback یک trigger موقت روی `AuditLog` می‌سازد و در `finally` آن را حذف می‌کند.
- اگر اجرای والد وسط کار متوقف شود، ممکن است یک دیتابیس موقت `ticketfarsi_test_*` باقی بماند؛ دیتابیس اصلی برنامه تحت تأثیر قرار نمی‌گیرد.
- داده تست با suffix یکتا نام‌گذاری می‌شود تا اجرای هم‌زمان یا تکراری تداخل نکند.

### ۱۲.۵. چیزهایی که تست خودکار ندارند

- تست HTTP واقعی برای مسیر OTP.
- تست مرورگر و hydration.
- تست بصری RTL/LTR و تم.
- تست دسترسی‌پذیری با صفحه‌خوان.
- تست ارسال واقعی ایمیل/پیامک.
- تست بار سنگین (load test)؛ فقط هم‌زمانی دو تغییر مدیر و پنج ایجاد تیکت پوشش داده شده است.
- تست End-to-End مرورگر برای جریان کامل ورود و ویرایش کاربر.

---

## ۱۳. عیب‌یابی فنی

### ۱۳.۱. `Invalid environment variables`

بررسی کنید:

- `DATABASE_URL` خالی نباشد.
- `AUTH_SECRET` و `OTP_PEPPER` حداقل ۳۲ کاراکتر باشند.
- فایل `.env` (Docker) یا `.env.local` (توسعه) در ریشه پروژه باشد.
- `NEXT_PUBLIC_APP_URL` یک URL معتبر باشد.

برنامه در `src/lib/env.ts` خطای فیلدها را در لاگ نشان می‌دهد و سپس متوقف می‌شود.

### ۱۳.۲. خطای Prisma یا دیتابیس

- `docker compose ps` را بررسی کنید.
- مطمئن شوید پورت `5432` آزاد است.
- `DATABASE_URL` را با تنظیمات Docker Compose هماهنگ کنید. در Docker، Compose آدرس `db:5432` را می‌سازد.
- `docker compose logs migrate` را ببینید.
- `docker compose run --rm migrate` را اجرا کنید.
- `npm run db:generate` را اجرا کنید.
- اگر `src/generated` وجود ندارد، این پوشه gitignored است و باید تولید شود.

### ۱۳.۳. خطای build

```bash
npm run typecheck
npm run lint
npm run db:generate
npm run build
```

اگر خطای TypeScript مربوط به `next-auth` بود، نصب دقیق `next-auth@4.24.15` را بررسی کنید. این پروژه عمداً از v4 استفاده می‌کند و به v5 ارتقا نداده است.

### ۱۳.۴. ورود با رمز ناموفق

- بررسی کنید کاربر در `User` وجود دارد.
- `isActive` باید `true` باشد.
- `passwordHash` باید با `hashPassword` ساخته شده باشد.
- محدودیت نرخ را بررسی کنید؛ ۱۰ تلاش در ۱۵ دقیقه.
- اگر `AUTH_SECRET` عوض شده، نشست قبلی معتبر نیست.
- در صورت نیاز، رکوردهای `RateLimitCounter` مربوط به کلید `password:login:<email>` را در محیط توسعه پاک کنید. این کار را در production بدون بررسی انجام ندهید.

### ۱۳.۵. OTP ارسال نمی‌شود

این مورد یک باگ نیست. `isOtpDeliveryConfigured()` همیشه `false` است و `deliverOtp` عمداً خطا می‌دهد. تنظیم `SMTP_*` کافی نیست؛ کد ارسال باید در فاز بعدی با provider تأیید‌شده پیاده‌سازی شود.

### ۱۳.۶. خطای JWT در لاگ

اگر کوکی دستکاری‌شده یا متعلق به secret قبلی باشد، Auth.js ممکن است خطای `JWT_SESSION_ERROR` با متن `decryption operation failed` ثبت کند. این خطا طبیعی است. کاربر باید کوکی را پاک کند و دوباره وارد شود. تغییر `AUTH_SECRET` نیز همین اثر را دارد.

### ۱۳.۷. مشکل کوکی در production

- برنامه را پشت HTTPS اجرا کنید.
- `NEXTAUTH_URL` و `NEXT_PUBLIC_APP_URL` را با دامنه عمومی هماهنگ کنید.
- پروکسی معکوس باید `Host` و `X-Forwarded-*` را درست منتقل کند.
- اگر از چند دامنه استفاده می‌کنید، تنظیمات کوکی و callback را بازبینی کنید.
- `Secure` در HTTP محلی غیر‌فعال است؛ این رفتار برای توسعه است.

### ۱۳.۸. پورت اشغال است

```bash
npm run dev -- --port 3001
npm run start -- --port 3001
```

### ۱۳.۹. Windows

- از `npm.cmd` استفاده کنید.
- اگر `npx prisma` مسدود شد، از `npx.cmd prisma` استفاده کنید.
- مسیرها را با کوتیشن مناسب وارد کنید.

### ۱۳.۱۰. مشکلات Docker

**`migrate` با خطا متوقف می‌شود:** برنامه عمداً شروع نمی‌شود. `docker compose logs migrate` را ببینید. علت رایج، ناهماهنگی `POSTGRES_PASSWORD` با volume فعلی یا خطای migration است.

**آپلود پیوست با خطای دسترسی یا دیسک ناموفق می‌شود:** بررسی کنید image با Dockerfile به‌روز ساخته شده باشد تا `/var/lib/ticketfarsi/uploads` و volume `ticketfarsi_uploads` با مالکیت `nextjs:nodejs` (UID/GID 1001) و مجوز `700` قابل نوشتن باشد. فضای آزاد دیسک و `docker volume inspect ticketfarsi_uploads` را هم بررسی کنید. فایل‌های ذخیره‌شده نباید از بیرون کانتینر در مسیر وب سرو شوند.

**`app` unhealthy است:** `docker compose logs app` و `docker compose ps` را بررسی کنید. healthcheck از `/api/health` استفاده می‌کند و فقط liveness است؛ آماده بودن دیتابیس با موفقیت `migrate` تضمین می‌شود.

**خطای اتصال به دیتابیس:** داخل کانتینر از `localhost` استفاده نکنید. Compose آدرس `db:5432` را تزریق می‌کند.

**build روی Kiri متوقف می‌شود:** `kiri engine status` و `kiri builder check` را اجرا کنید و build را دوباره بزنید. imageهای ساخته‌شده را می‌توانید با `docker image ls` ببینید.

**حذف داده:** فقط `docker compose down -v` یا حذف دستی volume داده را پاک می‌کند. `stop` و `down` بدون `-v` داده را نگه می‌دارند.

---

## ۱۴. محدودیت‌ها و فازهای بعدی

### ۱۴.۱. پیاده‌سازی‌شده

- پایه Next.js و TypeScript.
- UI دوزبانه، RTL/LTR، تم و فونت.
- PostgreSQL، Prisma 7، migration و seed.
- ورود با رمز عبور.
- نشست JWT امن.
- سرویس OTP با هش، انقضا، تلاش و rate limit.
- RBAC با کاتالوگ مجوز، guard صفحه/اکشن و بررسی مجدد در سرویس.
- مدیریت کاربران: فهرست، جست‌وجو، فیلتر، جزئیات، ویرایش هویت، نقش و وضعیت.
- محافظت از آخرین مدیر فعال و Audit Log تغییر نقش/وضعیت/هویت.
- داشبوردهای نقش‌محور و شمارنده‌های امن.
- هسته تیکت: ایجاد، شماره‌گذاری اتمیک، فهرست/جزئیات، فیلتر وضعیت/اولویت/دسته، واگذاری، وضعیت، اولویت، دسته‌بندی و تاریخچه.
- مکالمه تیکت: پاسخ عمومی، یادداشت داخلی، ترتیب قطعی و محافظت کامل از یادداشت داخلی در سرویس، UI و دانلود.
- پیوست امن: بررسی محتوای واقعی، محدودیت پیش‌فرض ۱۰MB/۵ فایل با قابل‌تنظیم‌بودن در محدوده‌ی ۱–۲۰MB و ۱–۱۰ پیوست (سقف سخت ۲۰MB/۱۰ فایل)، پاک‌سازی نام، storage انتزاعی روی volume خصوصی، نام مات، cleanup و Route Handlerهای آپلود/دانلود با مجوز.
- اسکریپت `admin:create` و پشتیبانی آن در image migrator.
- اعلان‌های درون‌برنامه‌ای، خواندن/شمارش کاربرمحور و شمارنده سربرگ.
- گزارش رویداد فقط‌خواندنی برای مدیران با صفحه‌بندی و مجوز `audit.read`.
- تنظیمات مدیر در `/admin/settings` با اولویت پیش‌فرض تیکت، محدودیت‌های پیوست و چهار کلید اعلان، ذخیره‌ی اتمیک/نسخه‌دار و audit.
- تست‌های احراز هویت، RBAC، تیکت، مکالمه/پیوست، داشبورد، اعلان، گزارش رویداد و تنظیمات.
- Docker production چندمرحله‌ای، non-root و Compose کامل با volume خصوصی `uploads`.
- migration و seed خودکار پیش از شروع app.

### ۱۴.۲. نیمه‌پیاده‌سازی‌شده

- OTP: منطق کامل، ارسال واقعی ندارد.
- اعلان‌ها فقط درون‌برنامه‌ای‌اند و ارسال ایمیل/پوش/real-time یا ترجیحات شخصی کاربر ندارند؛ فقط چهار کلید کلی اعلان در `/admin/settings` قابل تنظیم است.
- Audit Log فقط‌خواندنی است و فیلتر/جست‌وجو، ویرایش/حذف یا ثبت IP ندارد.

### ۱۴.۳. پیاده‌سازی‌نشده

- ثبت‌نام.
- ساخت و دعوت کاربر جدید توسط مدیر.
- بازیابی رمز.
- تغییر رمز.
- احراز هویت دومرحله‌ای.
- جست‌وجوی متنی تیکت‌ها (فیلتر وضعیت/اولویت/دسته پیاده‌سازی شده است).
- تنظیمات پیشرفته اعلان (ایمیل/پیامک/ترجیحات هر کاربر)، پیکربندی SMTP/SMS/OTP و رمزنگاری اعتبارنامه‌ها و خروجی گزارش رویداد.
- برندینگ، زبان/تم/منطقه زمانی پیش‌فرض، مدیریت دسته‌بندی/وضعیت سفارشی، تنظیمات شماره تیکت و حالت تعمیرات/پشتیبان‌گیری از پنل.
- ارسال ایمیل/SMS.
- بازبینی امنیتی نهایی.

### ۱۴.۴. فازهای بعدی

- فاز ۵: RBAC و مدیریت کاربران ✅
- فاز ۶: هسته تیکتینگ ✅
- فاز ۷: مکالمه و پیوست ✅
- فاز ۸: داشبوردها ✅
- فاز ۹: اعلان‌ها و Audit Log ✅
- فاز ۱۰: تنظیمات مدیر ✅
- فاز ۱۱: تست و بازبینی امنیتی.
- فاز ۱۲: داکر ✅ (به‌صورت مستقل و پیش از فاز ۵ انجام شد).
- فاز ۱۳: مستندات نهایی.

این‌ها برنامه آینده هستند و نباید به‌عنوان قابلیت موجود مستند شوند.

---

## ۱۵. منابع داخلی

- [`README.md`](../README.md) — معرفی و دستورهای سریع.
- [`docs/architecture.md`](./architecture.md) — تصمیم‌های معماری.
- [`docs/database.md`](./database.md) — جزئیات دیتابیس.
- [`docs/USER_GUIDE.fa.md`](./USER_GUIDE.fa.md) — راهنمای کاربر.
- `src/lib/auth/options.ts` — پیکربندی Auth.js.
- `src/lib/otp/service.ts` — قوانین OTP.
- `src/lib/services/tickets.ts` — قوانین هسته تیکت.
- `src/lib/tickets/` — شماره‌گذاری، انتقال وضعیت، تاریخچه و نمایش دسته‌بندی.
- `src/lib/env.ts` — اعتبارسنجی محیط.
- `prisma/schema.prisma` — مدل داده.
- `src/lib/services/messages.ts` و `src/lib/repositories/messages.ts` — قوانین مکالمه و پیوست.
- `src/lib/attachments/storage.ts` — رابط `AttachmentStorage` و پیاده‌سازی محلی خصوصی.
- `src/lib/settings/defaults.ts`، `src/lib/validation/settings.ts`، `src/lib/repositories/settings.ts` و `src/lib/services/settings.ts` — دامنه‌ی تنظیمات مدیر.
- `tests/auth/auth.test.ts` — تست‌های احراز هویت.
- `tests/tickets/tickets.test.ts` — تست‌های هسته تیکت.
- `tests/messages/messages.test.ts` — تست‌های مکالمه، دسترسی و پیوست.
- `tests/notifications/notifications.test.ts` — تست‌های اعلان‌ها و گیرندگان.
- `tests/audit/audit.test.ts` — تست‌های گزارش رویداد و مجوز مدیر.
- `tests/settings/settings.test.ts` — تست‌های تنظیمات مدیر، هم‌زمانی، اتمیک بودن و اثر آن بر تیکت/پیوست/اعلان.

---

## پیوست: جدول سریع وضعیت

| حوزه           | وضعیت                            | قابل استفاده برای کاربر؟          |
| -------------- | -------------------------------- | --------------------------------- |
| صفحه اصلی      | پیاده‌سازی شده                   | بله                               |
| تغییر زبان     | پیاده‌سازی شده                   | بله                               |
| تم روشن/تاریک  | پیاده‌سازی شده                   | بله                               |
| ورود با رمز    | پیاده‌سازی شده                   | بله، فقط با حساب از پیش ساخته‌شده |
| خروج           | پیاده‌سازی شده                   | بله                               |
| ورود با OTP    | منطق پیاده‌سازی شده، ارسال ندارد | نه                                |
| ثبت‌نام        | پیاده‌سازی نشده                  | نه                                |
| مدیریت کاربران | پیاده‌سازی شده                   | بله، فقط برای مدیر                |
| RBAC           | پیاده‌سازی شده                   | بله، فقط برای مدیر                |
| تیکت           | هسته تیکت پیاده‌سازی شده         | بله                               |
| مکالمه و پیوست | پیاده‌سازی شده                   | بله                               |
| داشبورد        | پیاده‌سازی شده                   | بله                               |
| اعلان‌ها       | پیاده‌سازی شده                   | بله                               |
| گزارش رویداد   | پیاده‌سازی شده                   | بله، فقط برای مدیر                |
| تنظیمات مدیر   | پیاده‌سازی شده                   | بله، فقط برای مدیر                |
| بازیابی رمز    | فقط ساختار دیتابیس               | نه                                |
