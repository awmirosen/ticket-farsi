import assert from "node:assert/strict";
import { after, test } from "node:test";

import type { Role } from "@/generated/prisma/enums";
import {
  AuthenticationRequiredError,
  PermissionDeniedError,
  assertCan,
} from "@/lib/auth/authorization";
import {
  ALL_PERMISSIONS,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  can,
  type Permission,
} from "@/lib/auth/permissions";
import { loadViewerById, type Viewer } from "@/lib/auth/viewer";
import { prisma } from "@/lib/db";
import {
  UserManagementError,
  changeUserRole,
  getUserDetail,
  listUsers,
  setUserActive,
  toAdminErrorCode,
  updateUserIdentity,
} from "@/lib/services/user-management";
import {
  changeUserRoleSchema,
  identityUpdateSchema,
  parseListUsersQuery,
  setUserActiveSchema,
} from "@/lib/validation/admin-users";
import { assertIsolatedTestDatabase } from "../support/test-database";

assertIsolatedTestDatabase();

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const createdUserIds: string[] = [];

async function createUser(role: Role, label: string, isActive = true) {
  const user = await prisma.user.create({
    data: {
      name: `RBAC ${label} ${suffix}`,
      email: `phase5-${label}-${suffix}@example.invalid`,
      role,
      isActive,
    },
    select: { id: true, email: true },
  });

  createdUserIds.push(user.id);
  return user;
}

async function viewerFor(userId: string): Promise<Viewer> {
  const viewer = await loadViewerById(userId);
  assert.ok(viewer, "expected the database-backed viewer to exist");
  return viewer;
}

function isUserManagementError(code: string) {
  return (error: unknown) => error instanceof UserManagementError && error.code === code;
}

const CONCURRENT_ADMIN_ERROR_CODES = new Set<string>([
  "LAST_ACTIVE_ADMIN",
  "CONFLICT",
  "FORBIDDEN",
]);

async function assertConcurrentAdminMutationInvariant(
  results: PromiseSettledResult<unknown>[],
): Promise<number> {
  const activeAdmins = await prisma.user.count({
    where: { role: "ADMIN", isActive: true },
  });
  assert.ok(activeAdmins >= 1, "at least one active administrator must remain");

  const fulfilled = results.filter(
    (result): result is PromiseFulfilledResult<unknown> => result.status === "fulfilled",
  );
  const rejected = results.filter(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );

  assert.equal(fulfilled.length, 1, "exactly one concurrent mutation must succeed");
  assert.equal(rejected.length, 1, "exactly one concurrent mutation must be rejected");
  assert.equal(
    activeAdmins,
    2 - fulfilled.length,
    "active administrator count must match successful mutations",
  );

  for (const result of rejected) {
    assert.ok(
      result.reason instanceof UserManagementError,
      `unexpected concurrency failure: ${String(result.reason)}`,
    );
    assert.ok(
      CONCURRENT_ADMIN_ERROR_CODES.has(result.reason.code),
      `unexpected concurrency error code: ${result.reason.code}`,
    );
  }

  return fulfilled.length;
}

async function withExclusiveActiveAdmins(adminIds: string[], run: () => Promise<void>) {
  const others = await prisma.user.findMany({
    where: {
      role: "ADMIN",
      isActive: true,
      id: { notIn: adminIds },
    },
    select: { id: true },
  });

  if (others.length > 0) {
    await prisma.user.updateMany({
      where: { id: { in: others.map((user) => user.id) } },
      data: { isActive: false },
    });
  }

  try {
    await run();
  } finally {
    if (others.length > 0) {
      await prisma.user.updateMany({
        where: { id: { in: others.map((user) => user.id) } },
        data: { isActive: true },
      });
    }
  }
}

after(async () => {
  if (createdUserIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: {
        OR: [{ actorId: { in: createdUserIds } }, { entityId: { in: createdUserIds } }],
      },
    });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }

  await prisma.$disconnect();
});

