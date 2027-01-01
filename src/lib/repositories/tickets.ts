import type { Prisma } from "@/generated/prisma/client";
import type { Role, TicketPriority, TicketStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import type { TicketHistoryAction } from "@/lib/tickets/history";

export const ticketCategorySelect = {
  id: true,
  slug: true,
  isActive: true,
  sortOrder: true,
  translations: {
    select: { locale: true, name: true },
    orderBy: { locale: "asc" },
  },
} as const;

export const ticketListSelect = {
  id: true,
  number: true,
  title: true,
  status: true,
  priority: true,
  createdAt: true,
  updatedAt: true,
  category: { select: ticketCategorySelect },
  creator: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true } },
} as const;

export const ticketDetailSelect = {
  ...ticketListSelect,
  description: true,
  resolvedAt: true,
  closedAt: true,
  categoryId: true,
  creator: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true, role: true, isActive: true } },
} as const;

export const ticketHistorySelect = {
  id: true,
  action: true,
  fromValue: true,
  toValue: true,
  metadata: true,
  createdAt: true,
  actor: { select: { id: true, name: true } },
} as const;

export const ticketMutationSelect = {
  id: true,
  number: true,
  title: true,
  status: true,
  priority: true,
  categoryId: true,
  assigneeId: true,
  creatorId: true,
  resolvedAt: true,
  closedAt: true,
} as const;

export const assignableAgentSelect = {
  id: true,
  name: true,
} as const;

export type TicketCategoryRecord = Prisma.TicketCategoryGetPayload<{
  select: typeof ticketCategorySelect;
}>;

export type TicketListItem = Prisma.TicketGetPayload<{ select: typeof ticketListSelect }>;

export type TicketDetailRecord = Prisma.TicketGetPayload<{ select: typeof ticketDetailSelect }>;

export type TicketHistoryRecord = Prisma.TicketHistoryGetPayload<{
  select: typeof ticketHistorySelect;
}>;

export type TicketMutationRecord = Prisma.TicketGetPayload<{ select: typeof ticketMutationSelect }>;

export type AssignableAgent = {
  id: string;
  name: string;
};

export type TicketActor = {
  id: string;
  role: Role;
  isActive: boolean;
};

export async function findTicketActorById(userId: string): Promise<TicketActor | null> {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });
}

export async function findTicketActorWithClient(
  client: TicketDbClient,
  userId: string,
): Promise<TicketActor | null> {
  return client.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });
}

export type TicketDbClient = Prisma.TransactionClient;

export type TicketListFilters = {
  status?: TicketStatus;
  priority?: TicketPriority;
  categoryId?: string;
  page: number;
  pageSize: number;
};

export async function listTickets(input: TicketListFilters & { creatorId?: string }) {
  const where: Prisma.TicketWhereInput = {};

  if (input.creatorId) {
    where.creatorId = input.creatorId;
  }

  if (input.status) {
    where.status = input.status;
  }

  if (input.priority) {
    where.priority = input.priority;
  }

  if (input.categoryId) {
    where.categoryId = input.categoryId;
  }

  const skip = (input.page - 1) * input.pageSize;

  const [tickets, total] = await prisma.$transaction([
    prisma.ticket.findMany({
      where,
      select: ticketListSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: input.pageSize,
    }),
    prisma.ticket.count({ where }),
  ]);

  return { tickets, total };
}

export async function findTicketForViewer(input: {
  ticketId: string;
  creatorId?: string;
}): Promise<TicketDetailRecord | null> {
  return prisma.ticket.findFirst({
    where: {
      id: input.ticketId,
      ...(input.creatorId ? { creatorId: input.creatorId } : {}),
    },
    select: ticketDetailSelect,
  });
}

export async function findTicketForMutationWithClient(
  client: TicketDbClient,
  ticketId: string,
): Promise<TicketMutationRecord | null> {
  return client.ticket.findUnique({
    where: { id: ticketId },
    select: ticketMutationSelect,
  });
}

