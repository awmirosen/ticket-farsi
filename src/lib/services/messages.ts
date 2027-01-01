import type { Role } from "@/generated/prisma/enums";
import { AttachmentValidationError } from "@/lib/attachments/errors";
import { isAllowedAttachmentMimeType, validateAttachmentFile } from "@/lib/attachments/files";
import { attachmentLimitsFromSettings } from "@/lib/attachments/limits";
import { getAttachmentStorage, type AttachmentStorage } from "@/lib/attachments/storage";
import {
  AuthenticationRequiredError,
  PermissionDeniedError,
  assertCan,
} from "@/lib/auth/authorization";
import { can, PERMISSIONS, type Permission } from "@/lib/auth/permissions";
import type { Viewer } from "@/lib/auth/viewer";
import { TransactionConflictError, runSerializableTransaction } from "@/lib/db/transactions";
import { notificationRecipients } from "@/lib/notifications/recipients";
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES, createAuditLog } from "@/lib/repositories/audit-log";
import {
  countMessageAttachments,
  countMessageAttachmentsWithClient,
  createMessageAttachmentsWithClient,
  createTicketMessageWithClient,
  findAttachmentForDownload,
  findMessageForAttachmentAccess,
  findMessageForAttachmentAccessWithClient,
  listTicketMessagesForViewer,
  type MessageAccessRecord,
  type MessageDbClient,
  type TicketAttachmentMetadata,
  type TicketMessageMutationRecord,
  type TicketMessageRecord,
} from "@/lib/repositories/messages";
import { createNotificationsWithClient } from "@/lib/repositories/notifications";
import { readSettings, readSettingsWithClient } from "@/lib/repositories/settings";
import {
  findTicketActorById,
  findTicketActorWithClient,
  findTicketForMutationWithClient,
  findTicketForViewer,
  type TicketActor,
} from "@/lib/repositories/tickets";
import { TicketError } from "@/lib/services/tickets";
import { createMessageSchema, messageIdSchema } from "@/lib/validation/messages";
import { ticketIdSchema, type TicketErrorCode } from "@/lib/validation/tickets";

export type UploadAttachmentInput = {
  originalName: string;
  data: Buffer;
};

export type AttachmentDownloadResult = {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  data: Buffer;
};

type UploadOptions = {
  storage?: AttachmentStorage;
};

type AccessScope = {
  creatorId?: string;
};

function validationFailure(
  issues: ReadonlyArray<{ path: PropertyKey[] }>,
  mapping: Partial<Record<string, TicketErrorCode>> = {},
): never {
  const field = issues[0]?.path[0];
  if (typeof field === "string" && mapping[field]) {
    throw new TicketError(mapping[field]);
  }

  throw new TicketError("INVALID_INPUT");
}

async function runMessageTransaction<T>(
  operation: (tx: MessageDbClient) => Promise<T>,
): Promise<T> {
  try {
    return await runSerializableTransaction(operation);
  } catch (error) {
    if (error instanceof TransactionConflictError) {
      throw new TicketError("CONFLICT");
    }

    throw error;
  }
}

async function loadMutationActor(client: MessageDbClient, actorId: string): Promise<TicketActor> {
  const actor = await findTicketActorWithClient(client, actorId);

  if (!actor || !actor.isActive) {
    throw new TicketError("FORBIDDEN");
  }

  return actor;
}

function mutationAccessScope(actor: { id: string; role: Role }): AccessScope {
  if (can(actor.role, PERMISSIONS.TICKETS_READ_ALL)) {
    return {};
  }

  if (can(actor.role, PERMISSIONS.TICKETS_READ_OWN)) {
    return { creatorId: actor.id };
  }

  throw new TicketError("FORBIDDEN");
}

async function loadReadActor(actor: Viewer): Promise<TicketActor> {
  if (typeof actor?.id !== "string" || actor.id.trim().length === 0) {
    throw new AuthenticationRequiredError();
  }

  const current = await findTicketActorById(actor.id);

  if (!current || !current.isActive) {
    throw new AuthenticationRequiredError();
  }

  return current;
}

function readAccessScope(actor: { id: string; role: Role }): AccessScope {
  if (!can(actor.role, PERMISSIONS.MESSAGES_READ_PUBLIC)) {
    throw new PermissionDeniedError();
  }

  if (can(actor.role, PERMISSIONS.TICKETS_READ_ALL)) {
    return {};
  }

  if (can(actor.role, PERMISSIONS.TICKETS_READ_OWN)) {
    return { creatorId: actor.id };
  }

  throw new PermissionDeniedError();
}

