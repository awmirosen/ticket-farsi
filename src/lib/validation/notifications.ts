import { z } from "zod";

export const NOTIFICATIONS_PAGE_SIZE = 20;

export const NOTIFICATION_ERROR_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "INVALID_INPUT",
  "CONFLICT",
  "UNKNOWN",
] as const;

export type NotificationErrorCode = (typeof NOTIFICATION_ERROR_CODES)[number];

export type NotificationActionState =
  { status: "idle" } | { status: "success" } | { status: "error"; code: NotificationErrorCode };

export const notificationIdSchema = z.string().trim().min(1, "invalid").max(64, "invalid");

export const markNotificationReadSchema = z
  .object({
    notificationId: notificationIdSchema,
  })
  .strict();

export const markAllNotificationsReadSchema = z.object({}).strict();

export const listNotificationsInputSchema = z
  .object({
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(100),
  })
  .strict();

export function parseNotificationsPageQuery(query: { page?: string | string[] }): number {
  const rawPage = Array.isArray(query.page) ? query.page[0] : query.page;

  if (!rawPage || !/^\d+$/.test(rawPage)) {
    return 1;
  }

  const page = Number(rawPage);
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}
