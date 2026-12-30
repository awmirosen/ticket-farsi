"use server";

import { revalidatePath } from "next/cache";

import { requireAuthenticatedViewerForAction } from "@/lib/auth/guard";
import {
  markAllNotificationsRead,
  markNotificationRead,
  toNotificationErrorCode,
} from "@/lib/services/notifications";
import {
  markAllNotificationsReadSchema,
  markNotificationReadSchema,
  type NotificationActionState,
} from "@/lib/validation/notifications";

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

function errorState(error: unknown): NotificationActionState {
  return { status: "error", code: toNotificationErrorCode(error) };
}

function revalidateNotifications() {
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}

export async function markNotificationReadAction(
  notificationId: string,
  _previousState: NotificationActionState,
  formData: FormData,
): Promise<NotificationActionState> {
  try {
    const viewer = await requireAuthenticatedViewerForAction();

    if (hasUnexpectedFields(formData, [])) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    const parsed = markNotificationReadSchema.safeParse({ notificationId });
    if (!parsed.success) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    const marked = await markNotificationRead(viewer, parsed.data.notificationId);
    if (!marked) {
      return { status: "error", code: "NOT_FOUND" };
    }

    revalidateNotifications();
    return { status: "success" };
  } catch (error) {
    return errorState(error);
  }
}

export async function markAllNotificationsReadAction(
  _previousState: NotificationActionState,
  formData: FormData,
): Promise<NotificationActionState> {
  try {
    const viewer = await requireAuthenticatedViewerForAction();

    if (hasUnexpectedFields(formData, [])) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    const parsed = markAllNotificationsReadSchema.safeParse({});
    if (!parsed.success) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    await markAllNotificationsRead(viewer);

    revalidateNotifications();
    return { status: "success" };
  } catch (error) {
    return errorState(error);
  }
}
