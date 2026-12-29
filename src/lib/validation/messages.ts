import { z } from "zod";

import type { TicketErrorCode } from "@/lib/validation/tickets";
import { ticketIdSchema } from "@/lib/validation/tickets";

export const MESSAGE_BODY_MAX_LENGTH = 10_000;

export const messageIdSchema = z.string().trim().min(1, "invalid").max(64, "invalid");

export const messageBodySchema = z
  .string()
  .trim()
  .min(1, "body_invalid")
  .max(MESSAGE_BODY_MAX_LENGTH, "body_invalid");

/**
 * Only ticketId and body are accepted for a message mutation.
 * Author, message type, uploader and storage names are always server-derived.
 */
export const createMessageSchema = z
  .object({
    ticketId: ticketIdSchema,
    body: messageBodySchema,
  })
  .strict();

/**
 * Reads the only accepted message form shape: a single plain "body" field.
 *
 * Uploads, author identity, message type and storage metadata are never part
 * of this action. Any extra field is rejected rather than ignored.
 */
export function readCreateMessageFormData(
  formData: FormData,
): { ok: true; body: string } | { ok: false } {
  let body: string | null = null;

  for (const [key, value] of formData.entries()) {
    if (key.startsWith("$ACTION_")) {
      continue;
    }

    if (key !== "body" || typeof value !== "string" || body !== null) {
      return { ok: false };
    }

    body = value;
  }

  return { ok: true, body: body ?? "" };
}

export type MessageActionState =
  | { status: "idle" }
  | { status: "success"; messageId: string }
  | {
      status: "error";
      code: TicketErrorCode;
      fieldErrors?: Record<string, string[]>;
    };
