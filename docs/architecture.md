# معماری TICKETFARSI

نسخه ۵ — پایان فاز ۷.

## ۱. نمای کلی

یک اپلیکیشن full-stack مبتنی بر Next.js App Router. بک‌اند جداگانه وجود ندارد.

```
UI (Server / Client Components)
        ↓
Server Actions / Route Handlers     ورودی، auth، validation
        ↓
Service Layer                       قوانین کسب‌وکار، transaction
        ├─ AttachmentStorage        رابط ذخیره‌سازی فایل (قابل جایگزینی با object storage)
        ↓
Repository Layer                    کوئری‌های Prisma
        ↓
PostgreSQL + private uploads volume (بایت‌های خام پیوست‌ها)
```

- **Server Component پیش‌فرض.** Client Component فقط برای تعامل مرورگری.
- **Server Action** برای mutation فرم‌ها (از جمله ایجاد پاسخ عمومی/یادداشت داخلی). **Route Handler** برای Auth.js، درخواست OTP، health check و آپلود/دانلود پیوست فایل.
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

پیاده‌سازی‌نشده در فاز ۱ (عمداً): دیتابیس، i18n، احراز هویت، RBAC، تیکت، آپلود، اعلان. (داکر بعداً به‌صورت مستقل اضافه شد.)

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
- کامپوننت‌ها از utilityهای تولید‌شده استفاده می‌کنند (`bg-surface`, `text-muted`, ...)؛ رنگ خام در کامپوننت hardcode نمی‌شود.
- dark mode با کلاس `.dark` روی `<html>` و `next-themes`؛ پیش‌فرض «سیستم» است و کاربر می‌تواند روشن/تاریک را انتخاب کند.
- فونت Vazirmatn با `next/font/google` و `--font-vazirmatn`؛ fallback سیستمی برای فارسی و لاتین.
- جهت RTL/LTR از `dir` روی `<html>` می‌آید و با utilityهای منطقی (`ms/me`, `ps/pe`, `start/end`) نوشته می‌شود.

## ۶. دوزبانگی (فاز ۳)

- زبان پیش‌فرض `fa` است؛ `en` نیز پشتیبانی می‌شود.
- بدون prefix در URL: زبان در کوکی `ticketfarsi_locale` نگه داشته می‌شود و در Server Componentها با `getLocale()` خوانده می‌شود. صفحه و layout به‌صورت dynamic رندر می‌شوند.
- واژه‌نامه‌ها در `src/i18n/config.ts` تایپ شده‌اند؛ انگلیسی باید ساختار فارسی را کامل کند. رشتهٔ رابط در کامپوننت hardcode نمی‌شود.
- سوییچر زبان یک فرم با Server Action است (`src/actions/set-locale.ts`)؛ بدون JavaScript اضافی کار می‌کند.
- `lang` و `dir` روی `<html>` از locale می‌آیند؛ متادیتا هم با همان locale تولید می‌شود.
- نام زبان‌ها در سوییچر به زبان خودشان است (فارسی / English) و ترجمه نمی‌شوند.

## ۷. قالب لایه‌ها (فازهای بعد)

```
src/
  app/            مسیرها و route handlerها
  actions/        Server Actionهای نازک
  components/     ui، layout، tickets، forms، charts
  i18n/           واژه‌نامه‌ها، locale و جهت متن
  lib/
    auth/         پیکربندی Auth.js، guardها، permissions
    otp/          production, hashing, channels, providers
    repositories/ دسترسی داده
    services/     قوانین کسب‌وکار
    validation/   اسکیماهای Zod
    db.ts         Prisma client
```

پوشه‌ها فقط وقتی ساخته می‌شوند که کد واقعی داشته باشند.

## ۸. استقرار Docker

- `db`: PostgreSQL 17 Alpine با volume ماندگار `ticketfarsi_pgdata` و healthcheck.
- `migrate`: سرویس یک‌باره با Prisma CLI؛ `prisma migrate deploy` و seed را اجرا می‌کند.
- `app`: image چندمرحله‌ای Next.js standalone، اجرای non-root، healthcheck روی `/api/health`، و volume نام‌دار خصوصی `ticketfarsi_uploads` روی `/var/lib/ticketfarsi/uploads` با مالکیت `nextjs:nodejs` (UID/GID 1001) و مجوز `700`.
- `app` فقط پس از healthy شدن `db` و موفقیت `migrate` شروع می‌شود.
- ارتباط برنامه با دیتابیس از شبکه داخلی Compose و hostname `db` انجام می‌شود؛ پورت دیتابیس فقط روی loopback میزبان منتشر می‌شود.
- `uploads` هیچ مسیر وب یا mount عمومی ندارد؛ دانلود فقط از Route Handler احراز هویت‌شده انجام می‌شود. `docker compose down -v` هر دو volume داده و پیوست را حذف می‌کند، بنابراین پشتیبان‌گیری باید هماهنگ انجام شود.
- schema و migrationهای فاز ۶ تغییری نکرده‌اند؛ فاز ۷ از جداول موجود `TicketMessage` و `TicketAttachment` استفاده می‌کند و migration جدیدی ندارد. داکر‌سازی لایه استقرار و volume خصوصی را اضافه می‌کند.

