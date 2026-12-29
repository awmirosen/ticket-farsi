import type { TicketStatus } from "@/generated/prisma/enums";

/**
 * Approved status transitions.
 *
 * CLOSED intentionally reopens to OPEN only. A no-op transition is handled by
 * the service before this table is consulted.
 */
export const TICKET_STATUS_TRANSITIONS: Readonly<Record<TicketStatus, readonly TicketStatus[]>> = {
  OPEN: ["IN_PROGRESS", "CLOSED"],
  IN_PROGRESS: ["WAITING_FOR_USER", "RESOLVED", "CLOSED"],
  WAITING_FOR_USER: ["IN_PROGRESS", "RESOLVED", "CLOSED"],
  RESOLVED: ["CLOSED", "IN_PROGRESS"],
  CLOSED: ["OPEN"],
};

export function canTransitionTicketStatus(from: TicketStatus, to: TicketStatus): boolean {
  return TICKET_STATUS_TRANSITIONS[from].includes(to);
}

export function getNextTicketStatuses(from: TicketStatus): readonly TicketStatus[] {
  return TICKET_STATUS_TRANSITIONS[from];
}

/**
 * Returns the timestamp update for a status transition.
 *
 * Resolution and closure timestamps describe the current lifecycle cycle:
 * - entering RESOLVED sets resolvedAt;
 * - RESOLVED -> CLOSED preserves resolvedAt and sets closedAt;
 * - leaving RESOLVED for work in progress clears resolvedAt;
 * - reopening a CLOSED ticket clears both timestamps for the new cycle.
 */
export function getTicketStatusTimestampUpdate(
  from: TicketStatus,
  to: TicketStatus,
  now: Date = new Date(),
): { resolvedAt?: Date | null; closedAt?: Date | null } {
  if (from === to) {
    return {};
  }

  const update: { resolvedAt?: Date | null; closedAt?: Date | null } = {};

  if (from === "CLOSED") {
    update.resolvedAt = null;
    update.closedAt = null;
    return update;
  }

  if (to === "RESOLVED") {
    update.resolvedAt = now;
  } else if (from === "RESOLVED" && to !== "CLOSED") {
    update.resolvedAt = null;
  }

  if (to === "CLOSED") {
    update.closedAt = now;
  }

  return update;
}
