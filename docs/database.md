# دیتابیس TICKETFARSI

نسخه ۶ — پس از فاز ۱۰ (تنظیمات مدیر).

## ۱. نمای کلی

- Prisma ORM 7.10.1 با driver adapter `@prisma/adapter-pg`.
- PostgreSQL 17 در Docker Compose (سرویس `db`).
- هیچ PostgreSQL بومی روی ویندوز نصب نمی‌شود؛ دیتابیس فقط در کانتینر اجرا می‌شود.
- اپلیکیشن داخل شبکه Docker از hostname `db` و پورت `5432` به دیتابیس وصل می‌شود؛ `localhost` فقط برای ابزارهای میزبان استفاده می‌شود.
- داده در volume نام‌دار `ticketfarsi_pgdata` ماندگار است.
- بایت‌های خام فایل‌های پیوست در دیتابیس ذخیره نمی‌شوند؛ فقط متادیتای آن‌ها در `TicketAttachment` است و فایل‌ها در volume خصوصی `ticketfarsi_uploads` (پیش‌فرض محلی `./uploads`) نگهداری می‌شوند. این دو باید هماهنگ پشتیبان‌گیری و بازیابی شوند.

## ۲. پیش‌نیاز

Docker Engine یا Kiri همراه با Compose plugin باید نصب و در حال اجرا باشد.

```bash
docker --version
docker compose version
```

اگر Docker نصب نیست، migration و seed قابل اجرا نیستند. جایگزین SQLite یا PostgreSQL بومی استفاده نمی‌شود.

## ۳. راه‌اندازی

```bash
# ۱. متغیرهای محیطی
cp .env.example .env

# ۲. ساخت و اجرای کامل (db + migrate + app)
docker compose up -d --build

# ۳. بررسی وضعیت
docker compose ps
docker compose logs migrate
```

سرویس `migrate` پس از healthy شدن `db` به‌صورت خودکار `prisma migrate deploy` و seed را اجرا می‌کند. سرویس `app` فقط پس از موفقیت آن شروع می‌شود.

دستورهای روزمره:

| دستور                                 | کار                                           |
| ------------------------------------- | --------------------------------------------- |
| `docker compose up -d --build`        | اجرای کامل تولیدی                             |
| `docker compose run --rm migrate`     | migration و seed دستی                         |
| `docker compose logs migrate`         | نتیجه migration                               |
| `npm run db:generate`                 | تولید Prisma Client در `src/generated/prisma` |
| `npm run db:validate`                 | اعتبارسنجی schema                             |
| `npm run db:migrate -- --name <name>` | ساخت migration جدید در محیط توسعه             |
| `npm run db:deploy`                   | اعمال migrationهای موجود (production/CI)      |
| `npm run db:seed`                     | اجرای `prisma/seed.ts`                        |
| `npm run db:studio`                   | Prisma Studio                                 |

توقف: `docker compose stop` یا `docker compose down`. حذف کامل داده: `docker compose down -v` — هر دو volume دیتابیس و پیوست‌ها را پاک می‌کند؛ فقط با اجازه صریح و پشتیبان هماهنگ.

## ۴. تنظیمات Prisma 7

Prisma 7 فایل `.env` را خودکار نمی‌خواند؛ `prisma.config.ts` با `process.loadEnvFile` ابتدا `.env` و سپس `.env.local` را بارگذاری می‌کند. چون `process.loadEnvFile` متغیرهای از قبل تعیین‌شده را بازنویسی نمی‌کند، متغیرهای محیطی از پیش تنظیم‌شده بر هر دو فایل اولویت دارند و در صورت تکراری بودن یک کلید، مقدار `.env` بر `.env.local` اولویت دارد.

- `datasource` در `schema.prisma` فقط `provider` دارد؛ URL در `prisma.config.ts` تعریف می‌شود.
- generator جدید `prisma-client` کد TypeScript را در `src/generated/prisma` می‌سازد (gitignored).
- Prisma 7 بدون driver adapter کار نمی‌کند؛ `src/lib/db.ts` از `PrismaPg` استفاده می‌کند.
- فقط یک نمونه `PrismaClient` ساخته می‌شود و در development روی `globalThis` نگه داشته می‌شود تا hot reload اتصال‌ها را تمام نکند.

## ۵. مدل‌ها

