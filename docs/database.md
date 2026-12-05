# دیتابیس TICKETFARSI

نسخه ۳ — پس از فاز ۵ (RBAC و مدیریت کاربران).

## ۱. نمای کلی

- Prisma ORM 7.10.1 با driver adapter `@prisma/adapter-pg`.
- PostgreSQL 17 در Docker Compose (سرویس `db`).
- هیچ PostgreSQL بومی روی ویندوز نصب نمی‌شود؛ دیتابیس فقط در کانتینر اجرا می‌شود.
- اپلیکیشن داخل شبکه Docker از hostname `db` و پورت `5432` به دیتابیس وصل می‌شود؛ `localhost` فقط برای ابزارهای میزبان استفاده می‌شود.
- داده در volume نام‌دار `ticketfarsi_pgdata` ماندگار است.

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

توقف: `docker compose stop` یا `docker compose down`. حذف کامل داده: `docker compose down -v` — فقط با اجازه صریح و پشتیبان.

## ۴. تنظیمات Prisma 7

Prisma 7 فایل `.env` را خودکار نمی‌خواند؛ `prisma.config.ts` با `process.loadEnvFile` فایل‌های `.env` و `.env.local` را بارگذاری می‌کند (`.env.local` اولویت دارد).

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
| `Ticket`                                       | شماره یکتا، وضعیت، اولویت، سازنده، کارشناس، زمان‌ها                                                                                                        |
| `TicketMessage`                                | پیام عمومی یا یادداشت داخلی (`MessageType`)                                                                                                                |
| `TicketAttachment`                             | همیشه به یک `TicketMessage` تعلق دارد؛ فایل خام خارج از DB                                                                                                 |
| `TicketHistory`                                | تاریخچه تغییرات؛ حذف تیکت تا وقتی history دارد ممنوع است                                                                                                   |
| `Notification`                                 | اعلان درون‌برنامه‌ای با وضعیت خوانده‌شده                                                                                                                   |
| `AuditLog`                                     | تغییر نقش و فعال/غیر‌فعال‌سازی کاربر با actor، action، entity و metadata قبل/بعد؛ بدون رمز یا هش                                                           |
| `SystemSetting`                                | تنظیمات کلید/مقدار JSON                                                                                                                                    |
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

سقف حجم فایل و نوع MIME در لایه اپلیکیشن (فاز ۷) اعمال می‌شود، نه به‌صورت عدد ثابت در DB.

## ۶. Migration

- `20261203143513_init`: اولین migration، تولید‌شده با `prisma migrate diff --from-empty --to-schema`. شامل enumها، ۱۴ جدول، indexها و foreign keyها.
- `20261203152000_review_fixes`: `User.phone`، بازسازی `TicketAttachment`، `Restrict` برای `TicketHistory`، index جدید OTP و CHECK constraintها.
- `migration_lock.toml` provider را `postgresql` نگه می‌دارد.
- migration دستی ویرایش نمی‌شود؛ تغییر schema → migration جدید.
- هر دو migration در محیط داکر روی دیتابیس PostgreSQL اعمال شده‌اند.
- در Docker، `prisma migrate deploy` از طریق سرویس `migrate` و پیش از شروع `app` اجرا می‌شود.
- فاز ۵ هیچ migration جدیدی ندارد: جدول `AuditLog`، `User.role` و `User.isActive` از فاز ۲ وجود دارند. RBAC در کد پیاده‌سازی شده و به جدول Permission/RolePermission نیاز ندارد.

## ۷. Seed

`prisma/seed.ts` فقط چهار دسته‌بندی دوزبانه (technical, billing, account, other) را با `upsert` می‌سازد. Seed idempotent است.

داده نمونه تیکت/کاربر عمداً در فاز ۲ ساخته نمی‌شود: به هش رمز (فاز ۴) و منطق تیکت (فاز ۶) وابسته است.

## ۸. شماره تیکت

`Ticket.number` یکتا و متنی است (`TF-2026-000123`). تولید اتمیک آن در فاز ۶ با sequence/شمارنده دیتابیس انجام می‌شود؛ در فاز ۲ فقط ستون و unique constraint وجود دارد.

## ۹. محدودیت‌های فعلی

- PostgreSQL فقط از طریق شبکه Docker و loopback میزبان در دسترس است؛ اتصال مستقیم از اینترنت وجود ندارد.
- منطق auth، RBAC و مدیریت کاربران اکنون از `User` و `AuditLog` استفاده می‌کند؛ جدول‌های تیکت و پیام همچنان فقط ساختار داده دارند.
- `AuditLog` در فاز ۵ فقط برای تغییر نقش و وضعیت کاربر نوشته می‌شود؛ UI یا مدیریت Audit Log در این فاز وجود ندارد.
- backup خودکار در Compose تعریف نشده است؛ پشتیبان‌گیری دستی در راهنمای کاربر توضیح داده شده است.