test("permission catalog is explicit and roles only receive granted permissions", () => {
  assert.deepEqual([...ALL_PERMISSIONS].sort(), Object.values(PERMISSIONS).sort());
  assert.deepEqual([...ROLE_PERMISSIONS.USER].sort(), [
    PERMISSIONS.MESSAGES_CREATE_PUBLIC,
    PERMISSIONS.MESSAGES_READ_PUBLIC,
    PERMISSIONS.TICKETS_CREATE,
    PERMISSIONS.TICKETS_READ_OWN,
  ]);
  assert.deepEqual([...ROLE_PERMISSIONS.SUPPORT_AGENT].sort(), [
    PERMISSIONS.MESSAGES_CREATE_INTERNAL,
    PERMISSIONS.MESSAGES_CREATE_PUBLIC,
    PERMISSIONS.MESSAGES_READ_INTERNAL,
    PERMISSIONS.MESSAGES_READ_PUBLIC,
    PERMISSIONS.TICKETS_ASSIGN,
    PERMISSIONS.TICKETS_CHANGE_CATEGORY,
    PERMISSIONS.TICKETS_CHANGE_PRIORITY,
    PERMISSIONS.TICKETS_CHANGE_STATUS,
    PERMISSIONS.TICKETS_CREATE,
    PERMISSIONS.TICKETS_READ_ALL,
    PERMISSIONS.TICKETS_READ_OWN,
  ]);
  assert.deepEqual([...ROLE_PERMISSIONS.ADMIN].sort(), [...ALL_PERMISSIONS].sort());

  for (const permission of ALL_PERMISSIONS) {
    assert.equal(can("ADMIN", permission), true);
  }

  assert.equal(can("USER", PERMISSIONS.TICKETS_CREATE), true);
  assert.equal(can("USER", PERMISSIONS.TICKETS_READ_OWN), true);
  assert.equal(can("USER", PERMISSIONS.TICKETS_READ_ALL), false);
  assert.equal(can("USER", PERMISSIONS.TICKETS_ASSIGN), false);
  assert.equal(can("USER", PERMISSIONS.MESSAGES_READ_PUBLIC), true);
  assert.equal(can("USER", PERMISSIONS.MESSAGES_CREATE_PUBLIC), true);
  assert.equal(can("USER", PERMISSIONS.MESSAGES_READ_INTERNAL), false);
  assert.equal(can("USER", PERMISSIONS.MESSAGES_CREATE_INTERNAL), false);
  assert.equal(can("USER", PERMISSIONS.USERS_READ), false);
  assert.equal(can("USER", PERMISSIONS.AUDIT_READ), false);

  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.TICKETS_CREATE), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.TICKETS_READ_ALL), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.TICKETS_READ_OWN), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.TICKETS_ASSIGN), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.TICKETS_CHANGE_STATUS), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.TICKETS_CHANGE_PRIORITY), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.TICKETS_CHANGE_CATEGORY), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.MESSAGES_READ_PUBLIC), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.MESSAGES_CREATE_PUBLIC), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.MESSAGES_READ_INTERNAL), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.MESSAGES_CREATE_INTERNAL), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.USERS_READ), false);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.AUDIT_READ), false);

  assert.equal(can("ADMIN", PERMISSIONS.AUDIT_READ), true);
  assert.equal(can("ADMIN", "*" as Permission), false);
  assert.equal(can("ADMIN", "users.delete" as Permission), false);
  assert.equal(can("ADMIN", "tickets.delete" as Permission), false);
});

test("assertCan rejects missing, inactive and unauthorized viewers", async () => {
  const admin = await createUser("ADMIN", "guard-admin");
  const adminViewer = await viewerFor(admin.id);
  assert.equal(assertCan(adminViewer, PERMISSIONS.USERS_READ).id, admin.id);

  assert.throws(() => assertCan(null, PERMISSIONS.USERS_READ), AuthenticationRequiredError);
  assert.throws(
    () => assertCan({ ...adminViewer, isActive: false }, PERMISSIONS.USERS_READ),
    AuthenticationRequiredError,
  );

  const user = await createUser("USER", "guard-user");
  const userViewer = await viewerFor(user.id);
  assert.throws(() => assertCan(userViewer, PERMISSIONS.USERS_READ), PermissionDeniedError);

  const support = await createUser("SUPPORT_AGENT", "guard-support");
  const supportViewer = await viewerFor(support.id);
  assert.throws(
    () => assertCan(supportViewer, PERMISSIONS.USERS_CHANGE_ROLE),
    PermissionDeniedError,
  );
});

