import type { Role } from "@/generated/prisma/enums";

import { dummyPasswordHash, verifyPassword } from "@/lib/auth/password";
import { findUserByEmail } from "@/lib/repositories/users";
import { isWithinRateLimit } from "@/lib/security/rate-limit";
import { passwordLoginSchema } from "@/lib/validation/auth";

export const PASSWORD_LOGIN_LIMIT = 10;
export const PASSWORD_LOGIN_WINDOW_MS = 15 * 60 * 1000;

export type AuthenticatedUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

export async function authenticateWithPassword(
  email: string,
  password: string,
): Promise<AuthenticatedUser | null> {
  const parsed = passwordLoginSchema.safeParse({ email, password });
  if (!parsed.success) {
    return null;
  }

  const withinRateLimit = await isWithinRateLimit(
    `password:login:${parsed.data.email}`,
    PASSWORD_LOGIN_LIMIT,
    PASSWORD_LOGIN_WINDOW_MS,
  );
  if (!withinRateLimit) {
    return null;
  }

  const user = await findUserByEmail(parsed.data.email);
  const storedHash = user?.passwordHash ?? (await dummyPasswordHash);
  const passwordValid = await verifyPassword(parsed.data.password, storedHash);

  if (!user || !user.isActive || !user.passwordHash || !passwordValid) {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}
