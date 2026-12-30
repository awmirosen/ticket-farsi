import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import type { Role } from "@/generated/prisma/enums";
import { AttachmentValidationError } from "@/lib/attachments/errors";
import {
  ATTACHMENT_MAX_FILE_SIZE,
  buildContentDisposition,
  validateAttachmentFile,
} from "@/lib/attachments/files";
import { ATTACHMENT_MAX_PER_MESSAGE } from "@/lib/attachments/limits";
import { LocalAttachmentStorage, type AttachmentStorage } from "@/lib/attachments/storage";
import {
  parseAttachmentUploadFormData,
  parseAttachmentUploadRequest,
} from "@/lib/attachments/upload-form";
import { AuthenticationRequiredError, PermissionDeniedError } from "@/lib/auth/authorization";
import { loadViewerById, type Viewer } from "@/lib/auth/viewer";
import { prisma } from "@/lib/db";
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from "@/lib/repositories/audit-log";
import {
  createInternalNote,
  createPublicMessage,
  getAttachmentDownload,
  listTicketMessages,
  uploadMessageAttachments,
} from "@/lib/services/messages";
import {
  TicketError,
  changeTicketStatus,
  createTicket,
  getTicketDetail,
} from "@/lib/services/tickets";
import { createMessageSchema, readCreateMessageFormData } from "@/lib/validation/messages";
import { assertIsolatedTestDatabase } from "../support/test-database";

assertIsolatedTestDatabase();

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const createdUserIds: string[] = [];
const createdCategoryIds: string[] = [];
const createdTicketIds: string[] = [];
const tempDirs: string[] = [];

const PDF_BYTES = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00,
]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x00, 0x00, 0x00]);
const WEBP_BYTES = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x20, 0x00, 0x00, 0x00]),
  Buffer.from("WEBP"),
  Buffer.from("VP8 "),
]);
const TEXT_BYTES = Buffer.from("Hello support\nThis is plain text.\n", "utf-8");

function attachmentError(code: string) {
  return (error: unknown) => error instanceof AttachmentValidationError && error.code === code;
}

function ticketError(code: string) {
  return (error: unknown) => error instanceof TicketError && error.code === code;
}

async function createUser(role: Role, label: string, isActive = true) {
  const user = await prisma.user.create({
    data: {
      name: `Phase7 ${label} ${suffix}`,
      email: `phase7-${label}-${suffix}@example.invalid`,
      role,
      isActive,
    },
    select: { id: true, name: true, email: true },
  });

  createdUserIds.push(user.id);
  return user;
}

async function viewerFor(userId: string): Promise<Viewer> {
  const viewer = await loadViewerById(userId);
  assert.ok(viewer, "expected the database-backed viewer to exist");
  return viewer;
}

async function createCategory(label: string) {
  const category = await prisma.ticketCategory.create({
    data: {
      slug: `phase7-${label}-${suffix}`,
      translations: {
        create: [
          { locale: "fa", name: `دسته ${label}` },
          { locale: "en", name: `Category ${label}` },
        ],
      },
    },
    select: { id: true },
  });

  createdCategoryIds.push(category.id);
  return category;
}

async function createTestTicket(viewer: Viewer, categoryId: string, title: string) {
  const ticket = await createTicket(viewer, {
    title,
    description: `${title} description`,
    categoryId,
  });
  createdTicketIds.push(ticket.id);
  return ticket;
}

async function createTempStorage() {
  const dir = await mkdtemp(path.join(tmpdir(), "ticketfarsi-attachments-"));
  tempDirs.push(dir);
  return { dir, storage: new LocalAttachmentStorage(dir) };
}

function makeFormData(files: Array<{ name: string; data: Buffer; type?: string }>) {
  const formData = new FormData();
  for (const file of files) {
    formData.append(
      "files",
      new File([new Uint8Array(file.data)], file.name, {
        type: file.type ?? "application/octet-stream",
      }),
    );
  }
  return formData;
}

after(async () => {
  if (createdTicketIds.length > 0) {
    await prisma.ticketHistory.deleteMany({
      where: { ticketId: { in: createdTicketIds } },
    });
    await prisma.ticket.deleteMany({ where: { id: { in: createdTicketIds } } });
  }

  if (createdCategoryIds.length > 0) {
    await prisma.ticketCategory.deleteMany({
      where: { id: { in: createdCategoryIds } },
    });
  }

  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }

  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  await prisma.$disconnect();
});

