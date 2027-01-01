import assert from "node:assert/strict";
import { after, test } from "node:test";

import type { Role } from "@/generated/prisma/enums";
import { AuthenticationRequiredError, PermissionDeniedError } from "@/lib/auth/authorization";
import { PERMISSIONS, can } from "@/lib/auth/permissions";
import { loadViewerById, type Viewer } from "@/lib/auth/viewer";
import { prisma } from "@/lib/db";
import { runSerializableTransaction } from "@/lib/db/transactions";
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES, createAuditLog } from "@/lib/repositories/audit-log";
import { createNotificationWithClient } from "@/lib/repositories/notifications";
import { createTicketHistoryWithClient, createTicketWithClient } from "@/lib/repositories/tickets";
import { listAuditLogs } from "@/lib/services/audit";
import { createInternalNote, createPublicMessage } from "@/lib/services/messages";
import {
  TicketError,
  assignTicket,
  changeTicketCategory,
  changeTicketPriority,
  changeTicketStatus,
  createTicket,
} from "@/lib/services/tickets";
import { changeUserRole, setUserActive, updateUserIdentity } from "@/lib/services/user-management";
import { AUDIT_LOGS_PAGE_SIZE, parseAuditLogsQuery } from "@/lib/validation/audit";
import { assertIsolatedTestDatabase } from "../support/test-database";

assertIsolatedTestDatabase();

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const createdUserIds: string[] = [];
const createdCategoryIds: string[] = [];
const createdTicketIds: string[] = [];
const createdMessageIds: string[] = [];

async function createUser(role: Role, label: string, isActive = true) {
  const user = await prisma.user.create({
    data: {
      name: `Phase9 audit ${label} ${suffix}`,
      email: `phase9-audit-${label}-${suffix}@example.invalid`,
      role,
      isActive,
    },
    select: { id: true, name: true, email: true, phone: true },
  });

  createdUserIds.push(user.id);
  return user;
}

async function viewerFor(userId: string): Promise<Viewer> {
  const viewer = await loadViewerById(userId);
  assert.ok(viewer, "expected the database-backed viewer to exist");
  return viewer;
}

async function createCategory(label: string, isActive = true) {
  const category = await prisma.ticketCategory.create({
    data: {
      slug: `phase9-audit-${label}-${suffix}`,
      isActive,
      translations: {
        create: [
          { locale: "fa", name: `دسته ${label}` },
          { locale: "en", name: `Category ${label}` },
        ],
      },
    },
    select: { id: true },
  });

  createdCategoryIds.push(category.id);
  return category;
}

async function createTestTicket(viewer: Viewer, categoryId: string, title: string) {
  const ticket = await createTicket(viewer, {
    title,
    description: `${title} description`,
    categoryId,
  });
  createdTicketIds.push(ticket.id);
  return ticket;
}

function isTicketError(code: string) {
  return (error: unknown) => error instanceof TicketError && error.code === code;
}

after(async () => {
  if (createdUserIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actorId: { in: createdUserIds } },
          {
            entityId: {
              in: [...createdUserIds, ...createdTicketIds, ...createdMessageIds],
            },
          },
          { entityId: { startsWith: `phase9-pagination-${suffix}-` } },
        ],
      },
    });
  }

  if (createdTicketIds.length > 0) {
    await prisma.notification.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
    await prisma.ticketHistory.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
    await prisma.ticketMessage.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
    await prisma.ticket.deleteMany({ where: { id: { in: createdTicketIds } } });
  }

  if (createdCategoryIds.length > 0) {
    await prisma.ticketCategory.deleteMany({ where: { id: { in: createdCategoryIds } } });
  }

  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }

  await prisma.$disconnect();
});

test("audit action catalog is typed and audit.read is admin-only", () => {
  assert.deepEqual(Object.values(AUDIT_ACTIONS).sort(), [
    "INTERNAL_NOTE_CREATED",
    "PUBLIC_REPLY_CREATED",
    "SETTINGS_UPDATED",
    "TICKET_ASSIGNED",
    "TICKET_CATEGORY_CHANGED",
    "TICKET_CREATED",
    "TICKET_PRIORITY_CHANGED",
    "TICKET_STATUS_CHANGED",
    "USER_IDENTITY_UPDATED",
    "USER_ROLE_CHANGED",
    "USER_STATUS_CHANGED",
  ]);
  assert.deepEqual(Object.values(AUDIT_ENTITY_TYPES).sort(), [
    "Settings",
    "Ticket",
    "TicketMessage",
    "User",
  ]);

  assert.equal(PERMISSIONS.AUDIT_READ, "audit.read");
  assert.equal(can("ADMIN", PERMISSIONS.AUDIT_READ), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.AUDIT_READ), false);
  assert.equal(can("USER", PERMISSIONS.AUDIT_READ), false);
});

