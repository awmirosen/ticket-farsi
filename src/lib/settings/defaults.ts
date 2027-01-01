import type { TicketPriority } from "@/generated/prisma/enums";

export const HELPDESK_SETTINGS_KEY = "helpdesk.settings";

export const TICKET_DEFAULT_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

export const HELPDESK_SETTINGS_LIMITS = {
  attachmentMaxFileSizeMb: { min: 1, max: 20 },
  attachmentMaxPerMessage: { min: 1, max: 10 },
  version: { min: 0, max: Number.MAX_SAFE_INTEGER },
} as const;

export type NotificationSettings = {
  ticketAssigned: boolean;
  publicReply: boolean;
  statusChanged: boolean;
  priorityChanged: boolean;
};

export type HelpdeskSettings = {
  ticketDefaultPriority: TicketPriority;
  attachmentMaxFileSizeMb: number;
  attachmentMaxPerMessage: number;
  notifications: NotificationSettings;
};

export const DEFAULT_HELPDESK_SETTINGS: HelpdeskSettings = {
  ticketDefaultPriority: "MEDIUM",
  attachmentMaxFileSizeMb: 10,
  attachmentMaxPerMessage: 5,
  notifications: {
    ticketAssigned: true,
    publicReply: true,
    statusChanged: true,
    priorityChanged: true,
  },
};

export function cloneDefaultSettings(): HelpdeskSettings {
  return {
    ...DEFAULT_HELPDESK_SETTINGS,
    notifications: { ...DEFAULT_HELPDESK_SETTINGS.notifications },
  };
}

export function isTicketPriority(value: unknown): value is TicketPriority {
  return (
    typeof value === "string" && (TICKET_DEFAULT_PRIORITIES as readonly string[]).includes(value)
  );
}