## ۹. RBAC و مدیریت کاربران (فاز ۵)

- **کاتالوگ مجوزها در کد**: `src/lib/auth/permissions.ts` شامل `PERMISSIONS` و `ROLE_PERMISSIONS` است. هیچ wildcard، جدول دیتابیسی Permission یا RolePermission وجود ندارد.
- **نقش‌ها**: فقط `USER`، `SUPPORT_AGENT` و `ADMIN`. `USER` فقط به حساب خودش دسترسی دارد؛ `SUPPORT_AGENT` هیچ مجوز مدیریت کاربر ندارد؛ `ADMIN` فقط مجوزهای صریح مدیریت کاربر را دارد.
- **منبع حقیقت**: `getViewer()` در `src/lib/auth/session.ts` شناسه را از نشست Auth.js می‌گیرد، اما کاربر را با `id, name, email, role, isActive` از PostgreSQL می‌خواند. نقش داخل JWT فقط برای نمایش/سازگاری است و هرگز مبنای مجوز نیست.
- **غیر‌فعال‌سازی فوری**: `loadViewerById` کاربر inactive یا حذف‌شده را `null` برمی‌گرداند؛ بنابراین JWT معتبر قبلی دسترسی ایجاد نمی‌کند. تغییر نقش هم در اولین درخواست بعدی از دیتابیس خوانده می‌شود.
- **Guardها**: صفحات با `requireViewerForPage`/`requirePermissionForPage` به `/login` یا `/forbidden` هدایت می‌شوند؛ Server Actionها با `requirePermissionForAction` خطای typed می‌دهند. UI فقط نمایش است و مرز امنیتی نیست.
- **بازبینی actor در سرویس**: `src/lib/services/user-management.ts` قبل از mutation، نقش و وضعیت actor را داخل همان تراکنش دوباره از دیتابیس می‌خواند. actor همیشه از viewer سرور می‌آید، نه از کلاینت.
- **آخرین مدیر فعال**: تغییر نقش/وضعیت در تراکنش `Serializable` انجام می‌شود و تعداد مدیران فعال دوباره شمرده می‌شود. خطای serialization مربوط به driver adapter نیز retry می‌شود؛ در نتیجه دو درخواست هم‌زمان نمی‌توانند همه مدیران فعال را حذف کنند.
- **اعتبارسنجی و mass assignment**: Zod با `.strict()` فقط فیلدهای مجاز را می‌پذیرد؛ `userId` از مسیر/اکشن می‌آید و فیلدهایی مثل `role`، `isActive`، `passwordHash` یا actor ساختگی از فرم پذیرفته نمی‌شوند.
- **Audit Log**: هر تغییر نقش یا وضعیت در تراکنش خودش ثبت می‌شود و همراه با همان تغییر یک رکورد `AuditLog` با actor، action، entity و metadata قبل/بعد می‌سازد. رمز، هش، OTP و توکن ثبت نمی‌شود. فاز ۹ دامنه audit را به ایجاد/تغییرهای تیکت، پیام‌ها و تغییر هویت کاربر گسترش می‌دهد و خواندن فقط‌خواندنی آن را فقط با `ADMIN`/`audit.read` فعال می‌کند.
- **Bootstrap**: `scripts/create-admin.ts` تنها راه ساخت اولین مدیر است. Docker، migration و seed هیچ کاربر `ADMIN` نمی‌سازند. اسکریپت اعتبارنامه را از `ADMIN_NAME`/`ADMIN_EMAIL`/`ADMIN_PASSWORD` می‌گیرد، از همان `hashPassword` استفاده می‌کند و در صورت وجود حساب متوقف می‌شود.
- **بدون migration**: مدل‌ها و `AuditLog` از فاز ۲ وجود دارند؛ فاز ۵ فقط از آن‌ها استفاده می‌کند و migration جدیدی ندارد.

