import type { Prisma } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";

export const AUDIT_ACTIONS = {
  USER_ROLE_CHANGED: "USER_ROLE_CHANGED",
  USER_STATUS_CHANGED: "USER_STATUS_CHANGED",
  USER_IDENTITY_UPDATED: "USER_IDENTITY_UPDATED",
  TICKET_CREATED: "TICKET_CREATED",
  TICKET_ASSIGNED: "TICKET_ASSIGNED",
  TICKET_STATUS_CHANGED: "TICKET_STATUS_CHANGED",
  TICKET_PRIORITY_CHANGED: "TICKET_PRIORITY_CHANGED",
  TICKET_CATEGORY_CHANGED: "TICKET_CATEGORY_CHANGED",
  PUBLIC_REPLY_CREATED: "PUBLIC_REPLY_CREATED",
  INTERNAL_NOTE_CREATED: "INTERNAL_NOTE_CREATED",
  SETTINGS_UPDATED: "SETTINGS_UPDATED",
} as const;

export const AUDIT_ENTITY_TYPES = {
  USER: "User",
  TICKET: "Ticket",
  TICKET_MESSAGE: "TicketMessage",
  SETTINGS: "Settings",
} as const;

export type AuditEventAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[keyof typeof AUDIT_ENTITY_TYPES];

export type AuditLogInput = {
  actorId: string | null;
  action: AuditEventAction;
  entityType: AuditEntityType;
  entityId: string;
  metadata: Prisma.InputJsonValue;
};

export type AuditActor = {
  id: string;
  role: Role;
  isActive: boolean;
};

type AuditLogClient = Pick<Prisma.TransactionClient, "auditLog">;

/**
 * Writes an audit record through the caller's transaction client.
 *
 * Callers must invoke this inside the same transaction as the mutation so a
 * successful mutation always has a matching audit record. IP addresses are
 * intentionally never recorded in this phase.
 */
export async function createAuditLog(client: AuditLogClient, input: AuditLogInput) {
  return client.auditLog.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata,
      ipAddress: null,
    },
  });
}

export const auditLogListSelect = {
  id: true,
  actorId: true,
  action: true,
  entityType: true,
  entityId: true,
  metadata: true,
  createdAt: true,
  actor: {
    select: {
      id: true,
      name: true,
    },
  },
} as const;

export type AuditLogRecord = Prisma.AuditLogGetPayload<{
  select: typeof auditLogListSelect;
}>;

export async function findAuditActorById(userId: string): Promise<AuditActor | null> {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });
}

export async function listAuditLogsFromDb(input: { page: number; pageSize: number }) {
  const skip = (input.page - 1) * input.pageSize;

  const [logs, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      select: auditLogListSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: input.pageSize,
    }),
    prisma.auditLog.count(),
  ]);

  return { logs, total };
}
