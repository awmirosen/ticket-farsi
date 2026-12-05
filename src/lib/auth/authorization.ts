import { can, type Permission } from "@/lib/auth/permissions";
import type { Viewer } from "@/lib/auth/viewer";

export class AuthenticationRequiredError extends Error {
  readonly code = "UNAUTHENTICATED";

  constructor() {
    super("Authentication is required");
    this.name = "AuthenticationRequiredError";
  }
}

export class PermissionDeniedError extends Error {
  readonly code = "FORBIDDEN";

  constructor() {
    super("Permission denied");
    this.name = "PermissionDeniedError";
  }
}

/**
 * Pure authorization guard used by Server Actions and services.
 *
 * Missing/inactive viewers are rejected before permissions are considered.
 * The viewer must already have been loaded from the database.
 */
export function assertCan(viewer: Viewer | null, permission: Permission): Viewer {
  if (!viewer || !viewer.isActive) {
    throw new AuthenticationRequiredError();
  }

  if (!can(viewer.role, permission)) {
    throw new PermissionDeniedError();
  }

  return viewer;
}
