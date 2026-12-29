import { z } from "zod";

/**
 * Single source of truth for server-side environment variables.
 * Parsed once at module load; the application fails fast on invalid values.
 * New variables are added here in the phase that introduces them.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  OTP_PEPPER: z.string().min(32, "OTP_PEPPER must be at least 32 characters"),
  // Private directory for uploaded ticket attachments. In Docker this is a
  // persistent named volume, never a directory under public/.
  ATTACHMENT_STORAGE_DIR: z.string().trim().min(1).default("./uploads"),
});

const parsed = envSchema.safeParse({
  NODE_ENV: process.env.NODE_ENV,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  DATABASE_URL: process.env.DATABASE_URL,
  AUTH_SECRET: process.env.AUTH_SECRET,
  OTP_PEPPER: process.env.OTP_PEPPER,
  ATTACHMENT_STORAGE_DIR: process.env.ATTACHMENT_STORAGE_DIR,
});

if (!parsed.success) {
  console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
  throw new Error("Invalid environment variables");
}

export const env = parsed.data;
