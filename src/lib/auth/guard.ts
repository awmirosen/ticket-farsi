import { redirect } from "next/navigation";

import { AuthenticationRequiredError, assertCan } from "@/lib/auth/authorization";
import { can, type Permission } from "@/lib/auth/permissions";
import { getViewer } from "@/lib/auth/session";
import type { Viewer } from "@/lib/auth/viewer";

/** Authentication guard for pages. */
export async function requireViewerForPage(): Promise<Viewer> {
  const viewer = await getViewer();

  if (!viewer) {
    redirect("/login");
  }

  return viewer;
}

/**
 * Permission guard for Server Components.
 *
 * Rendering a 403 page is the approved UI behavior; the authorization decision
 * itself is made here against the database-backed viewer.
 */
export async function requirePermissionForPage(permission: Permission): Promise<Viewer> {
  const viewer = await getViewer();

  if (!viewer) {
    redirect("/login");
  }

  if (!can(viewer.role, permission)) {
    redirect("/forbidden");
  }

  return viewer;
}

/**
 * Authentication guard for Server Actions.
 *
 * Used when the required permission depends on validated input. Authentication
 * must still run before any input validation so unauthenticated callers never
 * reach parsing or business logic.
 */
export async function requireAuthenticatedViewerForAction(): Promise<Viewer> {
  const viewer = await getViewer();

  if (!viewer) {
    throw new AuthenticationRequiredError();
  }

  return viewer;
}

/**
 * Permission guard for Server Actions.
 *
 * Throws typed errors instead of redirecting so actions can return a localized
 * error state. Services re-check the actor inside their transaction.
 */
export async function requirePermissionForAction(permission: Permission): Promise<Viewer> {
  const viewer = await getViewer();
  return assertCan(viewer, permission);
}
