"use server";

import { revalidatePath } from "next/cache";

import { requirePermissionForAction } from "@/lib/auth/guard";
import { PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import { createInternalNote, createPublicMessage } from "@/lib/services/messages";
import { toTicketErrorCode } from "@/lib/services/tickets";
import {
  createMessageSchema,
  readCreateMessageFormData,
  type MessageActionState,
} from "@/lib/validation/messages";

function toFieldErrors(error: {
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>;
}): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field !== "string") {
      continue;
    }

    const messages = fieldErrors[field] ?? [];
    messages.push(issue.message);
    fieldErrors[field] = messages;
  }

  return fieldErrors;
}

async function createMessageAction(
  ticketId: string,
  formData: FormData,
  permission: Permission,
  kind: "PUBLIC" | "INTERNAL",
): Promise<MessageActionState> {
  try {
    const viewer = await requirePermissionForAction(permission);
    const input = readCreateMessageFormData(formData);

    if (!input.ok) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    const parsed = createMessageSchema.safeParse({ ticketId, body: input.body });
    if (!parsed.success) {
      return {
        status: "error",
        code: "INVALID_INPUT",
        fieldErrors: toFieldErrors(parsed.error),
      };
    }

    const message =
      kind === "PUBLIC"
        ? await createPublicMessage(viewer, parsed.data)
        : await createInternalNote(viewer, parsed.data);

    revalidatePath("/tickets");
    revalidatePath(`/tickets/${message.ticketId}`);

    return { status: "success", messageId: message.id };
  } catch (error) {
    return { status: "error", code: toTicketErrorCode(error) };
  }
}

export async function createPublicMessageAction(
  ticketId: string,
  _previousState: MessageActionState,
  formData: FormData,
): Promise<MessageActionState> {
  return createMessageAction(ticketId, formData, PERMISSIONS.MESSAGES_CREATE_PUBLIC, "PUBLIC");
}

export async function createInternalNoteAction(
  ticketId: string,
  _previousState: MessageActionState,
  formData: FormData,
): Promise<MessageActionState> {
  return createMessageAction(ticketId, formData, PERMISSIONS.MESSAGES_CREATE_INTERNAL, "INTERNAL");
}
