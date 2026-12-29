/**
 * Stable ticket history action catalog.
 *
 * These strings are persisted in TicketHistory.action. Renaming an existing
 * value is a data migration, not a cosmetic change.
 */
export const TICKET_HISTORY_ACTIONS = {
  TICKET_CREATED: "TICKET_CREATED",
  TICKET_ASSIGNED: "TICKET_ASSIGNED",
  TICKET_STATUS_CHANGED: "TICKET_STATUS_CHANGED",
  TICKET_PRIORITY_CHANGED: "TICKET_PRIORITY_CHANGED",
  TICKET_CATEGORY_CHANGED: "TICKET_CATEGORY_CHANGED",
} as const;

export type TicketHistoryAction =
  (typeof TICKET_HISTORY_ACTIONS)[keyof typeof TICKET_HISTORY_ACTIONS];
