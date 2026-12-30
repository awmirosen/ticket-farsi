import { AuthenticationRequiredError, PermissionDeniedError } from "@/lib/auth/authorization";
import { can, PERMISSIONS } from "@/lib/auth/permissions";
import type { Viewer } from "@/lib/auth/viewer";
import {
  findAuditActorById,
  listAuditLogsFromDb,
  type AuditLogRecord,
} from "@/lib/repositories/audit-log";
import { listAuditLogsInputSchema } from "@/lib/validation/audit";

export type ListAuditLogsInput = {
  page: number;
  pageSize: number;
};

export type ListAuditLogsResult = {
  logs: AuditLogRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export async function listAuditLogs(
  actor: Viewer,
  input: ListAuditLogsInput,
): Promise<ListAuditLogsResult> {
  if (typeof actor?.id !== "string" || actor.id.trim().length === 0) {
    throw new AuthenticationRequiredError();
  }

  const parsed = listAuditLogsInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new TypeError("Invalid audit log list input");
  }

  const current = await findAuditActorById(actor.id);
  if (!current || !current.isActive) {
    throw new AuthenticationRequiredError();
  }

  if (!can(current.role, PERMISSIONS.AUDIT_READ)) {
    throw new PermissionDeniedError();
  }

  const result = await listAuditLogsFromDb(parsed.data);

  return {
    logs: result.logs,
    total: result.total,
    page: parsed.data.page,
    pageSize: parsed.data.pageSize,
    totalPages: Math.max(1, Math.ceil(result.total / parsed.data.pageSize)),
  };
}