test("loadViewerById revalidates role changes and inactive accounts from PostgreSQL", async () => {
  const user = await createUser("ADMIN", "revalidate");
  const adminViewer = await viewerFor(user.id);
  assert.equal(adminViewer.role, "ADMIN");

  await prisma.user.update({ where: { id: user.id }, data: { role: "USER" } });
  const demoted = await viewerFor(user.id);
  assert.equal(demoted.role, "USER");
  assert.throws(() => assertCan(demoted, PERMISSIONS.USERS_READ), PermissionDeniedError);

  await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
  assert.equal(await loadViewerById(user.id), null);
});

test("inactive actors lose mutation access even with a stale viewer object", async () => {
  const admin = await createUser("ADMIN", "inactive-actor");
  const target = await createUser("USER", "inactive-target");
  const staleViewer = await viewerFor(admin.id);

  await prisma.user.update({ where: { id: admin.id }, data: { isActive: false } });

  await assert.rejects(
    () => changeUserRole(staleViewer, target.id, "ADMIN"),
    isUserManagementError("FORBIDDEN"),
  );
});

test("privilege escalation attempts are rejected by the service transaction", async () => {
  const actor = await createUser("USER", "escalation-actor");
  const target = await createUser("USER", "escalation-target");
  const realViewer = await viewerFor(actor.id);

  await assert.rejects(() => changeUserRole(realViewer, target.id, "ADMIN"), PermissionDeniedError);

  const forgedViewer = { ...realViewer, role: "ADMIN" as const };
  await assert.rejects(
    () => changeUserRole(forgedViewer, target.id, "ADMIN"),
    isUserManagementError("FORBIDDEN"),
  );
  await assert.rejects(
    () => setUserActive(forgedViewer, target.id, false),
    isUserManagementError("FORBIDDEN"),
  );
});

test("self role changes and self deactivation are rejected", async () => {
  const admin = await createUser("ADMIN", "self-protection");
  const adminViewer = await viewerFor(admin.id);

  await assert.rejects(
    () => changeUserRole(adminViewer, admin.id, "USER"),
    isUserManagementError("SELF_ROLE_CHANGE"),
  );
  await assert.rejects(
    () => setUserActive(adminViewer, admin.id, false),
    isUserManagementError("SELF_DEACTIVATION"),
  );
});

test("admin queries and audit logs never expose password hashes or secrets", async () => {
  const admin = await createUser("ADMIN", "audit-admin");
  const target = await createUser("USER", "audit-target");
  const adminViewer = await viewerFor(admin.id);

  const roleUpdated = await changeUserRole(adminViewer, target.id, "ADMIN");
  assert.equal(roleUpdated.role, "ADMIN");
  assert.equal("passwordHash" in roleUpdated, false);

  const statusUpdated = await setUserActive(adminViewer, target.id, false);
  assert.equal(statusUpdated.isActive, false);
  assert.equal("passwordHash" in statusUpdated, false);

  const detail = await getUserDetail(adminViewer, target.id);
  assert.ok(detail);
  assert.equal("passwordHash" in detail.user, false);

  const listed = await listUsers(adminViewer, {
    search: target.email,
    page: 1,
    pageSize: 20,
  });
  assert.equal(listed.total, 1);
  assert.equal("passwordHash" in listed.users[0], false);

  const logs = await prisma.auditLog.findMany({
    where: { entityId: target.id, actorId: admin.id },
    orderBy: { createdAt: "asc" },
  });

  assert.equal(logs.length, 2);

  const roleLog = logs.find((log) => log.action === "USER_ROLE_CHANGED");
  const statusLog = logs.find((log) => log.action === "USER_STATUS_CHANGED");
  assert.ok(roleLog);
  assert.ok(statusLog);
  assert.deepEqual(roleLog.metadata, { fromRole: "USER", toRole: "ADMIN" });
  assert.deepEqual(statusLog.metadata, { fromIsActive: true, toIsActive: false });

  const serialized = JSON.stringify(logs);
  assert.equal(serialized.includes("passwordHash"), false);
  assert.equal(/scrypt\$/.test(serialized), false);
});

