import type { Prisma } from "@/generated/prisma/client";
import type { Role, TicketStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { ticketListSelect, type TicketListItem } from "@/lib/repositories/tickets";

export const DASHBOARD_RECENT_TICKETS_LIMIT = 5;

export const DASHBOARD_TICKET_STATUSES = [
  "OPEN",
  "IN_PROGRESS",
  "WAITING_FOR_USER",
  "RESOLVED",
  "CLOSED",
] as const satisfies readonly TicketStatus[];

export const DASHBOARD_ACTIVE_TICKET_STATUSES = [
  "OPEN",
  "IN_PROGRESS",
  "WAITING_FOR_USER",
] as const satisfies readonly TicketStatus[];

export type DashboardTicketStatusCounts = Record<TicketStatus, number>;

export type DashboardUserSummary = {
  total: number;
  active: number;
  inactive: number;
  byRole: Record<Role, number>;
};

function emptyTicketStatusCounts(): DashboardTicketStatusCounts {
  return {
    OPEN: 0,
    IN_PROGRESS: 0,
    WAITING_FOR_USER: 0,
    RESOLVED: 0,
    CLOSED: 0,
  };
}

function emptyRoleCounts(): Record<Role, number> {
  return {
    USER: 0,
    SUPPORT_AGENT: 0,
    ADMIN: 0,
  };
}

/**
 * Returns grouped ticket counts for the supplied scope.
 *
 * The caller must resolve the scope from the database-backed actor. No client
 * input reaches this filter.
 */
export async function getDashboardTicketStatusCounts(
  where: Prisma.TicketWhereInput,
): Promise<DashboardTicketStatusCounts> {
  const rows = await prisma.ticket.groupBy({
    by: ["status"],
    where,
    _count: { _all: true },
  });

  const counts = emptyTicketStatusCounts();
  for (const row of rows) {
    counts[row.status] = row._count._all;
  }

  return counts;
}

export async function countUnassignedActiveTickets(): Promise<number> {
  return prisma.ticket.count({
    where: {
      assigneeId: null,
      status: { in: [...DASHBOARD_ACTIVE_TICKET_STATUSES] },
    },
  });
}

export async function listDashboardRecentTickets(
  where: Prisma.TicketWhereInput,
  take: number = DASHBOARD_RECENT_TICKETS_LIMIT,
): Promise<TicketListItem[]> {
  return prisma.ticket.findMany({
    where,
    select: ticketListSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
  });
}

/**
 * Returns aggregate user counts only.
 *
 * This intentionally selects no user records or private fields. Role and active
 * state are grouped in a single query.
 */
export async function getDashboardUserSummary(): Promise<DashboardUserSummary> {
  const rows = await prisma.user.groupBy({
    by: ["role", "isActive"],
    _count: { _all: true },
  });

  const summary: DashboardUserSummary = {
    total: 0,
    active: 0,
    inactive: 0,
    byRole: emptyRoleCounts(),
  };

  for (const row of rows) {
    const count = row._count._all;
    summary.total += count;
    summary.byRole[row.role] += count;

    if (row.isActive) {
      summary.active += count;
    } else {
      summary.inactive += count;
    }
  }

  return summary;
}