## ۱۰. هسته تیکت (فاز ۶)

- **دامنه**: یک سازمان واحد، بدون multi-tenant. نقش‌ها همان `USER`، `SUPPORT_AGENT` و `ADMIN` هستند و چند مدیر مجاز است.
- **مجوزهای صریح**: `tickets.create`، `tickets.readOwn`، `tickets.readAll`، `tickets.assign`، `tickets.changeStatus`، `tickets.changePriority` و `tickets.changeCategory` به `PERMISSIONS` اضافه شده‌اند. `USER` فقط ایجاد و خواندن تیکت‌های خودش را دارد؛ `SUPPORT_AGENT` تیکت‌ها را می‌خواند و مدیریت می‌کند؛ `ADMIN` همه مجوزها را دارد. هیچ wildcard وجود ندارد. فاز ۷ چهار مجوز صریح `messages.readPublic`، `messages.createPublic`، `messages.readInternal` و `messages.createInternal` را اضافه کرده است: `USER` فقط دو مجوز عمومی، و `SUPPORT_AGENT`/`ADMIN` هر چهار مجوز را دارند.
- **شماره اتمیک**: جدول `TicketNumberCounter` برای هر سال میلادی در `Asia/Tehran` یک شمارنده دارد. تخصیص با `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` داخل همان تراکنش ایجاد تیکت انجام می‌شود و از `999999` فراتر نمی‌رود. migration جدید شمارنده سال‌های موجود را از بالاترین شماره معتبر `TF-YYYY-NNNNNN` پر می‌کند و شماره‌های قدیمی را تغییر نمی‌دهد.
- **ایجاد تیکت**: فقط `title`، `description` و `categoryId` از فرم پذیرفته می‌شوند. `creatorId` از viewer دیتابیسی، `number` از شمارنده، و `status`/`priority`/`assigneeId` از مقادیر اولیه سمت سرور می‌آیند. دسته‌بندی باید فعال باشد.
- **خواندن**: فهرست و جزئیات برای `USER` به `creatorId` خودش محدود می‌شود. سرویس‌های خواندن نقش و وضعیت actor را دوباره از PostgreSQL می‌خوانند و به viewer قدیمی یا جعلی اعتماد نمی‌کنند. دسترسی به تیکت دیگران عمداً `NOT_FOUND`/۴۰۴ می‌دهد تا enumeration ممکن نباشد.
- **مدیریت**: انتقال وضعیت طبق جدول ثابت `TICKET_STATUS_TRANSITIONS`؛ `resolvedAt` و `closedAt` چرخه جاری را توصیف می‌کنند: `RESOLVED` زمان حل را تنظیم می‌کند، `RESOLVED -> CLOSED` آن را حفظ و زمان بستن را تنظیم می‌کند، ترک `RESOLVED` به سمت کار در حال انجام زمان حل را پاک می‌کند و `CLOSED -> OPEN` هر دو زمان را برای چرخه جدید پاک می‌کند. تاریخچه حذف نمی‌شود و حل مجدد رویداد و زمان جدید ثبت می‌کند. واگذاری فقط به `SUPPORT_AGENT` فعال مجاز است، قابل پاک‌شدن است و وضعیت را تغییر نمی‌دهد. تغییر اولویت و دسته‌بندی نیز فقط با دسته فعال انجام می‌شود. عملیات no-op تاریخچه نمی‌سازد.
- **تاریخچه**: فقط `TicketHistory` با کاتالوگ پایدار `TICKET_CREATED`، `TICKET_ASSIGNED`، `TICKET_STATUS_CHANGED`، `TICKET_PRIORITY_CHANGED` و `TICKET_CATEGORY_CHANGED` نوشته می‌شود. تاریخچه append-only است و در همان تراکنش mutation ثبت می‌شود. فاز ۶ در زمان خود `TicketMessage`، `TicketAttachment`، `Notification` یا `AuditLog` نمی‌نوشت؛ فاز ۹ اعلان و audit مربوط به این mutationها را در همان تراکنش‌ها اضافه می‌کند.
- **تراکنش**: helper مشترک `src/lib/db/transactions.ts` تراکنش `Serializable` را با retry خطای serialization اجرا می‌کند. سرویس تیکت قبل از هر mutation نقش و وضعیت actor را دوباره از PostgreSQL می‌خواند.
- **UI**: مسیرهای `/tickets`، `/tickets/new` و `/tickets/[id]` با Server Component، Server Action، `useActionState`، فیلتر وضعیت/اولویت/دسته و تاریخچه دوزبانه. ناوبری «تیکت‌ها» فقط برای کاربری نمایش داده می‌شود که مجوز خواندن تیکت خودش یا همه تیکت‌ها را دارد.