test("concurrent administrator deactivations preserve at least one active administrator", async () => {
  const first = await createUser("ADMIN", "deactivate-a");
  const second = await createUser("ADMIN", "deactivate-b");

  await withExclusiveActiveAdmins([first.id, second.id], async () => {
    const firstViewer = await viewerFor(first.id);
    const secondViewer = await viewerFor(second.id);

    const results = await Promise.allSettled([
      setUserActive(firstViewer, second.id, false),
      setUserActive(secondViewer, first.id, false),
    ]);

    const successfulMutations = await assertConcurrentAdminMutationInvariant(results);

    // The rejected transaction must roll back its audit record as well.
    const logs = await prisma.auditLog.count({
      where: {
        action: "USER_STATUS_CHANGED",
        entityId: { in: [first.id, second.id] },
      },
    });
    assert.equal(logs, successfulMutations);
  });
});

test("concurrent administrator demotions preserve at least one active administrator", async () => {
  const first = await createUser("ADMIN", "concurrency-a");
  const second = await createUser("ADMIN", "concurrency-b");

  await withExclusiveActiveAdmins([first.id, second.id], async () => {
    const firstViewer = await viewerFor(first.id);
    const secondViewer = await viewerFor(second.id);

    const results = await Promise.allSettled([
      changeUserRole(firstViewer, second.id, "USER"),
      changeUserRole(secondViewer, first.id, "USER"),
    ]);

    const successfulMutations = await assertConcurrentAdminMutationInvariant(results);

    // The rejected transaction must not leave an audit record behind.
    const logs = await prisma.auditLog.count({
      where: {
        action: "USER_ROLE_CHANGED",
        entityId: { in: [first.id, second.id] },
      },
    });
    assert.equal(logs, successfulMutations);
  });
});

test("identity and role schemas reject mass-assignment fields", () => {
  const identity = {
    userId: "user-1",
    name: "  علی  ",
    email: "ALI@EXAMPLE.COM",
    phone: "",
  };

  assert.deepEqual(identityUpdateSchema.parse(identity), {
    userId: "user-1",
    name: "علی",
    email: "ali@example.com",
    phone: null,
  });

  for (const extra of ["role", "isActive", "passwordHash", "actorId"]) {
    assert.equal(
      identityUpdateSchema.safeParse({ ...identity, [extra]: "x" }).success,
      false,
      `identity schema must reject ${extra}`,
    );
  }

  assert.equal(identityUpdateSchema.safeParse({ ...identity, name: "" }).success, false);
  assert.equal(
    identityUpdateSchema.safeParse({ ...identity, email: "not-an-email" }).success,
    false,
  );
  assert.equal(identityUpdateSchema.safeParse({ ...identity, phone: "123" }).success, false);

  assert.equal(changeUserRoleSchema.safeParse({ userId: "user-1", role: "ADMIN" }).success, true);
  assert.equal(
    changeUserRoleSchema.safeParse({ userId: "user-1", role: "ADMIN", isActive: false }).success,
    false,
  );
  assert.equal(changeUserRoleSchema.safeParse({ userId: "user-1", role: "OWNER" }).success, false);

  assert.equal(
    setUserActiveSchema.safeParse({ userId: "user-1", mode: "deactivate" }).success,
    true,
  );
  assert.equal(
    setUserActiveSchema.safeParse({
      userId: "user-1",
      mode: "deactivate",
      role: "ADMIN",
    }).success,
    false,
  );
  assert.equal(setUserActiveSchema.safeParse({ userId: "user-1", mode: "delete" }).success, false);
});

