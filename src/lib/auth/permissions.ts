import type { Role } from "@/generated/prisma/enums";

/**
 * Typed permission catalog.
 *
 * Permissions are intentionally explicit. There is no wildcard and no
 * database-backed permission table. Adding a permission is a code change that
 * must be reviewed together with the role mapping and its tests.
 */
export const PERMISSIONS = {
  USERS_READ: "users.read",
  USERS_UPDATE_IDENTITY: "users.updateIdentity",
  USERS_CHANGE_ROLE: "users.changeRole",
  USERS_ACTIVATE: "users.activate",
  USERS_DEACTIVATE: "users.deactivate",
  TICKETS_CREATE: "tickets.create",
  TICKETS_READ_OWN: "tickets.readOwn",
  TICKETS_READ_ALL: "tickets.readAll",
  TICKETS_ASSIGN: "tickets.assign",
  TICKETS_CHANGE_STATUS: "tickets.changeStatus",
  TICKETS_CHANGE_PRIORITY: "tickets.changePriority",
  TICKETS_CHANGE_CATEGORY: "tickets.changeCategory",
  MESSAGES_READ_PUBLIC: "messages.readPublic",
  MESSAGES_CREATE_PUBLIC: "messages.createPublic",
  MESSAGES_READ_INTERNAL: "messages.readInternal",
  MESSAGES_CREATE_INTERNAL: "messages.createInternal",
  AUDIT_READ: "audit.read",
  SETTINGS_READ: "settings.read",
  SETTINGS_UPDATE: "settings.update",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS = Object.values(PERMISSIONS) as readonly Permission[];

const MESSAGE_STAFF_PERMISSIONS = [
  PERMISSIONS.MESSAGES_READ_PUBLIC,
  PERMISSIONS.MESSAGES_CREATE_PUBLIC,
  PERMISSIONS.MESSAGES_READ_INTERNAL,
  PERMISSIONS.MESSAGES_CREATE_INTERNAL,
] as const;

const TICKET_MANAGEMENT_PERMISSIONS = [
  PERMISSIONS.TICKETS_CREATE,
  PERMISSIONS.TICKETS_READ_ALL,
  PERMISSIONS.TICKETS_ASSIGN,
  PERMISSIONS.TICKETS_CHANGE_STATUS,
  PERMISSIONS.TICKETS_CHANGE_PRIORITY,
  PERMISSIONS.TICKETS_CHANGE_CATEGORY,
  ...MESSAGE_STAFF_PERMISSIONS,
] as const;

/**
 * Static role-to-permission mapping.
 *
 * - USER: creates tickets and reads only their own tickets.
 * - SUPPORT_AGENT: creates tickets, reads own and all tickets, assigns tickets
 *   and changes status, priority and category. No user-management permissions.
 * - ADMIN: every explicit user-management and ticket permission.
 */
export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  USER: [
    PERMISSIONS.TICKETS_CREATE,
    PERMISSIONS.TICKETS_READ_OWN,
    PERMISSIONS.MESSAGES_READ_PUBLIC,
    PERMISSIONS.MESSAGES_CREATE_PUBLIC,
  ],
  SUPPORT_AGENT: [PERMISSIONS.TICKETS_READ_OWN, ...TICKET_MANAGEMENT_PERMISSIONS],
  ADMIN: [
    PERMISSIONS.USERS_READ,
    PERMISSIONS.USERS_UPDATE_IDENTITY,
    PERMISSIONS.USERS_CHANGE_ROLE,
    PERMISSIONS.USERS_ACTIVATE,
    PERMISSIONS.USERS_DEACTIVATE,
    PERMISSIONS.AUDIT_READ,
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.SETTINGS_UPDATE,
    PERMISSIONS.TICKETS_READ_OWN,
    ...TICKET_MANAGEMENT_PERMISSIONS,
  ],
};

/** Returns true only when the role explicitly grants the permission. */
export function can(role: Role, permission: Permission): boolean {
  const permissions = ROLE_PERMISSIONS[role];
  return permissions ? permissions.includes(permission) : false;
}
