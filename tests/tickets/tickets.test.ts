import assert from "node:assert/strict";
import { after, test } from "node:test";

import { Prisma } from "@/generated/prisma/client";
import type { Role, TicketPriority, TicketStatus } from "@/generated/prisma/enums";
import { AuthenticationRequiredError, PermissionDeniedError } from "@/lib/auth/authorization";
import { ALL_PERMISSIONS, PERMISSIONS, can } from "@/lib/auth/permissions";
import { loadViewerById, type Viewer } from "@/lib/auth/viewer";
import { prisma } from "@/lib/db";
import { isTransactionWriteConflict, runSerializableTransaction } from "@/lib/db/transactions";
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES, createAuditLog } from "@/lib/repositories/audit-log";
import {
  allocateTicketNumber,
  createTicketHistoryWithClient,
  createTicketWithClient,
} from "@/lib/repositories/tickets";
import {
  TicketError,
  assignTicket,
  changeTicketCategory,
  changeTicketPriority,
  changeTicketStatus,
  createTicket,
  getTicketDetail,
  listTicketCategories,
  listTickets,
  toTicketErrorCode,
} from "@/lib/services/tickets";
import { TICKET_HISTORY_ACTIONS, type TicketHistoryAction } from "@/lib/tickets/history";
import { formatTicketNumber, getTehranTicketYear } from "@/lib/tickets/number";
import {
  canTransitionTicketStatus,
  getNextTicketStatuses,
  getTicketStatusTimestampUpdate,
} from "@/lib/tickets/status";
import { getTicketCategoryName } from "@/lib/tickets/display";
import {
  assignTicketSchema,
  createTicketSchema,
  parseListTicketsQuery,
  updateTicketPrioritySchema,
  updateTicketStatusSchema,
} from "@/lib/validation/tickets";
import { assertIsolatedTestDatabase } from "../support/test-database";

assertIsolatedTestDatabase();

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const createdUserIds: string[] = [];
const createdCategoryIds: string[] = [];
const createdTicketIds: string[] = [];

function isTicketError(code: string) {
  return (error: unknown) => error instanceof TicketError && error.code === code;
}

