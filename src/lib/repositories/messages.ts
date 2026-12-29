import type { Prisma } from "@/generated/prisma/client";
import type { MessageType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";

export const attachmentMetadataSelect = {
  id: true,
  originalName: true,
  mimeType: true,
  size: true,
  createdAt: true,
} as const;

const attachmentOrderBy: Prisma.TicketAttachmentOrderByWithRelationInput[] = [
  { createdAt: "asc" },
  { id: "asc" },
];

export const messageSelect = {
  id: true,
  ticketId: true,
  body: true,
  type: true,
  createdAt: true,
  author: { select: { id: true, name: true, role: true } },
  attachments: {
    select: attachmentMetadataSelect,
    orderBy: attachmentOrderBy,
  },
} as const;

export const messageMutationSelect = {
  id: true,
  ticketId: true,
  authorId: true,
  body: true,
  type: true,
  createdAt: true,
} as const;

export const messageAccessSelect = {
  id: true,
  ticketId: true,
  authorId: true,
  type: true,
  ticket: { select: { status: true, creatorId: true } },
} as const;

export const attachmentDownloadSelect = {
  id: true,
  originalName: true,
  mimeType: true,
  size: true,
  storedName: true,
} as const;

export type MessageDbClient = Prisma.TransactionClient;

export type TicketMessageRecord = Prisma.TicketMessageGetPayload<{
  select: typeof messageSelect;
}>;

export type TicketMessageMutationRecord = Prisma.TicketMessageGetPayload<{
  select: typeof messageMutationSelect;
}>;

export type MessageAccessRecord = Prisma.TicketMessageGetPayload<{
  select: typeof messageAccessSelect;
}>;

export type TicketAttachmentMetadata = Prisma.TicketAttachmentGetPayload<{
  select: typeof attachmentMetadataSelect;
}>;

export type AttachmentDownloadRecord = Prisma.TicketAttachmentGetPayload<{
  select: typeof attachmentDownloadSelect;
}>;

export type CreateAttachmentMetadataInput = {
  messageId: string;
  uploaderId: string;
  originalName: string;
  storedName: string;
  mimeType: string;
  size: number;
};

function messageScopeWhere(input: { creatorId?: string; includeInternal: boolean }) {
  return {
    ...(input.includeInternal ? {} : { type: "PUBLIC" as const }),
    ...(input.creatorId ? { ticket: { creatorId: input.creatorId } } : {}),
  };
}

export async function listTicketMessagesForViewer(input: {
  ticketId: string;
  creatorId?: string;
  includeInternal: boolean;
}): Promise<TicketMessageRecord[]> {
  return prisma.ticketMessage.findMany({
    where: {
      ticketId: input.ticketId,
      ...messageScopeWhere(input),
    },
    select: messageSelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export async function createTicketMessageWithClient(
  client: MessageDbClient,
  input: {
    ticketId: string;
    authorId: string;
    body: string;
    type: MessageType;
  },
): Promise<TicketMessageMutationRecord> {
  return client.ticketMessage.create({
    data: {
      ticketId: input.ticketId,
      authorId: input.authorId,
      body: input.body,
      type: input.type,
    },
    select: messageMutationSelect,
  });
}

export async function findMessageForAttachmentAccess(input: {
  messageId: string;
  creatorId?: string;
  includeInternal: boolean;
}): Promise<MessageAccessRecord | null> {
  return prisma.ticketMessage.findFirst({
    where: {
      id: input.messageId,
      ...messageScopeWhere(input),
    },
    select: messageAccessSelect,
  });
}

export async function findMessageForAttachmentAccessWithClient(
  client: MessageDbClient,
  input: {
    messageId: string;
    creatorId?: string;
    includeInternal: boolean;
  },
): Promise<MessageAccessRecord | null> {
  return client.ticketMessage.findFirst({
    where: {
      id: input.messageId,
      ...messageScopeWhere(input),
    },
    select: messageAccessSelect,
  });
}

export async function countMessageAttachments(messageId: string): Promise<number> {
  return prisma.ticketAttachment.count({ where: { messageId } });
}

export async function countMessageAttachmentsWithClient(
  client: MessageDbClient,
  messageId: string,
): Promise<number> {
  return client.ticketAttachment.count({ where: { messageId } });
}

export async function createMessageAttachmentsWithClient(
  client: MessageDbClient,
  attachments: readonly CreateAttachmentMetadataInput[],
): Promise<TicketAttachmentMetadata[]> {
  const created: TicketAttachmentMetadata[] = [];

  for (const attachment of attachments) {
    const record = await client.ticketAttachment.create({
      data: {
        messageId: attachment.messageId,
        uploaderId: attachment.uploaderId,
        originalName: attachment.originalName,
        storedName: attachment.storedName,
        mimeType: attachment.mimeType,
        size: attachment.size,
      },
      select: attachmentMetadataSelect,
    });

    created.push(record);
  }

  return created;
}

/**
 * Internal download lookup. storedName is selected only for this server-side
 * path and must never be returned in a service result or HTTP response.
 */
export async function findAttachmentForDownload(input: {
  attachmentId: string;
  creatorId?: string;
  includeInternal: boolean;
}): Promise<AttachmentDownloadRecord | null> {
  return prisma.ticketAttachment.findFirst({
    where: {
      id: input.attachmentId,
      message: messageScopeWhere(input),
    },
    select: attachmentDownloadSelect,
  });
}
