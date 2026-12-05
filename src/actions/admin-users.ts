"use server";

import { revalidatePath } from "next/cache";

import { assertCan } from "@/lib/auth/authorization";
import { requireAuthenticatedViewerForAction, requirePermissionForAction } from "@/lib/auth/guard";
import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  changeUserRole,
  setUserActive,
  toAdminErrorCode,
  updateUserIdentity,
} from "@/lib/services/user-management";
import {
  changeUserRoleSchema,
  identityUpdateSchema,
  setUserActiveSchema,
  type AdminActionState,
} from "@/lib/validation/admin-users";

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

function errorState(error: unknown): AdminActionState {
  return { status: "error", code: toAdminErrorCode(error) };
}

function revalidateUser(userId: string) {
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
}

export async function updateUserIdentityAction(
  userId: string,
  _previousState: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const viewer = await requirePermissionForAction(PERMISSIONS.USERS_UPDATE_IDENTITY);

    if (hasUnexpectedFields(formData, ["name", "email", "phone"])) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    const parsed = identityUpdateSchema.safeParse({
      userId,
      name: readString(formData, "name"),
      email: readString(formData, "email"),
      phone: readString(formData, "phone"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "INVALID_INPUT",
        fieldErrors: toFieldErrors(parsed.error),
      };
    }

    await updateUserIdentity(viewer, parsed.data.userId, {
      name: parsed.data.name,
      email: parsed.data.email,
      phone: parsed.data.phone,
    });

    revalidateUser(parsed.data.userId);

    return { status: "success" };
  } catch (error) {
    return errorState(error);
  }
}

export async function changeUserRoleAction(
  userId: string,
  _previousState: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const viewer = await requirePermissionForAction(PERMISSIONS.USERS_CHANGE_ROLE);

    if (hasUnexpectedFields(formData, ["role"])) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    const parsed = changeUserRoleSchema.safeParse({
      userId,
      role: readString(formData, "role"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "INVALID_INPUT",
        fieldErrors: toFieldErrors(parsed.error),
      };
    }

    await changeUserRole(viewer, parsed.data.userId, parsed.data.role);

    revalidateUser(parsed.data.userId);

    return { status: "success" };
  } catch (error) {
    return errorState(error);
  }
}

export async function setUserActiveAction(
  userId: string,
  _previousState: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    // Authenticate before parsing: the required permission depends on the mode.
    const viewer = await requireAuthenticatedViewerForAction();

    if (hasUnexpectedFields(formData, ["mode"])) {
      return { status: "error", code: "INVALID_INPUT" };
    }

    const parsed = setUserActiveSchema.safeParse({
      userId,
      mode: readString(formData, "mode"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        code: "INVALID_INPUT",
        fieldErrors: toFieldErrors(parsed.error),
      };
    }

    const permission =
      parsed.data.mode === "activate" ? PERMISSIONS.USERS_ACTIVATE : PERMISSIONS.USERS_DEACTIVATE;

    assertCan(viewer, permission);

    await setUserActive(viewer, parsed.data.userId, parsed.data.mode === "activate");

    revalidateUser(parsed.data.userId);

    return { status: "success" };
  } catch (error) {
    return errorState(error);
  }
}
