import { z } from "zod";

import type { Role } from "@/generated/prisma/enums";

export const ADMIN_ERROR_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "SELF_ROLE_CHANGE",
  "SELF_DEACTIVATION",
  "LAST_ACTIVE_ADMIN",
  "EMAIL_IN_USE",
  "PHONE_IN_USE",
  "INVALID_INPUT",
  "CONFLICT",
  "UNKNOWN",
] as const;

export type AdminErrorCode = (typeof ADMIN_ERROR_CODES)[number];

export const ADMIN_FIELD_ERROR_CODES = [
  "name_invalid",
  "email_invalid",
  "phone_invalid",
  "role_invalid",
  "status_invalid",
  "invalid",
] as const;

export type AdminFieldErrorCode = (typeof ADMIN_FIELD_ERROR_CODES)[number];

export type AdminActionState =
  | { status: "idle" }
  | { status: "success" }
  | {
      status: "error";
      code: AdminErrorCode;
      fieldErrors?: Record<string, string[]>;
    };

const userIdSchema = z.string().trim().min(1, "invalid").max(64, "invalid");

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("email_invalid")
  .max(254, "email_invalid");

const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[1-9]\d{7,14}$/, "phone_invalid");

const optionalPhoneSchema = z.union([z.literal(""), phoneSchema]);

/**
 * Only approved identity fields are accepted.
 * `strict()` rejects unknown fields, including role, isActive, passwordHash or
 * a client-provided actor identifier.
 */
export const identityUpdateSchema = z
  .object({
    userId: userIdSchema,
    name: z.string().trim().min(1, "name_invalid").max(100, "name_invalid"),
    email: emailSchema,
    phone: optionalPhoneSchema,
  })
  .strict()
  .transform((value) => ({
    ...value,
    phone: value.phone === "" ? null : value.phone,
  }));

export const userRoleSchema = z.enum(["USER", "SUPPORT_AGENT", "ADMIN"] as const, {
  error: "role_invalid",
});

export const changeUserRoleSchema = z
  .object({
    userId: userIdSchema,
    role: userRoleSchema,
  })
  .strict();

export const statusChangeModeSchema = z.enum(["activate", "deactivate"] as const, {
  error: "status_invalid",
});

export const setUserActiveSchema = z
  .object({
    userId: userIdSchema,
    mode: statusChangeModeSchema,
  })
  .strict();

export const ADMIN_USERS_PAGE_SIZE = 20;

const listRoleSchema = z.enum(["USER", "SUPPORT_AGENT", "ADMIN"] as const);
const listStatusSchema = z.enum(["active", "inactive"] as const);

export type ListUsersQuery = {
  search: string;
  role?: Role;
  isActive?: boolean;
  page: number;
};

function firstValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }

  return value ?? "";
}

/**
 * Defensive parser for URL search parameters.
 * Invalid values fall back to neutral defaults instead of failing the page.
 */
export function parseListUsersQuery(raw: {
  q?: string | string[];
  role?: string | string[];
  status?: string | string[];
  page?: string | string[];
}): ListUsersQuery {
  const search = firstValue(raw.q).trim().slice(0, 100);

  const roleValue = firstValue(raw.role);
  const roleResult = listRoleSchema.safeParse(roleValue);

  const statusResult = listStatusSchema.safeParse(firstValue(raw.status));

  const pageResult = z.coerce.number().int().min(1).max(10_000).safeParse(firstValue(raw.page));

  return {
    search,
    role: roleResult.success ? roleResult.data : undefined,
    isActive: statusResult.success ? statusResult.data === "active" : undefined,
    page: pageResult.success ? pageResult.data : 1,
  };
}
