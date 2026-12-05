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
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS = Object.values(PERMISSIONS) as readonly Permission[];

/**
 * Static role-to-permission mapping.
 *
 * - USER: own account access only. No administrative permissions.
 * - SUPPORT_AGENT: no user-directory or user-management permissions.
 *   Ticket permissions are reserved for Phase 6.
 * - ADMIN: explicitly granted user-management permissions only.
 */
export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  USER: [],
  SUPPORT_AGENT: [],
  ADMIN: [
    PERMISSIONS.USERS_READ,
    PERMISSIONS.USERS_UPDATE_IDENTITY,
    PERMISSIONS.USERS_CHANGE_ROLE,
    PERMISSIONS.USERS_ACTIVATE,
    PERMISSIONS.USERS_DEACTIVATE,
  ],
};

/** Returns true only when the role explicitly grants the permission. */
export function can(role: Role, permission: Permission): boolean {
  const permissions = ROLE_PERMISSIONS[role];
  return permissions ? permissions.includes(permission) : false;
}