| مدل                                            | نقش                                                                                                                                                        |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `User`                                         | کاربران با `Role` (USER/SUPPORT_AGENT/ADMIN)؛ `phone` اختیاری برای SMS OTP؛ `passwordHash` فقط برای ورود با رمز و هرگز در کوئری‌های مدیریتی انتخاب نمی‌شود |
| `PasswordResetToken`                           | توکن هش‌شده بازیابی رمز                                                                                                                                    |
| `OtpCode`                                      | کد OTP هش‌شده با کانال EMAIL/SMS؛ جست‌وجو با `(identifier, channel, purpose, createdAt)`                                                                   |
| `RateLimitCounter`                             | شمارنده rate limit مبتنی بر پنجره زمانی                                                                                                                    |
| `TicketCategory` / `TicketCategoryTranslation` | دسته‌بندی دوزبانه، مستقل از زبان در کلید                                                                                                                   |
| `TicketNumberCounter`                          | شمارنده اتمیک شماره تیکت برای هر سال میلادی در `Asia/Tehran`؛ سقف `999999`                                                                                 |
| `Ticket`                                       | شماره یکتا، وضعیت، اولویت، سازنده، کارشناس، زمان‌ها                                                                                                        |
| `TicketMessage`                                | پیام عمومی یا یادداشت داخلی (`MessageType`)؛ در فاز ۷ ساخته و با ترتیب `createdAt, id` خوانده می‌شود                                                       |
| `TicketAttachment`                             | متادیتای پیوست متصل به یک `TicketMessage` (نام نمایشی پاک‌سازی‌شده، `mimeType`، `size`، `storedName` مات)؛ بایت خام در `ATTACHMENT_STORAGE_DIR` خصوصی است  |
| `TicketHistory`                                | تاریخچه append-only تغییرات تیکت؛ حذف تیکت تا وقتی history دارد ممنوع است                                                                                  |
| `Notification`                                 | اعلان درون‌برنامه‌ای Scoped به کاربر با نوع رویداد، تیکت مرتبط، payload کمینه و وضعیت خوانده‌شده                                                           |
| `AuditLog`                                     | گزارش فقط‌خواندنی رویدادهای کاربر، تیکت و پیام با actor، action، entity و metadata امن؛ بدون رمز، هش، بدنه پیام یا IP                                      |
| `SystemSetting`                                | تنظیمات کلید/مقدار JSON؛ فاز ۱۰ کلید `helpdesk.settings` را با payload نسخه‌دار برای پیش‌فرض تیکت، محدودیت پیوست و کلیدهای اعلان استفاده می‌کند            |
| `AuthProviderSetting`                          | پیکربندی provider پیامک؛ `configEncrypted` فقط ciphertext (AES-256-GCM در لایه اپلیکیشن)                                                                   |

### روابط و حذف

- `Ticket.creator` → `Restrict` (تیکت بدون کاربر حذف نمی‌شود).
- `Ticket.assignee` → `SetNull`.
- `TicketMessage` → `Cascade` با حذف تیکت.
- `TicketAttachment` → `Cascade` با حذف پیام. چون `messageId` اجباری و FK تکی است، پیوست نمی‌تواند به پیام تیکت دیگر اشاره کند.
- `TicketHistory` → `Restrict`؛ حذف سخت تیکتی که تاریخچه دارد مسدود است و سابقه وضعیت از دست نمی‌رود. بستن تیکت در فاز ۶ با وضعیت `CLOSED` انجام می‌شود، نه حذف رکورد.
- `Notification` → `Cascade`؛ اعلان سابقه حسابرسی نیست. `AuditLog` هیچ FK به تیکت ندارد و پس از حذف تیکت باقی می‌ماند.
- `AuditLog.actor` و `OtpCode.user` → `SetNull`.
- `TicketCategory` → `Restrict` برای تیکت‌های وابسته.

### indexها

`Ticket(status, priority)`, `(assigneeId, status)`, `(creatorId, createdAt)`, `(categoryId)`, `(createdAt)`؛ `OtpCode(identifier, channel, purpose, createdAt)` برای یافتن آخرین کد و `(expiresAt)` برای پاک‌سازی؛ `Notification(userId, isRead, createdAt)`؛ `AuditLog(createdAt)` و `(entityType, entityId)`؛ و indexهای کلید خارجی دیگر.

### قیدهای سطح دیتابیس

Prisma نوع CHECK را مدل نمی‌کند؛ این قیدها در SQL migration دوم هستند:

- `OtpCode.attempts >= 0`
- `RateLimitCounter.count >= 0`
- `TicketAttachment.size > 0`

سقف حجم فایل و تعداد پیوست هر پیام و نوع MIME/امضای محتوا در لایه اپلیکیشن اعمال می‌شود، نه به‌صورت عدد ثابت در DB. پیش‌فرض‌ها ۱۰ مگابایت و ۵ پیوست هستند و از فاز ۱۰ این دو مقدار در `SystemSetting` قابل تنظیم‌اند (۱ تا ۲۰ مگابایت و ۱ تا ۱۰ پیوست)؛ سقف‌های سخت ۲۰ مگابایت و ۱۰ پیوست در کد ثابت‌اند.

## ۶. Migration

