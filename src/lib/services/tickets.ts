import { Prisma } from "@/generated/prisma/client";
import type { TicketPriority, TicketStatus } from "@/generated/prisma/enums";
import { attachmentLimitsFromSettings, type AttachmentLimits } from "@/lib/attachments/limits";
import {
  AuthenticationRequiredError,
  PermissionDeniedError,
  assertCan,
} from "@/lib/auth/authorization";
import { can, PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import type { Viewer } from "@/lib/auth/viewer";
import { TransactionConflictError, runSerializableTransaction } from "@/lib/db/transactions";
import { notificationRecipients } from "@/lib/notifications/recipients";
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES, createAuditLog } from "@/lib/repositories/audit-log";
import { listTicketMessagesForViewer, type TicketMessageRecord } from "@/lib/repositories/messages";
import { createNotificationsWithClient } from "@/lib/repositories/notifications";
import { readSettings, readSettingsWithClient } from "@/lib/repositories/settings";
import {
  allocateTicketNumber,
  createTicketHistoryWithClient,
  createTicketWithClient,
  findActiveSupportAgentWithClient,
  findTicketActorById,
  findTicketActorWithClient,
  findTicketCategoryByIdWithClient,
  findTicketForMutationWithClient,
  findTicketForViewer,
  findUserNamesByIds,
  listAssignableAgents,
  listTicketCategories as listTicketCategoriesFromDb,
  listTicketHistory,
  listTickets as listTicketsFromDb,
  updateTicketAssigneeWithClient,
  updateTicketCategoryWithClient,
  updateTicketPriorityWithClient,
  updateTicketStatusWithClient,
  type AssignableAgent,
  type TicketCategoryRecord,
  type TicketDbClient,
  type TicketDetailRecord,
  type TicketHistoryRecord,
  type TicketMutationRecord,
} from "@/lib/repositories/tickets";
import { TICKET_HISTORY_ACTIONS } from "@/lib/tickets/history";
import { formatTicketNumber, getTehranTicketYear } from "@/lib/tickets/number";
import {
  canTransitionTicketStatus,
  getNextTicketStatuses,
  getTicketStatusTimestampUpdate,
} from "@/lib/tickets/status";
import {
  assignTicketSchema,
  createTicketSchema,
  listTicketsInputSchema,
  ticketIdSchema,
  updateTicketCategorySchema,
  updateTicketPrioritySchema,
  updateTicketStatusSchema,
  type TicketErrorCode,
} from "@/lib/validation/tickets";

export type { TicketHistoryRecord };

export class TicketError extends Error {
  readonly code: TicketErrorCode;

  constructor(code: TicketErrorCode) {
    super(code);
    this.name = "TicketError";
    this.code = code;
  }
}

export type ListTicketsInput = {
  status?: TicketStatus;
  priority?: TicketPriority;
  categoryId?: string;
  page: number;
  pageSize: number;
};

