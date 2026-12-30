import { z } from "zod";

export const AUDIT_LOGS_PAGE_SIZE = 25;

export const listAuditLogsInputSchema = z
  .object({
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(100),
  })
  .strict();

export function parseAuditLogsQuery(query: { page?: string | string[] }): { page: number } {
  const rawPage = Array.isArray(query.page) ? query.page[0] : query.page;

  if (!rawPage || !/^\d+$/.test(rawPage)) {
    return { page: 1 };
  }

  const page = Number(rawPage);
  return { page: Number.isSafeInteger(page) && page >= 1 ? page : 1 };
}
