import { Prisma } from "@/generated/prisma/client";
import {
  AuthenticationRequiredError,
  PermissionDeniedError,
  assertCan,
} from "@/lib/auth/authorization";
import { can, PERMISSIONS } from "@/lib/auth/permissions";
import type { Viewer } from "@/lib/auth/viewer";
import { TransactionConflictError, runSerializableTransaction } from "@/lib/db/transactions";
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES, createAuditLog } from "@/lib/repositories/audit-log";
import {
  findSettingsActorById,
  findSettingsActorWithClient,
  readSettings,
  readSettingsWithClient,
  writeSettingsWithClient,
  type SettingsDbClient,
} from "@/lib/repositories/settings";
import {
  HELPDESK_SETTINGS_KEY,
  HELPDESK_SETTINGS_LIMITS,
  type HelpdeskSettings,
} from "@/lib/settings/defaults";
import {
  updateSettingsSchema,
  type SettingsErrorCode,
  type UpdateSettingsInput,
} from "@/lib/validation/settings";

export class SettingsError extends Error {
  readonly code: SettingsErrorCode;
  readonly latestVersion?: number;

  constructor(code: SettingsErrorCode, options?: { latestVersion?: number }) {
    super(code);
    this.name = "SettingsError";
    this.code = code;
    this.latestVersion = options?.latestVersion;
  }
}

export type SettingsView = {
  settings: HelpdeskSettings;
  version: number;
  updatedAt: Date | null;
  exists: boolean;
};

function isKnownPrismaError(
  error: unknown,
  code: string,
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

export function toSettingsErrorCode(error: unknown): SettingsErrorCode {
  if (error instanceof SettingsError) {
    return error.code;
  }

  if (error instanceof AuthenticationRequiredError) {
    return "UNAUTHENTICATED";
  }

  if (error instanceof PermissionDeniedError) {
    return "FORBIDDEN";
  }

  if (error instanceof TransactionConflictError || isKnownPrismaError(error, "P2002")) {
    return "CONFLICT";
  }

  return "UNKNOWN";
}

async function runSettingsTransaction<T>(
  operation: (tx: SettingsDbClient) => Promise<T>,
): Promise<T> {
  try {
    return await runSerializableTransaction(operation);
  } catch (error) {
    if (error instanceof TransactionConflictError || isKnownPrismaError(error, "P2002")) {
      throw new SettingsError("CONFLICT");
    }

    throw error;
  }
}

function changedSettingsFields(current: HelpdeskSettings, next: HelpdeskSettings): string[] {
  const changed: string[] = [];

  if (current.ticketDefaultPriority !== next.ticketDefaultPriority) {
    changed.push("ticketDefaultPriority");
  }
  if (current.attachmentMaxFileSizeMb !== next.attachmentMaxFileSizeMb) {
    changed.push("attachmentMaxFileSizeMb");
  }
  if (current.attachmentMaxPerMessage !== next.attachmentMaxPerMessage) {
    changed.push("attachmentMaxPerMessage");
  }
  if (current.notifications.ticketAssigned !== next.notifications.ticketAssigned) {
    changed.push("notifications.ticketAssigned");
  }
  if (current.notifications.publicReply !== next.notifications.publicReply) {
    changed.push("notifications.publicReply");
  }
  if (current.notifications.statusChanged !== next.notifications.statusChanged) {
    changed.push("notifications.statusChanged");
  }
  if (current.notifications.priorityChanged !== next.notifications.priorityChanged) {
    changed.push("notifications.priorityChanged");
  }

  return changed;
}

/**
 * Operational settings read for trusted server code such as upload parsing and
 * ticket rendering. Administrative callers must use getSettings/updateSettings.
 */
export async function loadEffectiveSettings(): Promise<HelpdeskSettings> {
  const stored = await readSettings();
  return stored.settings;
}

export async function getSettings(actor: Viewer): Promise<SettingsView> {
  if (typeof actor?.id !== "string" || actor.id.trim().length === 0) {
    throw new AuthenticationRequiredError();
  }

  const current = await findSettingsActorById(actor.id);
  if (!current || !current.isActive) {
    throw new AuthenticationRequiredError();
  }

  if (!can(current.role, PERMISSIONS.SETTINGS_READ)) {
    throw new PermissionDeniedError();
  }

  const stored = await readSettings();
  return {
    settings: stored.settings,
    version: stored.version,
    updatedAt: stored.updatedAt,
    exists: stored.exists,
  };
}

export async function updateSettings(
  actor: Viewer,
  input: UpdateSettingsInput,
): Promise<SettingsView> {
  assertCan(actor, PERMISSIONS.SETTINGS_UPDATE);

  const parsed = updateSettingsSchema.safeParse(input);
  if (!parsed.success) {
    throw new SettingsError("INVALID_INPUT");
  }

  const expectedVersion = parsed.data.expectedVersion;
  const nextSettings: HelpdeskSettings = {
    ticketDefaultPriority: parsed.data.ticketDefaultPriority,
    attachmentMaxFileSizeMb: parsed.data.attachmentMaxFileSizeMb,
    attachmentMaxPerMessage: parsed.data.attachmentMaxPerMessage,
    notifications: {
      ticketAssigned: parsed.data.notifications.ticketAssigned,
      publicReply: parsed.data.notifications.publicReply,
      statusChanged: parsed.data.notifications.statusChanged,
      priorityChanged: parsed.data.notifications.priorityChanged,
    },
  };

  return runSettingsTransaction(async (tx) => {
    const dbActor = await findSettingsActorWithClient(tx, actor.id);
    if (!dbActor || !dbActor.isActive || !can(dbActor.role, PERMISSIONS.SETTINGS_UPDATE)) {
      throw new SettingsError("FORBIDDEN");
    }

    const current = await readSettingsWithClient(tx);
    if (current.version !== expectedVersion) {
      throw new SettingsError("CONFLICT", { latestVersion: current.version });
    }

    const changedFields = changedSettingsFields(current.settings, nextSettings);
    if (changedFields.length === 0 && !current.needsRepair) {
      return {
        settings: current.settings,
        version: current.version,
        updatedAt: current.updatedAt,
        exists: current.exists,
      };
    }

    if (current.version >= HELPDESK_SETTINGS_LIMITS.version.max) {
      throw new SettingsError("VERSION_EXHAUSTED");
    }

    const nextVersion = current.version + 1;
    const written = await writeSettingsWithClient(tx, {
      settings: nextSettings,
      version: nextVersion,
    });

    await createAuditLog(tx, {
      actorId: dbActor.id,
      action: AUDIT_ACTIONS.SETTINGS_UPDATED,
      entityType: AUDIT_ENTITY_TYPES.SETTINGS,
      entityId: HELPDESK_SETTINGS_KEY,
      metadata: { changedFields },
    });

    return {
      settings: nextSettings,
      version: nextVersion,
      updatedAt: written.updatedAt,
      exists: true,
    };
  });
}
