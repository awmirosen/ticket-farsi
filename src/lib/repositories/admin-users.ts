import type { Prisma } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";

/**
 * Safe user shape for administrative queries.
 *
 * passwordHash is deliberately absent from the select. No admin page, action,
 * service result or Server Action response can expose it through these queries.
 */
export type AdminUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export const adminUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type UserDbClient = Pick<Prisma.TransactionClient, "user">;

export async function listAdminUsers(input: {
  search: string;
  role?: Role;
  isActive?: boolean;
  page: number;
  pageSize: number;
}) {
  const where: Prisma.UserWhereInput = {};

  const search = input.search.trim();
  if (search.length > 0) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { phone: { contains: search, mode: "insensitive" } },
    ];
  }

  if (input.role) {
    where.role = input.role;
  }

  if (typeof input.isActive === "boolean") {
    where.isActive = input.isActive;
  }

  const skip = (input.page - 1) * input.pageSize;

  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      select: adminUserSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: input.pageSize,
    }),
    prisma.user.count({ where }),
  ]);

  return { users, total };
}

export async function findAdminUserById(id: string): Promise<AdminUser | null> {
  return prisma.user.findUnique({
    where: { id },
    select: adminUserSelect,
  });
}

export async function findAdminUserByIdWithClient(
  client: UserDbClient,
  id: string,
): Promise<AdminUser | null> {
  return client.user.findUnique({
    where: { id },
    select: adminUserSelect,
  });
}

export async function countActiveAdmins(): Promise<number> {
  return prisma.user.count({
    where: { role: "ADMIN", isActive: true },
  });
}

export async function countActiveAdminsWithClient(client: UserDbClient): Promise<number> {
  return client.user.count({
    where: { role: "ADMIN", isActive: true },
  });
}

export async function updateAdminUserIdentityWithClient(
  client: UserDbClient,
  id: string,
  data: { name: string; email: string; phone: string | null },
): Promise<AdminUser> {
  return client.user.update({
    where: { id },
    data: {
      name: data.name,
      email: data.email,
      phone: data.phone,
    },
    select: adminUserSelect,
  });
}

export async function updateAdminUserRoleWithClient(
  client: UserDbClient,
  id: string,
  role: Role,
): Promise<AdminUser> {
  return client.user.update({
    where: { id },
    data: { role },
    select: adminUserSelect,
  });
}

export async function updateAdminUserStatusWithClient(
  client: UserDbClient,
  id: string,
  isActive: boolean,
): Promise<AdminUser> {
  return client.user.update({
    where: { id },
    data: { isActive },
    select: adminUserSelect,
  });
}
