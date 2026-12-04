import type { OtpChannel } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";

const authUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  passwordHash: true,
} as const;

export async function findUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: { email },
    select: authUserSelect,
  });
}

export async function findActiveUserByIdentifier(identifier: string, channel: OtpChannel) {
  return prisma.user.findFirst({
    where: {
      isActive: true,
      ...(channel === "EMAIL" ? { email: identifier } : { phone: identifier }),
    },
    select: authUserSelect,
  });
}

export async function findActiveUserIdByIdentifier(identifier: string, channel: OtpChannel) {
  return prisma.user.findFirst({
    where: {
      isActive: true,
      ...(channel === "EMAIL" ? { email: identifier } : { phone: identifier }),
    },
    select: { id: true },
  });
}
