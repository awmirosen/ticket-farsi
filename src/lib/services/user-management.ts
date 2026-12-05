import { Prisma } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import {
  AuthenticationRequiredError,
  PermissionDeniedError,
  assertCan,
} from "@/lib/auth/authorization";
import { can, PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import type { Viewer } from "@/lib/auth/viewer";
import { prisma } from "@/lib/db";
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES, createAuditLog } from "@/lib/repositories/audit-log";
import {
  countActiveAdmins,
  countActiveAdminsWithClient,
  findAdminUserById,
  findAdminUserByIdWithClient,
  listAdminUsers,
  updateAdminUserIdentityWithClient,
  updateAdminUserRoleWithClient,
  updateAdminUserStatusWithClient,
  type AdminUser,
  type UserDbClient,
} from "@/lib/repositories/admin-users";
import type { AdminErrorCode } from "@/lib/validation/admin-users";

const MAX_SERIALIZABLE_ATTEMPTS = 3;

export class UserManagementError extends Error {
  readonly code: AdminErrorCode;

  constructor(code: AdminErrorCode) {
    super(code);
    this.name = "UserManagementError";
    this.code = code;
  }
}

export type ListUsersInput = {
  search: string;
  role?: Role;
  isActive?: boolean;
  page: number;
  pageSize: number;
};

export type ListUsersResult = {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type UserDetail = {
  user: AdminUser;
  activeAdminCount: number;
};

function isKnownPrismaError(
  error: unknown,
  code: string,
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

/**
 * Prisma 7's PostgreSQL driver adapter reports serialization failures as
 * DriverAdapterError with kind TransactionWriteConflict (SQLSTATE 40001),
 * not as the classic P2034 error. Both shapes must be retried.
 */
function isTransactionWriteConflict(error: unknown): boolean {
  if (isKnownPrismaError(error, "P2034")) {
    return true;
  }

  if (typeof error !== "object" || error === null) {
    return false;
  }

  const cause = (error as { cause?: unknown }).cause;
  if (typeof cause !== "object" || cause === null) {
    return false;
  }

  const { kind, originalCode } = cause as { kind?: unknown; originalCode?: unknown };
  return kind === "TransactionWriteConflict" || originalCode === "40001";
}

async function runSerializableTransaction<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < MAX_SERIALIZABLE_ATTEMPTS; attempt += 1) {
    try {
      // Admin mutations are short, but they may queue behind another serializable
      // transaction. A wider window than Prisma's 2s/5s defaults avoids turning
      // ordinary contention into a spurious P2028 failure.
      return await prisma.$transaction(operation, {
        isolationLevel: "Serializable",
        maxWait: 5_000,
        timeout: 10_000,
      });
    } catch (error) {
      if (isTransactionWriteConflict(error)) {
        if (attempt < MAX_SERIALIZABLE_ATTEMPTS - 1) {
          continue;
        }

        throw new UserManagementError("CONFLICT");
      }

      throw error;
    }
  }

  throw new UserManagementError("CONFLICT");
}

/**
 * Re-checks the actor inside the mutation transaction.
 *
 * This closes the gap between the page/viewer lookup and the mutation: if the
 * actor was demoted or deactivated in the meantime, the mutation is rejected
 * using the current database role.
 */
async function assertActorPermission(
  client: UserDbClient,
  actorId: string,
  permission: Permission,
) {
  const actor = await client.user.findUnique({
    where: { id: actorId },
    select: { id: true, role: true, isActive: true },
  });

  if (!actor || !actor.isActive || !can(actor.role, permission)) {
    throw new UserManagementError("FORBIDDEN");
  }

  return actor;
}

/**
 * Extracts the conflicting field from a P2002 error.
 *
 * Prisma 7's PostgreSQL driver adapter reports the constraint in
 * `meta.driverAdapterError.cause.constraint.index` instead of `meta.target`.
 * Both shapes are supported so the UI can show a field-specific message.
 */
function uniqueConstraintText(error: unknown): string {
  if (!isKnownPrismaError(error, "P2002")) {
    return "";
  }

  const meta = error.meta as
    | {
        target?: unknown;
        driverAdapterError?: {
          cause?: {
            constraint?: { index?: unknown };
            originalMessage?: unknown;
          };
        };
      }
    | undefined;

  if (Array.isArray(meta?.target)) {
    return meta.target.join(",");
  }

  if (typeof meta?.target === "string") {
    return meta.target;
  }

  const constraint = meta?.driverAdapterError?.cause?.constraint?.index;
  if (typeof constraint === "string") {
    return constraint;
  }

  const originalMessage = meta?.driverAdapterError?.cause?.originalMessage;
  return typeof originalMessage === "string" ? originalMessage : "";
}

function uniqueConstraintError(error: unknown): UserManagementError {
  const normalized = uniqueConstraintText(error).toLowerCase();

  if (normalized.includes("phone")) {
    return new UserManagementError("PHONE_IN_USE");
  }

  if (normalized.includes("email")) {
    return new UserManagementError("EMAIL_IN_USE");
  }

  return new UserManagementError("CONFLICT");
}