test("message schemas and form parsing reject mass assignment and invalid bodies", () => {
  const parsed = createMessageSchema.parse({
    ticketId: " ticket-1 ",
    body: "  hello  ",
  });
  assert.deepEqual(parsed, { ticketId: "ticket-1", body: "hello" });

  for (const extra of [
    "authorId",
    "type",
    "uploaderId",
    "storedName",
    "messageId",
    "createdAt",
    "id",
  ]) {
    assert.equal(
      createMessageSchema.safeParse({
        ticketId: "ticket-1",
        body: "hello",
        [extra]: "override",
      }).success,
      false,
      `message schema must reject ${extra}`,
    );
  }

  assert.equal(createMessageSchema.safeParse({ ticketId: "ticket-1", body: "   " }).success, false);
  assert.equal(
    createMessageSchema.safeParse({ ticketId: "ticket-1", body: "x".repeat(10_001) }).success,
    false,
  );
  assert.equal(createMessageSchema.safeParse({ ticketId: "ticket-1", body: 123 }).success, false);

  const validForm = new FormData();
  validForm.set("body", "Hello");
  validForm.set("$ACTION_ID_123", "");
  assert.deepEqual(readCreateMessageFormData(validForm), { ok: true, body: "Hello" });

  for (const field of ["authorId", "type", "uploaderId", "storedName", "messageId", "files"]) {
    const form = new FormData();
    form.set("body", "Hello");
    form.set(field, "override");
    assert.deepEqual(
      readCreateMessageFormData(form),
      { ok: false },
      `form reader must reject ${field}`,
    );
  }

  const duplicateBody = new FormData();
  duplicateBody.append("body", "first");
  duplicateBody.append("body", "second");
  assert.deepEqual(readCreateMessageFormData(duplicateBody), { ok: false });

  const fileInForm = new FormData();
  fileInForm.set("body", "Hello");
  fileInForm.append("files", new File([new Uint8Array(PDF_BYTES)], "a.pdf"));
  assert.deepEqual(readCreateMessageFormData(fileInForm), { ok: false });
});

test("file validation enforces signatures, allowed types, size and safe names", () => {
  const accepted = [
    { name: "report.pdf", data: PDF_BYTES, mimeType: "application/pdf", out: "report.pdf" },
    { name: "../../etc/passwd", data: TEXT_BYTES, mimeType: "text/plain", out: "passwd.txt" },
    { name: "photo", data: PNG_BYTES, mimeType: "image/png", out: "photo.png" },
    { name: "avatar.JPG", data: JPEG_BYTES, mimeType: "image/jpeg", out: "avatar.jpg" },
    { name: "cover.webp", data: WEBP_BYTES, mimeType: "image/webp", out: "cover.webp" },
    {
      name: "..\\..\\C:\\tmp\\notes.txt",
      data: TEXT_BYTES,
      mimeType: "text/plain",
      out: "notes.txt",
    },
    { name: "  .hidden  ", data: TEXT_BYTES, mimeType: "text/plain", out: "hidden.txt" },
    {
      name: "bad\u0000\nname.pdf",
      data: PDF_BYTES,
      mimeType: "application/pdf",
      out: "badname.pdf",
    },
  ] as const;

  for (const item of accepted) {
    const validated = validateAttachmentFile({
      originalName: item.name,
      data: item.data,
    });
    assert.equal(validated.mimeType, item.mimeType);
    assert.equal(validated.originalName, item.out);
    assert.equal(validated.size, item.data.length);
  }

  const longName = `${"a".repeat(300)}.txt`;
  const longValidated = validateAttachmentFile({
    originalName: longName,
    data: TEXT_BYTES,
  });
  assert.equal(longValidated.originalName.length, 200);
  assert.ok(longValidated.originalName.endsWith(".txt"));

  assert.throws(
    () =>
      validateAttachmentFile({
        originalName: "report.pdf",
        data: PDF_BYTES,
        storedName: "override",
      } as { originalName: string; data: Buffer }),
    attachmentError("INVALID_INPUT"),
  );
  assert.throws(
    () => validateAttachmentFile({ originalName: "empty.txt", data: Buffer.alloc(0) }),
    attachmentError("ATTACHMENT_INVALID"),
  );
  assert.throws(
    () =>
      validateAttachmentFile({
        originalName: "big.txt",
        data: Buffer.alloc(ATTACHMENT_MAX_FILE_SIZE + 1, 0x61),
      }),
    attachmentError("ATTACHMENT_TOO_LARGE"),
  );
  assert.throws(
    () =>
      validateAttachmentFile({
        originalName: "malware.pdf",
        data: Buffer.from("this is plain text, not a pdf"),
      }),
    attachmentError("ATTACHMENT_TYPE_NOT_ALLOWED"),
  );
  assert.throws(
    () =>
      validateAttachmentFile({
        originalName: "run.exe",
        data: Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]),
      }),
    attachmentError("ATTACHMENT_TYPE_NOT_ALLOWED"),
  );
  assert.throws(
    () =>
      validateAttachmentFile({
        originalName: "fake.png",
        data: TEXT_BYTES,
      }),
    attachmentError("ATTACHMENT_TYPE_NOT_ALLOWED"),
  );
  assert.throws(
    () =>
      validateAttachmentFile({
        originalName: "script.exe",
        data: PDF_BYTES,
      }),
    attachmentError("ATTACHMENT_TYPE_NOT_ALLOWED"),
  );

  const disposition = buildContentDisposition("صورت\u0000حساب.pdf");
  assert.ok(disposition.startsWith("attachment; filename="));
  assert.ok(!disposition.includes("\r") && !disposition.includes("\n"));
  assert.ok(disposition.includes("filename*=UTF-8''"));
});