async function createMessageByType(
  actor: Viewer,
  input: { ticketId: string; body: string },
  type: "PUBLIC" | "INTERNAL",
  requiredPermission: Permission,
): Promise<TicketMessageMutationRecord> {
  assertCan(actor, requiredPermission);

  const parsed = createMessageSchema.safeParse(input);
  if (!parsed.success) {
    validationFailure(parsed.error.issues);
  }

  const targetTicketId = parsed.data.ticketId;
  const body = parsed.data.body;

  return runMessageTransaction(async (tx) => {
    const dbActor = await loadMutationActor(tx, actor.id);

    if (!can(dbActor.role, requiredPermission)) {
      throw new TicketError("FORBIDDEN");
    }

    const scope = mutationAccessScope(dbActor);
    const ticket = await findTicketForMutationWithClient(tx, targetTicketId);

    if (!ticket || (scope.creatorId && ticket.creatorId !== scope.creatorId)) {
      throw new TicketError("NOT_FOUND");
    }

    if (ticket.status === "CLOSED") {
      throw new TicketError("TICKET_CLOSED");
    }

    const message = await createTicketMessageWithClient(tx, {
      ticketId: ticket.id,
      authorId: dbActor.id,
      body,
      type,
    });

    await createAuditLog(tx, {
      actorId: dbActor.id,
      action:
        type === "PUBLIC"
          ? AUDIT_ACTIONS.PUBLIC_REPLY_CREATED
          : AUDIT_ACTIONS.INTERNAL_NOTE_CREATED,
      entityType: AUDIT_ENTITY_TYPES.TICKET_MESSAGE,
      entityId: message.id,
      metadata: {
        ticketId: ticket.id,
        messageId: message.id,
        messageType: type,
      },
    });

    if (type === "PUBLIC") {
      const { settings } = await readSettingsWithClient(tx);
      if (settings.notifications.publicReply) {
        const recipients = notificationRecipients(
          [ticket.creatorId, ticket.assigneeId],
          dbActor.id,
        );
        await createNotificationsWithClient(
          tx,
          recipients.map((userId) => ({
            userId,
            type: "NEW_REPLY",
            ticketId: ticket.id,
            payload: { ticketNumber: ticket.number },
          })),
        );
      }
    }

    return message;
  });
}

export async function createPublicMessage(
  actor: Viewer,
  input: { ticketId: string; body: string },
): Promise<TicketMessageMutationRecord> {
  return createMessageByType(actor, input, "PUBLIC", PERMISSIONS.MESSAGES_CREATE_PUBLIC);
}

export async function createInternalNote(
  actor: Viewer,
  input: { ticketId: string; body: string },
): Promise<TicketMessageMutationRecord> {
  return createMessageByType(actor, input, "INTERNAL", PERMISSIONS.MESSAGES_CREATE_INTERNAL);
}

export async function listTicketMessages(
  actor: Viewer,
  ticketId: string,
): Promise<TicketMessageRecord[] | null> {
  const current = await loadReadActor(actor);
  const scope = readAccessScope(current);
  const parsedTicketId = ticketIdSchema.safeParse(ticketId);

  if (!parsedTicketId.success) {
    return null;
  }

  const ticket = await findTicketForViewer({
    ticketId: parsedTicketId.data,
    creatorId: scope.creatorId,
  });

  if (!ticket) {
    return null;
  }

  const includeInternal = can(current.role, PERMISSIONS.MESSAGES_READ_INTERNAL);

  return listTicketMessagesForViewer({
    ticketId: ticket.id,
    creatorId: scope.creatorId,
    includeInternal,
  });
}

type UploadAccessContext = {
  actor: TicketActor;
  message: MessageAccessRecord;
};

async function resolveUploadAccess(input: {
  actorId: string;
  messageId: string;
  fileCount: number;
  maxPerMessage: number;
  loadActor: () => Promise<TicketActor | null>;
  loadMessage: (query: {
    messageId: string;
    creatorId?: string;
    includeInternal: boolean;
  }) => Promise<MessageAccessRecord | null>;
  countAttachments: (messageId: string) => Promise<number>;
}): Promise<UploadAccessContext> {
  const actor = await input.loadActor();

  if (!actor || !actor.isActive) {
    throw new TicketError("FORBIDDEN");
  }

  if (!can(actor.role, PERMISSIONS.MESSAGES_READ_PUBLIC)) {
    throw new TicketError("FORBIDDEN");
  }

  const scope = mutationAccessScope(actor);
  const includeInternal = can(actor.role, PERMISSIONS.MESSAGES_READ_INTERNAL);
  const message = await input.loadMessage({
    messageId: input.messageId,
    creatorId: scope.creatorId,
    includeInternal,
  });

  if (!message) {
    throw new TicketError("NOT_FOUND");
  }

  const requiredPermission =
    message.type === "INTERNAL"
      ? PERMISSIONS.MESSAGES_CREATE_INTERNAL
      : PERMISSIONS.MESSAGES_CREATE_PUBLIC;

  if (!can(actor.role, requiredPermission)) {
    throw new TicketError("FORBIDDEN");
  }

  if (message.ticket.status === "CLOSED") {
    throw new TicketError("TICKET_CLOSED");
  }

  const existingCount = await input.countAttachments(message.id);
  if (existingCount + input.fileCount > input.maxPerMessage) {
    throw new TicketError("ATTACHMENT_LIMIT_EXCEEDED");
  }

  return { actor, message };
}

