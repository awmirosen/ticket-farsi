"use server";

import { revalidatePath } from "next/cache";

import { requirePermissionForAction } from "@/lib/auth/guard";
import { PERMISSIONS } from "@/lib/auth/permissions";
import type { Viewer } from "@/lib/auth/viewer";
import {
  SettingsError,
  getSettings,
  toSettingsErrorCode,
  updateSettings,
} from "@/lib/services/settings";
import {
  parseSettingsExpectedVersion,
  readSettingsFormData,
  updateSettingsFormSchema,
  type SettingsActionState,
} from "@/lib/validation/settings";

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

async function resolveLatestVersion(viewer: Viewer, error: unknown): Promise<number | undefined> {
  if (error instanceof SettingsError && error.latestVersion !== undefined) {
    return error.latestVersion;
  }

  try {
    const latest = await getSettings(viewer);
    return latest.version;
  } catch {
    return undefined;
  }
}

export async function updateSettingsAction(
  _previousState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  let viewer: Viewer | null = null;

  try {
    viewer = await requirePermissionForAction(PERMISSIONS.SETTINGS_UPDATE);
    const raw = readSettingsFormData(formData);

    if (!raw.ok) {
      const submittedVersion = formData.get("expectedVersion");
      const latestVersion =
        typeof submittedVersion === "string"
          ? parseSettingsExpectedVersion(submittedVersion)
          : undefined;

      return latestVersion !== undefined
        ? { status: "error", code: "INVALID_INPUT", latestVersion }
        : { status: "error", code: "INVALID_INPUT" };
    }

    const parsed = updateSettingsFormSchema.safeParse(raw.values);
    if (!parsed.success) {
      const latestVersion = parseSettingsExpectedVersion(raw.values.expectedVersion);

      return latestVersion !== undefined
        ? {
            status: "error",
            code: "INVALID_INPUT",
            fieldErrors: toFieldErrors(parsed.error),
            latestVersion,
          }
        : {
            status: "error",
            code: "INVALID_INPUT",
            fieldErrors: toFieldErrors(parsed.error),
          };
    }

    const updated = await updateSettings(viewer, parsed.data);

    revalidatePath("/admin/settings");
    revalidatePath("/tickets");
    revalidatePath("/tickets/[id]", "page");

    return { status: "success", version: updated.version };
  } catch (error) {
    const code = toSettingsErrorCode(error);

    if (code === "CONFLICT" && viewer) {
      const latestVersion = await resolveLatestVersion(viewer, error);

      if (latestVersion !== undefined) {
        return { status: "error", code, latestVersion };
      }
    }

    return { status: "error", code };
  }
}
