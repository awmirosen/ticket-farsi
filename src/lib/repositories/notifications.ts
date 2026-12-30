import type { Prisma } from "@/generated/prisma/client";
import type { NotificationType, Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";

export type NotificationDbClient = Prisma.TransactionClient;

export type NotificationActor = {
  id: string;
  role: Role;
  isActive: boolean;
};

export const notificationSelect = {
  id: true,
  type: true,
  ticketId: true,
  payload: true,
  isRead: true,
  createdAt: true,
  ticket: {
    select: {
      id: true,
      number: true,
      status: true,
    },
  },
} as const;

export type NotificationRecord = Prisma.NotificationGetPayload<{
  select: typeof notificationSelect;
}>;

export type CreateNotificationInput = {
  userId: string;
  type: NotificationType;
  ticketId: string;
  payload: Prisma.InputJsonValue;
};

function notificationScopeWhere(creatorId?: string): Prisma.NotificationWhereInput {
  if (!creatorId) {
    return {};
  }

  return {
    OR: [{ ticketId: null }, { ticket: { creatorId } }],
  };
}

export async function findNotificationActorById(userId: string): Promise<NotificationActor | null> {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });
}

export async function findNotificationActorWithClient(
  client: NotificationDbClient,
  userId: string,
): Promise<NotificationActor | null> {
  return client.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });
}

export async function createNotificationWithClient(
  client: NotificationDbClient,
  input: CreateNotificationInput,
) {
  return client.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      ticketId: input.ticketId,
      payload: input.payload,
    },
    select: { id: true },
  });
}

export async function createNotificationsWithClient(
  client: NotificationDbClient,
  inputs: readonly CreateNotificationInput[],
) {
  for (const input of inputs) {
    await createNotificationWithClient(client, input);
  }
}

export async function listNotificationsForUser(input: {
  userId: string;
  creatorId?: string;
  page: number;
  pageSize: number;
}) {
  const where: Prisma.NotificationWhereInput = {
    userId: input.userId,
    ...notificationScopeWhere(input.creatorId),
  };
  const skip = (input.page - 1) * input.pageSize;

  const [notifications, total] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      select: notificationSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: input.pageSize,
    }),
    prisma.notification.count({ where }),
  ]);

  return { notifications, total };
}

export async function countUnreadNotificationsForUser(input: {
  userId: string;
  creatorId?: string;
}): Promise<number> {
  return prisma.notification.count({
    where: {
      userId: input.userId,
      isRead: false,
      ...notificationScopeWhere(input.creatorId),
    },
  });
}

export async function findNotificationForUserWithClient(
  client: NotificationDbClient,
  input: { notificationId: string; userId: string; creatorId?: string },
) {
  return client.notification.findFirst({
    where: {
      id: input.notificationId,
      userId: input.userId,
      ...notificationScopeWhere(input.creatorId),
    },
    select: { id: true, isRead: true },
  });
}

export async function markNotificationReadWithClient(
  client: NotificationDbClient,
  input: { notificationId: string; userId: string; creatorId?: string },
) {
  return client.notification.updateMany({
    where: {
      id: input.notificationId,
      userId: input.userId,
      isRead: false,
      ...notificationScopeWhere(input.creatorId),
    },
    data: { isRead: true },
  });
}

export async function markAllNotificationsReadWithClient(
  client: NotificationDbClient,
  input: { userId: string; creatorId?: string },
) {
  return client.notification.updateMany({
    where: {
      userId: input.userId,
      isRead: false,
      ...notificationScopeWhere(input.creatorId),
    },
    data: { isRead: true },
  });
}
