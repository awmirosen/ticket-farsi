import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is required to run the seed script");
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const categories = [
  { slug: "technical", sortOrder: 1, fa: "مشکل فنی", en: "Technical" },
  { slug: "billing", sortOrder: 2, fa: "مالی و پرداخت", en: "Billing" },
  { slug: "account", sortOrder: 3, fa: "حساب کاربری", en: "Account" },
  { slug: "other", sortOrder: 4, fa: "سایر", en: "Other" },
];

async function main() {
  for (const category of categories) {
    const record = await prisma.ticketCategory.upsert({
      where: { slug: category.slug },
      create: { slug: category.slug, sortOrder: category.sortOrder },
      update: { sortOrder: category.sortOrder },
    });

    await prisma.ticketCategoryTranslation.upsert({
      where: { categoryId_locale: { categoryId: record.id, locale: "fa" } },
      create: { categoryId: record.id, locale: "fa", name: category.fa },
      update: { name: category.fa },
    });

    await prisma.ticketCategoryTranslation.upsert({
      where: { categoryId_locale: { categoryId: record.id, locale: "en" } },
      create: { categoryId: record.id, locale: "en", name: category.en },
      update: { name: category.en },
    });
  }

  console.log(`Seeded ${categories.length} ticket categories.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