export type ListTicketsResult = {
  tickets: Awaited<ReturnType<typeof listTicketsFromDb>>["tickets"];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type TicketDetailPermissions = {
  canAssign: boolean;
  canChangeStatus: boolean;
  canChangePriority: boolean;
  canChangeCategory: boolean;
  canCreatePublicMessage: boolean;
  canCreateInternalNote: boolean;
  canViewInternalMessages: boolean;
};

export type TicketDetailResult = {
  ticket: TicketDetailRecord;
  history: TicketHistoryRecord[];
  messages: TicketMessageRecord[];
  categories: TicketCategoryRecord[];
  assignableAgents: AssignableAgent[];
  userNames: Record<string, string>;
  permissions: TicketDetailPermissions;
  allowedNextStatuses: readonly TicketStatus[];
  attachmentLimits: AttachmentLimits;
};

function isKnownPrismaError(
  error: unknown,
  code: string,
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

export function toTicketErrorCode(error: unknown): TicketErrorCode {
  if (error instanceof TicketError) {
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

async function runTicketTransaction<T>(operation: (tx: TicketDbClient) => Promise<T>): Promise<T> {
  try {
    return await runSerializableTransaction(operation);
  } catch (error) {
    if (error instanceof TransactionConflictError) {
      throw new TicketError("CONFLICT");
    }

    throw error;
  }
}

/**
 * Re-checks the actor inside the mutation transaction.
 *
 * The role in a stale viewer object or JWT is never trusted for a ticket
 * mutation; the current database role and active status decide access.
 */
async function assertActorPermission(
  client: TicketDbClient,
  actorId: string,
  permission: Permission,
) {
  const actor = await findTicketActorWithClient(client, actorId);

  if (!actor || !actor.isActive || !can(actor.role, permission)) {
    throw new TicketError("FORBIDDEN");
  }

  return actor;
}

function validationFailure(
  issues: ReadonlyArray<{ path: PropertyKey[] }>,
  mapping: Partial<Record<string, TicketErrorCode>> = {},
): never {
  const field = issues[0]?.path[0];
  if (typeof field === "string" && mapping[field]) {
    throw new TicketError(mapping[field]);
  }

  throw new TicketError("INVALID_INPUT");
}

async function loadReadActor(actor: Viewer) {
  if (typeof actor?.id !== "string" || actor.id.trim().length === 0) {
    throw new AuthenticationRequiredError();
  }

  const current = await findTicketActorById(actor.id);

  if (!current || !current.isActive) {
    throw new AuthenticationRequiredError();
  }

  return current;
}

/**
 * Resolves the read scope from the current database row.
 *
 * The role and active flag on the caller-supplied viewer are never trusted for
 * reads, matching the DB-backed actor validation used by mutation services.
 * Unauthorized ticket reads become NOT_FOUND upstream.
 */
async function resolveReadAccess(actor: Viewer): Promise<{
  actor: { id: string; role: Viewer["role"]; isActive: boolean };
  creatorId: string | undefined;
}> {
  const current = await loadReadActor(actor);

  if (can(current.role, PERMISSIONS.TICKETS_READ_ALL)) {
    return { actor: current, creatorId: undefined };
  }

  if (can(current.role, PERMISSIONS.TICKETS_READ_OWN)) {
    return { actor: current, creatorId: current.id };
  }

  throw new PermissionDeniedError();
}

export async function listTicketCategories(
  actor: Viewer,
  options?: { activeOnly?: boolean },
): Promise<TicketCategoryRecord[]> {
  const current = await loadReadActor(actor);

  if (
    !can(current.role, PERMISSIONS.TICKETS_CREATE) &&
    !can(current.role, PERMISSIONS.TICKETS_READ_OWN) &&
    !can(current.role, PERMISSIONS.TICKETS_READ_ALL)
  ) {
    throw new PermissionDeniedError();
  }

  if (
    options !== undefined &&
    (typeof options !== "object" ||
      options === null ||
      (options.activeOnly !== undefined && typeof options.activeOnly !== "boolean"))
  ) {
    throw new TicketError("INVALID_INPUT");
  }

  return listTicketCategoriesFromDb({ activeOnly: options?.activeOnly });
}

export async function createTicket(
  actor: Viewer,
  input: { title: string; description: string; categoryId: string },
): Promise<TicketMutationRecord> {
  assertCan(actor, PERMISSIONS.TICKETS_CREATE);

  const parsed = createTicketSchema.safeParse(input);
  if (!parsed.success) {
    validationFailure(parsed.error.issues, { categoryId: "INVALID_CATEGORY" });
  }

  const { title, description, categoryId } = parsed.data;

  return runTicketTransaction(async (tx) => {
    await assertActorPermission(tx, actor.id, PERMISSIONS.TICKETS_CREATE);

    const category = await findTicketCategoryByIdWithClient(tx, categoryId);
    if (!category || !category.isActive) {
      throw new TicketError("INVALID_CATEGORY");
    }

    const { settings } = await readSettingsWithClient(tx);
    const defaultPriority = settings.ticketDefaultPriority;

    const year = getTehranTicketYear();
    const sequence = await allocateTicketNumber(tx, year);
    if (sequence === null) {
      throw new TicketError("TICKET_NUMBER_EXHAUSTED");
    }

    const ticket = await createTicketWithClient(tx, {
      number: formatTicketNumber(year, sequence),
      title,
      description,
      categoryId: category.id,
      creatorId: actor.id,
      priority: defaultPriority,
    });

    await createTicketHistoryWithClient(tx, {
      ticketId: ticket.id,
      actorId: actor.id,
      action: TICKET_HISTORY_ACTIONS.TICKET_CREATED,
      fromValue: null,
      toValue: "OPEN",
      metadata: {
        status: "OPEN",
        priority: defaultPriority,
        categoryId: category.id,
        assigneeId: null,
      },
    });

    await createAuditLog(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.TICKET_CREATED,
      entityType: AUDIT_ENTITY_TYPES.TICKET,
      entityId: ticket.id,
      metadata: {
        number: ticket.number,
        status: "OPEN",
        priority: defaultPriority,
        categoryId: category.id,
      },
    });

    return ticket;
  });
}

export async function listTickets(
  actor: Viewer,
  input: ListTicketsInput,
): Promise<ListTicketsResult> {
  const access = await resolveReadAccess(actor);

  const parsed = listTicketsInputSchema.safeParse(input);
  if (!parsed.success) {
    validationFailure(parsed.error.issues, {
      status: "INVALID_STATUS",
      priority: "INVALID_PRIORITY",
      categoryId: "INVALID_CATEGORY",
    });
  }

  const result = await listTicketsFromDb({
    ...parsed.data,
    creatorId: access.creatorId,
  });
  const totalPages = Math.max(1, Math.ceil(result.total / parsed.data.pageSize));

  return {
    tickets: result.tickets,
    total: result.total,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
    totalPages,
  };
}

export async function getTicketDetail(
  actor: Viewer,
  ticketId: string,
): Promise<TicketDetailResult | null> {
  const access = await resolveReadAccess(actor);
  const parsedId = ticketIdSchema.safeParse(ticketId);
  if (!parsedId.success) {
    return null;
  }

  const ticket = await findTicketForViewer({
    ticketId: parsedId.data,
    creatorId: access.creatorId,
  });

  // Unauthorized and missing tickets are deliberately indistinguishable.
  if (!ticket) {
    return null;
  }

  const canViewInternalMessages = can(access.actor.role, PERMISSIONS.MESSAGES_READ_INTERNAL);

  const permissions: TicketDetailPermissions = {
    canAssign: can(access.actor.role, PERMISSIONS.TICKETS_ASSIGN),
    canChangeStatus: can(access.actor.role, PERMISSIONS.TICKETS_CHANGE_STATUS),
    canChangePriority: can(access.actor.role, PERMISSIONS.TICKETS_CHANGE_PRIORITY),
    canChangeCategory: can(access.actor.role, PERMISSIONS.TICKETS_CHANGE_CATEGORY),
    canCreatePublicMessage: can(access.actor.role, PERMISSIONS.MESSAGES_CREATE_PUBLIC),
    canCreateInternalNote: can(access.actor.role, PERMISSIONS.MESSAGES_CREATE_INTERNAL),
    canViewInternalMessages,
  };

  const [history, messages, categories, assignableAgents, storedSettings] = await Promise.all([
    listTicketHistory(ticket.id),
    listTicketMessagesForViewer({
      ticketId: ticket.id,
      creatorId: access.creatorId,
      includeInternal: canViewInternalMessages,
    }),
    listTicketCategoriesFromDb(),
    permissions.canAssign ? listAssignableAgents() : Promise.resolve([]),
    readSettings(),
  ]);

  const userIds = new Set<string>([ticket.creator.id]);
  if (ticket.assignee) {
    userIds.add(ticket.assignee.id);
  }

  for (const message of messages) {
    userIds.add(message.author.id);
  }

  for (const entry of history) {
    if (entry.actor) {
      userIds.add(entry.actor.id);
    }

    if (entry.action === TICKET_HISTORY_ACTIONS.TICKET_ASSIGNED) {
      if (entry.fromValue) {
        userIds.add(entry.fromValue);
      }
      if (entry.toValue) {
        userIds.add(entry.toValue);
      }
    }
  }

  const users = await findUserNamesByIds([...userIds]);
  const userNames = Object.fromEntries(users.map((user) => [user.id, user.name]));

  return {
    ticket,
    history,
    messages,
    categories,
    assignableAgents,
    userNames,
    permissions,
    allowedNextStatuses: permissions.canChangeStatus ? getNextTicketStatuses(ticket.status) : [],
    attachmentLimits: attachmentLimitsFromSettings(storedSettings.settings),
  };
}

export async function changeTicketStatus(
  actor: Viewer,
  ticketId: string,
  status: TicketStatus,
): Promise<TicketMutationRecord> {
  assertCan(actor, PERMISSIONS.TICKETS_CHANGE_STATUS);

  const parsed = updateTicketStatusSchema.safeParse({ ticketId, status });
  if (!parsed.success) {
    validationFailure(parsed.error.issues, { status: "INVALID_STATUS" });
  }

  const targetTicketId = parsed.data.ticketId;
  const targetStatus = parsed.data.status;

  return runTicketTransaction(async (tx) => {
    await assertActorPermission(tx, actor.id, PERMISSIONS.TICKETS_CHANGE_STATUS);

    const ticket = await findTicketForMutationWithClient(tx, targetTicketId);
    if (!ticket) {
      throw new TicketError("NOT_FOUND");
    }

    // A no-op is accepted but never writes history.
    if (ticket.status === targetStatus) {
      return ticket;
    }

    if (!canTransitionTicketStatus(ticket.status, targetStatus)) {
      throw new TicketError("INVALID_TRANSITION");
    }

    const updated = await updateTicketStatusWithClient(tx, ticket.id, {
      status: targetStatus,
      ...getTicketStatusTimestampUpdate(ticket.status, targetStatus),
    });

    await createTicketHistoryWithClient(tx, {
      ticketId: ticket.id,
      actorId: actor.id,
      action: TICKET_HISTORY_ACTIONS.TICKET_STATUS_CHANGED,
      fromValue: ticket.status,
      toValue: targetStatus,
    });

    await createAuditLog(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.TICKET_STATUS_CHANGED,
      entityType: AUDIT_ENTITY_TYPES.TICKET,
      entityId: ticket.id,
      metadata: {
        fromStatus: ticket.status,
        toStatus: targetStatus,
      },
    });

    const { settings } = await readSettingsWithClient(tx);
    if (settings.notifications.statusChanged) {
      const recipients = notificationRecipients([ticket.creatorId, ticket.assigneeId], actor.id);
      await createNotificationsWithClient(
        tx,
        recipients.map((userId) => ({
          userId,
          type: "STATUS_CHANGED",
          ticketId: ticket.id,
          payload: { ticketNumber: ticket.number },
        })),
      );
    }

    return updated;
  });
}

export async function changeTicketPriority(
  actor: Viewer,
  ticketId: string,
  priority: TicketPriority,
): Promise<TicketMutationRecord> {
  assertCan(actor, PERMISSIONS.TICKETS_CHANGE_PRIORITY);

  const parsed = updateTicketPrioritySchema.safeParse({ ticketId, priority });
  if (!parsed.success) {
    validationFailure(parsed.error.issues, { priority: "INVALID_PRIORITY" });
  }

  const targetTicketId = parsed.data.ticketId;
  const targetPriority = parsed.data.priority;

  return runTicketTransaction(async (tx) => {
    await assertActorPermission(tx, actor.id, PERMISSIONS.TICKETS_CHANGE_PRIORITY);

    const ticket = await findTicketForMutationWithClient(tx, targetTicketId);
    if (!ticket) {
      throw new TicketError("NOT_FOUND");
    }

    if (ticket.priority === targetPriority) {
      return ticket;
    }

    const updated = await updateTicketPriorityWithClient(tx, ticket.id, targetPriority);

    await createTicketHistoryWithClient(tx, {
      ticketId: ticket.id,
      actorId: actor.id,
      action: TICKET_HISTORY_ACTIONS.TICKET_PRIORITY_CHANGED,
      fromValue: ticket.priority,
      toValue: targetPriority,
    });

    await createAuditLog(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.TICKET_PRIORITY_CHANGED,
      entityType: AUDIT_ENTITY_TYPES.TICKET,
      entityId: ticket.id,
      metadata: {
        fromPriority: ticket.priority,
        toPriority: targetPriority,
      },
    });

    const { settings } = await readSettingsWithClient(tx);
    if (settings.notifications.priorityChanged) {
      const recipients = notificationRecipients([ticket.creatorId, ticket.assigneeId], actor.id);
      await createNotificationsWithClient(
        tx,
        recipients.map((userId) => ({
          userId,
          type: "PRIORITY_CHANGED",
          ticketId: ticket.id,
          payload: { ticketNumber: ticket.number },
        })),
      );
    }

    return updated;
  });
}

export async function changeTicketCategory(
  actor: Viewer,
  ticketId: string,
  categoryId: string,
): Promise<TicketMutationRecord> {
  assertCan(actor, PERMISSIONS.TICKETS_CHANGE_CATEGORY);

  const parsed = updateTicketCategorySchema.safeParse({ ticketId, categoryId });
  if (!parsed.success) {
    validationFailure(parsed.error.issues, { categoryId: "INVALID_CATEGORY" });
  }

  const targetTicketId = parsed.data.ticketId;
  const targetCategoryId = parsed.data.categoryId;

  return runTicketTransaction(async (tx) => {
    await assertActorPermission(tx, actor.id, PERMISSIONS.TICKETS_CHANGE_CATEGORY);

    const ticket = await findTicketForMutationWithClient(tx, targetTicketId);
    if (!ticket) {
      throw new TicketError("NOT_FOUND");
    }

    if (ticket.categoryId === targetCategoryId) {
      return ticket;
    }

    const category = await findTicketCategoryByIdWithClient(tx, targetCategoryId);
    if (!category || !category.isActive) {
      throw new TicketError("INVALID_CATEGORY");
    }

    const updated = await updateTicketCategoryWithClient(tx, ticket.id, category.id);

    await createTicketHistoryWithClient(tx, {
      ticketId: ticket.id,
      actorId: actor.id,
      action: TICKET_HISTORY_ACTIONS.TICKET_CATEGORY_CHANGED,
      fromValue: ticket.categoryId,
      toValue: category.id,
    });

    await createAuditLog(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.TICKET_CATEGORY_CHANGED,
      entityType: AUDIT_ENTITY_TYPES.TICKET,
      entityId: ticket.id,
      metadata: {
        fromCategoryId: ticket.categoryId,
        toCategoryId: category.id,
      },
    });

    return updated;
  });
}

