import type { Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";

/**
 * The viewer is always re-read from PostgreSQL for the current request.
 * The role stored in the Auth.js JWT is never used for authorization.
 */
export type Viewer = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
};

export const viewerSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
} as const;

/**
 * Resolves an authenticated user from the database.
 *
 * Returns null when the user does not exist or is inactive, so an existing
 * valid JWT cannot keep a deactivated or deleted account authenticated.
 */
export async function loadViewerById(userId: string): Promise<Viewer | null> {
  if (!userId) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: viewerSelect,
  });

  if (!user || !user.isActive) {
    return null;
  }

  return user;
}