## ۱۱. مکالمه و پیوست (فاز ۷)

- **پیام‌ها**: `TicketMessage` با `type` از `MessageType` (`PUBLIC`/`INTERNAL`). `PUBLIC` برای سازنده تیکت و کارشناسان قابل مشاهده است؛ `INTERNAL` فقط برای نقش‌های دارای `messages.readInternal`. ترتیب قطعی `createdAt asc, id asc` است و UI برچسب/کادر متمایز برای یادداشت داخلی دارد. ایجاد پیام از Server Action انجام می‌شود؛ `authorId` و `type` همیشه سمت سرور از viewer دیتابیسی و نوع اکشن تعیین می‌شوند و فیلدهای اضافه رد می‌شوند.
- **کنترل دسترسی**: سرویس‌ها actor را از دیتابیس و داخل تراکنش دوباره بررسی می‌کنند. `USER` فقط تیکت و پیام‌های عمومی متعلق به تیکت خودش را می‌خواند/ایجاد می‌کند؛ `SUPPORT_AGENT` و `ADMIN` همه تیکت‌ها و یادداشت‌های داخلی را می‌بینند. تیکت/پیام/پیوست غیرقابل‌دسترس یا ناموجود عمداً یک پاسخ `NOT_FOUND`/۴۰۴ یکسان می‌دهد تا enumeration و افشای وجود یادداشت داخلی ممکن نباشد.
- **چرخه وضعیت**: طبق قاعده فاز ۶، تیکت `CLOSED` پاسخ عمومی، یادداشت داخلی یا پیوست جدید نمی‌پذیرد (`TICKET_CLOSED`). این جریان وضعیت را به‌صورت خودکار باز نمی‌کند؛ بازگشایی فقط با mutation وضعیت مجاز فاز ۶ انجام می‌شود.
- **اعتبارسنجی پیام**: بدنه پس از trim بین ۱ تا ۱۰۰۰۰ کاراکتر؛ درخواست‌های خالی، بزرگ یا دارای فیلدهای اضافه مثل `authorId`/`uploaderId`/`messageId`/`storedName` رد می‌شوند. فاز ۷ در زمان خود `Notification` یا `AuditLog` نمی‌نوشت؛ فاز ۹ برای هر پاسخ عمومی/یادداشت داخلی audit و برای پاسخ عمومی اعلان در همان تراکنش اضافه می‌کند.
- **مرز ذخیره‌سازی**: سرویس فقط با رابط `AttachmentStorage` (`save`, `read`, `delete`) کار می‌کند. `LocalAttachmentStorage` بایت‌ها را در `ATTACHMENT_STORAGE_DIR` خصوصی با نام تصادفی opaque و `writeFile` انحصاری (`wx`, mode `0600`) ذخیره می‌کند و مسیر را به ریشه محدود می‌کند؛ نام ذخیره‌سازی هرگز در پاسخ‌ها/UI برنمی‌گردد. این مرز امکان جایگزینی با object storage در آینده را بدون تغییر منطق کسب‌وکار می‌دهد. هیچ ارائه‌دهنده خارجی در فاز ۷ استفاده نمی‌شود.
- **اعتبارسنجی پیوست**: حداکثر ۱۰ مگابایت برای هر فایل و ۵ پیوست برای هر پیام (شامل شمارش پیوست‌های قبلی همان پیام)؛ فقط PDF (`%PDF-`)، PNG، JPEG، WEBP با امضای واقعی و متن ساده UTF-8 بدون بایت صفر. نام نمایشی پاک‌سازی و طول آن محدود می‌شود؛ نوع/پسوند ناسازگار رد می‌شود. پارس multipart فقط فیلد تکراری `files` را می‌پذیرد، سقف حجم بدنه را حتی برای درخواست chunked اعمال می‌کند و فیلدهای اضافه را رد می‌کند. در خطای اعتبارسنجی، ذخیره‌سازی فایل یا ثبت دیتابیس، فایل‌های ذخیره‌شده پاک و تراکنش rollback می‌شود.
- **آپلود/دانلود**: `POST /api/messages/[id]/attachments` فقط برای پیام قابل‌دسترس و با مجوز ایجاد همان نوع پیام؛ `GET /api/attachments/[id]` با بررسی مجدد نشست، نقش/وضعیت actor، دسترسی تیکت و نوع پیام. پاسخ دانلود با `Content-Disposition: attachment`، `X-Content-Type-Options: nosniff`، CSP sandbox و `Cache-Control: private, no-store` است؛ پیوست یادداشت داخلی برای `USER` و همچنین شناسه ناموجود هر دو `404` می‌دهند. پیوست‌های داخلی در فهرست پیام `USER` اصلاً select نمی‌شوند.
- **Volume و پشتیبان**: در Docker فایل‌های خام در volume نام‌دار `ticketfarsi_uploads` روی `/var/lib/ticketfarsi/uploads` قرار می‌گیرند که فقط داخل کانتینر `app` و با کاربر non-root قابل خواندن/نوشتن است. پورت یا وب‌مسیر مستقیم ندارد و باید همراه دیتابیس پشتیبان‌گیری/بازیابی شود. `docker compose down -v` هر دو volume را حذف می‌کند.