export async function assignTicket(
  actor: Viewer,
  ticketId: string,
  assigneeId: string | null,
): Promise<TicketMutationRecord> {
  assertCan(actor, PERMISSIONS.TICKETS_ASSIGN);

  const parsed = assignTicketSchema.safeParse({
    ticketId,
    assigneeId: assigneeId === null ? "" : assigneeId,
  });
  if (!parsed.success) {
    validationFailure(parsed.error.issues, { assigneeId: "INVALID_ASSIGNEE" });
  }

  const targetTicketId = parsed.data.ticketId;
  const targetAssigneeId = parsed.data.assigneeId;

  return runTicketTransaction(async (tx) => {
    await assertActorPermission(tx, actor.id, PERMISSIONS.TICKETS_ASSIGN);

    const ticket = await findTicketForMutationWithClient(tx, targetTicketId);
    if (!ticket) {
      throw new TicketError("NOT_FOUND");
    }

    // Deactivation never silently removes an existing assignment. Re-submitting
    // the current value is a no-op even when that user is no longer active.
    if (ticket.assigneeId === targetAssigneeId) {
      return ticket;
    }

    if (targetAssigneeId !== null) {
      const agent = await findActiveSupportAgentWithClient(tx, targetAssigneeId);
      if (!agent) {
        throw new TicketError("INVALID_ASSIGNEE");
      }
    }

    const updated = await updateTicketAssigneeWithClient(tx, ticket.id, targetAssigneeId);

    await createTicketHistoryWithClient(tx, {
      ticketId: ticket.id,
      actorId: actor.id,
      action: TICKET_HISTORY_ACTIONS.TICKET_ASSIGNED,
      fromValue: ticket.assigneeId,
      toValue: targetAssigneeId,
    });

    await createAuditLog(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.TICKET_ASSIGNED,
      entityType: AUDIT_ENTITY_TYPES.TICKET,
      entityId: ticket.id,
      metadata: {
        fromAssigneeId: ticket.assigneeId,
        toAssigneeId: targetAssigneeId,
      },
    });

    const { settings } = await readSettingsWithClient(tx);
    if (settings.notifications.ticketAssigned) {
      const recipients = notificationRecipients(
        targetAssigneeId ? [targetAssigneeId] : [],
        actor.id,
      );
      await createNotificationsWithClient(
        tx,
        recipients.map((userId) => ({
          userId,
          type: "TICKET_ASSIGNED",
          ticketId: ticket.id,
          payload: { ticketNumber: ticket.number },
        })),
      );
    }

    return updated;
  });
}