export function toAdminErrorCode(error: unknown): AdminErrorCode {
  if (error instanceof UserManagementError) {
    return error.code;
  }

  if (error instanceof AuthenticationRequiredError) {
    return "UNAUTHENTICATED";
  }

  if (error instanceof PermissionDeniedError) {
    return "FORBIDDEN";
  }

  if (isTransactionWriteConflict(error)) {
    return "CONFLICT";
  }

  return "UNKNOWN";
}

export async function listUsers(actor: Viewer, input: ListUsersInput): Promise<ListUsersResult> {
  assertCan(actor, PERMISSIONS.USERS_READ);

  const result = await listAdminUsers(input);
  const totalPages = Math.max(1, Math.ceil(result.total / input.pageSize));

  return {
    users: result.users,
    total: result.total,
    page: input.page,
    pageSize: input.pageSize,
    totalPages,
  };
}

export async function getUser(actor: Viewer, userId: string): Promise<AdminUser | null> {
  assertCan(actor, PERMISSIONS.USERS_READ);
  return findAdminUserById(userId);
}

export async function getUserDetail(actor: Viewer, userId: string): Promise<UserDetail | null> {
  assertCan(actor, PERMISSIONS.USERS_READ);

  const [user, activeAdminCount] = await Promise.all([
    findAdminUserById(userId),
    countActiveAdmins(),
  ]);

  if (!user) {
    return null;
  }

  return { user, activeAdminCount };
}

export async function updateUserIdentity(
  actor: Viewer,
  userId: string,
  input: { name: string; email: string; phone: string | null },
): Promise<AdminUser> {
  assertCan(actor, PERMISSIONS.USERS_UPDATE_IDENTITY);

  try {
    return await prisma.$transaction(async (tx) => {
      await assertActorPermission(tx, actor.id, PERMISSIONS.USERS_UPDATE_IDENTITY);

      const target = await findAdminUserByIdWithClient(tx, userId);
      if (!target) {
        throw new UserManagementError("NOT_FOUND");
      }

      return updateAdminUserIdentityWithClient(tx, userId, input);
    });
  } catch (error) {
    if (isKnownPrismaError(error, "P2002")) {
      throw uniqueConstraintError(error);
    }

    throw error;
  }
}

export async function changeUserRole(
  actor: Viewer,
  userId: string,
  role: Role,
): Promise<AdminUser> {
  assertCan(actor, PERMISSIONS.USERS_CHANGE_ROLE);

  if (userId === actor.id) {
    throw new UserManagementError("SELF_ROLE_CHANGE");
  }

  return runSerializableTransaction(async (tx) => {
    await assertActorPermission(tx, actor.id, PERMISSIONS.USERS_CHANGE_ROLE);

    const target = await findAdminUserByIdWithClient(tx, userId);
    if (!target) {
      throw new UserManagementError("NOT_FOUND");
    }

    if (target.role === role) {
      return target;
    }

    if (target.role === "ADMIN" && target.isActive) {
      const activeAdminCount = await countActiveAdminsWithClient(tx);
      if (activeAdminCount <= 1) {
        throw new UserManagementError("LAST_ACTIVE_ADMIN");
      }
    }

    const updated = await updateAdminUserRoleWithClient(tx, userId, role);

    await createAuditLog(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.USER_ROLE_CHANGED,
      entityType: AUDIT_ENTITY_TYPES.USER,
      entityId: userId,
      metadata: {
        fromRole: target.role,
        toRole: role,
      },
    });

    return updated;
  });
}

export async function setUserActive(
  actor: Viewer,
  userId: string,
  isActive: boolean,
): Promise<AdminUser> {
  const permission = isActive ? PERMISSIONS.USERS_ACTIVATE : PERMISSIONS.USERS_DEACTIVATE;
  assertCan(actor, permission);

  if (!isActive && userId === actor.id) {
    throw new UserManagementError("SELF_DEACTIVATION");
  }

  return runSerializableTransaction(async (tx) => {
    await assertActorPermission(tx, actor.id, permission);

    const target = await findAdminUserByIdWithClient(tx, userId);
    if (!target) {
      throw new UserManagementError("NOT_FOUND");
    }

    if (target.isActive === isActive) {
      return target;
    }

    if (!isActive && target.role === "ADMIN") {
      const activeAdminCount = await countActiveAdminsWithClient(tx);
      if (activeAdminCount <= 1) {
        throw new UserManagementError("LAST_ACTIVE_ADMIN");
      }
    }

    const updated = await updateAdminUserStatusWithClient(tx, userId, isActive);

    await createAuditLog(tx, {
      actorId: actor.id,
      action: AUDIT_ACTIONS.USER_STATUS_CHANGED,
      entityType: AUDIT_ENTITY_TYPES.USER,
      entityId: userId,
      metadata: {
        fromIsActive: target.isActive,
        toIsActive: isActive,
      },
    });

    return updated;
  });
}
