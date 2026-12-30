import { AuthenticationRequiredError, PermissionDeniedError } from "@/lib/auth/authorization";
import { can, PERMISSIONS } from "@/lib/auth/permissions";
import type { Viewer } from "@/lib/auth/viewer";
import {
  countUnassignedActiveTickets,
  getDashboardTicketStatusCounts,
  getDashboardUserSummary,
  listDashboardRecentTickets,
  type DashboardTicketStatusCounts,
  type DashboardUserSummary,
} from "@/lib/repositories/dashboard";
import { findTicketActorById, type TicketListItem } from "@/lib/repositories/tickets";

export type UserDashboardOverview = {
  role: "USER";
  statusCounts: DashboardTicketStatusCounts;
  recentTickets: TicketListItem[];
};

export type SupportDashboardOverview = {
  role: "SUPPORT_AGENT";
  assignedStatusCounts: DashboardTicketStatusCounts;
  systemStatusCounts: DashboardTicketStatusCounts;
  unassignedActiveCount: number;
  recentAssignedTickets: TicketListItem[];
};

export type AdminDashboardOverview = {
  role: "ADMIN";
  systemStatusCounts: DashboardTicketStatusCounts;
  unassignedActiveCount: number;
  userSummary: DashboardUserSummary;
  recentTickets: TicketListItem[];
};

export type DashboardOverview =
  UserDashboardOverview | SupportDashboardOverview | AdminDashboardOverview;

/**
 * Re-reads the actor from PostgreSQL and chooses the dashboard scope from the
 * current database role. The role in a caller-supplied viewer or JWT is never
 * trusted for authorization.
 */
async function loadDashboardActor(actor: Viewer) {
  if (typeof actor?.id !== "string" || actor.id.trim().length === 0) {
    throw new AuthenticationRequiredError();
  }

  const current = await findTicketActorById(actor.id);

  if (!current || !current.isActive) {
    throw new AuthenticationRequiredError();
  }

  return current;
}

export async function getDashboardOverview(actor: Viewer): Promise<DashboardOverview> {
  const current = await loadDashboardActor(actor);

  if (can(current.role, PERMISSIONS.TICKETS_READ_ALL)) {
    if (current.role === "ADMIN") {
      if (!can(current.role, PERMISSIONS.USERS_READ)) {
        throw new PermissionDeniedError();
      }

      const [systemStatusCounts, unassignedActiveCount, userSummary, recentTickets] =
        await Promise.all([
          getDashboardTicketStatusCounts({}),
          countUnassignedActiveTickets(),
          getDashboardUserSummary(),
          listDashboardRecentTickets({}),
        ]);

      return {
        role: "ADMIN",
        systemStatusCounts,
        unassignedActiveCount,
        userSummary,
        recentTickets,
      };
    }

    const assignedScope = { assigneeId: current.id };
    const [assignedStatusCounts, systemStatusCounts, unassignedActiveCount, recentAssignedTickets] =
      await Promise.all([
        getDashboardTicketStatusCounts(assignedScope),
        getDashboardTicketStatusCounts({}),
        countUnassignedActiveTickets(),
        listDashboardRecentTickets(assignedScope),
      ]);

    return {
      role: "SUPPORT_AGENT",
      assignedStatusCounts,
      systemStatusCounts,
      unassignedActiveCount,
      recentAssignedTickets,
    };
  }

  if (can(current.role, PERMISSIONS.TICKETS_READ_OWN)) {
    const ownScope = { creatorId: current.id };
    const [statusCounts, recentTickets] = await Promise.all([
      getDashboardTicketStatusCounts(ownScope),
      listDashboardRecentTickets(ownScope),
    ]);

    return {
      role: "USER",
      statusCounts,
      recentTickets,
    };
  }

  throw new PermissionDeniedError();
}
