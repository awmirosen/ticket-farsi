import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import type { Role, TicketStatus } from "@/generated/prisma/enums";
import { AuthenticationRequiredError } from "@/lib/auth/authorization";
import { loadViewerById, type Viewer } from "@/lib/auth/viewer";
import { prisma } from "@/lib/db";
import { getDashboardOverview } from "@/lib/services/dashboard";
import { assertIsolatedTestDatabase } from "../support/test-database";

assertIsolatedTestDatabase();

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const createdUserIds: string[] = [];
const createdCategoryIds: string[] = [];
const createdTicketIds: string[] = [];

type UserSummarySnapshot = {
  total: number;
  active: number;
  inactive: number;
  byRole: Record<Role, number>;
};

let baselineUsers: UserSummarySnapshot;
let owner: Viewer;
let outsider: Viewer;
let agent: Viewer;
let admin: Viewer;
let inactiveUser: { id: string; name: string; email: string; role: Role };
let categoryId: string;
let ownTicketIds: string[] = [];
let outsiderTicketIds: string[] = [];
let assignedToAgentTicketIds: string[] = [];
let allTicketIds: string[] = [];

function isDashboardError(code: string) {
  return (error: unknown) => error instanceof AuthenticationRequiredError && error.code === code;
}

async function createUser(role: Role, label: string, isActive = true) {
  const user = await prisma.user.create({
    data: {
      name: `Phase8 ${label} ${suffix}`,
      email: `phase8-${label}-${suffix}@example.invalid`,
      role,
      isActive,
    },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });

  createdUserIds.push(user.id);
  return user;
}

async function viewerFor(userId: string): Promise<Viewer> {
  const viewer = await loadViewerById(userId);
  assert.ok(viewer, "expected the database-backed viewer to exist");
  return viewer;
}

let ticketCounter = 0;

async function createTicketDirect(input: {
  creatorId: string;
  assigneeId: string | null;
  status: TicketStatus;
  title: string;
}) {
  ticketCounter += 1;
  const ticket = await prisma.ticket.create({
    data: {
      number: `TF-DASH-${suffix}-${ticketCounter}`,
      title: input.title,
      description: `${input.title} description`,
      categoryId,
      creatorId: input.creatorId,
      assigneeId: input.assigneeId,
      status: input.status,
    },
    select: { id: true },
  });

  createdTicketIds.push(ticket.id);
  return ticket;
}

before(async () => {
  const baselineRows = await prisma.user.groupBy({
    by: ["role", "isActive"],
    _count: { _all: true },
  });

  baselineUsers = {
    total: 0,
    active: 0,
    inactive: 0,
    byRole: { USER: 0, SUPPORT_AGENT: 0, ADMIN: 0 },
  };

  for (const row of baselineRows) {
    const count = row._count._all;
    baselineUsers.total += count;
    baselineUsers.byRole[row.role] += count;
    if (row.isActive) {
      baselineUsers.active += count;
    } else {
      baselineUsers.inactive += count;
    }
  }

  const ownerRecord = await createUser("USER", "owner");
  const outsiderRecord = await createUser("USER", "outsider");
  const agentRecord = await createUser("SUPPORT_AGENT", "agent");
  const adminRecord = await createUser("ADMIN", "admin");
  const inactiveRecord = await createUser("USER", "inactive", false);

  owner = await viewerFor(ownerRecord.id);
  outsider = await viewerFor(outsiderRecord.id);
  agent = await viewerFor(agentRecord.id);
  admin = await viewerFor(adminRecord.id);
  inactiveUser = inactiveRecord;

  const category = await prisma.ticketCategory.create({
    data: {
      slug: `phase8-dashboard-${suffix}`,
      translations: {
        create: [
          { locale: "fa", name: `دسته ${suffix}` },
          { locale: "en", name: `Category ${suffix}` },
        ],
      },
    },
    select: { id: true },
  });
  categoryId = category.id;
  createdCategoryIds.push(category.id);

  const ownTickets = await Promise.all([
    createTicketDirect({
      creatorId: owner.id,
      assigneeId: agent.id,
      status: "OPEN",
      title: "Owner open ticket",
    }),
    createTicketDirect({
      creatorId: owner.id,
      assigneeId: agent.id,
      status: "IN_PROGRESS",
      title: "Owner in-progress ticket",
    }),
    createTicketDirect({
      creatorId: owner.id,
      assigneeId: null,
      status: "WAITING_FOR_USER",
      title: "Owner waiting ticket",
    }),
    createTicketDirect({
      creatorId: owner.id,
      assigneeId: agent.id,
      status: "RESOLVED",
      title: "Owner resolved ticket",
    }),
    createTicketDirect({
      creatorId: owner.id,
      assigneeId: null,
      status: "CLOSED",
      title: "Owner closed ticket",
    }),
  ]);

  const outsiderTickets = await Promise.all([
    createTicketDirect({
      creatorId: outsider.id,
      assigneeId: null,
      status: "OPEN",
      title: "Outsider open ticket",
    }),
    createTicketDirect({
      creatorId: outsider.id,
      assigneeId: agent.id,
      status: "CLOSED",
      title: "Outsider closed ticket",
    }),
  ]);

  ownTicketIds = ownTickets.map((ticket) => ticket.id);
  outsiderTicketIds = outsiderTickets.map((ticket) => ticket.id);
  assignedToAgentTicketIds = [
    ownTicketIds[0],
    ownTicketIds[1],
    ownTicketIds[3],
    outsiderTicketIds[1],
  ];
  allTicketIds = [...ownTicketIds, ...outsiderTicketIds];
});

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