test("upload form parsing rejects unexpected fields, wrong shapes and limits", async () => {
  const parsed = await parseAttachmentUploadFormData(
    makeFormData([{ name: "report.pdf", data: PDF_BYTES, type: "application/pdf" }]),
  );
  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0].data, PDF_BYTES);
  assert.equal(parsed[0].originalName, "report.pdf");

  const requestFiles = await parseAttachmentUploadRequest(
    new Request("http://localhost/api/messages/message-1/attachments", {
      method: "POST",
      body: makeFormData([{ name: "report.pdf", data: PDF_BYTES, type: "application/pdf" }]),
    }),
  );
  assert.equal(requestFiles.length, 1);
  assert.deepEqual(requestFiles[0].data, PDF_BYTES);
  await assert.rejects(
    () =>
      parseAttachmentUploadRequest(
        new Request("http://localhost/api/messages/message-1/attachments", {
          method: "POST",
          body: "{}",
          headers: { "content-type": "application/json" },
        }),
      ),
    attachmentError("INVALID_INPUT"),
  );

  for (const field of ["uploaderId", "messageId", "storedName", "type"]) {
    const form = makeFormData([{ name: "report.pdf", data: PDF_BYTES }]);
    form.set(field, "override");
    await assert.rejects(
      () => parseAttachmentUploadFormData(form),
      attachmentError("INVALID_INPUT"),
      `form parser must reject ${field}`,
    );
  }

  const stringFile = new FormData();
  stringFile.set("files", "not a file");
  await assert.rejects(
    () => parseAttachmentUploadFormData(stringFile),
    attachmentError("INVALID_INPUT"),
  );

  await assert.rejects(
    () => parseAttachmentUploadFormData(new FormData()),
    attachmentError("INVALID_INPUT"),
  );

  const emptyFile = makeFormData([{ name: "empty.txt", data: Buffer.alloc(0) }]);
  await assert.rejects(
    () => parseAttachmentUploadFormData(emptyFile),
    attachmentError("ATTACHMENT_INVALID"),
  );

  const oversized = makeFormData([
    { name: "big.txt", data: Buffer.alloc(ATTACHMENT_MAX_FILE_SIZE + 1, 0x61) },
  ]);
  await assert.rejects(
    () => parseAttachmentUploadFormData(oversized),
    attachmentError("ATTACHMENT_TOO_LARGE"),
  );

  const tooMany = makeFormData(
    Array.from({ length: ATTACHMENT_MAX_PER_MESSAGE + 1 }, (_, index) => ({
      name: `file-${index}.txt`,
      data: TEXT_BYTES,
    })),
  );
  await assert.rejects(
    () => parseAttachmentUploadFormData(tooMany),
    attachmentError("ATTACHMENT_LIMIT_EXCEEDED"),
  );
});

