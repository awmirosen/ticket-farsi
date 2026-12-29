import { existsSync } from "node:fs";

import { defineConfig } from "prisma/config";

// Prisma ORM 7 does not load .env files automatically. Node's built-in loader is used
// so the CLI reads the same files as the application (without adding dotenv).
// process.loadEnvFile does not overwrite existing variables, so pre-set env vars
// win and .env (loaded first) wins over .env.local for duplicate keys.
for (const file of [".env", ".env.local"]) {
  if (existsSync(file)) {
    process.loadEnvFile(file);
  }
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node --import tsx prisma/seed.ts",
  },
  datasource: {
    // Direct access keeps `prisma generate` working without a configured database.
    url: process.env.DATABASE_URL ?? "",
  },
});