## ۱۲. اعلان‌ها و گزارش رویداد (فاز ۹)

- **اعلان‌ها**: سرویس‌های تیکت و پیام، اعلان‌ها را در همان تراکنش `Serializable` و همراه با تاریخچه/پیام/audit می‌نویسند. گیرندگان همیشه سمت سرور تعیین می‌شوند و actor حذف می‌شود: واگذاری فقط کارشناس جدید را خبر می‌کند؛ پاسخ عمومی سازنده و کارشناس مسئول را (به‌جز نویسنده) خبر می‌کند؛ تغییر وضعیت/اولویت سازنده و کارشناس مسئول را (به‌جز انجام‌دهنده) خبر می‌کند. ایجاد تیکت، تغییر دسته‌بندی و یادداشت داخلی اعلانی نمی‌سازند. گیرندگان تکراری حذف می‌شوند و `userId` هرگز از کلاینت پذیرفته نمی‌شود.
- **Payload و دسترسی**: payload اعلان فقط شناسه‌های کمینه مثل شماره تیکت است و بدنه پیام، عنوان/توضیح تیکت، ایمیل یا داده حساس ندارد. خواندن/شمارش/علامت‌گذاری اعلان‌ها با `userId` نشست و بازبینی actor از دیتابیس انجام می‌شود؛ `USER` فقط اعلان تیکت‌های خودش را می‌بیند و دسترسی/تغییر اعلان کاربر دیگر ممکن نیست. علامت‌گذاری خوانده‌شده idempotent است و `/notifications` با صفحه‌بندی ساده و شمارنده خوانده‌نشده در سربرگ نمایش داده می‌شود. سرویس‌های خواندن/تغییر، دسترسی فعلی تیکت را دوباره با نقش دیتابیس اعمال می‌کنند.
- **Audit Log**: کاتالوگ typed در `src/lib/repositories/audit-log.ts` رویدادهای کاربر (`USER_ROLE_CHANGED`، `USER_STATUS_CHANGED`، `USER_IDENTITY_UPDATED`)، تیکت (`TICKET_CREATED`، `TICKET_ASSIGNED`، `TICKET_STATUS_CHANGED`، `TICKET_PRIORITY_CHANGED`، `TICKET_CATEGORY_CHANGED`) و پیام (`PUBLIC_REPLY_CREATED`، `INTERNAL_NOTE_CREATED`) را پوشش می‌دهد. metadata فقط شناسه‌های امن، نوع/فیلدهای تغییریافته و مقادیر قبل/بعد غیرحساس دارد؛ رمز، هش، OTP، توکن، بدنه پیام، نام فایل ذخیره‌سازی، ایمیل/موبایل و IP هرگز نوشته یا خوانده نمی‌شوند. عملیات ناموفق/no-op رکوردی نمی‌سازد و rollback تراکنش، mutation و audit/notification را با هم برمی‌گرداند.
- **مجوز و UI**: مجوز صریح `audit.read` فقط به `ADMIN` داده شده است. صفحه `/admin/audit` فقط‌خواندنی، صفحه‌بندی ساده و لینک ناوبری فقط برای مدیر دارد؛ سرویس خواندن نقش/فعال‌بودن actor را از دیتابیس بازبینی می‌کند. ویرایش/حذف audit وجود ندارد. صفحه `/notifications` و Server Actionهای خواندن اعلان‌ها به‌صورت Server Component/Action پیاده شده‌اند.
- **بدون migration**: مدل‌های `Notification` و `AuditLog` از فاز ۲ موجودند؛ فاز ۹ schema را تغییر نمی‌دهد.