- `20261203143513_init`: اولین migration، تولید‌شده با `prisma migrate diff --from-empty --to-schema`. شامل enumها، ۱۴ جدول، indexها و foreign keyها.
- `20261203152000_review_fixes`: `User.phone`، بازسازی `TicketAttachment`، `Restrict` برای `TicketHistory`، index جدید OTP و CHECK constraintها.
- `20261205120000_phase6_ticket_core`: افزودن جدول `TicketNumberCounter` با CHECKهای `lastNumber >= 0` و `lastNumber <= 999999`، و backfill شمارنده سال‌ها از شماره‌های معتبر موجود. شماره‌های قدیمی تغییر نمی‌کنند.
- `migration_lock.toml` provider را `postgresql` نگه می‌دارد.
- migration دستی ویرایش نمی‌شود؛ تغییر schema → migration جدید.
- migrationهای موجود در محیط داکر روی دیتابیس PostgreSQL اعمال شده‌اند؛ migration فاز ۶ باید با `prisma migrate deploy` اعمال شود.
- در Docker، `prisma migrate deploy` از طریق سرویس `migrate` و پیش از شروع `app` اجرا می‌شود.
- فاز ۵ هیچ migration جدیدی ندارد: جدول `AuditLog`، `User.role` و `User.isActive` از فاز ۲ وجود دارند. RBAC در کد پیاده‌سازی شده و به جدول Permission/RolePermission نیاز ندارد.
- فاز ۷ نیز هیچ migration جدیدی ندارد: جدول‌های `TicketMessage`/`TicketAttachment`، enum `MessageType` و CHECK `TicketAttachment.size > 0` از migrationهای قبلی موجودند و فقط پوشه خصوصی پیوست‌ها و لایه اپلیکیشن اضافه شده‌اند.
- فازهای ۸ و ۹ نیز migration جدیدی ندارند: جدول‌های `Notification` و `AuditLog` و ایندکس‌های آن‌ها از فاز ۲ موجودند و فقط منطق سرویس، صفحات و تست‌ها اضافه شده‌اند.
- فاز ۱۰ نیز migration جدیدی ندارد: جدول `SystemSetting` از migration اولیه (`20261203143513_init`) با کلید یکتا و مقدار JSONB موجود است و فقط کلید `helpdesk.settings` در آن نوشته می‌شود.

## ۷. Seed

`prisma/seed.ts` فقط چهار دسته‌بندی دوزبانه (technical, billing, account, other) را با `upsert` می‌سازد. Seed idempotent است.

داده نمونه تیکت/کاربر عمداً در فاز ۲ ساخته نمی‌شود: به هش رمز (فاز ۴) و منطق تیکت (فاز ۶) وابسته است.

## ۸. شماره تیکت

`Ticket.number` یکتا و متنی است و قالب `TF-YYYY-NNNNNN` دارد. `YYYY` سال میلادی در `Asia/Tehran` و `NNNNNN` شماره شش‌رقمی است.

- تخصیص در `TicketNumberCounter` و داخل همان تراکنش ایجاد تیکت انجام می‌شود: `INSERT ... ON CONFLICT ("year") DO UPDATE ... RETURNING`.
- شمارنده هر سال از ۱ شروع می‌شود و در `999999` متوقف می‌شود؛ درخواست بعدی با خطای `TICKET_NUMBER_EXHAUSTED` رد می‌شود.
- CHECK دیتابیس نیز `lastNumber` را بین ۰ و ۹۹۹۹۹۹ نگه می‌دارد.
- migration فاز ۶ برای هر سالی که شماره معتبر `TF-YYYY-NNNNNN` دارد، شمارنده را روی بالاترین شماره موجود تنظیم می‌کند. شماره‌های غیر‌معتبر یا با قالب دیگر دست‌نخورده می‌مانند و چون قالب شماره جدید همیشه `TF-YYYY-NNNNNN` است، با آن‌ها تصادم نمی‌کند.

## ۹. محدودیت‌های فعلی