test("public replies follow ticket visibility and internal notes are staff-only", async () => {
  const auditLogsBefore = await prisma.auditLog.count();
  const userA = await createUser("USER", "visibility-a");
  const userB = await createUser("USER", "visibility-b");
  const support = await createUser("SUPPORT_AGENT", "visibility-support");
  const admin = await createUser("ADMIN", "visibility-admin");
  const category = await createCategory("visibility");
  const userAViewer = await viewerFor(userA.id);
  const userBViewer = await viewerFor(userB.id);
  const supportViewer = await viewerFor(support.id);
  const adminViewer = await viewerFor(admin.id);
  const ticketA = await createTestTicket(userAViewer, category.id, "Visibility ticket A");
  const ticketB = await createTestTicket(userBViewer, category.id, "Visibility ticket B");

  const first = await createPublicMessage(userAViewer, {
    ticketId: ticketA.id,
    body: "  first public message  ",
  });
  assert.equal(first.body, "first public message");
  assert.equal(first.type, "PUBLIC");
  assert.equal(first.authorId, userA.id);

  await new Promise((resolve) => setTimeout(resolve, 10));
  const second = await createPublicMessage(supportViewer, {
    ticketId: ticketA.id,
    body: "support reply",
  });
  assert.equal(second.authorId, support.id);

  await new Promise((resolve) => setTimeout(resolve, 10));
  const internal = await createInternalNote(supportViewer, {
    ticketId: ticketA.id,
    body: "staff only note",
  });
  assert.equal(internal.type, "INTERNAL");
  const adminInternal = await createInternalNote(adminViewer, {
    ticketId: ticketA.id,
    body: "admin note",
  });
  assert.equal(adminInternal.type, "INTERNAL");

  const userMessages = await listTicketMessages(userAViewer, ticketA.id);
  assert.ok(userMessages);
  assert.deepEqual(
    userMessages.map((message) => message.id),
    [first.id, second.id],
  );
  assert.ok(userMessages.every((message) => message.type === "PUBLIC"));

  const supportMessages = await listTicketMessages(supportViewer, ticketA.id);
  assert.ok(supportMessages);
  assert.equal(supportMessages.length, 4);
  assert.deepEqual(
    supportMessages.map((message) => message.id),
    [first.id, second.id, internal.id, adminInternal.id],
  );

  const adminMessages = await listTicketMessages(adminViewer, ticketA.id);
  assert.ok(adminMessages);
  assert.equal(adminMessages.length, 4);

  const userDetail = await getTicketDetail(userAViewer, ticketA.id);
  assert.ok(userDetail);
  assert.deepEqual(
    userDetail.messages.map((message) => message.id),
    [first.id, second.id],
  );
  assert.equal(userDetail.permissions.canCreatePublicMessage, true);
  assert.equal(userDetail.permissions.canCreateInternalNote, false);
  assert.equal(userDetail.permissions.canViewInternalMessages, false);

  const supportDetail = await getTicketDetail(supportViewer, ticketA.id);
  assert.ok(supportDetail);
  assert.equal(supportDetail.messages.length, 4);
  assert.equal(supportDetail.permissions.canCreatePublicMessage, true);
  assert.equal(supportDetail.permissions.canCreateInternalNote, true);
  assert.equal(supportDetail.permissions.canViewInternalMessages, true);

  assert.equal(await listTicketMessages(userBViewer, ticketA.id), null);
  await assert.rejects(
    () => createPublicMessage(userBViewer, { ticketId: ticketA.id, body: "intrusion" }),
    ticketError("NOT_FOUND"),
  );
  await assert.rejects(
    () => createInternalNote(userAViewer, { ticketId: ticketA.id, body: "not allowed" }),
    PermissionDeniedError,
  );
  await assert.rejects(
    () => createInternalNote(userBViewer, { ticketId: ticketA.id, body: "not allowed" }),
    PermissionDeniedError,
  );
  await assert.rejects(
    () => createPublicMessage(userAViewer, { ticketId: "missing-ticket", body: "hello" }),
    ticketError("NOT_FOUND"),
  );
  assert.equal(await listTicketMessages(userAViewer, ""), null);

  // Ties in createdAt are broken deterministically by id.
  const tieTicket = await createTestTicket(userAViewer, category.id, "Tie ordering ticket");
  const tiedAt = new Date("2026-12-20T10:00:00.000Z");
  const firstTieId = `phase7-tie-a-${suffix}`;
  const secondTieId = `phase7-z-${suffix}`;
  await prisma.ticketMessage.createMany({
    data: [
      {
        id: secondTieId,
        ticketId: tieTicket.id,
        authorId: userA.id,
        body: "second by id",
        type: "PUBLIC",
        createdAt: tiedAt,
      },
      {
        id: firstTieId,
        ticketId: tieTicket.id,
        authorId: userA.id,
        body: "first by id",
        type: "PUBLIC",
        createdAt: tiedAt,
      },
    ],
  });
  const tiedMessages = await listTicketMessages(userAViewer, tieTicket.id);
  assert.deepEqual(
    tiedMessages?.map((message) => message.id),
    [firstTieId, secondTieId],
  );

  const ticketANotifications = await prisma.notification.findMany({
    where: { ticketId: ticketA.id },
  });
  assert.equal(ticketANotifications.length, 1);
  assert.equal(ticketANotifications[0].userId, userA.id);
  assert.equal(ticketANotifications[0].type, "NEW_REPLY");
  assert.equal(ticketANotifications[0].isRead, false);
  assert.deepEqual(ticketANotifications[0].payload, { ticketNumber: ticketA.number });
  assert.equal(await prisma.notification.count({ where: { ticketId: ticketB.id } }), 0);

  const testAuditLogs = await prisma.auditLog.findMany({
    where: {
      actorId: { in: [userA.id, userB.id, support.id, admin.id] },
    },
  });
  assert.equal(testAuditLogs.length, 7);
  const auditCounts = new Map<string, number>();
  for (const log of testAuditLogs) {
    auditCounts.set(log.action, (auditCounts.get(log.action) ?? 0) + 1);
  }
  assert.equal(auditCounts.get(AUDIT_ACTIONS.TICKET_CREATED), 3);
  assert.equal(auditCounts.get(AUDIT_ACTIONS.PUBLIC_REPLY_CREATED), 2);
  assert.equal(auditCounts.get(AUDIT_ACTIONS.INTERNAL_NOTE_CREATED), 2);
  assert.equal(await prisma.auditLog.count(), auditLogsBefore + 7);
  assert.ok(
    testAuditLogs.every(
      (log) =>
        log.action === AUDIT_ACTIONS.TICKET_CREATED ||
        log.action === AUDIT_ACTIONS.PUBLIC_REPLY_CREATED ||
        log.action === AUDIT_ACTIONS.INTERNAL_NOTE_CREATED,
    ),
  );
  const messageAuditLogs = testAuditLogs.filter(
    (log) => log.entityType === AUDIT_ENTITY_TYPES.TICKET_MESSAGE,
  );
  assert.equal(messageAuditLogs.length, 4);
  const serializedAudit = JSON.stringify(testAuditLogs);
  for (const forbidden of [
    "first public message",
    "support reply",
    "staff only note",
    "admin note",
    "Visibility ticket",
    "Visibility ticket description",
  ]) {
    assert.equal(serializedAudit.includes(forbidden), false);
  }
});

