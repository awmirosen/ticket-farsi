import { AuthenticationRequiredError, PermissionDeniedError } from "@/lib/auth/authorization";
import { can, PERMISSIONS } from "@/lib/auth/permissions";
import type { Viewer } from "@/lib/auth/viewer";
import { TransactionConflictError, runSerializableTransaction } from "@/lib/db/transactions";
import {
  countUnreadNotificationsForUser,
  findNotificationActorById,
  findNotificationActorWithClient,
  findNotificationForUserWithClient,
  listNotificationsForUser,
  markAllNotificationsReadWithClient,
  markNotificationReadWithClient,
  type NotificationDbClient,
  type NotificationRecord,
} from "@/lib/repositories/notifications";
import {
  listNotificationsInputSchema,
  notificationIdSchema,
  type NotificationErrorCode,
} from "@/lib/validation/notifications";

export class NotificationError extends Error {
  readonly code: NotificationErrorCode;

  constructor(code: NotificationErrorCode) {
    super(code);
    this.name = "NotificationError";
    this.code = code;
  }
}

export type ListNotificationsInput = {
  page: number;
  pageSize: number;
};

export type ListNotificationsResult = {
  notifications: NotificationRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  unreadCount: number;
};

export function toNotificationErrorCode(error: unknown): NotificationErrorCode {
  if (error instanceof NotificationError) {
    return error.code;
  }

  if (error instanceof AuthenticationRequiredError) {
    return "UNAUTHENTICATED";
  }

  if (error instanceof PermissionDeniedError) {
    return "FORBIDDEN";
  }

  if (error instanceof TransactionConflictError) {
    return "CONFLICT";
  }

  return "UNKNOWN";
}

type NotificationAccess = {
  actor: { id: string; role: Viewer["role"]; isActive: boolean };
  creatorId?: string;
};

function scopeForActor(actor: {
  id: string;
  role: Viewer["role"];
  isActive: boolean;
}): NotificationAccess {
  if (can(actor.role, PERMISSIONS.TICKETS_READ_ALL)) {
    return { actor, creatorId: undefined };
  }

  if (can(actor.role, PERMISSIONS.TICKETS_READ_OWN)) {
    return { actor, creatorId: actor.id };
  }

  throw new PermissionDeniedError();
}

async function resolveReadAccess(actor: Viewer): Promise<NotificationAccess> {
  if (typeof actor?.id !== "string" || actor.id.trim().length === 0) {
    throw new AuthenticationRequiredError();
  }

  const current = await findNotificationActorById(actor.id);

  if (!current || !current.isActive) {
    throw new AuthenticationRequiredError();
  }

  return scopeForActor(current);
}

async function resolveMutationAccess(
  client: NotificationDbClient,
  actorId: string,
): Promise<NotificationAccess> {
  if (typeof actorId !== "string" || actorId.trim().length === 0) {
    throw new AuthenticationRequiredError();
  }

  const current = await findNotificationActorWithClient(client, actorId);

  if (!current || !current.isActive) {
    throw new AuthenticationRequiredError();
  }

  return scopeForActor(current);
}

async function runNotificationTransaction<T>(
  operation: (tx: NotificationDbClient) => Promise<T>,
): Promise<T> {
  try {
    return await runSerializableTransaction(operation);
  } catch (error) {
    if (error instanceof TransactionConflictError) {
      throw new NotificationError("CONFLICT");
    }

    throw error;
  }
}

export async function listNotifications(
  actor: Viewer,
  input: ListNotificationsInput,
): Promise<ListNotificationsResult> {
  const parsed = listNotificationsInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new NotificationError("INVALID_INPUT");
  }

  const access = await resolveReadAccess(actor);
  const [result, unreadCount] = await Promise.all([
    listNotificationsForUser({
      userId: access.actor.id,
      creatorId: access.creatorId,
      ...parsed.data,
    }),
    countUnreadNotificationsForUser({
      userId: access.actor.id,
      creatorId: access.creatorId,
    }),
  ]);

  return {
    notifications: result.notifications,
    total: result.total,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
    totalPages: Math.max(1, Math.ceil(result.total / parsed.data.pageSize)),
    unreadCount,
  };
}

export async function getUnreadNotificationCount(actor: Viewer): Promise<number> {
  const access = await resolveReadAccess(actor);

  return countUnreadNotificationsForUser({
    userId: access.actor.id,
    creatorId: access.creatorId,
  });
}

export async function markNotificationRead(
  actor: Viewer,
  notificationId: string,
): Promise<boolean> {
  const parsed = notificationIdSchema.safeParse(notificationId);
  if (!parsed.success) {
    throw new NotificationError("INVALID_INPUT");
  }

  if (typeof actor?.id !== "string" || actor.id.trim().length === 0) {
    throw new AuthenticationRequiredError();
  }

  return runNotificationTransaction(async (tx) => {
    const access = await resolveMutationAccess(tx, actor.id);
    const existing = await findNotificationForUserWithClient(tx, {
      notificationId: parsed.data,
      userId: access.actor.id,
      creatorId: access.creatorId,
    });

    if (!existing) {
      return false;
    }

    // Repeating a read operation is intentionally accepted without writing.
    if (existing.isRead) {
      return true;
    }

    await markNotificationReadWithClient(tx, {
      notificationId: parsed.data,
      userId: access.actor.id,
      creatorId: access.creatorId,
    });

    return true;
  });
}

export async function markAllNotificationsRead(actor: Viewer): Promise<number> {
  if (typeof actor?.id !== "string" || actor.id.trim().length === 0) {
    throw new AuthenticationRequiredError();
  }

  return runNotificationTransaction(async (tx) => {
    const access = await resolveMutationAccess(tx, actor.id);
    const result = await markAllNotificationsReadWithClient(tx, {
      userId: access.actor.id,
      creatorId: access.creatorId,
    });

    return result.count;
  });
}
