import { z } from "zod";

import { HELPDESK_SETTINGS_LIMITS, TICKET_DEFAULT_PRIORITIES } from "@/lib/settings/defaults";

export const SETTINGS_ERROR_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "INVALID_INPUT",
  "CONFLICT",
  "VERSION_EXHAUSTED",
  "UNKNOWN",
] as const;

export type SettingsErrorCode = (typeof SETTINGS_ERROR_CODES)[number];

export const SETTINGS_FIELD_ERROR_CODES = [
  "priority_invalid",
  "maxSize_invalid",
  "maxPerMessage_invalid",
  "notifications_invalid",
  "version_invalid",
  "invalid",
] as const;

export type SettingsFieldErrorCode = (typeof SETTINGS_FIELD_ERROR_CODES)[number];

export type SettingsActionState =
  | { status: "idle" }
  | { status: "success"; version: number }
  | {
      status: "error";
      code: SettingsErrorCode;
      fieldErrors?: Record<string, string[]>;
      latestVersion?: number;
    };

/**
 * Resolves the expectedVersion token shown in the form.
 *
 * Successes and conflicts carry an explicit version from the server. Other
 * errors preserve the last known version so a later retry is not sent with an
 * outdated token.
 */
export function resolveSettingsVersion(
  state: SettingsActionState,
  fallbackVersion: number,
): number {
  if (state.status === "success") {
    return state.version;
  }

  if (state.status === "error" && state.latestVersion !== undefined) {
    return state.latestVersion;
  }

  return fallbackVersion;
}

const settingsFieldsShape = {
  ticketDefaultPriority: z.enum(TICKET_DEFAULT_PRIORITIES, { error: "priority_invalid" }),
  attachmentMaxFileSizeMb: z
    .number({ error: "maxSize_invalid" })
    .int("maxSize_invalid")
    .min(HELPDESK_SETTINGS_LIMITS.attachmentMaxFileSizeMb.min, "maxSize_invalid")
    .max(HELPDESK_SETTINGS_LIMITS.attachmentMaxFileSizeMb.max, "maxSize_invalid"),
  attachmentMaxPerMessage: z
    .number({ error: "maxPerMessage_invalid" })
    .int("maxPerMessage_invalid")
    .min(HELPDESK_SETTINGS_LIMITS.attachmentMaxPerMessage.min, "maxPerMessage_invalid")
    .max(HELPDESK_SETTINGS_LIMITS.attachmentMaxPerMessage.max, "maxPerMessage_invalid"),
  notifications: z
    .object({
      ticketAssigned: z.boolean({ error: "notifications_invalid" }),
      publicReply: z.boolean({ error: "notifications_invalid" }),
      statusChanged: z.boolean({ error: "notifications_invalid" }),
      priorityChanged: z.boolean({ error: "notifications_invalid" }),
    })
    .strict(),
} as const;

/**
 * Service-level strict schema. Only the approved settings fields and the
 * concurrency token are accepted; arbitrary keys are rejected.
 */
export const updateSettingsSchema = z
  .object({
    ...settingsFieldsShape,
    expectedVersion: z
      .number({ error: "version_invalid" })
      .int("version_invalid")
      .min(HELPDESK_SETTINGS_LIMITS.version.min, "version_invalid")
      .max(HELPDESK_SETTINGS_LIMITS.version.max, "version_invalid"),
  })
  .strict();

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;

const priorityEnum = z.enum(TICKET_DEFAULT_PRIORITIES, { error: "priority_invalid" });

const integerStringSchema = (message: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, message)
    .transform((value) => Number(value))
    .pipe(z.number().int(message).min(min, message).max(max, message));

const expectedVersionFormSchema = integerStringSchema(
  "version_invalid",
  HELPDESK_SETTINGS_LIMITS.version.min,
  HELPDESK_SETTINGS_LIMITS.version.max,
);

