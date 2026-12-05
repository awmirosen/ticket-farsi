import type { Prisma } from "@/generated/prisma/client";

export const AUDIT_ACTIONS = {
  USER_ROLE_CHANGED: "USER_ROLE_CHANGED",
  USER_STATUS_CHANGED: "USER_STATUS_CHANGED",
} as const;

export const AUDIT_ENTITY_TYPES = {
  USER: "User",
} as const;

export type AuditEventAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export type AuditLogInput = {
  actorId: string | null;
  action: AuditEventAction;
  entityType: (typeof AUDIT_ENTITY_TYPES)[keyof typeof AUDIT_ENTITY_TYPES];
  entityId: string;
  metadata: Prisma.InputJsonValue;
  ipAddress?: string | null;
};

type AuditLogClient = Pick<Prisma.TransactionClient, "auditLog">;

/**
 * Writes an audit record through the caller's transaction client.
 *
 * Callers must invoke this inside the same transaction as the mutation so a
 * successful role/status change always has a matching audit record.
 */
export async function createAuditLog(client: AuditLogClient, input: AuditLogInput) {
  return client.auditLog.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata,
      ipAddress: input.ipAddress ?? null,
    },
  });
}
