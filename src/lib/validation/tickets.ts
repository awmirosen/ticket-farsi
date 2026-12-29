import { z } from "zod";

import type { TicketPriority, TicketStatus } from "@/generated/prisma/enums";

export const TICKET_ERROR_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "INVALID_INPUT",
  "INVALID_CATEGORY",
  "INVALID_ASSIGNEE",
  "INVALID_STATUS",
  "INVALID_PRIORITY",
  "INVALID_TRANSITION",
  "TICKET_NUMBER_EXHAUSTED",
  "TICKET_CLOSED",
  "ATTACHMENT_LIMIT_EXCEEDED",
  "ATTACHMENT_TOO_LARGE",
  "ATTACHMENT_TYPE_NOT_ALLOWED",
  "ATTACHMENT_INVALID",
  "CONFLICT",
  "UNKNOWN",
] as const;

export type TicketErrorCode = (typeof TICKET_ERROR_CODES)[number];

export const TICKET_FIELD_ERROR_CODES = [
  "title_invalid",
  "description_invalid",
  "category_invalid",
  "assignee_invalid",
  "status_invalid",
  "priority_invalid",
  "body_invalid",
  "invalid",
] as const;

export type TicketFieldErrorCode = (typeof TICKET_FIELD_ERROR_CODES)[number];

export type TicketActionState =
  | { status: "idle" }
  | { status: "success" }
  | {
      status: "error";
      code: TicketErrorCode;
      fieldErrors?: Record<string, string[]>;
    };

export const ticketIdSchema = z.string().trim().min(1, "invalid").max(64, "invalid");

/**
 * Creation accepts only the three approved business fields.
 * Number, status, priority, assigneeId and creatorId are never client input.
 */
export const createTicketSchema = z
  .object({
    title: z.string().trim().min(1, "title_invalid").max(200, "title_invalid"),
    description: z.string().trim().min(1, "description_invalid").max(10_000, "description_invalid"),
    categoryId: z.string().trim().min(1, "category_invalid").max(64, "category_invalid"),
  })
  .strict();

export const ticketStatusSchema = z.enum(
  ["OPEN", "IN_PROGRESS", "WAITING_FOR_USER", "RESOLVED", "CLOSED"] as const,
  { error: "status_invalid" },
);

export const ticketPrioritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"] as const, {
  error: "priority_invalid",
});

export const updateTicketStatusSchema = z
  .object({
    ticketId: ticketIdSchema,
    status: ticketStatusSchema,
  })
  .strict();

export const updateTicketPrioritySchema = z
  .object({
    ticketId: ticketIdSchema,
    priority: ticketPrioritySchema,
  })
  .strict();

export const updateTicketCategorySchema = z
  .object({
    ticketId: ticketIdSchema,
    categoryId: z.string().trim().min(1, "category_invalid").max(64, "category_invalid"),
  })
  .strict();

export const assignTicketSchema = z
  .object({
    ticketId: ticketIdSchema,
    assigneeId: z.string().trim().max(64, "assignee_invalid"),
  })
  .strict()
  .transform((value) => ({
    ...value,
    assigneeId: value.assigneeId === "" ? null : value.assigneeId,
  }));

export const TICKETS_PAGE_SIZE = 20;

export const listTicketsInputSchema = z
  .object({
    status: ticketStatusSchema.optional(),
    priority: ticketPrioritySchema.optional(),
    categoryId: z.string().trim().min(1, "category_invalid").max(64, "category_invalid").optional(),
    page: z.number().int().min(1).max(10_000),
    pageSize: z.number().int().min(1).max(100),
  })
  .strict();

export type ListTicketsQuery = {
  status?: TicketStatus;
  priority?: TicketPriority;
  categoryId?: string;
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
export function parseListTicketsQuery(raw: {
  status?: string | string[];
  priority?: string | string[];
  category?: string | string[];
  page?: string | string[];
}): ListTicketsQuery {
  const statusResult = ticketStatusSchema.safeParse(firstValue(raw.status));
  const priorityResult = ticketPrioritySchema.safeParse(firstValue(raw.priority));
  const category = firstValue(raw.category).trim().slice(0, 64);
  const pageResult = z.coerce.number().int().min(1).max(10_000).safeParse(firstValue(raw.page));

  return {
    status: statusResult.success ? statusResult.data : undefined,
    priority: priorityResult.success ? priorityResult.data : undefined,
    categoryId: category.length > 0 ? category : undefined,
    page: pageResult.success ? pageResult.data : 1,
  };
}