test("attachments enforce access, limits, safe storage and cleanup", async () => {
  const auditLogsBefore = await prisma.auditLog.count();
  const userA = await createUser("USER", "attachments-a");
  const userB = await createUser("USER", "attachments-b");
  const support = await createUser("SUPPORT_AGENT", "attachments-support");
  const category = await createCategory("attachments");
  const userAViewer = await viewerFor(userA.id);
  const userBViewer = await viewerFor(userB.id);
  const supportViewer = await viewerFor(support.id);
  const ticketA = await createTestTicket(userAViewer, category.id, "Attachment ticket A");
  const ticketB = await createTestTicket(userBViewer, category.id, "Attachment ticket B");
  const { dir, storage } = await createTempStorage();

  const publicMessage = await createPublicMessage(userAViewer, {
    ticketId: ticketA.id,
    body: "public with attachment",
  });
  const internalMessage = await createInternalNote(supportViewer, {
    ticketId: ticketA.id,
    body: "internal with attachment",
  });
  await createPublicMessage(userBViewer, {
    ticketId: ticketB.id,
    body: "other user's message",
  });

  const uploaded = await uploadMessageAttachments(
    userAViewer,
    publicMessage.id,
    [
      { originalName: "../../report.pdf", data: PDF_BYTES },
      { originalName: "notes.txt", data: TEXT_BYTES },
    ],
    { storage },
  );
  assert.equal(uploaded.ticketId, ticketA.id);
  assert.equal(uploaded.attachments.length, 2);
  assert.deepEqual(
    uploaded.attachments.map((attachment) => attachment.originalName),
    ["report.pdf", "notes.txt"],
  );
  assert.deepEqual(
    uploaded.attachments.map((attachment) => attachment.mimeType),
    ["application/pdf", "text/plain"],
  );
  for (const attachment of uploaded.attachments) {
    assert.equal(Object.hasOwn(attachment, "storedName"), false);
    assert.equal(Object.hasOwn(attachment, "storagePath"), false);
  }

  const storedRows = await prisma.ticketAttachment.findMany({
    where: { messageId: publicMessage.id },
    select: { id: true, storedName: true, originalName: true },
  });
  assert.equal(storedRows.length, 2);
  for (const row of storedRows) {
    assert.notEqual(row.storedName, row.originalName);
    assert.match(row.storedName, /^[A-Za-z0-9_-]{24,128}$/);
    assert.ok((await readdir(dir)).includes(row.storedName));
  }

  const listedMessages = await listTicketMessages(userAViewer, ticketA.id);
  assert.ok(listedMessages);
  assert.equal(
    listedMessages.some((message) => message.id === internalMessage.id),
    false,
  );
  for (const message of listedMessages) {
    for (const attachment of message.attachments) {
      assert.equal(Object.hasOwn(attachment, "storedName"), false);
    }
  }

  const internalUploaded = await uploadMessageAttachments(
    supportViewer,
    internalMessage.id,
    [{ originalName: "internal.txt", data: TEXT_BYTES }],
    { storage },
  );
  assert.equal(internalUploaded.attachments.length, 1);
  const internalAttachmentId = internalUploaded.attachments[0].id;

  const publicAttachmentId = uploaded.attachments[0].id;
  const ownDownload = await getAttachmentDownload(userAViewer, publicAttachmentId, { storage });
  assert.ok(ownDownload);
  assert.equal(ownDownload.originalName, "report.pdf");
  assert.equal(ownDownload.mimeType, "application/pdf");
  assert.deepEqual(ownDownload.data, PDF_BYTES);
  assert.equal(Object.hasOwn(ownDownload, "storedName"), false);

  const supportDownload = await getAttachmentDownload(supportViewer, publicAttachmentId, {
    storage,
  });
  assert.ok(supportDownload);
  assert.deepEqual(supportDownload.data, PDF_BYTES);

  const supportInternalDownload = await getAttachmentDownload(supportViewer, internalAttachmentId, {
    storage,
  });
  assert.ok(supportInternalDownload);
  assert.deepEqual(supportInternalDownload.data, TEXT_BYTES);

  // Internal-note attachments and other users' attachments are indistinguishable.
  assert.equal(await getAttachmentDownload(userAViewer, internalAttachmentId, { storage }), null);
  assert.equal(await getAttachmentDownload(userBViewer, publicAttachmentId, { storage }), null);
  assert.equal(await getAttachmentDownload(userAViewer, "missing-id", { storage }), null);

  await assert.rejects(
    () =>
      uploadMessageAttachments(
        userAViewer,
        internalMessage.id,
        [{ originalName: "hack.txt", data: TEXT_BYTES }],
        { storage },
      ),
    ticketError("NOT_FOUND"),
  );
  await assert.rejects(
    () =>
      uploadMessageAttachments(
        userBViewer,
        publicMessage.id,
        [{ originalName: "hack.txt", data: TEXT_BYTES }],
        { storage },
      ),
    ticketError("NOT_FOUND"),
  );

  // A validation failure saves nothing and adds no metadata.
  const fileCountBeforeInvalid = (await readdir(dir)).length;
  await assert.rejects(
    () =>
      uploadMessageAttachments(
        userAViewer,
        publicMessage.id,
        [
          { originalName: "valid.txt", data: TEXT_BYTES },
          { originalName: "bad.exe", data: Buffer.from([0x4d, 0x5a, 0x00]) },
        ],
        { storage },
      ),
    ticketError("ATTACHMENT_TYPE_NOT_ALLOWED"),
  );
  assert.equal((await readdir(dir)).length, fileCountBeforeInvalid);
  assert.equal(await prisma.ticketAttachment.count({ where: { messageId: publicMessage.id } }), 2);

  // Per-message attachment count limit.
  const limitMessage = await createPublicMessage(userAViewer, {
    ticketId: ticketA.id,
    body: "attachment limit",
  });
  const fiveFiles = Array.from({ length: ATTACHMENT_MAX_PER_MESSAGE }, (_, index) => ({
    originalName: `file-${index}.txt`,
    data: Buffer.from(`text ${index}`),
  }));
  const fiveUploaded = await uploadMessageAttachments(userAViewer, limitMessage.id, fiveFiles, {
    storage,
  });
  assert.equal(fiveUploaded.attachments.length, ATTACHMENT_MAX_PER_MESSAGE);
  const fileCountBeforeLimit = (await readdir(dir)).length;
  await assert.rejects(
    () =>
      uploadMessageAttachments(
        userAViewer,
        limitMessage.id,
        [{ originalName: "sixth.txt", data: TEXT_BYTES }],
        { storage },
      ),
    ticketError("ATTACHMENT_LIMIT_EXCEEDED"),
  );
  await assert.rejects(
    () =>
      uploadMessageAttachments(
        userAViewer,
        limitMessage.id,
        Array.from({ length: ATTACHMENT_MAX_PER_MESSAGE }, () => ({
          originalName: "too-many.txt",
          data: TEXT_BYTES,
        })),
        { storage },
      ),
    ticketError("ATTACHMENT_LIMIT_EXCEEDED"),
  );
  assert.equal((await readdir(dir)).length, fileCountBeforeLimit);

  // File persistence failure cleans up files already written.
  const saveFailureMessage = await createPublicMessage(userAViewer, {
    ticketId: ticketA.id,
    body: "save failure",
  });
  let savedNames: string[] = [];
  let deletedNames: string[] = [];
  const failingStorage: AttachmentStorage = {
    async save() {
      if (savedNames.length >= 1) {
        throw new Error("simulated disk full");
      }
      const storedName = `saved-${savedNames.length}-${"a".repeat(24)}`;
      savedNames.push(storedName);
      return { storedName };
    },
    async read() {
      return null;
    },
    async delete(storedName) {
      deletedNames.push(storedName);
    },
  };
  await assert.rejects(
    () =>
      uploadMessageAttachments(
        userAViewer,
        saveFailureMessage.id,
        [
          { originalName: "one.txt", data: TEXT_BYTES },
          { originalName: "two.txt", data: TEXT_BYTES },
        ],
        { storage: failingStorage },
      ),
    /simulated disk full/,
  );
  assert.deepEqual(deletedNames, savedNames);
  assert.equal(savedNames.length, 1);
  assert.equal(
    await prisma.ticketAttachment.count({ where: { messageId: saveFailureMessage.id } }),
    0,
  );

  // Database failure after saving cleans up every stored file and rolls back rows.
  const dbFailureMessage = await createPublicMessage(userAViewer, {
    ticketId: ticketA.id,
    body: "db failure",
  });
  const existingStoredName = storedRows[0].storedName;
  let dbFailureSaved: string[] = [];
  let dbFailureDeleted: string[] = [];
  const collidingStorage: AttachmentStorage = {
    async save() {
      const storedName =
        dbFailureSaved.length === 0
          ? `first-unique-stored-name-${"b".repeat(24)}`
          : existingStoredName;
      dbFailureSaved.push(storedName);
      return { storedName };
    },
    async read() {
      return null;
    },
    async delete(storedName) {
      dbFailureDeleted.push(storedName);
    },
  };
  await assert.rejects(() =>
    uploadMessageAttachments(
      userAViewer,
      dbFailureMessage.id,
      [
        { originalName: "one.txt", data: TEXT_BYTES },
        { originalName: "two.txt", data: TEXT_BYTES },
      ],
      { storage: collidingStorage },
    ),
  );
  assert.equal(dbFailureSaved.length, 2);
  assert.deepEqual([...dbFailureDeleted].sort(), [...dbFailureSaved].sort());
  assert.equal(
    await prisma.ticketAttachment.count({ where: { messageId: dbFailureMessage.id } }),
    0,
  );

  // Messages authored by the creator do not notify anyone else on this unassigned ticket.
  assert.equal(await prisma.notification.count({ where: { ticketId: ticketA.id } }), 0);

  // Closed tickets reject new messages and uploads without reopening.
  const closed = await changeTicketStatus(supportViewer, ticketA.id, "CLOSED");
  assert.equal(closed.status, "CLOSED");
  const messagesBeforeClosed = await prisma.ticketMessage.count({
    where: { ticketId: ticketA.id },
  });
  const attachmentsBeforeClosed = await prisma.ticketAttachment.count({
    where: { message: { ticketId: ticketA.id } },
  });
  await assert.rejects(
    () => createPublicMessage(userAViewer, { ticketId: ticketA.id, body: "blocked" }),
    ticketError("TICKET_CLOSED"),
  );
  await assert.rejects(
    () => createInternalNote(supportViewer, { ticketId: ticketA.id, body: "blocked" }),
    ticketError("TICKET_CLOSED"),
  );
  await assert.rejects(
    () =>
      uploadMessageAttachments(
        userAViewer,
        publicMessage.id,
        [{ originalName: "blocked.txt", data: TEXT_BYTES }],
        { storage },
      ),
    ticketError("TICKET_CLOSED"),
  );
  assert.equal(
    (await prisma.ticket.findUnique({ where: { id: ticketA.id }, select: { status: true } }))
      ?.status,
    "CLOSED",
  );
  assert.equal(
    await prisma.ticketMessage.count({ where: { ticketId: ticketA.id } }),
    messagesBeforeClosed,
  );
  assert.equal(
    await prisma.ticketAttachment.count({ where: { message: { ticketId: ticketA.id } } }),
    attachmentsBeforeClosed,
  );
  const closeNotifications = await prisma.notification.findMany({
    where: { ticketId: ticketA.id },
  });
  assert.equal(closeNotifications.length, 1);
  assert.equal(closeNotifications[0].userId, userA.id);
  assert.equal(closeNotifications[0].type, "STATUS_CHANGED");

  const reopened = await changeTicketStatus(supportViewer, ticketA.id, "OPEN");
  assert.equal(reopened.status, "OPEN");
  const afterReopen = await createPublicMessage(userAViewer, {
    ticketId: ticketA.id,
    body: "allowed after reopen",
  });
  assert.equal(afterReopen.type, "PUBLIC");

  const ticketANotifications = await prisma.notification.findMany({
    where: { ticketId: ticketA.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  assert.equal(ticketANotifications.length, 2);
  assert.equal(ticketANotifications[0].userId, userA.id);
  assert.equal(ticketANotifications[1].userId, userA.id);
  assert.equal(ticketANotifications[0].type, "STATUS_CHANGED");
  assert.equal(ticketANotifications[1].type, "STATUS_CHANGED");
  assert.deepEqual(ticketANotifications[0].payload, { ticketNumber: ticketA.number });
  assert.equal(await prisma.notification.count({ where: { ticketId: ticketB.id } }), 0);

  const testAuditLogs = await prisma.auditLog.findMany({
    where: {
      actorId: { in: [userA.id, userB.id, support.id] },
    },
  });
  assert.equal(testAuditLogs.length, 11);
  const auditCounts = new Map<string, number>();
  for (const log of testAuditLogs) {
    auditCounts.set(log.action, (auditCounts.get(log.action) ?? 0) + 1);
  }
  assert.equal(auditCounts.get(AUDIT_ACTIONS.TICKET_CREATED), 2);
  assert.equal(auditCounts.get(AUDIT_ACTIONS.TICKET_STATUS_CHANGED), 2);
  assert.equal(auditCounts.get(AUDIT_ACTIONS.PUBLIC_REPLY_CREATED), 6);
  assert.equal(auditCounts.get(AUDIT_ACTIONS.INTERNAL_NOTE_CREATED), 1);
  assert.equal(await prisma.auditLog.count(), auditLogsBefore + 11);
  const serializedAudit = JSON.stringify(testAuditLogs);
  for (const forbidden of [
    "public with attachment",
    "internal with attachment",
    "attachment limit",
    "save failure",
    "db failure",
    "allowed after reopen",
    "Attachment ticket",
  ]) {
    assert.equal(serializedAudit.includes(forbidden), false);
  }
});

test("inactive, stale and forged actors cannot read or mutate messages or attachments", async () => {
  const userA = await createUser("USER", "guard-a");
  const support = await createUser("SUPPORT_AGENT", "guard-support");
  const category = await createCategory("guard");
  const userAViewer = await viewerFor(userA.id);
  const supportViewer = await viewerFor(support.id);
  const ticketA = await createTestTicket(userAViewer, category.id, "Guard ticket A");
  const { storage } = await createTempStorage();

  const publicMessage = await createPublicMessage(userAViewer, {
    ticketId: ticketA.id,
    body: "public message",
  });
  const internalMessage = await createInternalNote(supportViewer, {
    ticketId: ticketA.id,
    body: "internal message",
  });
  const uploaded = await uploadMessageAttachments(
    userAViewer,
    publicMessage.id,
    [{ originalName: "public.txt", data: TEXT_BYTES }],
    { storage },
  );
  const attachmentId = uploaded.attachments[0].id;

  const forgedAdminViewer = { ...userAViewer, role: "ADMIN" as const };
  await assert.rejects(
    () => createInternalNote(forgedAdminViewer, { ticketId: ticketA.id, body: "forge" }),
    ticketError("FORBIDDEN"),
  );
  await assert.rejects(
    () =>
      uploadMessageAttachments(
        forgedAdminViewer,
        internalMessage.id,
        [{ originalName: "forge.txt", data: TEXT_BYTES }],
        { storage },
      ),
    ticketError("NOT_FOUND"),
  );

  // Demoted support viewer still carries SUPPORT_AGENT in memory.
  await prisma.user.update({ where: { id: support.id }, data: { role: "USER" } });
  const otherTicket = await createTestTicket(userAViewer, category.id, "Other ticket");
  await assert.rejects(
    () => createInternalNote(supportViewer, { ticketId: ticketA.id, body: "stale" }),
    ticketError("FORBIDDEN"),
  );
  assert.equal(await listTicketMessages(supportViewer, otherTicket.id), null);
  await assert.rejects(
    () =>
      uploadMessageAttachments(
        supportViewer,
        internalMessage.id,
        [{ originalName: "stale.txt", data: TEXT_BYTES }],
        { storage },
      ),
    ticketError("NOT_FOUND"),
  );
  assert.equal(await getAttachmentDownload(supportViewer, attachmentId, { storage }), null);

  // Reactivate with support role for the inactive-account checks below.
  await prisma.user.update({
    where: { id: support.id },
    data: { role: "SUPPORT_AGENT" },
  });
  await prisma.user.update({ where: { id: userA.id }, data: { isActive: false } });
  await assert.rejects(
    () => createPublicMessage(userAViewer, { ticketId: ticketA.id, body: "inactive" }),
    ticketError("FORBIDDEN"),
  );
  await assert.rejects(
    () =>
      uploadMessageAttachments(
        userAViewer,
        publicMessage.id,
        [{ originalName: "inactive.txt", data: TEXT_BYTES }],
        { storage },
      ),
    ticketError("FORBIDDEN"),
  );
  await assert.rejects(
    () => listTicketMessages(userAViewer, ticketA.id),
    AuthenticationRequiredError,
  );
  await assert.rejects(
    () => getAttachmentDownload(userAViewer, attachmentId, { storage }),
    AuthenticationRequiredError,
  );
  await assert.rejects(
    () =>
      createPublicMessage(
        { ...userAViewer, isActive: false },
        { ticketId: ticketA.id, body: "inactive" },
      ),
    AuthenticationRequiredError,
  );

  const missingViewer = { ...userAViewer, id: "missing-user-id" };
  await assert.rejects(
    () => createPublicMessage(missingViewer, { ticketId: ticketA.id, body: "missing" }),
    ticketError("FORBIDDEN"),
  );
  await assert.rejects(
    () => listTicketMessages(missingViewer, ticketA.id),
    AuthenticationRequiredError,
  );
  await assert.rejects(
    () => getAttachmentDownload(missingViewer, attachmentId, { storage }),
    AuthenticationRequiredError,
  );

  // Rejected attempts did not add any message or attachment rows.
  assert.equal(await prisma.ticketMessage.count({ where: { ticketId: ticketA.id } }), 2);
  assert.equal(
    await prisma.ticketAttachment.count({ where: { message: { ticketId: ticketA.id } } }),
    1,
  );
});

test("local attachment storage is opaque, exclusive and confined to its root", async () => {
  const { dir, storage } = await createTempStorage();

  const first = await storage.save(PDF_BYTES);
  const second = await storage.save(PDF_BYTES);
  assert.notEqual(first.storedName, second.storedName);
  assert.match(first.storedName, /^[A-Za-z0-9_-]{32}$/);
  assert.match(second.storedName, /^[A-Za-z0-9_-]{32}$/);
  assert.deepEqual(await storage.read(first.storedName), PDF_BYTES);
  assert.deepEqual(await storage.read(second.storedName), PDF_BYTES);
  assert.equal(await storage.read("missing-stored-name-1234567890"), null);

  await assert.rejects(() => storage.read("../escape"));
  await assert.rejects(() => storage.read("nested/file"));
  await assert.rejects(() => storage.delete("..\\escape"));
  await assert.rejects(() => storage.read("short"));

  await storage.delete(first.storedName);
  assert.equal(await storage.read(first.storedName), null);
  await storage.delete(first.storedName);
  assert.deepEqual((await readdir(dir)).sort(), [second.storedName]);

  // Ensure the test directory itself stays outside the public web tree.
  assert.equal(path.basename(dir).startsWith("ticketfarsi-attachments-"), true);
  assert.equal(dir.includes(`${path.sep}public${path.sep}`), false);
});