async function createUser(role: Role, label: string, isActive = true) {
  const user = await prisma.user.create({
    data: {
      name: `Phase6 ${label} ${suffix}`,
      email: `phase6-${label}-${suffix}@example.invalid`,
      role,
      isActive,
    },
    select: { id: true, name: true, email: true },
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
      slug: `phase6-${label}-${suffix}`,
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

async function createTestTicket(viewer: Viewer, categoryId: string, title = "Test ticket") {
  const ticket = await createTicket(viewer, {
    title,
    description: `${title} description`,
    categoryId,
  });
  createdTicketIds.push(ticket.id);
  return ticket;
}

async function historyFor(ticketId: string) {
  return prisma.ticketHistory.findMany({
    where: { ticketId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

function ticketSequence(number: string) {
  const match = /^TF-(\d{4})-(\d{6})$/.exec(number);
  assert.ok(match, `invalid ticket number: ${number}`);
  return { year: Number(match[1]), sequence: Number(match[2]) };
}

after(async () => {
  if (createdTicketIds.length > 0) {
    await prisma.ticketHistory.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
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

test("ticket number formatting and Tehran year are deterministic", () => {
  assert.equal(formatTicketNumber(2026, 1), "TF-2026-000001");
  assert.equal(formatTicketNumber(2026, 999999), "TF-2026-999999");
  assert.throws(() => formatTicketNumber(2026, 0));
  assert.throws(() => formatTicketNumber(2026, 1_000_000));
  assert.throws(() => formatTicketNumber(10_000, 1));

  // 20:30 UTC on 31 December 2026 is 00:00 on 1 January 2027 in Tehran.
  assert.equal(getTehranTicketYear(new Date(Date.UTC(2026, 11, 31, 20, 30))), 2027);
  assert.equal(getTehranTicketYear(new Date(Date.UTC(2026, 11, 31, 20, 29))), 2026);
});

test("status transitions, timestamp clearing and next statuses match the approved rules", () => {
  assert.equal(canTransitionTicketStatus("OPEN", "IN_PROGRESS"), true);
  assert.equal(canTransitionTicketStatus("OPEN", "CLOSED"), true);
  assert.equal(canTransitionTicketStatus("OPEN", "RESOLVED"), false);
  assert.equal(canTransitionTicketStatus("IN_PROGRESS", "WAITING_FOR_USER"), true);
  assert.equal(canTransitionTicketStatus("IN_PROGRESS", "RESOLVED"), true);
  assert.equal(canTransitionTicketStatus("IN_PROGRESS", "CLOSED"), true);
  assert.equal(canTransitionTicketStatus("WAITING_FOR_USER", "IN_PROGRESS"), true);
  assert.equal(canTransitionTicketStatus("WAITING_FOR_USER", "RESOLVED"), true);
  assert.equal(canTransitionTicketStatus("WAITING_FOR_USER", "CLOSED"), true);
  assert.equal(canTransitionTicketStatus("RESOLVED", "CLOSED"), true);
  assert.equal(canTransitionTicketStatus("RESOLVED", "IN_PROGRESS"), true);
  assert.equal(canTransitionTicketStatus("RESOLVED", "OPEN"), false);
  assert.equal(canTransitionTicketStatus("CLOSED", "OPEN"), true);
  assert.equal(canTransitionTicketStatus("CLOSED", "IN_PROGRESS"), false);

  assert.deepEqual(getNextTicketStatuses("OPEN"), ["IN_PROGRESS", "CLOSED"]);

  const now = new Date("2026-12-05T10:00:00.000Z");
  assert.deepEqual(getTicketStatusTimestampUpdate("OPEN", "IN_PROGRESS", now), {});
  assert.deepEqual(getTicketStatusTimestampUpdate("IN_PROGRESS", "RESOLVED", now), {
    resolvedAt: now,
  });
  assert.deepEqual(getTicketStatusTimestampUpdate("OPEN", "CLOSED", now), {
    closedAt: now,
  });
  assert.deepEqual(getTicketStatusTimestampUpdate("RESOLVED", "CLOSED", now), {
    closedAt: now,
  });
  assert.deepEqual(getTicketStatusTimestampUpdate("RESOLVED", "IN_PROGRESS", now), {
    resolvedAt: null,
  });
  assert.deepEqual(getTicketStatusTimestampUpdate("CLOSED", "OPEN", now), {
    resolvedAt: null,
    closedAt: null,
  });
  assert.deepEqual(getTicketStatusTimestampUpdate("OPEN", "OPEN", now), {});
});

test("transaction conflict detection recognizes Prisma and PostgreSQL adapter shapes", () => {
  const p2034 = new Prisma.PrismaClientKnownRequestError("Write conflict", {
    code: "P2034",
    clientVersion: "test",
  });

  assert.equal(isTransactionWriteConflict(p2034), true);
  assert.equal(isTransactionWriteConflict({ code: "P2034" }), true);
  assert.equal(isTransactionWriteConflict({ cause: { kind: "TransactionWriteConflict" } }), true);
  assert.equal(isTransactionWriteConflict({ cause: { originalCode: "40001" } }), true);
  assert.equal(isTransactionWriteConflict({ cause: { code: "40001" } }), true);
  assert.equal(isTransactionWriteConflict({ meta: { code: "40001" } }), true);
  assert.equal(
    isTransactionWriteConflict({
      meta: { driverAdapterError: { kind: "TransactionWriteConflict" } },
    }),
    true,
  );
  assert.equal(
    isTransactionWriteConflict({
      meta: { driverAdapterError: { cause: { kind: "TransactionWriteConflict" } } },
    }),
    true,
  );
  assert.equal(
    isTransactionWriteConflict({
      meta: {
        driverAdapterError: {
          cause: { originalCode: "40001", originalMessage: "could not serialize access" },
        },
      },
    }),
    true,
  );
  assert.equal(
    isTransactionWriteConflict({
      meta: { driverAdapterError: { cause: { code: "40001" } } },
    }),
    true,
  );
  assert.equal(
    isTransactionWriteConflict({
      meta: {
        driverAdapterError: { cause: { kind: "UniqueConstraintViolation", originalCode: "23505" } },
      },
    }),
    false,
  );
  assert.equal(isTransactionWriteConflict(new Error("ordinary failure")), false);
  assert.equal(isTransactionWriteConflict(null), false);
});

test("category fallback uses requested locale, other locale and then slug", () => {
  const category = {
    slug: "fallback-slug",
    translations: [{ locale: "fa", name: "نام فارسی" }],
  };

  assert.equal(getTicketCategoryName(category, "fa"), "نام فارسی");
  assert.equal(getTicketCategoryName(category, "en"), "نام فارسی");
  assert.equal(getTicketCategoryName({ slug: "slug-only", translations: [] }, "en"), "slug-only");
  assert.equal(
    getTicketCategoryName(
      { slug: "slug-only", translations: [{ locale: "de", name: "Deutsch" }] },
      "en",
    ),
    "slug-only",
  );
});

test("ticket schemas reject mass assignment and invalid values", () => {
  const valid = {
    title: "  عنوان  ",
    description: "  توضیحات  ",
    categoryId: "category-1",
  };

  assert.deepEqual(createTicketSchema.parse(valid), {
    title: "عنوان",
    description: "توضیحات",
    categoryId: "category-1",
  });

  for (const extra of [
    "creatorId",
    "number",
    "status",
    "priority",
    "assigneeId",
    "resolvedAt",
    "closedAt",
  ]) {
    assert.equal(
      createTicketSchema.safeParse({ ...valid, [extra]: "x" }).success,
      false,
      `create schema must reject ${extra}`,
    );
  }

  assert.equal(createTicketSchema.safeParse({ ...valid, title: " " }).success, false);
  assert.equal(
    createTicketSchema.safeParse({ ...valid, description: "x".repeat(10_001) }).success,
    false,
  );

  assert.equal(
    updateTicketStatusSchema.safeParse({ ticketId: "t1", status: "OPEN" }).success,
    true,
  );
  assert.equal(
    updateTicketStatusSchema.safeParse({ ticketId: "t1", status: "OPEN", actorId: "u1" }).success,
    false,
  );
  assert.equal(
    updateTicketPrioritySchema.safeParse({ ticketId: "t1", priority: "HIGH" }).success,
    true,
  );
  assert.equal(
    updateTicketPrioritySchema.safeParse({ ticketId: "t1", priority: "CRITICAL" }).success,
    false,
  );
  assert.deepEqual(assignTicketSchema.parse({ ticketId: "t1", assigneeId: "" }), {
    ticketId: "t1",
    assigneeId: null,
  });
  assert.equal(
    assignTicketSchema.safeParse({ ticketId: "t1", assigneeId: "u1", status: "CLOSED" }).success,
    false,
  );
});

test("service layer validates inputs independently of Server Actions", async () => {
  const creator = await createUser("USER", "service-validation-creator");
  const support = await createUser("SUPPORT_AGENT", "service-validation-support");
  const category = await createCategory("service-validation");
  const creatorViewer = await viewerFor(creator.id);
  const supportViewer = await viewerFor(support.id);

  await assert.rejects(
    () =>
      createTicket(creatorViewer, {
        title: " ",
        description: "Description",
        categoryId: category.id,
      }),
    isTicketError("INVALID_INPUT"),
  );
  await assert.rejects(
    () =>
      createTicket(creatorViewer, {
        title: "Valid title",
        description: "Description",
        categoryId: "",
      }),
    isTicketError("INVALID_CATEGORY"),
  );
  await assert.rejects(
    () => listTickets(creatorViewer, { page: 0, pageSize: 20 }),
    isTicketError("INVALID_INPUT"),
  );
  await assert.rejects(
    () =>
      listTickets(creatorViewer, {
        status: "BOGUS" as TicketStatus,
        page: 1,
        pageSize: 20,
      }),
    isTicketError("INVALID_STATUS"),
  );
  await assert.rejects(
    () => changeTicketStatus(supportViewer, "missing-id", "BOGUS" as TicketStatus),
    isTicketError("INVALID_STATUS"),
  );
  await assert.rejects(
    () => changeTicketStatus(supportViewer, "missing-id", "RESOLVED"),
    isTicketError("NOT_FOUND"),
  );
  await assert.rejects(
    () => changeTicketPriority(supportViewer, "missing-id", "CRITICAL" as TicketPriority),
    isTicketError("INVALID_PRIORITY"),
  );
  await assert.rejects(
    () => changeTicketCategory(supportViewer, "missing-id", ""),
    isTicketError("INVALID_CATEGORY"),
  );
  await assert.rejects(
    () => assignTicket(supportViewer, "missing-id", "x".repeat(65)),
    isTicketError("INVALID_ASSIGNEE"),
  );
});

test("ticket query parsing ignores invalid values", () => {
  assert.deepEqual(parseListTicketsQuery({}), {
    status: undefined,
    priority: undefined,
    categoryId: undefined,
    page: 1,
  });

  assert.deepEqual(
    parseListTicketsQuery({
      status: "RESOLVED",
      priority: "HIGH",
      category: "  category-1  ",
      page: "2",
    }),
    {
      status: "RESOLVED",
      priority: "HIGH",
      categoryId: "category-1",
      page: 2,
    },
  );

  assert.deepEqual(
    parseListTicketsQuery({
      status: ["OPEN", "CLOSED"],
      priority: "CRITICAL",
      category: ["first", "second"],
      page: "0",
    }),
    {
      status: "OPEN",
      priority: undefined,
      categoryId: "first",
      page: 1,
    },
  );
});

test("ticket error mapping is stable", () => {
  assert.equal(toTicketErrorCode(new TicketError("INVALID_TRANSITION")), "INVALID_TRANSITION");
  assert.equal(toTicketErrorCode(new TicketError("NOT_FOUND")), "NOT_FOUND");
  assert.equal(toTicketErrorCode(new Error("boom")), "UNKNOWN");
});

test("ticket creation sets defaults, uses a Tehran year and appends creation history", async () => {
  const creator = await createUser("USER", "creator");
  const category = await createCategory("create");
  const viewer = await viewerFor(creator.id);

  const first = await createTestTicket(viewer, category.id, "  First ticket  ");
  const second = await createTestTicket(viewer, category.id, "Second ticket");

  const firstNumber = ticketSequence(first.number);
  const secondNumber = ticketSequence(second.number);
  assert.equal(firstNumber.year, getTehranTicketYear());
  assert.equal(secondNumber.year, firstNumber.year);
  assert.equal(secondNumber.sequence, firstNumber.sequence + 1);

  assert.equal(first.title, "First ticket");
  assert.equal(first.status, "OPEN");
  assert.equal(first.priority, "MEDIUM");
  assert.equal(first.assigneeId, null);
  assert.equal(first.creatorId, creator.id);

  const history = await historyFor(first.id);
  assert.equal(history.length, 1);
  assert.equal(history[0].action, TICKET_HISTORY_ACTIONS.TICKET_CREATED);
  assert.equal(history[0].actorId, creator.id);
  assert.equal(history[0].fromValue, null);
  assert.equal(history[0].toValue, "OPEN");
  const creationMetadata = history[0].metadata as { status?: string; priority?: string } | null;
  assert.equal(creationMetadata?.status, "OPEN");
  assert.equal(creationMetadata?.priority, "MEDIUM");

  const [messages, notifications, auditLogs] = await Promise.all([
    prisma.ticketMessage.count({ where: { ticketId: first.id } }),
    prisma.notification.count({ where: { ticketId: first.id } }),
    prisma.auditLog.findMany({ where: { entityId: first.id } }),
  ]);
  assert.equal(messages, 0);
  assert.equal(notifications, 0);
  assert.equal(auditLogs.length, 1);
  assert.equal(auditLogs[0].action, AUDIT_ACTIONS.TICKET_CREATED);
  assert.equal(auditLogs[0].entityType, AUDIT_ENTITY_TYPES.TICKET);
  assert.equal(auditLogs[0].actorId, creator.id);
  assert.equal(auditLogs[0].ipAddress, null);
  assert.deepEqual(auditLogs[0].metadata, {
    number: first.number,
    status: "OPEN",
    priority: "MEDIUM",
    categoryId: category.id,
  });
  const serializedAudit = JSON.stringify(auditLogs);
  assert.equal(serializedAudit.includes("First ticket"), false);
  assert.equal(serializedAudit.includes("First ticket description"), false);
});

test("concurrent ticket creation allocates unique sequential numbers", async () => {
  const creator = await createUser("USER", "concurrent-creator");
  const category = await createCategory("concurrent");
  const viewer = await viewerFor(creator.id);

  const results = await Promise.allSettled(
    Array.from({ length: 5 }).map((_, index) =>
      createTicket(viewer, {
        title: `Concurrent ${index}`,
        description: `Concurrent description ${index}`,
        categoryId: category.id,
      }),
    ),
  );

  const fulfilled = results.filter(
    (result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof createTicket>>> =>
      result.status === "fulfilled",
  );
  const rejected = results.filter(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );

  // Track successful creations before asserting so a failed expectation cannot
  // leak tickets that block category cleanup.
  for (const result of fulfilled) {
    createdTicketIds.push(result.value.id);
  }

  assert.equal(
    fulfilled.length,
    results.length,
    `unexpected failure: ${String(rejected[0]?.reason)}`,
  );

  const numbers = fulfilled.map((result) => result.value.number);
  assert.equal(new Set(numbers).size, numbers.length);

  const sequences = numbers
    .map((number) => ticketSequence(number).sequence)
    .sort((left, right) => left - right);
  assert.equal(
    sequences[sequences.length - 1] - sequences[0] + 1,
    sequences.length,
    "concurrent allocations must form a consecutive run",
  );

  const ticketIds = fulfilled.map((result) => result.value.id);
  const creationHistory = await prisma.ticketHistory.findMany({
    where: {
      ticketId: { in: ticketIds },
      action: TICKET_HISTORY_ACTIONS.TICKET_CREATED,
    },
    select: { ticketId: true },
  });
  assert.equal(creationHistory.length, ticketIds.length);
  assert.equal(new Set(creationHistory.map((entry) => entry.ticketId)).size, ticketIds.length);
});

test("failed ticket transaction rolls back the counter, ticket and history", async () => {
  const creator = await createUser("USER", "rollback-creator");
  const category = await createCategory("rollback");
  const year = getTehranTicketYear();
  const beforeCounter = await prisma.ticketNumberCounter.findUnique({ where: { year } });
  let attemptedNumber = "";

  await assert.rejects(
    () =>
      runSerializableTransaction(async (tx) => {
        const sequence = await allocateTicketNumber(tx, year);
        assert.ok(sequence !== null);
        attemptedNumber = formatTicketNumber(year, sequence);

        const ticket = await createTicketWithClient(tx, {
          number: attemptedNumber,
          title: "Rollback ticket",
          description: "Rollback description",
          categoryId: category.id,
          creatorId: creator.id,
        });

        await createTicketHistoryWithClient(tx, {
          ticketId: ticket.id,
          actorId: creator.id,
          action: TICKET_HISTORY_ACTIONS.TICKET_CREATED,
          fromValue: null,
          toValue: "OPEN",
        });

        await createAuditLog(tx, {
          actorId: creator.id,
          action: AUDIT_ACTIONS.TICKET_CREATED,
          entityType: AUDIT_ENTITY_TYPES.TICKET,
          entityId: ticket.id,
          metadata: { number: attemptedNumber },
        });

        throw new Error("forced rollback");
      }),
    /forced rollback/,
  );

  const afterCounter = await prisma.ticketNumberCounter.findUnique({ where: { year } });
  assert.equal(afterCounter?.lastNumber ?? 0, beforeCounter?.lastNumber ?? 0);
  assert.equal(await prisma.ticket.findUnique({ where: { number: attemptedNumber } }), null);
  assert.equal(
    await prisma.ticketHistory.count({ where: { ticket: { number: attemptedNumber } } }),
    0,
  );
  assert.equal(
    await prisma.auditLog.count({
      where: { entityType: AUDIT_ENTITY_TYPES.TICKET, entityId: { not: "" }, actorId: creator.id },
    }),
    0,
  );
});

test("USER reads only own tickets while support agents and admins read all", async () => {
  const firstUser = await createUser("USER", "scope-a");
  const secondUser = await createUser("USER", "scope-b");
  const support = await createUser("SUPPORT_AGENT", "scope-support");
  const admin = await createUser("ADMIN", "scope-admin");
  const category = await createCategory("scope");

  const firstViewer = await viewerFor(firstUser.id);
  const secondViewer = await viewerFor(secondUser.id);
  const supportViewer = await viewerFor(support.id);
  const adminViewer = await viewerFor(admin.id);

  const firstTicket = await createTestTicket(firstViewer, category.id, "First user ticket");
  const secondTicket = await createTestTicket(secondViewer, category.id, "Second user ticket");

  const ownList = await listTickets(firstViewer, { page: 1, pageSize: 100 });
  assert.ok(ownList.tickets.every((ticket) => ticket.creator.id === firstUser.id));

  const otherDetail = await getTicketDetail(firstViewer, secondTicket.id);
  assert.equal(otherDetail, null);
  assert.equal(await getTicketDetail(firstViewer, firstTicket.id).then(Boolean), true);

  assert.equal(await getTicketDetail(supportViewer, secondTicket.id).then(Boolean), true);
  assert.equal(await getTicketDetail(adminViewer, firstTicket.id).then(Boolean), true);

  const supportList = await listTickets(supportViewer, { page: 1, pageSize: 100 });
  assert.ok(supportList.tickets.some((ticket) => ticket.id === firstTicket.id));
  assert.ok(supportList.tickets.some((ticket) => ticket.id === secondTicket.id));
});

test("read services revalidate the actor from the database instead of trusting viewer data", async () => {
  const firstUser = await createUser("USER", "read-guard-a");
  const secondUser = await createUser("USER", "read-guard-b");
  const support = await createUser("SUPPORT_AGENT", "read-guard-support");
  const category = await createCategory("read-guard");
  const firstViewer = await viewerFor(firstUser.id);
  const secondViewer = await viewerFor(secondUser.id);
  const supportViewer = await viewerFor(support.id);

  const ownTicket = await createTestTicket(firstViewer, category.id, "Read guard own");
  const otherTicket = await createTestTicket(secondViewer, category.id, "Read guard other");

  const forgedAdminViewer = { ...firstViewer, role: "ADMIN" as const };
  const forgedList = await listTickets(forgedAdminViewer, { page: 1, pageSize: 100 });
  assert.ok(forgedList.tickets.length > 0);
  assert.ok(forgedList.tickets.every((ticket) => ticket.creator.id === firstUser.id));
  assert.equal(await getTicketDetail(forgedAdminViewer, otherTicket.id), null);

  const forgedDetail = await getTicketDetail(forgedAdminViewer, ownTicket.id);
  assert.ok(forgedDetail);
  assert.equal(forgedDetail.permissions.canAssign, false);
  assert.equal(forgedDetail.permissions.canChangeStatus, false);
  assert.equal(forgedDetail.permissions.canChangePriority, false);
  assert.equal(forgedDetail.permissions.canChangeCategory, false);

  // The support viewer object still says SUPPORT_AGENT after the database
  // account is demoted to USER and must not retain all-ticket read access.
  await prisma.user.update({ where: { id: support.id }, data: { role: "USER" } });
  const staleSupportList = await listTickets(supportViewer, { page: 1, pageSize: 100 });
  assert.ok(staleSupportList.tickets.every((ticket) => ticket.creator.id === support.id));
  assert.equal(await getTicketDetail(supportViewer, otherTicket.id), null);

  await prisma.user.update({ where: { id: firstUser.id }, data: { isActive: false } });
  await assert.rejects(
    () => listTickets(firstViewer, { page: 1, pageSize: 20 }),
    AuthenticationRequiredError,
  );
  await assert.rejects(
    () => getTicketDetail(firstViewer, ownTicket.id),
    AuthenticationRequiredError,
  );
  await assert.rejects(() => listTicketCategories(firstViewer), AuthenticationRequiredError);

  const missingViewer = { ...firstViewer, id: "missing-user-id" };
  await assert.rejects(
    () => listTickets(missingViewer, { page: 1, pageSize: 20 }),
    AuthenticationRequiredError,
  );
});

test("status changes enforce transitions, timestamps and no-op history rules", async () => {
  const creator = await createUser("USER", "status-creator");
  const support = await createUser("SUPPORT_AGENT", "status-support");
  const category = await createCategory("status");
  const creatorViewer = await viewerFor(creator.id);
  const supportViewer = await viewerFor(support.id);
  const ticket = await createTestTicket(creatorViewer, category.id, "Status ticket");

  const inProgress = await changeTicketStatus(supportViewer, ticket.id, "IN_PROGRESS");
  assert.equal(inProgress.status, "IN_PROGRESS");
  assert.equal(inProgress.resolvedAt, null);
  assert.equal(inProgress.closedAt, null);

  const resolved = await changeTicketStatus(supportViewer, ticket.id, "RESOLVED");
  assert.equal(resolved.status, "RESOLVED");
  assert.ok(resolved.resolvedAt);
  assert.equal(resolved.closedAt, null);
  const firstResolvedAt = resolved.resolvedAt;

  const closed = await changeTicketStatus(supportViewer, ticket.id, "CLOSED");
  assert.equal(closed.status, "CLOSED");
  assert.ok(closed.closedAt);
  assert.equal(closed.resolvedAt?.getTime(), firstResolvedAt.getTime());

  const reopened = await changeTicketStatus(supportViewer, ticket.id, "OPEN");
  assert.equal(reopened.status, "OPEN");
  assert.equal(reopened.closedAt, null);
  assert.equal(reopened.resolvedAt, null);

  await assert.rejects(
    () => changeTicketStatus(supportViewer, ticket.id, "RESOLVED"),
    isTicketError("INVALID_TRANSITION"),
  );

  const beforeNoop = await historyFor(ticket.id);
  await changeTicketStatus(supportViewer, ticket.id, "OPEN");
  assert.equal((await historyFor(ticket.id)).length, beforeNoop.length);

  const history = await historyFor(ticket.id);
  assert.deepEqual(
    history.map((entry) => `${entry.fromValue}->${entry.toValue}`),
    [
      "null->OPEN",
      "OPEN->IN_PROGRESS",
      "IN_PROGRESS->RESOLVED",
      "RESOLVED->CLOSED",
      "CLOSED->OPEN",
    ],
  );

  // Re-resolving after a reopen starts a fresh resolution cycle and keeps all
  // previous history entries intact.
  await new Promise((resolve) => setTimeout(resolve, 25));
  const secondInProgress = await changeTicketStatus(supportViewer, ticket.id, "IN_PROGRESS");
  assert.equal(secondInProgress.resolvedAt, null);
  assert.equal(secondInProgress.closedAt, null);

  const secondResolved = await changeTicketStatus(supportViewer, ticket.id, "RESOLVED");
  assert.equal(secondResolved.status, "RESOLVED");
  assert.ok(secondResolved.resolvedAt);
  assert.ok(secondResolved.resolvedAt.getTime() > firstResolvedAt.getTime());
  assert.equal(secondResolved.closedAt, null);

  const historyAfterResolve = await historyFor(ticket.id);
  assert.deepEqual(
    historyAfterResolve.map((entry) => `${entry.fromValue}->${entry.toValue}`),
    [
      "null->OPEN",
      "OPEN->IN_PROGRESS",
      "IN_PROGRESS->RESOLVED",
      "RESOLVED->CLOSED",
      "CLOSED->OPEN",
      "OPEN->IN_PROGRESS",
      "IN_PROGRESS->RESOLVED",
    ],
  );
  const resolutionEvents = historyAfterResolve.filter(
    (entry) =>
      entry.action === TICKET_HISTORY_ACTIONS.TICKET_STATUS_CHANGED && entry.toValue === "RESOLVED",
  );
  assert.equal(resolutionEvents.length, 2);
  assert.ok(resolutionEvents[1].createdAt.getTime() >= resolutionEvents[0].createdAt.getTime());
});

test("priority and category changes are history-backed and category changes require an active category", async () => {
  const creator = await createUser("USER", "change-creator");
  const support = await createUser("SUPPORT_AGENT", "change-support");
  const firstCategory = await createCategory("change-first");
  const secondCategory = await createCategory("change-second");
  const inactiveCategory = await createCategory("change-inactive", false);
  const creatorViewer = await viewerFor(creator.id);
  const supportViewer = await viewerFor(support.id);
  const ticket = await createTestTicket(creatorViewer, firstCategory.id, "Change ticket");

  const high = await changeTicketPriority(supportViewer, ticket.id, "HIGH");
  assert.equal(high.priority, "HIGH");

  const beforeNoop = await historyFor(ticket.id);
  await changeTicketPriority(supportViewer, ticket.id, "HIGH");
  assert.equal((await historyFor(ticket.id)).length, beforeNoop.length);

  await changeTicketCategory(supportViewer, ticket.id, secondCategory.id);
  await assert.rejects(
    () => changeTicketCategory(supportViewer, ticket.id, inactiveCategory.id),
    isTicketError("INVALID_CATEGORY"),
  );

  // Deactivating the current category must not remove it from the ticket, and
  // re-submitting the same value remains a no-op.
  await prisma.ticketCategory.update({
    where: { id: secondCategory.id },
    data: { isActive: false },
  });

  const detail = await getTicketDetail(creatorViewer, ticket.id);
  assert.equal(detail?.ticket.category.id, secondCategory.id);

  const beforeInactiveNoop = await historyFor(ticket.id);
  const same = await changeTicketCategory(supportViewer, ticket.id, secondCategory.id);
  assert.equal(same.categoryId, secondCategory.id);
  assert.equal((await historyFor(ticket.id)).length, beforeInactiveNoop.length);

  const categoryHistory = (await historyFor(ticket.id)).filter(
    (entry) => entry.action === TICKET_HISTORY_ACTIONS.TICKET_CATEGORY_CHANGED,
  );
  assert.equal(categoryHistory.length, 1);
  assert.equal(categoryHistory[0].fromValue, firstCategory.id);
  assert.equal(categoryHistory[0].toValue, secondCategory.id);
});

test("assignment only accepts active support agents and can be cleared", async () => {
  const creator = await createUser("USER", "assign-creator");
  const support = await createUser("SUPPORT_AGENT", "assign-actor");
  const agent = await createUser("SUPPORT_AGENT", "assign-agent");
  const inactiveAgent = await createUser("SUPPORT_AGENT", "assign-inactive", false);
  const admin = await createUser("ADMIN", "assign-admin");
  const category = await createCategory("assign");
  const creatorViewer = await viewerFor(creator.id);
  const supportViewer = await viewerFor(support.id);
  const ticket = await createTestTicket(creatorViewer, category.id, "Assignment ticket");

  const assigned = await assignTicket(supportViewer, ticket.id, agent.id);
  assert.equal(assigned.assigneeId, agent.id);

  const beforeNoop = await historyFor(ticket.id);
  await assignTicket(supportViewer, ticket.id, agent.id);
  assert.equal((await historyFor(ticket.id)).length, beforeNoop.length);

  await assert.rejects(
    () => assignTicket(supportViewer, ticket.id, inactiveAgent.id),
    isTicketError("INVALID_ASSIGNEE"),
  );
  await assert.rejects(
    () => assignTicket(supportViewer, ticket.id, admin.id),
    isTicketError("INVALID_ASSIGNEE"),
  );

  const cleared = await assignTicket(supportViewer, ticket.id, null);
  assert.equal(cleared.assigneeId, null);

  const beforeClearNoop = await historyFor(ticket.id);
  await assignTicket(supportViewer, ticket.id, null);
  assert.equal((await historyFor(ticket.id)).length, beforeClearNoop.length);

  await assignTicket(supportViewer, ticket.id, agent.id);
  await prisma.user.update({ where: { id: agent.id }, data: { isActive: false } });

  const detail = await getTicketDetail(supportViewer, ticket.id);
  assert.equal(detail?.ticket.assignee?.id, agent.id);

  // Re-submitting the existing inactive assignment is a no-op, not an error.
  const beforeInactiveNoop = await historyFor(ticket.id);
  const unchanged = await assignTicket(supportViewer, ticket.id, agent.id);
  assert.equal(unchanged.assigneeId, agent.id);
  assert.equal((await historyFor(ticket.id)).length, beforeInactiveNoop.length);
});

test("forged or stale viewers cannot mutate tickets", async () => {
  const creator = await createUser("USER", "guard-creator");
  const actor = await createUser("USER", "guard-actor");
  const support = await createUser("SUPPORT_AGENT", "guard-support");
  const category = await createCategory("guard");
  const creatorViewer = await viewerFor(creator.id);
  const actorViewer = await viewerFor(actor.id);
  const staleSupportViewer = await viewerFor(support.id);
  const ticket = await createTestTicket(creatorViewer, category.id, "Guard ticket");

  const forgedViewer = { ...actorViewer, role: "ADMIN" as const };
  await assert.rejects(
    () => changeTicketPriority(forgedViewer, ticket.id, "URGENT"),
    isTicketError("FORBIDDEN"),
  );

  await assert.rejects(
    () => changeTicketStatus(creatorViewer, ticket.id, "IN_PROGRESS"),
    PermissionDeniedError,
  );

  // The viewer object still says SUPPORT_AGENT, but the database account is inactive.
  await prisma.user.update({ where: { id: support.id }, data: { isActive: false } });
  await assert.rejects(
    () => assignTicket(staleSupportViewer, ticket.id, null),
    isTicketError("FORBIDDEN"),
  );
});

test("category listing reports active state and translations without leaking unrelated data", async () => {
  const viewerUser = await createUser("USER", "listing");
  const viewer = await viewerFor(viewerUser.id);
  const category = await createCategory("listing");
  const inactiveCategory = await createCategory("listing-inactive", false);
  const categories = await listTicketCategories(viewer);
  const found = categories.find((entry) => entry.id === category.id);

  assert.ok(found);
  assert.equal(found.slug, `phase6-listing-${suffix}`);
  assert.deepEqual(
    found.translations.map((translation) => translation.locale),
    ["en", "fa"],
  );
  assert.equal("passwordHash" in found, false);

  const activeCategories = await listTicketCategories(viewer, { activeOnly: true });
  assert.ok(activeCategories.some((entry) => entry.id === category.id));
  assert.equal(
    activeCategories.some((entry) => entry.id === inactiveCategory.id),
    false,
  );
});

test("permission catalog includes explicit ticket permissions and no wildcard", () => {
  assert.ok(ALL_PERMISSIONS.includes(PERMISSIONS.TICKETS_CREATE));
  assert.ok(ALL_PERMISSIONS.includes(PERMISSIONS.TICKETS_READ_ALL));
  assert.equal(can("USER", PERMISSIONS.TICKETS_READ_ALL), false);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.TICKETS_READ_ALL), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.TICKETS_READ_OWN), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.TICKETS_ASSIGN), true);
  assert.equal(can("ADMIN", PERMISSIONS.TICKETS_CHANGE_STATUS), true);
});

test("ticket history action catalog is stable", () => {
  const actions: TicketHistoryAction[] = [
    TICKET_HISTORY_ACTIONS.TICKET_CREATED,
    TICKET_HISTORY_ACTIONS.TICKET_ASSIGNED,
    TICKET_HISTORY_ACTIONS.TICKET_STATUS_CHANGED,
    TICKET_HISTORY_ACTIONS.TICKET_PRIORITY_CHANGED,
    TICKET_HISTORY_ACTIONS.TICKET_CATEGORY_CHANGED,
  ];
  assert.deepEqual(actions, [
    "TICKET_CREATED",
    "TICKET_ASSIGNED",
    "TICKET_STATUS_CHANGED",
    "TICKET_PRIORITY_CHANGED",
    "TICKET_CATEGORY_CHANGED",
  ]);
});

test("a full year counter rejects allocation beyond 999999", async () => {
  const year = 9876;
  const existing = await prisma.ticketNumberCounter.findUnique({
    where: { year },
    select: { year: true },
  });

  assert.equal(
    existing,
    null,
    "test counter year 9876 must be unused; refusing to overwrite existing data",
  );

  let created = false;

  try {
    await prisma.ticketNumberCounter.create({
      data: { year, lastNumber: 999_999 },
    });
    created = true;

    const next = await runSerializableTransaction((tx) => allocateTicketNumber(tx, year));
    assert.equal(next, null);
  } finally {
    if (created) {
      await prisma.ticketNumberCounter.delete({ where: { year } });
    }
  }
});