test("list query parsing ignores invalid values", () => {
  assert.deepEqual(parseListUsersQuery({}), {
    search: "",
    role: undefined,
    isActive: undefined,
    page: 1,
  });

  assert.deepEqual(
    parseListUsersQuery({ q: "  ali  ", role: "ADMIN", status: "active", page: "2" }),
    { search: "ali", role: "ADMIN", isActive: true, page: 2 },
  );

  assert.deepEqual(
    parseListUsersQuery({
      q: ["first", "second"],
      role: "OWNER",
      status: "unknown",
      page: "0",
    }),
    { search: "first", role: undefined, isActive: undefined, page: 1 },
  );
});

test("admin error mapping is stable", () => {
  assert.equal(toAdminErrorCode(new UserManagementError("LAST_ACTIVE_ADMIN")), "LAST_ACTIVE_ADMIN");
  assert.equal(toAdminErrorCode(new AuthenticationRequiredError()), "UNAUTHENTICATED");
  assert.equal(toAdminErrorCode(new PermissionDeniedError()), "FORBIDDEN");
  assert.equal(toAdminErrorCode(new Error("boom")), "UNKNOWN");
});

test("identity updates are atomic when a unique field conflicts", async () => {
  const admin = await createUser("ADMIN", "identity-admin");
  const first = await createUser("USER", "identity-first");
  const second = await createUser("USER", "identity-second");
  const adminViewer = await viewerFor(admin.id);

  await assert.rejects(
    () =>
      updateUserIdentity(adminViewer, first.id, {
        name: "Changed name",
        email: second.email,
        phone: null,
      }),
    isUserManagementError("EMAIL_IN_USE"),
  );

  const unchanged = await prisma.user.findUniqueOrThrow({
    where: { id: first.id },
    select: { name: true, email: true },
  });
  assert.equal(unchanged.email, first.email);
  assert.notEqual(unchanged.name, "Changed name");
});

test("identity updates audit changed field names only and no-ops write nothing", async () => {
  const admin = await createUser("ADMIN", "identity-audit-admin");
  const target = await createUser("USER", "identity-audit-target");
  const adminViewer = await viewerFor(admin.id);
  const targetBefore = await prisma.user.findUniqueOrThrow({
    where: { id: target.id },
    select: { name: true, email: true, phone: true },
  });

  const updated = await updateUserIdentity(adminViewer, target.id, {
    name: `${targetBefore.name} Changed`,
    email: `phase5-identity-changed-${suffix}@example.invalid`,
    phone: `+1555${Date.now().toString().slice(-7)}`,
  });
  assert.notEqual(updated.name, targetBefore.name);

  const logs = await prisma.auditLog.findMany({
    where: { entityId: target.id, action: "USER_IDENTITY_UPDATED" },
  });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].actorId, admin.id);
  assert.equal(logs[0].entityType, "User");
  assert.deepEqual(logs[0].metadata, { changedFields: ["name", "email", "phone"] });

  const serialized = JSON.stringify(logs);
  for (const value of [
    targetBefore.name,
    targetBefore.email,
    updated.name,
    updated.email,
    updated.phone,
    "passwordHash",
  ]) {
    if (value) {
      assert.equal(serialized.includes(value), false);
    }
  }

  const countAfterUpdate = logs.length;
  await updateUserIdentity(adminViewer, target.id, {
    name: updated.name,
    email: updated.email,
    phone: updated.phone,
  });
  assert.equal(
    await prisma.auditLog.count({
      where: { entityId: target.id, action: "USER_IDENTITY_UPDATED" },
    }),
    countAfterUpdate,
  );
});

test("no-op role and status changes do not write audit logs", async () => {
  const admin = await createUser("ADMIN", "noop-admin");
  const target = await createUser("USER", "noop-target");
  const adminViewer = await viewerFor(admin.id);

  await changeUserRole(adminViewer, target.id, "USER");
  await setUserActive(adminViewer, target.id, true);

  const logs = await prisma.auditLog.count({ where: { entityId: target.id } });
  assert.equal(logs, 0);
});