- PostgreSQL فقط از طریق شبکه Docker و loopback میزبان در دسترس است؛ اتصال مستقیم از اینترنت وجود ندارد.
- منطق auth، RBAC، مدیریت کاربران، هسته تیکت، مکالمه، پیوست، داشبورد، اعلان‌ها و گزارش رویداد اکنون از `User`، `AuditLog`، `Ticket`، `TicketHistory`، `TicketMessage`، `TicketAttachment` و `Notification` استفاده می‌کند.
- `TicketAttachment` فقط متادیتا نگه می‌دارد؛ بایت‌ها در volume خصوصی خارج از دیتابیس‌اند و حذف رکورد/تیکت به‌تنهایی فایل فیزیکی را پاک نمی‌کند. فاز ۷ فایل‌های ناقص ناشی از خطای ذخیره/DB را در همان درخواست پاک می‌کند، اما سیاست حذف/پیرایش دائمی تیکت و پیوست هنوز پیاده‌سازی نشده است.
- `AuditLog` برای ایجاد/تغییرهای تیکت، پاسخ عمومی، یادداشت داخلی، تغییر هویت و تغییر نقش/وضعیت کاربر در همان تراکنش نوشته می‌شود. صفحه `/admin/audit` فقط‌خواندنی است و فقط برای `ADMIN` (`audit.read`) در دسترس است؛ IP ذخیره نمی‌شود و داده حساس/بدنه پیام در metadata نیست.
- `Notification` فقط برای واگذاری تیکت، پاسخ عمومی، تغییر وضعیت و تغییر اولویت نوشته می‌شود؛ ایجاد تیکت، تغییر دسته‌بندی و یادداشت داخلی اعلان نمی‌سازند. اعلان‌ها سمت کاربر و در تراکنش همان mutation ساخته/خوانده می‌شوند و payload کمینه (شماره تیکت) دارند. از فاز ۱۰ هر یک از این چهار رویداد کلید روشن/خاموش مستقل در `helpdesk.settings` دارد؛ خاموش‌کردن کلید فقط اعلان‌های جدید همان رویداد را متوقف می‌کند.
- `SystemSetting` اکنون فقط برای تنظیمات عملیاتی تعریف‌شده‌ی فاز ۱۰ استفاده می‌شود؛ رازها (`AUTH_SECRET`، `OTP_PEPPER`، `POSTGRES_PASSWORD`)، `DATABASE_URL` و `ATTACHMENT_STORAGE_DIR` در دیتابیس ذخیره نمی‌شوند و همچنان فقط از محیط می‌آیند.
- backup خودکار در Compose تعریف نشده است؛ پشتیبان‌گیری دستی دیتابیس و volume پیوست‌ها در راهنمای کاربر توضیح داده شده است.

## ۱۰. تنظیمات ذخیره‌شده (فاز ۱۰)

- **کلید و ساختار:** ردیف یکتای `SystemSetting.key = 'helpdesk.settings'` مقدار JSON با شکل زیر دارد:

```json
{
  "version": 1,
  "settings": {
    "ticketDefaultPriority": "MEDIUM",
    "attachmentMaxFileSizeMb": 10,
    "attachmentMaxPerMessage": 5,
    "notifications": {
      "ticketAssigned": true,
      "publicReply": true,
      "statusChanged": true,
      "priorityChanged": true
    }
  }
}
```

- **مقادیر مجاز:** `ticketDefaultPriority` یکی از `LOW`، `MEDIUM`، `HIGH` یا `URGENT`؛ `attachmentMaxFileSizeMb` عدد صحیح ۱ تا ۲۰؛ `attachmentMaxPerMessage` عدد صحیح ۱ تا ۱۰؛ هر چهار کلید اعلان boolean. `version` عدد صحیح نامنفی و توکن هم‌زمانی است.
- **خواندن مقاوم:** اگر ردیف وجود نداشته باشد یا JSON/فیلدهای آن ناقص یا نامعتبر باشند، هر فیلد نامعتبر جداگانه به پیش‌فرض امن برمی‌گردد (`MEDIUM`، ۱۰، ۵ و همه‌ی اعلان‌ها `true`) و `version` نامعتبر صفر در نظر گرفته می‌شود. این کار باعث می‌شود صفحه تنظیمات و مسیرهای ایجاد تیکت/آپلود هرگز با داده‌ی خراب از کار نیفتند. payload خراب یا غیراستاندارد در اولین ذخیره‌ی معتبر، حتی اگر مقادیر ارسالی برابر پیش‌فرض باشند، با ساختار canonical بازنویسی می‌شود.
- **نوشتن اتمیک:** ذخیره‌سازی در تراکنش `Serializable` با بررسی `expectedVersion` انجام می‌شود؛ ارسال کهنه با `CONFLICT` و آخرین `version` برای تلاش مجدد رد می‌شود. تغییر واقعی مقدار یا ترمیم payload خراب، `version` را افزایش می‌دهد و هم‌زمان با همان تراکنش یک `AuditLog` با action `SETTINGS_UPDATED`، `entityType = 'Settings'`، `entityId = 'helpdesk.settings'` و metadata `{ "changedFields": [...] }` می‌سازد. no-op سالم هیچ نوشتن/audit ندارد، افزایش نسخه در سقف امن با `VERSION_EXHAUSTED` متوقف می‌شود و خطای audit یا نوشتن کل تراکنش را rollback می‌کند.
- **بدون راز:** این ردیف فقط همین فیلدهای عملیاتی را نگه می‌دارد؛ هیچ کلید دلخواه از کلاینت پذیرفته نمی‌شود و هیچ راز، اعتبارنامهی ارائه‌دهنده، PII یا مسیر ذخیره‌سازی در آن نوشته نمی‌شود.