test("audit records cover user, ticket and message mutations with safe metadata", async () => {
  const admin = await createUser("ADMIN", "coverage-admin");
  const target = await createUser("USER", "coverage-target");
  const creator = await createUser("USER", "coverage-creator");
  const support = await createUser("SUPPORT_AGENT", "coverage-support");
  const agent = await createUser("SUPPORT_AGENT", "coverage-agent");
  const categoryA = await createCategory("coverage-a");
  const categoryB = await createCategory("coverage-b");
  const adminViewer = await viewerFor(admin.id);
  const creatorViewer = await viewerFor(creator.id);
  const supportViewer = await viewerFor(support.id);

  const updatedIdentity = {
    name: `Updated identity ${suffix}`,
    email: `phase9-audit-updated-${suffix}@example.invalid`,
    phone: `+1666${Date.now().toString().slice(-7)}`,
  };
  await updateUserIdentity(adminViewer, target.id, updatedIdentity);
  await changeUserRole(adminViewer, target.id, "SUPPORT_AGENT");
  await setUserActive(adminViewer, target.id, false);

  const ticket = await createTestTicket(creatorViewer, categoryA.id, "Audited ticket title");
  await assignTicket(supportViewer, ticket.id, agent.id);
  await changeTicketStatus(supportViewer, ticket.id, "IN_PROGRESS");
  await changeTicketPriority(supportViewer, ticket.id, "HIGH");
  await changeTicketCategory(supportViewer, ticket.id, categoryB.id);

  const publicMessage = await createPublicMessage(creatorViewer, {
    ticketId: ticket.id,
    body: "Audited public reply body",
  });
  createdMessageIds.push(publicMessage.id);
  const internalMessage = await createInternalNote(supportViewer, {
    ticketId: ticket.id,
    body: "Audited internal note body",
  });
  createdMessageIds.push(internalMessage.id);

  const logs = await prisma.auditLog.findMany({
    where: {
      entityId: {
        in: [target.id, ticket.id, publicMessage.id, internalMessage.id],
      },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  assert.equal(logs.length, 10);
  const byAction = new Map(logs.map((log) => [log.action, log]));
  assert.equal(new Set(logs.map((log) => log.action)).size, 10);

  const identityLog = byAction.get(AUDIT_ACTIONS.USER_IDENTITY_UPDATED);
  assert.ok(identityLog);
  assert.equal(identityLog.entityType, AUDIT_ENTITY_TYPES.USER);
  assert.equal(identityLog.entityId, target.id);
  assert.equal(identityLog.actorId, admin.id);
  assert.deepEqual(identityLog.metadata, { changedFields: ["name", "email", "phone"] });

  const roleLog = byAction.get(AUDIT_ACTIONS.USER_ROLE_CHANGED);
  assert.ok(roleLog);
  assert.deepEqual(roleLog.metadata, { fromRole: "USER", toRole: "SUPPORT_AGENT" });

  const statusUserLog = byAction.get(AUDIT_ACTIONS.USER_STATUS_CHANGED);
  assert.ok(statusUserLog);
  assert.deepEqual(statusUserLog.metadata, { fromIsActive: true, toIsActive: false });

  const ticketCreatedLog = byAction.get(AUDIT_ACTIONS.TICKET_CREATED);
  assert.ok(ticketCreatedLog);
  assert.equal(ticketCreatedLog.entityType, AUDIT_ENTITY_TYPES.TICKET);
  assert.deepEqual(ticketCreatedLog.metadata, {
    number: ticket.number,
    status: "OPEN",
    priority: "MEDIUM",
    categoryId: categoryA.id,
  });

  const assignmentLog = byAction.get(AUDIT_ACTIONS.TICKET_ASSIGNED);
  assert.ok(assignmentLog);
  assert.deepEqual(assignmentLog.metadata, {
    fromAssigneeId: null,
    toAssigneeId: agent.id,
  });

  const statusTicketLog = byAction.get(AUDIT_ACTIONS.TICKET_STATUS_CHANGED);
  assert.ok(statusTicketLog);
  assert.deepEqual(statusTicketLog.metadata, {
    fromStatus: "OPEN",
    toStatus: "IN_PROGRESS",
  });

  const priorityLog = byAction.get(AUDIT_ACTIONS.TICKET_PRIORITY_CHANGED);
  assert.ok(priorityLog);
  assert.deepEqual(priorityLog.metadata, {
    fromPriority: "MEDIUM",
    toPriority: "HIGH",
  });

  const categoryLog = byAction.get(AUDIT_ACTIONS.TICKET_CATEGORY_CHANGED);
  assert.ok(categoryLog);
  assert.deepEqual(categoryLog.metadata, {
    fromCategoryId: categoryA.id,
    toCategoryId: categoryB.id,
  });

  const publicReplyLog = byAction.get(AUDIT_ACTIONS.PUBLIC_REPLY_CREATED);
  assert.ok(publicReplyLog);
  assert.equal(publicReplyLog.entityType, AUDIT_ENTITY_TYPES.TICKET_MESSAGE);
  assert.equal(publicReplyLog.entityId, publicMessage.id);
  assert.deepEqual(publicReplyLog.metadata, {
    ticketId: ticket.id,
    messageId: publicMessage.id,
    messageType: "PUBLIC",
  });

  const internalNoteLog = byAction.get(AUDIT_ACTIONS.INTERNAL_NOTE_CREATED);
  assert.ok(internalNoteLog);
  assert.equal(internalNoteLog.entityType, AUDIT_ENTITY_TYPES.TICKET_MESSAGE);
  assert.equal(internalNoteLog.entityId, internalMessage.id);
  assert.deepEqual(internalNoteLog.metadata, {
    ticketId: ticket.id,
    messageId: internalMessage.id,
    messageType: "INTERNAL",
  });

  assert.ok(logs.every((log) => log.ipAddress === null));

  const serialized = JSON.stringify(logs);
  for (const forbidden of [
    "Audited ticket title",
    "Audited ticket title description",
    "Audited public reply body",
    "Audited internal note body",
    updatedIdentity.name,
    updatedIdentity.email,
    updatedIdentity.phone,
    target.email,
    admin.email,
    "passwordHash",
    "storedName",
  ]) {
    assert.equal(serialized.includes(forbidden), false);
  }

  const auditResult = await listAuditLogs(adminViewer, {
    page: 1,
    pageSize: 100,
  });
  assert.ok(auditResult.total >= 10);
  const selected = auditResult.logs.filter((log) =>
    [target.id, ticket.id, publicMessage.id, internalMessage.id].includes(log.entityId),
  );
  assert.equal(selected.length, 10);

  for (const log of selected) {
    assert.equal(Object.hasOwn(log, "ipAddress"), false);
    assert.equal(Object.hasOwn(log.actor ?? {}, "email"), false);
    assert.equal(Object.hasOwn(log.actor ?? {}, "phone"), false);
    assert.equal(Object.hasOwn(log.actor ?? {}, "passwordHash"), false);
  }

  const serializedResult = JSON.stringify(selected);
  for (const forbidden of [
    updatedIdentity.name,
    updatedIdentity.email,
    updatedIdentity.phone,
    target.email,
    "Audited public reply body",
    "Audited internal note body",
    "storedName",
    "passwordHash",
  ]) {
    assert.equal(serializedResult.includes(forbidden), false);
  }
});

test("audit log reads require an active database-backed admin", async () => {
  const admin = await createUser("ADMIN", "gate-admin");
  const user = await createUser("USER", "gate-user");
  const support = await createUser("SUPPORT_AGENT", "gate-support");
  const inactiveAdmin = await createUser("ADMIN", "gate-inactive-admin", false);
  const adminViewer = await viewerFor(admin.id);
  const userViewer = await viewerFor(user.id);
  const supportViewer = await viewerFor(support.id);

  const result = await listAuditLogs(adminViewer, { page: 1, pageSize: 20 });
  assert.ok(Array.isArray(result.logs));

  await assert.rejects(
    () => listAuditLogs(userViewer, { page: 1, pageSize: 20 }),
    PermissionDeniedError,
  );
  await assert.rejects(
    () => listAuditLogs(supportViewer, { page: 1, pageSize: 20 }),
    PermissionDeniedError,
  );
  await assert.rejects(
    () => listAuditLogs({ ...userViewer, role: "ADMIN" }, { page: 1, pageSize: 20 }),
    PermissionDeniedError,
  );
  await assert.rejects(
    () =>
      listAuditLogs(
        {
          id: inactiveAdmin.id,
          name: inactiveAdmin.name,
          email: inactiveAdmin.email,
          role: "ADMIN",
          isActive: true,
        },
        { page: 1, pageSize: 20 },
      ),
    AuthenticationRequiredError,
  );
  await assert.rejects(
    () => listAuditLogs({ ...adminViewer, id: "missing-admin" }, { page: 1, pageSize: 20 }),
    AuthenticationRequiredError,
  );
  await assert.rejects(
    () => listAuditLogs({ ...adminViewer, id: "   " }, { page: 1, pageSize: 20 }),
    AuthenticationRequiredError,
  );
});

test("audit log pagination is ordered newest-first and rejects invalid page input", async () => {
  const admin = await createUser("ADMIN", "pagination-admin");
  const adminViewer = await viewerFor(admin.id);
  const before = await prisma.auditLog.count();
  const baseTime = Date.UTC(2026, 11, 1, 0, 0, 0);

  await prisma.auditLog.createMany({
    data: Array.from({ length: 30 }, (_, index) => ({
      actorId: admin.id,
      action: AUDIT_ACTIONS.TICKET_CREATED,
      entityType: AUDIT_ENTITY_TYPES.TICKET,
      entityId: `phase9-pagination-${suffix}-${index}`,
      metadata: { index },
      createdAt: new Date(baseTime + index * 1000),
      ipAddress: null,
    })),
  });

  const total = before + 30;
  const pageSize = AUDIT_LOGS_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const firstPage = await listAuditLogs(adminViewer, { page: 1, pageSize });
  assert.equal(firstPage.total, total);
  assert.equal(firstPage.totalPages, totalPages);
  assert.equal(firstPage.logs.length, Math.min(pageSize, total));
  assert.ok(firstPage.logs.length >= 2);

  for (let index = 1; index < firstPage.logs.length; index += 1) {
    const previous = firstPage.logs[index - 1];
    const current = firstPage.logs[index];
    assert.ok(
      previous.createdAt.getTime() > current.createdAt.getTime() ||
        (previous.createdAt.getTime() === current.createdAt.getTime() &&
          previous.id.localeCompare(current.id) >= 0),
      "audit logs must be ordered by createdAt desc, id desc",
    );
  }

  const lastPage = await listAuditLogs(adminViewer, {
    page: totalPages,
    pageSize,
  });
  assert.equal(lastPage.logs.length, total - (totalPages - 1) * pageSize);
  const firstPageIds = new Set(firstPage.logs.map((log) => log.id));
  assert.ok(lastPage.logs.every((log) => !firstPageIds.has(log.id)));

  await assert.rejects(
    () => listAuditLogs(adminViewer, { page: 0, pageSize }),
    /invalid audit log list input/i,
  );

  assert.deepEqual(parseAuditLogsQuery({}), { page: 1 });
  assert.deepEqual(parseAuditLogsQuery({ page: "3" }), { page: 3 });
  assert.deepEqual(parseAuditLogsQuery({ page: "0" }), { page: 1 });
  assert.deepEqual(parseAuditLogsQuery({ page: ["2", "4"] }), { page: 2 });
});

test("failed and no-op mutations write no audit or notifications and rollback stays atomic", async () => {
  const admin = await createUser("ADMIN", "atomic-admin");
  const creator = await createUser("USER", "atomic-creator");
  const support = await createUser("SUPPORT_AGENT", "atomic-support");
  const inactiveAgent = await createUser("SUPPORT_AGENT", "atomic-inactive-agent", false);
  const other = await createUser("USER", "atomic-other");
  const categoryA = await createCategory("atomic-a");
  const categoryB = await createCategory("atomic-b");
  const inactiveCategory = await createCategory("atomic-inactive", false);
  const adminViewer = await viewerFor(admin.id);
  const creatorViewer = await viewerFor(creator.id);
  const supportViewer = await viewerFor(support.id);
  const ticket = await createTestTicket(creatorViewer, categoryA.id, "Atomic ticket");

  const ticketAuditBaseline = await prisma.auditLog.count({
    where: { entityType: AUDIT_ENTITY_TYPES.TICKET, entityId: ticket.id },
  });
  assert.equal(ticketAuditBaseline, 1);
  assert.equal(await prisma.notification.count({ where: { ticketId: ticket.id } }), 0);

  // No-op mutations at the service layer.
  await changeTicketStatus(supportViewer, ticket.id, "OPEN");
  await changeTicketPriority(supportViewer, ticket.id, "MEDIUM");
  await changeTicketCategory(supportViewer, ticket.id, categoryA.id);
  await assignTicket(supportViewer, ticket.id, null);
  await updateUserIdentity(adminViewer, other.id, {
    name: other.name,
    email: other.email,
    phone: other.phone,
  });
  await changeUserRole(adminViewer, other.id, "USER");
  await setUserActive(adminViewer, other.id, true);

  // Failed mutations across ticket, message and identity paths.
  await assert.rejects(
    () => changeTicketStatus(supportViewer, ticket.id, "RESOLVED"),
    isTicketError("INVALID_TRANSITION"),
  );
  await assert.rejects(
    () => changeTicketCategory(supportViewer, ticket.id, inactiveCategory.id),
    isTicketError("INVALID_CATEGORY"),
  );
  await assert.rejects(
    () => assignTicket(supportViewer, ticket.id, inactiveAgent.id),
    isTicketError("INVALID_ASSIGNEE"),
  );
  await assert.rejects(
    () => changeTicketStatus(supportViewer, "missing-ticket", "IN_PROGRESS"),
    isTicketError("NOT_FOUND"),
  );
  await assert.rejects(
    () =>
      updateUserIdentity(adminViewer, other.id, {
        name: "Duplicated",
        email: creator.email,
        phone: null,
      }),
    (error: unknown) =>
      error instanceof Error &&
      error.name === "UserManagementError" &&
      error.message === "EMAIL_IN_USE",
  );

  assert.equal(
    await prisma.auditLog.count({
      where: { entityType: AUDIT_ENTITY_TYPES.TICKET, entityId: ticket.id },
    }),
    ticketAuditBaseline,
  );
  assert.equal(await prisma.notification.count({ where: { ticketId: ticket.id } }), 0);
  assert.equal(
    await prisma.auditLog.count({
      where: { entityId: other.id },
    }),
    0,
  );

  // A forced rollback keeps ticket, history, audit and notification atomic.
  const attemptedNumber = `TF-ATOMIC-${suffix}`;
  let attemptedTicketId = "";
  await assert.rejects(
    () =>
      runSerializableTransaction(async (tx) => {
        const rollbackTicket = await createTicketWithClient(tx, {
          number: attemptedNumber,
          title: "Rollback ticket",
          description: "Rollback description",
          categoryId: categoryA.id,
          creatorId: creator.id,
        });
        attemptedTicketId = rollbackTicket.id;

        await createTicketHistoryWithClient(tx, {
          ticketId: rollbackTicket.id,
          actorId: creator.id,
          action: "TICKET_CREATED",
          fromValue: null,
          toValue: "OPEN",
        });
        await createAuditLog(tx, {
          actorId: creator.id,
          action: AUDIT_ACTIONS.TICKET_CREATED,
          entityType: AUDIT_ENTITY_TYPES.TICKET,
          entityId: rollbackTicket.id,
          metadata: { number: attemptedNumber },
        });
        await createNotificationWithClient(tx, {
          userId: creator.id,
          type: "TICKET_ASSIGNED",
          ticketId: rollbackTicket.id,
          payload: { ticketNumber: attemptedNumber },
        });

        throw new Error("forced phase 9 rollback");
      }),
    /forced phase 9 rollback/,
  );

  assert.ok(attemptedTicketId.length > 0);
  assert.equal(await prisma.ticket.findUnique({ where: { number: attemptedNumber } }), null);
  assert.equal(await prisma.ticketHistory.count({ where: { ticketId: attemptedTicketId } }), 0);
  assert.equal(
    await prisma.auditLog.count({
      where: { entityType: AUDIT_ENTITY_TYPES.TICKET, entityId: attemptedTicketId },
    }),
    0,
  );
  assert.equal(await prisma.notification.count({ where: { ticketId: attemptedTicketId } }), 0);

  // Failed messages on a closed ticket leave no audit or notification behind.
  await changeTicketStatus(supportViewer, ticket.id, "CLOSED");
  const auditAfterClose = await prisma.auditLog.count({ where: { entityId: ticket.id } });
  const notificationsAfterClose = await prisma.notification.count({
    where: { ticketId: ticket.id },
  });
  await assert.rejects(
    () => createPublicMessage(creatorViewer, { ticketId: ticket.id, body: "blocked payload" }),
    isTicketError("TICKET_CLOSED"),
  );
  await assert.rejects(
    () => createInternalNote(supportViewer, { ticketId: ticket.id, body: "blocked note" }),
    isTicketError("TICKET_CLOSED"),
  );
  assert.equal(await prisma.auditLog.count({ where: { entityId: ticket.id } }), auditAfterClose);
  assert.equal(
    await prisma.notification.count({ where: { ticketId: ticket.id } }),
    notificationsAfterClose,
  );
});
