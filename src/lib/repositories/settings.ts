import type { Prisma } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import {
  HELPDESK_SETTINGS_KEY,
  HELPDESK_SETTINGS_LIMITS,
  cloneDefaultSettings,
  isTicketPriority,
  type HelpdeskSettings,
} from "@/lib/settings/defaults";

export type SettingsDbClient = Pick<
  Prisma.TransactionClient,
  "systemSetting" | "user" | "auditLog"
>;

export type SettingsActor = {
  id: string;
  role: Role;
  isActive: boolean;
};

export type StoredSettings = {
  settings: HelpdeskSettings;
  version: number;
  updatedAt: Date | null;
  exists: boolean;
  needsRepair: boolean;
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function hasExactKeys(record: Record<string, unknown>, expectedKeys: readonly string[]): boolean {
  const keys = Object.keys(record);
  return keys.length === expectedKeys.length && expectedKeys.every((key) => key in record);
}

/**
 * Checks whether the raw persisted payload is already in the canonical,
 * fully valid shape. Anything else is repaired on the next valid save even
 * when the effective settings equal the defaults.
 */
function isStoredSettingsWellFormed(value: unknown): boolean {
  if (!isPlainRecord(value) || !hasExactKeys(value, ["version", "settings"])) {
    return false;
  }

  if (
    !isIntegerInRange(
      value.version,
      HELPDESK_SETTINGS_LIMITS.version.min,
      HELPDESK_SETTINGS_LIMITS.version.max,
    )
  ) {
    return false;
  }

  if (
    !isPlainRecord(value.settings) ||
    !hasExactKeys(value.settings, [
      "ticketDefaultPriority",
      "attachmentMaxFileSizeMb",
      "attachmentMaxPerMessage",
      "notifications",
    ])
  ) {
    return false;
  }

  const stored = value.settings;
  if (
    !isTicketPriority(stored.ticketDefaultPriority) ||
    !isIntegerInRange(
      stored.attachmentMaxFileSizeMb,
      HELPDESK_SETTINGS_LIMITS.attachmentMaxFileSizeMb.min,
      HELPDESK_SETTINGS_LIMITS.attachmentMaxFileSizeMb.max,
    ) ||
    !isIntegerInRange(
      stored.attachmentMaxPerMessage,
      HELPDESK_SETTINGS_LIMITS.attachmentMaxPerMessage.min,
      HELPDESK_SETTINGS_LIMITS.attachmentMaxPerMessage.max,
    )
  ) {
    return false;
  }

  if (
    !isPlainRecord(stored.notifications) ||
    !hasExactKeys(stored.notifications, [
      "ticketAssigned",
      "publicReply",
      "statusChanged",
      "priorityChanged",
    ])
  ) {
    return false;
  }

  const notifications = stored.notifications;
  return (
    typeof notifications.ticketAssigned === "boolean" &&
    typeof notifications.publicReply === "boolean" &&
    typeof notifications.statusChanged === "boolean" &&
    typeof notifications.priorityChanged === "boolean"
  );
}

/**
 * Defensively parses the persisted JSON payload.
 *
 * Missing, malformed or partially invalid stored values never crash callers;
 * each invalid field falls back to its safe default and the version falls back
 * to 0 so a subsequent valid save can repair the row.
 */
export function parseStoredSettings(value: unknown): {
  settings: HelpdeskSettings;
  version: number;
} {
  const settings = cloneDefaultSettings();

  if (!isPlainRecord(value)) {
    return { settings, version: 0 };
  }

  const version = isIntegerInRange(
    value.version,
    HELPDESK_SETTINGS_LIMITS.version.min,
    HELPDESK_SETTINGS_LIMITS.version.max,
  )
    ? value.version
    : 0;

  if (!isPlainRecord(value.settings)) {
    return { settings, version };
  }

  const stored = value.settings;

  if (isTicketPriority(stored.ticketDefaultPriority)) {
    settings.ticketDefaultPriority = stored.ticketDefaultPriority;
  }

  if (
    isIntegerInRange(
      stored.attachmentMaxFileSizeMb,
      HELPDESK_SETTINGS_LIMITS.attachmentMaxFileSizeMb.min,
      HELPDESK_SETTINGS_LIMITS.attachmentMaxFileSizeMb.max,
    )
  ) {
    settings.attachmentMaxFileSizeMb = stored.attachmentMaxFileSizeMb;
  }

  if (
    isIntegerInRange(
      stored.attachmentMaxPerMessage,
      HELPDESK_SETTINGS_LIMITS.attachmentMaxPerMessage.min,
      HELPDESK_SETTINGS_LIMITS.attachmentMaxPerMessage.max,
    )
  ) {
    settings.attachmentMaxPerMessage = stored.attachmentMaxPerMessage;
  }

  if (isPlainRecord(stored.notifications)) {
    if (typeof stored.notifications.ticketAssigned === "boolean") {
      settings.notifications.ticketAssigned = stored.notifications.ticketAssigned;
    }
    if (typeof stored.notifications.publicReply === "boolean") {
      settings.notifications.publicReply = stored.notifications.publicReply;
    }
    if (typeof stored.notifications.statusChanged === "boolean") {
      settings.notifications.statusChanged = stored.notifications.statusChanged;
    }
    if (typeof stored.notifications.priorityChanged === "boolean") {
      settings.notifications.priorityChanged = stored.notifications.priorityChanged;
    }
  }

  return { settings, version };
}

function toStoredSettings(row: { value: unknown; updatedAt: Date } | null): StoredSettings {
  if (!row) {
    return {
      settings: cloneDefaultSettings(),
      version: 0,
      updatedAt: null,
      exists: false,
      needsRepair: false,
    };
  }

  const parsed = parseStoredSettings(row.value);
  return {
    settings: parsed.settings,
    version: parsed.version,
    updatedAt: row.updatedAt,
    exists: true,
    needsRepair: !isStoredSettingsWellFormed(row.value),
  };
}

export async function readSettings(): Promise<StoredSettings> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: HELPDESK_SETTINGS_KEY },
    select: { value: true, updatedAt: true },
  });

  return toStoredSettings(row);
}