export function parseSettingsExpectedVersion(value: string): number | undefined {
  const parsed = expectedVersionFormSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Form-level schema. Form values arrive as strings and booleans and are
 * converted to the same strict shape accepted by the service.
 */
export const updateSettingsFormSchema = z
  .object({
    ticketDefaultPriority: priorityEnum,
    attachmentMaxFileSizeMb: integerStringSchema(
      "maxSize_invalid",
      HELPDESK_SETTINGS_LIMITS.attachmentMaxFileSizeMb.min,
      HELPDESK_SETTINGS_LIMITS.attachmentMaxFileSizeMb.max,
    ),
    attachmentMaxPerMessage: integerStringSchema(
      "maxPerMessage_invalid",
      HELPDESK_SETTINGS_LIMITS.attachmentMaxPerMessage.min,
      HELPDESK_SETTINGS_LIMITS.attachmentMaxPerMessage.max,
    ),
    notifications: z
      .object({
        ticketAssigned: z.boolean({ error: "notifications_invalid" }),
        publicReply: z.boolean({ error: "notifications_invalid" }),
        statusChanged: z.boolean({ error: "notifications_invalid" }),
        priorityChanged: z.boolean({ error: "notifications_invalid" }),
      })
      .strict(),
    expectedVersion: expectedVersionFormSchema,
  })
  .strict();

export type SettingsFormRawValues = {
  ticketDefaultPriority: string;
  attachmentMaxFileSizeMb: string;
  attachmentMaxPerMessage: string;
  notifications: {
    ticketAssigned: boolean;
    publicReply: boolean;
    statusChanged: boolean;
    priorityChanged: boolean;
  };
  expectedVersion: string;
};

const NOTIFICATION_FORM_FIELDS = {
  notifyTicketAssigned: "ticketAssigned",
  notifyPublicReply: "publicReply",
  notifyStatusChanged: "statusChanged",
  notifyPriorityChanged: "priorityChanged",
} as const;

type NotificationFormKey = keyof typeof NOTIFICATION_FORM_FIELDS;
type NotificationField = (typeof NOTIFICATION_FORM_FIELDS)[NotificationFormKey];

const ALLOWED_FORM_FIELDS = new Set<string>([
  "ticketDefaultPriority",
  "attachmentMaxFileSizeMb",
  "attachmentMaxPerMessage",
  "expectedVersion",
  ...Object.keys(NOTIFICATION_FORM_FIELDS),
]);

/**
 * Reads the only accepted settings form shape.
 *
 * Unknown fields, duplicate scalar fields, non-string values and invalid
 * checkbox values are rejected rather than ignored.
 */
export function readSettingsFormData(
  formData: FormData,
): { ok: true; values: SettingsFormRawValues } | { ok: false } {
  const scalars = new Map<string, string>();
  const notifications: Record<NotificationField, boolean> = {
    ticketAssigned: false,
    publicReply: false,
    statusChanged: false,
    priorityChanged: false,
  };

  for (const [key, value] of formData.entries()) {
    if (key.startsWith("$ACTION_")) {
      continue;
    }

    if (!ALLOWED_FORM_FIELDS.has(key) || typeof value !== "string") {
      return { ok: false };
    }

    if (Object.prototype.hasOwnProperty.call(NOTIFICATION_FORM_FIELDS, key)) {
      if (value !== "true" && value !== "on") {
        return { ok: false };
      }

      notifications[NOTIFICATION_FORM_FIELDS[key as NotificationFormKey]] = true;
      continue;
    }

    if (scalars.has(key)) {
      return { ok: false };
    }

    scalars.set(key, value);
  }

  return {
    ok: true,
    values: {
      ticketDefaultPriority: scalars.get("ticketDefaultPriority") ?? "",
      attachmentMaxFileSizeMb: scalars.get("attachmentMaxFileSizeMb") ?? "",
      attachmentMaxPerMessage: scalars.get("attachmentMaxPerMessage") ?? "",
      notifications,
      expectedVersion: scalars.get("expectedVersion") ?? "",
    },
  };
}
