# دیتابیس TICKETFARSI

نسخه ۱ — پایان فاز ۲.

## ۱. نمای کلی

- Prisma ORM 7.10.1 با driver adapter `@prisma/adapter-pg`.
- PostgreSQL 17 در Docker Compose (سرویس `db`).
- هیچ PostgreSQL بومی روی ویندوز نصب نمی‌شود؛ دیتابیس فقط در کانتینر اجرا می‌شود.
- کد اپلیکیشن از طریق `DATABASE_URL` به پورت `5432` میزبان وصل می‌شود.

## ۲. پیش‌نیاز

Docker Desktop (یا Docker Engine + Compose plugin) باید نصب و در حال اجرا باشد.

```bash
docker --version
docker compose version
```

اگر Docker نصب نیست، migration و seed قابل اجرا نیستند. جایگزین SQLite یا PostgreSQL بومی استفاده نمی‌شود.

## ۳. راه‌اندازی

```bash
# ۱. دیتابیس
docker compose up -d db
docker compose ps          # وضعیت healthy

# ۲. متغیرهای محیطی
# .env.example را به .env.local کپی کنید (DATABASE_URL از قبل مقدار dev دارد)

# ۳. کلاینت Prisma (postinstall هم انجام می‌شود)
npm run db:generate

# ۴. اعمال migration
npm run db:deploy

# ۵. داده اولیه (دسته‌بندی‌ها)
npm run db:seed
```

دستورهای روزمره:

| دستور                                 | کار                                           |
| ------------------------------------- | --------------------------------------------- |
| `npm run db:generate`                 | تولید Prisma Client در `src/generated/prisma` |
| `npm run db:validate`                 | اعتبارسنجی schema                             |
| `npm run db:migrate -- --name <name>` | ساخت migration جدید در محیط توسعه             |
| `npm run db:deploy`                   | اعمال migrationهای موجود (production/CI)      |
| `npm run db:seed`                     | اجرای `prisma/seed.ts`                        |
| `npm run db:studio`                   | Prisma Studio                                 |

توقف: `docker compose stop db`. حذف کامل داده: `docker compose down -v` — فقط با اجازه صریح.

## ۴. تنظیمات Prisma 7

Prisma 7 فایل `.env` را خودکار نمی‌خواند؛ `prisma.config.ts` با `process.loadEnvFile` فایل‌های `.env` و `.env.local` را بارگذاری می‌کند (`.env.local` اولویت دارد).

- `datasource` در `schema.prisma` فقط `provider` دارد؛ URL در `prisma.config.ts` تعریف می‌شود.
- generator جدید `prisma-client` کد TypeScript را در `src/generated/prisma` می‌سازد (gitignored).
- Prisma 7 بدون driver adapter کار نمی‌کند؛ `src/lib/db.ts` از `PrismaPg` استفاده می‌کند.
- فقط یک نمونه `PrismaClient` ساخته می‌شود و در development روی `globalThis` نگه داشته می‌شود تا hot reload اتصال‌ها را تمام نکند.

## ۵. مدل‌ها

| مدل                                            | نقش                                                                                |
| ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| `User`                                         | کاربران با `Role` (USER/SUPPORT_AGENT/ADMIN)؛ `passwordHash` تا فاز ۴ خالی می‌ماند |
| `PasswordResetToken`                           | توکن هش‌شده بازیابی رمز                                                            |
| `OtpCode`                                      | کد OTP هش‌شده با کانال EMAIL/SMS                                                   |
| `RateLimitCounter`                             | شمارنده rate limit مبتنی بر پنجره زمانی                                            |
| `TicketCategory` / `TicketCategoryTranslation` | دسته‌بندی دوزبانه، مستقل از زبان در کلید                                           |
| `Ticket`                                       | شماره یکتا، وضعیت، اولویت، سازنده، کارشناس، زمان‌ها                                |
| `TicketMessage`                                | پیام عمومی یا یادداشت داخلی (`MessageType`)                                        |
| `TicketAttachment`                             | متادیتای فایل؛ فایل خام خارج از DB                                                 |
| `TicketHistory`                                | تاریخچه تغییرات وضعیت/اولویت/تخصیص                                                 |
| `Notification`                                 | اعلان درون‌برنامه‌ای با وضعیت خوانده‌شده                                           |
| `AuditLog`                                     | رویدادهای مهم با actor و metadata                                                  |
| `SystemSetting`                                | تنظیمات کلید/مقدار JSON                                                            |
| `AuthProviderSetting`                          | پیکربندی provider پیامک؛ secretها رمزنگاری‌شده (فاز ۱۰)                            |

### روابط و حذف

- `Ticket.creator` → `Restrict` (تیکت بدون کاربر حذف نمی‌شود).
- `Ticket.assignee` → `SetNull`.
- پیام‌ها، پیوست‌ها و تاریخچه تیکت → `Cascade` با حذف تیکت.
- `AuditLog.actor` و `OtpCode.user` → `SetNull`.
- `TicketCategory` → `Restrict` برای تیکت‌های وابسته.

### indexها

`Ticket(status, priority)`, `(assigneeId, status)`, `(creatorId, createdAt)`, `(categoryId)`, `(createdAt)`؛ `OtpCode(identifier, createdAt)`؛ `Notification(userId, isRead, createdAt)`؛ `AuditLog(createdAt)` و `(entityType, entityId)`؛ و indexهای کلید خارجی دیگر.

## ۶. Migration

- اولین migration: `prisma/migrations/20261203143513_init/migration.sql`، تولیدشده با `prisma migrate diff --from-empty --to-schema`.
- SQL شامل enumها، ۱۴ جدول، indexها و foreign keyها است.
- `migration_lock.toml` provider را `postgresql` نگه می‌دارد.
- migration دستی ویرایش نمی‌شود؛ تغییر schema → migration جدید.

## ۷. Seed

`prisma/seed.ts` فقط چهار دسته‌بندی دوزبانه (technical, billing, account, other) را با `upsert` می‌سازد. Seed idempotent است.

داده نمونه تیکت/کاربر عمداً در فاز ۲ ساخته نمی‌شود: به هش رمز (فاز ۴) و منطق تیکت (فاز ۶) وابسته است.

## ۸. شماره تیکت

`Ticket.number` یکتا و متنی است (`TF-2026-000123`). تولید اتمیک آن در فاز ۶ با sequence/شمارنده دیتابیس انجام می‌شود؛ در فاز ۲ فقط ستون و unique constraint وجود دارد.

## ۹. محدودیت‌های فعلی

- اجرای واقعی migration/seed نیازمند Docker است و در محیط فعلی (بدون Docker) انجام نشده است.
- هیچ جدول یا منطق auth، RBAC، تیکت یا پیام در این فاز استفاده نمی‌شود؛ فقط ساختار داده تعریف شده است.