async function cleanupStoredFiles(
  storage: AttachmentStorage,
  storedNames: readonly string[],
): Promise<void> {
  const results = await Promise.allSettled(storedNames.map((name) => storage.delete(name)));

  for (const result of results) {
    if (result.status === "rejected") {
      // Do not include physical paths or storage names in logs.
      console.error("Failed to clean up an uploaded attachment file after an error.");
    }
  }
}

export type UploadMessageAttachmentsResult = {
  attachments: TicketAttachmentMetadata[];
  ticketId: string;
};

export async function uploadMessageAttachments(
  actor: Viewer,
  messageId: string,
  files: readonly UploadAttachmentInput[],
  options?: UploadOptions,
): Promise<UploadMessageAttachmentsResult> {
  assertCan(actor, PERMISSIONS.MESSAGES_READ_PUBLIC);

  const parsedMessageId = messageIdSchema.safeParse(messageId);
  if (!parsedMessageId.success) {
    throw new TicketError("NOT_FOUND");
  }

  if (!Array.isArray(files) || files.length === 0) {
    throw new TicketError("INVALID_INPUT");
  }

  const initialStoredSettings = await readSettings();
  const initialLimits = attachmentLimitsFromSettings(initialStoredSettings.settings);

  await resolveUploadAccess({
    actorId: actor.id,
    messageId: parsedMessageId.data,
    fileCount: files.length,
    maxPerMessage: initialLimits.maxPerMessage,
    loadActor: () => findTicketActorById(actor.id),
    loadMessage: (query) => findMessageForAttachmentAccess(query),
    countAttachments: countMessageAttachments,
  });

  const validatedFiles = files.map((file) => {
    try {
      return validateAttachmentFile(file, { maxFileSizeBytes: initialLimits.maxFileSizeBytes });
    } catch (error) {
      if (error instanceof AttachmentValidationError) {
        throw new TicketError(error.code);
      }

      throw error;
    }
  });

  const storage = options?.storage ?? getAttachmentStorage();
  const savedFiles: Array<{
    storedName: string;
    originalName: string;
    mimeType: string;
    size: number;
  }> = [];

  try {
    for (const file of validatedFiles) {
      const saved = await storage.save(file.data);
      savedFiles.push({
        storedName: saved.storedName,
        originalName: file.originalName,
        mimeType: file.mimeType,
        size: file.size,
      });
    }
  } catch (error) {
    await cleanupStoredFiles(
      storage,
      savedFiles.map((file) => file.storedName),
    );
    throw error;
  }

  try {
    return await runMessageTransaction(async (tx) => {
      const { settings } = await readSettingsWithClient(tx);
      const limits = attachmentLimitsFromSettings(settings);

      const context = await resolveUploadAccess({
        actorId: actor.id,
        messageId: parsedMessageId.data,
        fileCount: validatedFiles.length,
        maxPerMessage: limits.maxPerMessage,
        loadActor: () => findTicketActorWithClient(tx, actor.id),
        loadMessage: (query) => findMessageForAttachmentAccessWithClient(tx, query),
        countAttachments: (targetMessageId) =>
          countMessageAttachmentsWithClient(tx, targetMessageId),
      });

      if (validatedFiles.some((file) => file.size > limits.maxFileSizeBytes)) {
        throw new TicketError("ATTACHMENT_TOO_LARGE");
      }

      const attachments = savedFiles.map((saved) => ({
        messageId: context.message.id,
        uploaderId: context.actor.id,
        originalName: saved.originalName,
        storedName: saved.storedName,
        mimeType: saved.mimeType,
        size: saved.size,
      }));

      return {
        attachments: await createMessageAttachmentsWithClient(tx, attachments),
        ticketId: context.message.ticketId,
      };
    });
  } catch (error) {
    await cleanupStoredFiles(
      storage,
      savedFiles.map((file) => file.storedName),
    );
    throw error;
  }
}

export async function getAttachmentDownload(
  actor: Viewer,
  attachmentId: string,
  options?: UploadOptions,
): Promise<AttachmentDownloadResult | null> {
  const current = await loadReadActor(actor);
  const scope = readAccessScope(current);
  const parsedAttachmentId = messageIdSchema.safeParse(attachmentId);

  if (!parsedAttachmentId.success) {
    return null;
  }

  const includeInternal = can(current.role, PERMISSIONS.MESSAGES_READ_INTERNAL);
  const record = await findAttachmentForDownload({
    attachmentId: parsedAttachmentId.data,
    creatorId: scope.creatorId,
    includeInternal,
  });

  if (!record || !isAllowedAttachmentMimeType(record.mimeType)) {
    return null;
  }

  const storage = options?.storage ?? getAttachmentStorage();
  const data = await storage.read(record.storedName);

  if (!data) {
    return null;
  }

  return {
    id: record.id,
    originalName: record.originalName,
    mimeType: record.mimeType,
    size: record.size,
    data,
  };
}
