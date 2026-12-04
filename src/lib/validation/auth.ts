import { z } from "zod";

import type { OtpChannel } from "@/generated/prisma/enums";

const emailSchema = z.string().trim().toLowerCase().email().max(254);

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[1-9]\d{7,14}$/, "Invalid phone number");

const passwordSchema = z.string().min(1).max(128);

export const passwordLoginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const otpIdentifierSchema = z.union([emailSchema, phoneSchema]);

export const otpRequestSchema = z.object({
  identifier: otpIdentifierSchema,
});

export const otpLoginSchema = z.object({
  identifier: otpIdentifierSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
});

export function inferOtpChannel(identifier: string): OtpChannel {
  return identifier.includes("@") ? "EMAIL" : "SMS";
}