export async function listTicketHistory(ticketId: string): Promise<TicketHistoryRecord[]> {
  return prisma.ticketHistory.findMany({
    where: { ticketId },
    select: ticketHistorySelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export async function listTicketCategories(options?: {
  activeOnly?: boolean;
}): Promise<TicketCategoryRecord[]> {
  return prisma.ticketCategory.findMany({
    where: options?.activeOnly ? { isActive: true } : undefined,
    select: ticketCategorySelect,
    orderBy: [{ sortOrder: "asc" }, { slug: "asc" }],
  });
}

export async function findTicketCategoryByIdWithClient(
  client: TicketDbClient,
  categoryId: string,
): Promise<{ id: string; isActive: boolean } | null> {
  return client.ticketCategory.findUnique({
    where: { id: categoryId },
    select: { id: true, isActive: true },
  });
}

export async function listAssignableAgents(): Promise<AssignableAgent[]> {
  return prisma.user.findMany({
    where: { role: "SUPPORT_AGENT", isActive: true },
    select: assignableAgentSelect,
    orderBy: { name: "asc" },
  });
}

export async function findActiveSupportAgentWithClient(
  client: TicketDbClient,
  userId: string,
): Promise<{ id: string; name: string; role: Role; isActive: boolean } | null> {
  return client.user.findFirst({
    where: { id: userId, role: "SUPPORT_AGENT", isActive: true },
    select: { id: true, name: true, role: true, isActive: true },
  });
}

export async function findUserNamesByIds(
  userIds: readonly string[],
): Promise<Array<{ id: string; name: string }>> {
  if (userIds.length === 0) {
    return [];
  }

  return prisma.user.findMany({
    where: { id: { in: [...new Set(userIds)] } },
    select: { id: true, name: true },
  });
}

/**
 * Allocates the next sequence for a year with a single atomic upsert.
 *
 * The UPDATE only runs while lastNumber is below 999999, so a full year
 * returns no row and the service rejects creation with an exhausted error.
 * The allocation participates in the caller's ticket creation transaction.
 */
export async function allocateTicketNumber(
  client: TicketDbClient,
  year: number,
): Promise<number | null> {
  const rows = await client.$queryRaw<Array<{ lastNumber: number }>>`
    INSERT INTO "TicketNumberCounter" ("year", "lastNumber", "updatedAt")
    VALUES (${year}, 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("year") DO UPDATE
    SET
      "lastNumber" = "TicketNumberCounter"."lastNumber" + 1,
      "updatedAt" = CURRENT_TIMESTAMP
    WHERE "TicketNumberCounter"."lastNumber" < 999999
    RETURNING "lastNumber"
  `;

  return rows[0]?.lastNumber ?? null;
}

export async function createTicketWithClient(
  client: TicketDbClient,
  input: {
    number: string;
    title: string;
    description: string;
    categoryId: string;
    creatorId: string;
    priority?: TicketPriority;
  },
): Promise<TicketMutationRecord> {
  return client.ticket.create({
    data: {
      number: input.number,
      title: input.title,
      description: input.description,
      categoryId: input.categoryId,
      creatorId: input.creatorId,
      priority: input.priority ?? "MEDIUM",
    },
    select: ticketMutationSelect,
  });
}

export async function updateTicketStatusWithClient(
  client: TicketDbClient,
  ticketId: string,
  input: {
    status: TicketStatus;
    resolvedAt?: Date | null;
    closedAt?: Date | null;
  },
): Promise<TicketMutationRecord> {
  return client.ticket.update({
    where: { id: ticketId },
    data: {
      status: input.status,
      ...(input.resolvedAt !== undefined ? { resolvedAt: input.resolvedAt } : {}),
      ...(input.closedAt !== undefined ? { closedAt: input.closedAt } : {}),
    },
    select: ticketMutationSelect,
  });
}

export async function updateTicketPriorityWithClient(
  client: TicketDbClient,
  ticketId: string,
  priority: TicketPriority,
): Promise<TicketMutationRecord> {
  return client.ticket.update({
    where: { id: ticketId },
    data: { priority },
    select: ticketMutationSelect,
  });
}

export async function updateTicketCategoryWithClient(
  client: TicketDbClient,
  ticketId: string,
  categoryId: string,
): Promise<TicketMutationRecord> {
  return client.ticket.update({
    where: { id: ticketId },
    data: { categoryId },
    select: ticketMutationSelect,
  });
}

export async function updateTicketAssigneeWithClient(
  client: TicketDbClient,
  ticketId: string,
  assigneeId: string | null,
): Promise<TicketMutationRecord> {
  return client.ticket.update({
    where: { id: ticketId },
    data: { assigneeId },
    select: ticketMutationSelect,
  });
}

export async function createTicketHistoryWithClient(
  client: TicketDbClient,
  input: {
    ticketId: string;
    actorId: string | null;
    action: TicketHistoryAction;
    fromValue: string | null;
    toValue: string | null;
    metadata?: Prisma.InputJsonValue;
  },
): Promise<void> {
  await client.ticketHistory.create({
    data: {
      ticketId: input.ticketId,
      actorId: input.actorId,
      action: input.action,
      fromValue: input.fromValue,
      toValue: input.toValue,
      metadata: input.metadata,
    },
  });
}
