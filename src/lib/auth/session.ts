import { getServerSession } from "next-auth";
import { cache } from "react";

import { authOptions } from "@/lib/auth/options";
import { loadViewerById, type Viewer } from "@/lib/auth/viewer";

/**
 * Resolves the current viewer for one request.
 *
 * The Auth.js session is used only as an identity hint (`user.id`). The role
 * and account status always come from PostgreSQL, so role changes and account
 * deactivation take effect immediately even with an existing valid JWT.
 *
 * `cache` deduplicates the lookup across layouts, pages and Server Actions
 * within the same request.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  return loadViewerById(userId);
});
