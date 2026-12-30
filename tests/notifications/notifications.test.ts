import assert from "node:assert/strict";
import { after, test } from "node:test";

import type { Role } from "@/generated/prisma/enums";
import { AuthenticationRequiredError } from "@/lib/auth/authorization";
import { loadViewerById, type Viewer } from "@/lib/auth/viewer";
import { prisma } from "@/lib/db";
import { notificationRecipients } from "@/lib/notifications/recipients";
import { createInternalNote, createPublicMessage } from "@/lib/services/messages";
import {
  NotificationError,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/services/notifications";
import {
  assignTicket,
  changeTicketCategory,
  changeTicketPriority,
  changeTicketStatus,
  createTicket,
  toTicketErrorCode,
} from "@/lib/services/tickets";
import {
  listNotificationsInputSchema,
  markNotificationReadSchema,
} from "@/lib/validation/notifications";
import { assertIsolatedTestDatabase } from "../support/test-database";

assertIsolatedTestDatabase();

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const createdUserIds: string[] = [];
const createdCategoryIds: string[] = [];
const createdTicketIds: string[] = [];

async function createUser(role: Role, label: string, isActive = true) {
  const user = await prisma.user.create({
    data: {
      name: `Phase9 ${label} ${suffix}`,
      email: `phase9-${label}-${suffix}@example.invalid`,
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

async function createCategory(label: string) {
  const category = await prisma.ticketCategory.create({
    data: {
      slug: `phase9-${label}-${suffix}`,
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

function notificationsFor(ticketId: string, type?: string) {
  return prisma.notification.findMany({
    where: { ticketId, ...(type ? { type: type as never } : {}) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

function isTicketError(code: string) {
  return (error: unknown) => error instanceof Error && toTicketErrorCode(error) === code;
}

after(async () => {
  if (createdUserIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actorId: { in: createdUserIds } },
          { entityId: { in: [...createdUserIds, ...createdTicketIds] } },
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

test("notification schemas reject recipient injection and recipient helper deduplicates", () => {
  assert.equal(
    markNotificationReadSchema.safeParse({ notificationId: "notification-1" }).success,
    true,
  );

  for (const extra of ["userId", "recipientId", "ticketId", "isRead", "type"]) {
    assert.equal(
      markNotificationReadSchema.safeParse({
        notificationId: "notification-1",
        [extra]: "override",
      }).success,
      false,
      `mark-read schema must reject ${extra}`,
    );
  }

  assert.equal(listNotificationsInputSchema.safeParse({ page: 0, pageSize: 20 }).success, false);
  assert.equal(listNotificationsInputSchema.safeParse({ page: 1, pageSize: 101 }).success, false);

  assert.deepEqual(notificationRecipients(["user-a", "user-b", "user-a", null], "user-a"), [
    "user-b",
  ]);
  assert.deepEqual(notificationRecipients([], "user-a"), []);
  assert.deepEqual(notificationRecipients(["user-b", "user-c"], "user-a"), ["user-b", "user-c"]);
});

test("ticket creation creates no notifications and assignment notifies only the new agent", async () => {
  const creator = await createUser("USER", "assign-creator");
  const actor = await createUser("SUPPORT_AGENT", "assign-actor");
  const agentA = await createUser("SUPPORT_AGENT", "assign-agent-a");
  const agentB = await createUser("SUPPORT_AGENT", "assign-agent-b");
  const inactiveAgent = await createUser("SUPPORT_AGENT", "assign-agent-inactive", false);
  const category = await createCategory("assign");
  const creatorViewer = await viewerFor(creator.id);
  const actorViewer = await viewerFor(actor.id);

  const ticket = await createTestTicket(
    creatorViewer,
    category.id,
    "Assignment notification ticket",
  );
  assert.equal(await prisma.notification.count({ where: { ticketId: ticket.id } }), 0);

  await assignTicket(actorViewer, ticket.id, agentA.id);
  let notifications = await notificationsFor(ticket.id);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].userId, agentA.id);
  assert.equal(notifications[0].type, "TICKET_ASSIGNED");
  assert.equal(notifications[0].isRead, false);
  assert.deepEqual(notifications[0].payload, { ticketNumber: ticket.number });

  // Re-submitting the same assignment is a no-op and creates no notification.
  await assignTicket(actorViewer, ticket.id, agentA.id);
  assert.equal((await notificationsFor(ticket.id)).length, 1);

  // A failed assignment to an inactive or non-agent user creates nothing.
  await assert.rejects(
    () => assignTicket(actorViewer, ticket.id, inactiveAgent.id),
    isTicketError("INVALID_ASSIGNEE"),
  );
  await assert.rejects(
    () => assignTicket(actorViewer, ticket.id, creator.id),
    isTicketError("INVALID_ASSIGNEE"),
  );
  assert.equal((await notificationsFor(ticket.id)).length, 1);

  // Reassignment notifies only the newly assigned agent, not the previous one.
  await assignTicket(actorViewer, ticket.id, agentB.id);
  notifications = await notificationsFor(ticket.id);
  assert.equal(notifications.length, 2);
  assert.equal(notifications[1].userId, agentB.id);
  assert.equal(notifications[1].type, "TICKET_ASSIGNED");
  assert.equal(notifications.filter((item) => item.userId === agentA.id).length, 1);

  // Clearing the assignment has no recipient.
  await assignTicket(actorViewer, ticket.id, null);
  assert.equal((await notificationsFor(ticket.id)).length, 2);

  // Assigning the acting agent to themselves never self-notifies.
  await assignTicket(actorViewer, ticket.id, actor.id);
  assert.equal((await notificationsFor(ticket.id)).length, 2);

  const serialized = JSON.stringify(await notificationsFor(ticket.id));
  for (const forbidden of ["Assignment notification ticket", "description", creator.email]) {
    assert.equal(serialized.includes(forbidden), false);
  }
});

test("public replies notify creator and assignee without self or internal-note notifications", async () => {
  const creator = await createUser("USER", "reply-creator");
  const assignee = await createUser("SUPPORT_AGENT", "reply-assignee");
  const otherAgent = await createUser("SUPPORT_AGENT", "reply-other-agent");
  const admin = await createUser("ADMIN", "reply-admin");
  const category = await createCategory("reply");
  const creatorViewer = await viewerFor(creator.id);
  const assigneeViewer = await viewerFor(assignee.id);
  const otherAgentViewer = await viewerFor(otherAgent.id);
  const adminViewer = await viewerFor(admin.id);

  const ticket = await createTestTicket(creatorViewer, category.id, "Reply notification ticket");
  await assignTicket(adminViewer, ticket.id, assignee.id);
  assert.equal((await notificationsFor(ticket.id, "NEW_REPLY")).length, 0);

  const creatorMessage = await createPublicMessage(creatorViewer, {
    ticketId: ticket.id,
    body: "private body from creator",
  });
  let replies = await notificationsFor(ticket.id, "NEW_REPLY");
  assert.equal(replies.length, 1);
  assert.equal(replies[0].userId, assignee.id);
  assert.equal(replies[0].type, "NEW_REPLY");

  await createPublicMessage(assigneeViewer, {
    ticketId: ticket.id,
    body: "private body from assignee",
  });
  replies = await notificationsFor(ticket.id, "NEW_REPLY");
  assert.equal(replies.length, 2);
  assert.equal(replies.filter((item) => item.userId === assignee.id).length, 1);
  assert.equal(replies.filter((item) => item.userId === creator.id).length, 1);

  // A third-party support agent notifies both creator and assignee, not themselves.
  await createPublicMessage(otherAgentViewer, {
    ticketId: ticket.id,
    body: "private body from other agent",
  });
  replies = await notificationsFor(ticket.id, "NEW_REPLY");
  assert.equal(replies.length, 4);
  assert.equal(replies.filter((item) => item.userId === creator.id).length, 2);
  assert.equal(replies.filter((item) => item.userId === assignee.id).length, 2);
  assert.equal(replies.filter((item) => item.userId === otherAgent.id).length, 0);

  await createPublicMessage(adminViewer, {
    ticketId: ticket.id,
    body: "private body from admin",
  });
  replies = await notificationsFor(ticket.id, "NEW_REPLY");
  assert.equal(replies.length, 6);
  assert.equal(replies.filter((item) => item.userId === creator.id).length, 3);
  assert.equal(replies.filter((item) => item.userId === assignee.id).length, 3);

  const totalBeforeInternal = await prisma.notification.count({ where: { ticketId: ticket.id } });
  const internal = await createInternalNote(assigneeViewer, {
    ticketId: ticket.id,
    body: "sensitive internal note body",
  });
  assert.equal(internal.type, "INTERNAL");
  assert.equal(
    await prisma.notification.count({ where: { ticketId: ticket.id } }),
    totalBeforeInternal,
  );
  assert.equal(
    (await notificationsFor(ticket.id, "NEW_REPLY")).length,
    6,
    "internal notes must never create reply notifications",
  );

  const serialized = JSON.stringify(await notificationsFor(ticket.id));
  for (const forbidden of [
    "private body from creator",
    "private body from assignee",
    "private body from other agent",
    "private body from admin",
    "sensitive internal note body",
    "Reply notification ticket",
    "Reply notification ticket description",
    creator.email,
    assignee.email,
  ]) {
    assert.equal(serialized.includes(forbidden), false);
  }
  assert.equal(creatorMessage.type, "PUBLIC");
});

test("status and priority changes notify creator and assignee while category changes do not", async () => {
  const creator = await createUser("USER", "change-creator");
  const assignee = await createUser("SUPPORT_AGENT", "change-assignee");
  const actor = await createUser("ADMIN", "change-actor");
  const category = await createCategory("change-a");
  const secondCategory = await createCategory("change-b");
  const creatorViewer = await viewerFor(creator.id);
  const assigneeViewer = await viewerFor(assignee.id);
  const actorViewer = await viewerFor(actor.id);

  const ticket = await createTestTicket(creatorViewer, category.id, "Status notification ticket");
  await assignTicket(actorViewer, ticket.id, assignee.id);
  const assignmentCount = await prisma.notification.count({ where: { ticketId: ticket.id } });
  assert.equal(assignmentCount, 1);

  // The assigned agent is the actor, so only the creator is notified.
  await changeTicketStatus(assigneeViewer, ticket.id, "IN_PROGRESS");
  let notifications = await notificationsFor(ticket.id);
  assert.equal(notifications.length, 2);
  assert.equal(notifications[1].userId, creator.id);
  assert.equal(notifications[1].type, "STATUS_CHANGED");

  // The assigned agent changes priority: actor excluded, creator notified.
  await changeTicketPriority(assigneeViewer, ticket.id, "HIGH");
  notifications = await notificationsFor(ticket.id);
  assert.equal(notifications.length, 3);
  assert.equal(notifications[2].userId, creator.id);
  assert.equal(notifications[2].type, "PRIORITY_CHANGED");

  // An admin change reaches both creator and assignee.
  await changeTicketStatus(actorViewer, ticket.id, "WAITING_FOR_USER");
  notifications = await notificationsFor(ticket.id);
  assert.equal(notifications.length, 5);
  const statusNotifications = notifications.filter((item) => item.type === "STATUS_CHANGED");
  assert.equal(statusNotifications.length, 3);
  assert.equal(statusNotifications.filter((item) => item.userId === creator.id).length, 2);
  assert.equal(statusNotifications.filter((item) => item.userId === assignee.id).length, 1);

  await changeTicketPriority(actorViewer, ticket.id, "URGENT");
  notifications = await notificationsFor(ticket.id);
  assert.equal(notifications.length, 7);
  const priorityNotifications = notifications.filter((item) => item.type === "PRIORITY_CHANGED");
  assert.equal(priorityNotifications.length, 3);
  assert.equal(priorityNotifications.filter((item) => item.userId === creator.id).length, 2);
  assert.equal(priorityNotifications.filter((item) => item.userId === assignee.id).length, 1);

  const beforeCategory = notifications.length;
  await changeTicketCategory(actorViewer, ticket.id, secondCategory.id);
  assert.equal((await notificationsFor(ticket.id)).length, beforeCategory);

  const beforeNoops = notifications.length;
  await changeTicketStatus(actorViewer, ticket.id, "WAITING_FOR_USER");
  await changeTicketPriority(actorViewer, ticket.id, "URGENT");
  await changeTicketCategory(actorViewer, ticket.id, secondCategory.id);
  assert.equal((await notificationsFor(ticket.id)).length, beforeNoops);

  // Creator and assignee being the same user must produce a single deduplicated notification.
  const selfTicket = await createTestTicket(assigneeViewer, category.id, "Self assignee ticket");
  await assignTicket(actorViewer, selfTicket.id, assignee.id);
  assert.equal(
    await prisma.notification.count({ where: { ticketId: selfTicket.id } }),
    1,
    "assignment itself notifies the assignee",
  );
  await changeTicketStatus(actorViewer, selfTicket.id, "IN_PROGRESS");
  const selfNotifications = await notificationsFor(selfTicket.id, "STATUS_CHANGED");
  assert.equal(selfNotifications.length, 1);
  assert.equal(selfNotifications[0].userId, assignee.id);
});

test("notification list, count and read operations are user-scoped and idempotent", async () => {
  const userA = await createUser("USER", "scope-a");
  const userB = await createUser("USER", "scope-b");
  const support = await createUser("SUPPORT_AGENT", "scope-support");
  const category = await createCategory("scope");
  const userAViewer = await viewerFor(userA.id);
  const userBViewer = await viewerFor(userB.id);
  const supportViewer = await viewerFor(support.id);

  const ticketA = await createTestTicket(userAViewer, category.id, "Scope ticket A");
  const ticketB = await createTestTicket(userBViewer, category.id, "Scope ticket B");

  await createPublicMessage(supportViewer, { ticketId: ticketA.id, body: "reply A" });
  await changeTicketStatus(supportViewer, ticketA.id, "IN_PROGRESS");
  await createPublicMessage(supportViewer, { ticketId: ticketB.id, body: "reply B" });

  const listA = await listNotifications(userAViewer, { page: 1, pageSize: 20 });
  assert.equal(listA.total, 2);
  assert.equal(listA.unreadCount, 2);
  assert.equal(listA.totalPages, 1);
  assert.ok(listA.notifications.every((item) => item.ticketId === ticketA.id));
  assert.deepEqual(listA.notifications.map((item) => item.type).sort(), [
    "NEW_REPLY",
    "STATUS_CHANGED",
  ]);

  const listB = await listNotifications(userBViewer, { page: 1, pageSize: 20 });
  assert.equal(listB.total, 1);
  assert.equal(listB.unreadCount, 1);
  assert.equal(listB.notifications[0].ticketId, ticketB.id);
  assert.equal(await getUnreadNotificationCount(userAViewer), 2);
  assert.equal(await getUnreadNotificationCount(userBViewer), 1);

  const notificationA = listA.notifications.find((item) => item.type === "NEW_REPLY");
  assert.ok(notificationA);

  // Cross-user reads and mutations do not expose or change the notification.
  assert.equal(await markNotificationRead(userBViewer, notificationA.id), false);
  assert.equal(
    (await prisma.notification.findUniqueOrThrow({ where: { id: notificationA.id } })).isRead,
    false,
  );

  assert.equal(await markNotificationRead(userAViewer, notificationA.id), true);
  assert.equal(
    (await prisma.notification.findUniqueOrThrow({ where: { id: notificationA.id } })).isRead,
    true,
  );
  assert.equal(await markNotificationRead(userAViewer, notificationA.id), true);
  assert.equal(await getUnreadNotificationCount(userAViewer), 1);
  assert.equal(await getUnreadNotificationCount(userBViewer), 1);

  assert.equal(await markAllNotificationsRead(userAViewer), 1);
  assert.equal(await getUnreadNotificationCount(userAViewer), 0);
  assert.equal(await markAllNotificationsRead(userAViewer), 0);
  assert.equal(await getUnreadNotificationCount(userBViewer), 1);

  assert.equal(await markNotificationRead(userAViewer, "missing-notification"), false);
  await assert.rejects(
    () => markNotificationRead(userAViewer, "   "),
    (error: unknown) => error instanceof NotificationError && error.code === "INVALID_INPUT",
  );
  await assert.rejects(
    () => listNotifications(userAViewer, { page: 0, pageSize: 20 }),
    (error: unknown) => error instanceof NotificationError && error.code === "INVALID_INPUT",
  );
});

test("listing paginates and filters notifications whose ticket is no longer visible", async () => {
  const userA = await createUser("USER", "paginate-a");
  const userB = await createUser("USER", "paginate-b");
  const category = await createCategory("paginate");
  const userAViewer = await viewerFor(userA.id);
  const userBViewer = await viewerFor(userB.id);

  const ticketA = await createTestTicket(userAViewer, category.id, "Pagination own ticket");
  const ticketB = await createTestTicket(userBViewer, category.id, "Pagination other ticket");

  await prisma.notification.createMany({
    data: Array.from({ length: 21 }, (_, index) => ({
      userId: userA.id,
      type: "NEW_REPLY" as const,
      ticketId: ticketA.id,
      payload: { ticketNumber: ticketA.number, index },
    })),
  });
  const inaccessible = await prisma.notification.create({
    data: {
      userId: userA.id,
      type: "NEW_REPLY",
      ticketId: ticketB.id,
      payload: { ticketNumber: ticketB.number },
    },
    select: { id: true },
  });
  await prisma.notification.create({
    data: {
      userId: userB.id,
      type: "NEW_REPLY",
      ticketId: ticketB.id,
      payload: { ticketNumber: ticketB.number },
    },
  });

  const page1 = await listNotifications(userAViewer, { page: 1, pageSize: 20 });
  assert.equal(page1.total, 21);
  assert.equal(page1.totalPages, 2);
  assert.equal(page1.notifications.length, 20);
  assert.equal(page1.unreadCount, 21);
  assert.ok(page1.notifications.every((item) => item.ticketId === ticketA.id));
  assert.equal(
    page1.notifications.some((item) => item.id === inaccessible.id),
    false,
  );

  const page2 = await listNotifications(userAViewer, { page: 2, pageSize: 20 });
  assert.equal(page2.notifications.length, 1);
  assert.equal(
    page1.notifications.some((item) => item.id === page2.notifications[0].id),
    false,
  );

  // A forged role still uses the database role, so the inaccessible ticket stays hidden.
  const forgedAdminViewer = { ...userAViewer, role: "ADMIN" as const };
  const forgedList = await listNotifications(forgedAdminViewer, { page: 1, pageSize: 20 });
  assert.equal(forgedList.total, 21);
  assert.equal(forgedList.unreadCount, 21);
  assert.equal(
    forgedList.notifications.some((item) => item.id === inaccessible.id),
    false,
  );
  assert.equal(await markNotificationRead(forgedAdminViewer, inaccessible.id), false);
  assert.equal(await getUnreadNotificationCount(forgedAdminViewer), 21);
});

test("notification services revalidate the database-backed actor", async () => {
  const active = await createUser("USER", "guard-active");
  const inactive = await createUser("USER", "guard-inactive", false);
  const support = await createUser("SUPPORT_AGENT", "guard-support");
  const category = await createCategory("guard");
  const activeViewer = await viewerFor(active.id);
  const supportViewer = await viewerFor(support.id);
  const ticket = await createTestTicket(activeViewer, category.id, "Guard ticket");

  await createPublicMessage(supportViewer, { ticketId: ticket.id, body: "guard reply" });
  const notification = await prisma.notification.findFirstOrThrow({
    where: { userId: active.id, ticketId: ticket.id },
  });

  const staleInactiveViewer: Viewer = {
    id: inactive.id,
    name: "Stale",
    email: `stale-${suffix}@example.invalid`,
    role: "ADMIN",
    isActive: true,
  };

  await assert.rejects(
    () => listNotifications(staleInactiveViewer, { page: 1, pageSize: 20 }),
    AuthenticationRequiredError,
  );
  await assert.rejects(
    () => getUnreadNotificationCount(staleInactiveViewer),
    AuthenticationRequiredError,
  );
  await assert.rejects(
    () => markNotificationRead(staleInactiveViewer, notification.id),
    AuthenticationRequiredError,
  );
  await assert.rejects(
    () => markAllNotificationsRead(staleInactiveViewer),
    AuthenticationRequiredError,
  );
  await assert.rejects(
    () => listNotifications({ ...activeViewer, id: "missing-user" }, { page: 1, pageSize: 20 }),
    AuthenticationRequiredError,
  );
  await assert.rejects(
    () => getUnreadNotificationCount({ ...activeViewer, id: "   " }),
    AuthenticationRequiredError,
  );

  // The support agent is assigned, then demoted in the database before the reply.
  // The stale viewer still says SUPPORT_AGENT, but current DB role USER only
  // grants own-ticket scope, so the assigned ticket notification is inaccessible.
  const otherTicket = await createTestTicket(activeViewer, category.id, "Other guard ticket");
  await assignTicket(supportViewer, otherTicket.id, support.id);
  await prisma.user.update({ where: { id: support.id }, data: { role: "USER" } });
  await createPublicMessage(activeViewer, { ticketId: otherTicket.id, body: "other reply" });

  const otherNotification = await prisma.notification.findFirstOrThrow({
    where: { userId: support.id, ticketId: otherTicket.id },
  });
  const staleSupportList = await listNotifications(supportViewer, { page: 1, pageSize: 20 });
  assert.equal(staleSupportList.total, 0);
  assert.equal(staleSupportList.unreadCount, 0);
  assert.equal(await getUnreadNotificationCount(supportViewer), 0);
  assert.equal(await markNotificationRead(supportViewer, otherNotification.id), false);
  assert.equal(
    (await prisma.notification.findUniqueOrThrow({ where: { id: otherNotification.id } })).isRead,
    false,
  );
});