export async function readSettingsWithClient(client: SettingsDbClient): Promise<StoredSettings> {
  const row = await client.systemSetting.findUnique({
    where: { key: HELPDESK_SETTINGS_KEY },
    select: { value: true, updatedAt: true },
  });

  return toStoredSettings(row);
}

export async function writeSettingsWithClient(
  client: SettingsDbClient,
  input: { settings: HelpdeskSettings; version: number },
): Promise<{ updatedAt: Date }> {
  const value: Prisma.InputJsonValue = {
    version: input.version,
    settings: {
      ticketDefaultPriority: input.settings.ticketDefaultPriority,
      attachmentMaxFileSizeMb: input.settings.attachmentMaxFileSizeMb,
      attachmentMaxPerMessage: input.settings.attachmentMaxPerMessage,
      notifications: {
        ticketAssigned: input.settings.notifications.ticketAssigned,
        publicReply: input.settings.notifications.publicReply,
        statusChanged: input.settings.notifications.statusChanged,
        priorityChanged: input.settings.notifications.priorityChanged,
      },
    },
  };

  const row = await client.systemSetting.upsert({
    where: { key: HELPDESK_SETTINGS_KEY },
    update: { value },
    create: { key: HELPDESK_SETTINGS_KEY, value },
    select: { updatedAt: true },
  });

  return { updatedAt: row.updatedAt };
}

export async function findSettingsActorById(userId: string): Promise<SettingsActor | null> {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });
}

export async function findSettingsActorWithClient(
  client: SettingsDbClient,
  userId: string,
): Promise<SettingsActor | null> {
  return client.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });
}
