"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requirePermissionForAction } from "@/lib/auth/guard";
import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  assignTicket,
  changeTicketCategory,
  changeTicketPriority,
  changeTicketStatus,
  createTicket,
  toTicketErrorCode,
} from "@/lib/services/tickets";
import {
  assignTicketSchema,
  createTicketSchema,
  updateTicketCategorySchema,
  updateTicketPrioritySchema,
  updateTicketStatusSchema,
  type TicketActionState,
} from "@/lib/validation/tickets";

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function hasUnexpectedFields(formData: FormData, allowed: readonly string[]): boolean {
  const allowedFields = new Set(allowed);

  for (const key of formData.keys()) {
    // React may include internal action metadata in progressive-enhancement forms.
    if (key.startsWith("$ACTION_")) {
      continue;
    }

    if (!allowedFields.has(key)) {
      return true;
    }
  }

  return false;
}

function toFieldErrors(error: { issues: ReadonlyArray<{ path: PropertyKey[]; message: string }> }) {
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

function errorState(error: unknown): TicketActionState {
  return { status: "error", code: toTicketErrorCode(error) };
}

function revalidateTicket(ticketId: string) {
  revalidatePath("/tickets");
  revalidatePath(`/tickets/${ticketId}`);
}

export async function createTicketAction(
  _previousState: TicketActionState,
  formData: FormData,
): Promise<TicketActionState> {
  let ticketId: string;

  try {
    const viewer = await requirePermissionForAction(PERMISSIONS.TICKETS_CREATE);

    if (hasUnexpectedFields(formData, ["title", "description", "categoryId"])) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    const parsed = createTicketSchema.safeParse({
      title: readString(formData, "title"),
      description: readString(formData, "description"),
      categoryId: readString(formData, "categoryId"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "INVALID_INPUT",
        fieldErrors: toFieldErrors(parsed.error),
      };
    }

    const ticket = await createTicket(viewer, parsed.data);
    ticketId = ticket.id;
  } catch (error) {
    return errorState(error);
  }

  revalidatePath("/tickets");
  redirect(`/tickets/${ticketId}`);
}

export async function updateTicketStatusAction(
  ticketId: string,
  _previousState: TicketActionState,
  formData: FormData,
): Promise<TicketActionState> {
  try {
    const viewer = await requirePermissionForAction(PERMISSIONS.TICKETS_CHANGE_STATUS);

    if (hasUnexpectedFields(formData, ["status"])) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    const parsed = updateTicketStatusSchema.safeParse({
      ticketId,
      status: readString(formData, "status"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "INVALID_INPUT",
        fieldErrors: toFieldErrors(parsed.error),
      };
    }

    await changeTicketStatus(viewer, parsed.data.ticketId, parsed.data.status);
    revalidateTicket(parsed.data.ticketId);

    return { status: "success" };
  } catch (error) {
    return errorState(error);
  }
}

export async function updateTicketPriorityAction(
  ticketId: string,
  _previousState: TicketActionState,
  formData: FormData,
): Promise<TicketActionState> {
  try {
    const viewer = await requirePermissionForAction(PERMISSIONS.TICKETS_CHANGE_PRIORITY);

    if (hasUnexpectedFields(formData, ["priority"])) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    const parsed = updateTicketPrioritySchema.safeParse({
      ticketId,
      priority: readString(formData, "priority"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "INVALID_INPUT",
        fieldErrors: toFieldErrors(parsed.error),
      };
    }

    await changeTicketPriority(viewer, parsed.data.ticketId, parsed.data.priority);
    revalidateTicket(parsed.data.ticketId);

    return { status: "success" };
  } catch (error) {
    return errorState(error);
  }
}

export async function updateTicketCategoryAction(
  ticketId: string,
  _previousState: TicketActionState,
  formData: FormData,
): Promise<TicketActionState> {
  try {
    const viewer = await requirePermissionForAction(PERMISSIONS.TICKETS_CHANGE_CATEGORY);

    if (hasUnexpectedFields(formData, ["categoryId"])) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    const parsed = updateTicketCategorySchema.safeParse({
      ticketId,
      categoryId: readString(formData, "categoryId"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "INVALID_INPUT",
        fieldErrors: toFieldErrors(parsed.error),
      };
    }

    await changeTicketCategory(viewer, parsed.data.ticketId, parsed.data.categoryId);
    revalidateTicket(parsed.data.ticketId);

    return { status: "success" };
  } catch (error) {
    return errorState(error);
  }
}

export async function assignTicketAction(
  ticketId: string,
  _previousState: TicketActionState,
  formData: FormData,
): Promise<TicketActionState> {
  try {
    const viewer = await requirePermissionForAction(PERMISSIONS.TICKETS_ASSIGN);

    if (hasUnexpectedFields(formData, ["assigneeId"])) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    const parsed = assignTicketSchema.safeParse({
      ticketId,
      assigneeId: readString(formData, "assigneeId"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "INVALID_INPUT",
        fieldErrors: toFieldErrors(parsed.error),
      };
    }

    await assignTicket(viewer, parsed.data.ticketId, parsed.data.assigneeId);
    revalidateTicket(parsed.data.ticketId);

    return { status: "success" };
  } catch (error) {
    return errorState(error);
  }
}