test("USER dashboard counts only own tickets and ignores a forged ADMIN viewer role", async () => {
  const overview = await getDashboardOverview(owner);

  assert.equal(overview.role, "USER");
  assert.deepEqual(overview.statusCounts, {
    OPEN: 1,
    IN_PROGRESS: 1,
    WAITING_FOR_USER: 1,
    RESOLVED: 1,
    CLOSED: 1,
  });
  assert.equal(overview.recentTickets.length, 5);
  assert.deepEqual(
    overview.recentTickets.map((ticket) => ticket.id).sort(),
    [...ownTicketIds].sort(),
  );
  assert.equal(
    overview.recentTickets.some((ticket) => outsiderTicketIds.includes(ticket.id)),
    false,
  );
  assert.equal("systemStatusCounts" in overview, false);
  assert.equal("unassignedActiveCount" in overview, false);
  assert.equal("userSummary" in overview, false);

  const forged = await getDashboardOverview({ ...owner, role: "ADMIN" });
  assert.equal(forged.role, "USER");
  assert.deepEqual(forged.statusCounts, overview.statusCounts);
  assert.deepEqual(
    forged.recentTickets.map((ticket) => ticket.id).sort(),
    [...ownTicketIds].sort(),
  );
});

test("SUPPORT_AGENT dashboard shows assigned workload and no admin user summary", async () => {
  const overview = await getDashboardOverview(agent);

  assert.equal(overview.role, "SUPPORT_AGENT");
  assert.deepEqual(overview.assignedStatusCounts, {
    OPEN: 1,
    IN_PROGRESS: 1,
    WAITING_FOR_USER: 0,
    RESOLVED: 1,
    CLOSED: 1,
  });
  assert.deepEqual(overview.systemStatusCounts, {
    OPEN: 2,
    IN_PROGRESS: 1,
    WAITING_FOR_USER: 1,
    RESOLVED: 1,
    CLOSED: 2,
  });
  assert.equal(overview.unassignedActiveCount, 2);
  assert.equal(overview.recentAssignedTickets.length, assignedToAgentTicketIds.length);
  assert.deepEqual(
    overview.recentAssignedTickets.map((ticket) => ticket.id).sort(),
    [...assignedToAgentTicketIds].sort(),
  );
  assert.equal("userSummary" in overview, false);

  const downgraded = await getDashboardOverview({ ...agent, role: "USER" });
  assert.equal(downgraded.role, "SUPPORT_AGENT");
  assert.ok("systemStatusCounts" in downgraded);
  assert.equal("userSummary" in downgraded, false);
});

test("ADMIN dashboard returns aggregate ticket and user counts without private user fields", async () => {
  const overview = await getDashboardOverview(admin);

  assert.equal(overview.role, "ADMIN");
  assert.deepEqual(overview.systemStatusCounts, {
    OPEN: 2,
    IN_PROGRESS: 1,
    WAITING_FOR_USER: 1,
    RESOLVED: 1,
    CLOSED: 2,
  });
  assert.equal(overview.unassignedActiveCount, 2);
  assert.equal(overview.recentTickets.length, 5);
  assert.equal(
    overview.recentTickets.every((ticket) => allTicketIds.includes(ticket.id)),
    true,
  );

  assert.deepEqual(overview.userSummary, {
    total: baselineUsers.total + 5,
    active: baselineUsers.active + 4,
    inactive: baselineUsers.inactive + 1,
    byRole: {
      USER: baselineUsers.byRole.USER + 3,
      SUPPORT_AGENT: baselineUsers.byRole.SUPPORT_AGENT + 1,
      ADMIN: baselineUsers.byRole.ADMIN + 1,
    },
  });
  assert.deepEqual(Object.keys(overview.userSummary).sort(), [
    "active",
    "byRole",
    "inactive",
    "total",
  ]);

  const serializedSummary = JSON.stringify(overview.userSummary);
  assert.equal(serializedSummary.includes("@example.invalid"), false);
  assert.equal(serializedSummary.includes("Phase8"), false);
  assert.equal(serializedSummary.includes("passwordHash"), false);
});

test("dashboard revalidates the active database actor", async () => {
  const staleInactiveViewer: Viewer = {
    id: inactiveUser.id,
    name: inactiveUser.name,
    email: inactiveUser.email,
    role: inactiveUser.role,
    isActive: true,
  };

  await assert.rejects(
    getDashboardOverview(staleInactiveViewer),
    isDashboardError("UNAUTHENTICATED"),
  );
  await assert.rejects(
    getDashboardOverview({
      id: `missing-${suffix}`,
      name: "Missing",
      email: `missing-${suffix}@example.invalid`,
      role: "ADMIN",
      isActive: true,
    }),
    isDashboardError("UNAUTHENTICATED"),
  );
  await assert.rejects(
    getDashboardOverview({ ...owner, id: "   " }),
    isDashboardError("UNAUTHENTICATED"),
  );
});
