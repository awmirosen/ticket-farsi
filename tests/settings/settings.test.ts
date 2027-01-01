import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, test } from "node:test";

import type { TicketPriority } from "@/generated/prisma/enums";
import type { Role } from "@/generated/prisma/enums";
import { formatAttachmentTemplate, validateSelectedAttachments } from "@/lib/attachments/client";
import { AttachmentValidationError } from "@/lib/attachments/errors";
import { validateAttachmentFile } from "@/lib/attachments/files";
import { attachmentLimitsFromSettings, normalizeAttachmentLimits } from "@/lib/attachments/limits";
import { LocalAttachmentStorage } from "@/lib/attachments/storage";
import {
  parseAttachmentUploadFormData,
  parseAttachmentUploadRequest,
} from "@/lib/attachments/upload-form";
import { AuthenticationRequiredError, PermissionDeniedError } from "@/lib/auth/authorization";
import { PERMISSIONS, can } from "@/lib/auth/permissions";
import { loadViewerById, type Viewer } from "@/lib/auth/viewer";
import { prisma } from "@/lib/db";
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from "@/lib/repositories/audit-log";
import { parseStoredSettings } from "@/lib/repositories/settings";
import { createPublicMessage, uploadMessageAttachments } from "@/lib/services/messages";
import {
  SettingsError,
  getSettings,
  loadEffectiveSettings,
  toSettingsErrorCode,
  updateSettings,
} from "@/lib/services/settings";
import {
  assignTicket,
  changeTicketPriority,
  changeTicketStatus,
  createTicket,
  getTicketDetail,
  TicketError,
} from "@/lib/services/tickets";
import {
  DEFAULT_HELPDESK_SETTINGS,
  HELPDESK_SETTINGS_KEY,
  cloneDefaultSettings,
  type HelpdeskSettings,
} from "@/lib/settings/defaults";
import {
  readSettingsFormData,
  resolveSettingsVersion,
  updateSettingsFormSchema,
  updateSettingsSchema,
  type SettingsActionState,
  type SettingsFormRawValues,
  type UpdateSettingsInput,
} from "@/lib/validation/settings";
import { assertIsolatedTestDatabase } from "../support/test-database";

assertIsolatedTestDatabase();

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const createdUserIds: string[] = [];
const createdCategoryIds: string[] = [];
const createdTicketIds: string[] = [];
const tempDirs: string[] = [];

const PDF_BYTES = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
const TEXT_BYTES = Buffer.from("Hello support\nThis is plain text.\n", "utf-8");

type SettingsOverrides = {
  ticketDefaultPriority?: TicketPriority;
  attachmentMaxFileSizeMb?: number;
  attachmentMaxPerMessage?: number;
  notifications?: Partial<HelpdeskSettings["notifications"]>;
};

async function createUser(role: Role, label: string, isActive = true) {
  const user = await prisma.user.create({
    data: {
      name: `Phase10 ${label} ${suffix}`,
      email: `phase10-${label}-${suffix}@example.invalid`,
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
      slug: `phase10-${label}-${suffix}`,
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

async function createTestTicket(
  viewer: Viewer,
  categoryId: string,
  title: string,
): Promise<Awaited<ReturnType<typeof createTicket>>> {
  const ticket = await createTicket(viewer, {
    title,
    description: `${title} description`,
    categoryId,
  });
  createdTicketIds.push(ticket.id);
  return ticket;
}

async function createTempStorage() {
  const dir = await mkdtemp(path.join(tmpdir(), "ticketfarsi-settings-"));
  tempDirs.push(dir);
  return { dir, storage: new LocalAttachmentStorage(dir) };
}

function buildUpdateInput(
  base: HelpdeskSettings,
  expectedVersion: number,
  overrides: SettingsOverrides = {},
): UpdateSettingsInput {
  return {
    ticketDefaultPriority: overrides.ticketDefaultPriority ?? base.ticketDefaultPriority,
    attachmentMaxFileSizeMb: overrides.attachmentMaxFileSizeMb ?? base.attachmentMaxFileSizeMb,
    attachmentMaxPerMessage: overrides.attachmentMaxPerMessage ?? base.attachmentMaxPerMessage,
    notifications: {
      ...base.notifications,
      ...overrides.notifications,
    },
    expectedVersion,
  };
}

async function saveSettings(admin: Viewer, overrides: SettingsOverrides = {}) {
  const current = await getSettings(admin);
  return updateSettings(admin, buildUpdateInput(current.settings, current.version, overrides));
}

function isSettingsError(code: string) {
  return (error: unknown) => error instanceof SettingsError && error.code === code;
}

function isTicketError(code: string) {
  return (error: unknown) => error instanceof TicketError && error.code === code;
}

function isAttachmentError(code: string) {
  return (error: unknown) => error instanceof AttachmentValidationError && error.code === code;
}

function makeFormData(files: Array<{ name: string; data: Buffer }>) {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", new File([new Uint8Array(file.data)], file.name));
  }
  return formData;
}

async function setStoredValue(value: unknown) {
  await prisma.systemSetting.upsert({
    where: { key: HELPDESK_SETTINGS_KEY },
    update: { value: value as never },
    create: { key: HELPDESK_SETTINGS_KEY, value: value as never },
  });
}

afterEach(async () => {
  await prisma.systemSetting.deleteMany({ where: { key: HELPDESK_SETTINGS_KEY } });
});

after(async () => {
  if (createdUserIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actorId: { in: createdUserIds } },
          { entityId: { in: [...createdUserIds, ...createdTicketIds, HELPDESK_SETTINGS_KEY] } },
        ],
      },
    });
  }

  if (createdTicketIds.length > 0) {
    await prisma.notification.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
    await prisma.ticketHistory.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
    await prisma.ticketMessage.deleteMany({ where: { ticketId: { in: createdTicketIds } } });
    await prisma.ticket.deleteMany({ where: { id: { in: createdTicketIds } } });
  }

  if (createdCategoryIds.length > 0) {
    await prisma.ticketCategory.deleteMany({ where: { id: { in: createdCategoryIds } } });
  }

  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }

  await prisma.systemSetting.deleteMany({ where: { key: HELPDESK_SETTINGS_KEY } });
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  await prisma.$disconnect();
});

test("settings defaults and malformed stored values fall back safely", async () => {
  const admin = await createUser("ADMIN", "defaults-admin");
  const adminViewer = await viewerFor(admin.id);

  assert.deepEqual(await loadEffectiveSettings(), {
    ticketDefaultPriority: "MEDIUM",
    attachmentMaxFileSizeMb: 10,
    attachmentMaxPerMessage: 5,
    notifications: {
      ticketAssigned: true,
      publicReply: true,
      statusChanged: true,
      priorityChanged: true,
    },
  });

  const defaultsView = await getSettings(adminViewer);
  assert.deepEqual(defaultsView.settings, DEFAULT_HELPDESK_SETTINGS);
  assert.equal(defaultsView.version, 0);
  assert.equal(defaultsView.updatedAt, null);
  assert.equal(defaultsView.exists, false);

  assert.deepEqual(parseStoredSettings(null), {
    settings: cloneDefaultSettings(),
    version: 0,
  });
  assert.deepEqual(parseStoredSettings("not-json-object"), {
    settings: cloneDefaultSettings(),
    version: 0,
  });
  assert.deepEqual(parseStoredSettings({ version: "x", settings: [] }), {
    settings: cloneDefaultSettings(),
    version: 0,
  });

  await setStoredValue({
    version: 4,
    settings: {
      ticketDefaultPriority: "EXTREME",
      attachmentMaxFileSizeMb: 999,
      attachmentMaxPerMessage: "many",
      notifications: {
        ticketAssigned: false,
        publicReply: "yes",
      },
    },
  });

  const malformedView = await getSettings(adminViewer);
  assert.equal(malformedView.version, 4);
  assert.equal(malformedView.exists, true);
  assert.equal(malformedView.settings.ticketDefaultPriority, "MEDIUM");
  assert.equal(malformedView.settings.attachmentMaxFileSizeMb, 10);
  assert.equal(malformedView.settings.attachmentMaxPerMessage, 5);
  assert.equal(malformedView.settings.notifications.ticketAssigned, false);
  assert.equal(malformedView.settings.notifications.publicReply, true);
  assert.equal(malformedView.settings.notifications.statusChanged, true);
  assert.equal(malformedView.settings.notifications.priorityChanged, true);
  assert.deepEqual(await loadEffectiveSettings(), malformedView.settings);
});

test("permission catalog grants settings permissions to ADMIN only", () => {
  assert.equal(can("ADMIN", PERMISSIONS.SETTINGS_READ), true);
  assert.equal(can("ADMIN", PERMISSIONS.SETTINGS_UPDATE), true);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.SETTINGS_READ), false);
  assert.equal(can("SUPPORT_AGENT", PERMISSIONS.SETTINGS_UPDATE), false);
  assert.equal(can("USER", PERMISSIONS.SETTINGS_READ), false);
  assert.equal(can("USER", PERMISSIONS.SETTINGS_UPDATE), false);
});

test("settings schemas and form readers reject unexpected fields and invalid values", () => {
  const validServiceInput: UpdateSettingsInput = buildUpdateInput(cloneDefaultSettings(), 0);
  assert.equal(updateSettingsSchema.safeParse(validServiceInput).success, true);

  for (const extra of ["storagePath", "storageDir", "actorId", "role", "isActive", "secrets"]) {
    assert.equal(
      updateSettingsSchema.safeParse({ ...validServiceInput, [extra]: "override" }).success,
      false,
      `settings schema must reject ${extra}`,
    );
  }

  assert.equal(
    updateSettingsSchema.safeParse({ ...validServiceInput, ticketDefaultPriority: "CRITICAL" })
      .success,
    false,
  );
  assert.equal(
    updateSettingsSchema.safeParse({ ...validServiceInput, attachmentMaxFileSizeMb: 0 }).success,
    false,
  );
  assert.equal(
    updateSettingsSchema.safeParse({ ...validServiceInput, attachmentMaxFileSizeMb: 21 }).success,
    false,
  );
  assert.equal(
    updateSettingsSchema.safeParse({ ...validServiceInput, attachmentMaxFileSizeMb: 1.5 }).success,
    false,
  );
  assert.equal(
    updateSettingsSchema.safeParse({ ...validServiceInput, attachmentMaxPerMessage: 0 }).success,
    false,
  );
  assert.equal(
    updateSettingsSchema.safeParse({ ...validServiceInput, attachmentMaxPerMessage: 11 }).success,
    false,
  );
  assert.equal(
    updateSettingsSchema.safeParse({ ...validServiceInput, expectedVersion: -1 }).success,
    false,
  );
  assert.equal(
    updateSettingsSchema.safeParse({ ...validServiceInput, expectedVersion: 1.5 }).success,
    false,
  );
  assert.equal(
    updateSettingsSchema.safeParse({
      ...validServiceInput,
      notifications: { ...validServiceInput.notifications, publicReply: "false" },
    }).success,
    false,
  );

  const rawForm: SettingsFormRawValues = {
    ticketDefaultPriority: "HIGH",
    attachmentMaxFileSizeMb: "8",
    attachmentMaxPerMessage: "3",
    notifications: {
      ticketAssigned: true,
      publicReply: false,
      statusChanged: true,
      priorityChanged: false,
    },
    expectedVersion: "2",
  };

  const parsedForm = updateSettingsFormSchema.safeParse(rawForm);
  assert.equal(parsedForm.success, true);
  if (parsedForm.success) {
    assert.deepEqual(parsedForm.data, {
      ticketDefaultPriority: "HIGH",
      attachmentMaxFileSizeMb: 8,
      attachmentMaxPerMessage: 3,
      notifications: {
        ticketAssigned: true,
        publicReply: false,
        statusChanged: true,
        priorityChanged: false,
      },
      expectedVersion: 2,
    });
  }

  for (const invalid of [
    { ...rawForm, attachmentMaxFileSizeMb: "21" },
    { ...rawForm, attachmentMaxFileSizeMb: "1.5" },
    { ...rawForm, attachmentMaxPerMessage: "11" },
    { ...rawForm, expectedVersion: "-1" },
    { ...rawForm, ticketDefaultPriority: "NONE" },
    { ...rawForm, extra: "x" },
  ]) {
    assert.equal(updateSettingsFormSchema.safeParse(invalid).success, false);
  }

  const validForm = new FormData();
  validForm.set("ticketDefaultPriority", "LOW");
  validForm.set("attachmentMaxFileSizeMb", "7");
  validForm.set("attachmentMaxPerMessage", "2");
  validForm.set("notifyTicketAssigned", "true");
  validForm.set("notifyStatusChanged", "true");
  validForm.set("expectedVersion", "0");
  validForm.set("$ACTION_ID_123", "");
  const readValid = readSettingsFormData(validForm);
  assert.equal(readValid.ok, true);
  if (readValid.ok) {
    assert.deepEqual(readValid.values, {
      ticketDefaultPriority: "LOW",
      attachmentMaxFileSizeMb: "7",
      attachmentMaxPerMessage: "2",
      notifications: {
        ticketAssigned: true,
        publicReply: false,
        statusChanged: true,
        priorityChanged: false,
      },
      expectedVersion: "0",
    });
  }

  const unexpected = new FormData();
  unexpected.set("ticketDefaultPriority", "LOW");
  unexpected.set("storagePath", "/tmp/evil");
  assert.equal(readSettingsFormData(unexpected).ok, false);

  const duplicate = new FormData();
  duplicate.append("attachmentMaxFileSizeMb", "5");
  duplicate.append("attachmentMaxFileSizeMb", "6");
  assert.equal(readSettingsFormData(duplicate).ok, false);

  const badCheckbox = new FormData();
  badCheckbox.set("notifyTicketAssigned", "maybe");
  assert.equal(readSettingsFormData(badCheckbox).ok, false);

  const fileValue = new FormData();
  fileValue.append("ticketDefaultPriority", new File(["x"], "x.txt"));
  assert.equal(readSettingsFormData(fileValue).ok, false);

  assert.equal(resolveSettingsVersion({ status: "idle" }, 2), 2);
  assert.equal(resolveSettingsVersion({ status: "success", version: 3 }, 2), 3);
  assert.equal(
    resolveSettingsVersion({ status: "error", code: "CONFLICT", latestVersion: 7 }, 2),
    7,
  );
  assert.equal(resolveSettingsVersion({ status: "error", code: "INVALID_INPUT" }, 2), 2);
  assert.equal(
    resolveSettingsVersion(
      { status: "error", code: "VERSION_EXHAUSTED" } satisfies SettingsActionState,
      2,
    ),
    2,
  );
});

test("settings access requires an active database-backed administrator", async () => {
  const admin = await createUser("ADMIN", "auth-admin");
  const support = await createUser("SUPPORT_AGENT", "auth-support");
  const user = await createUser("USER", "auth-user");
  const adminViewer = await viewerFor(admin.id);
  const supportViewer = await viewerFor(support.id);
  const userViewer = await viewerFor(user.id);

  await assert.rejects(() => getSettings(supportViewer), PermissionDeniedError);
  await assert.rejects(() => getSettings(userViewer), PermissionDeniedError);
  await assert.rejects(
    () => updateSettings(supportViewer, buildUpdateInput(cloneDefaultSettings(), 0)),
    PermissionDeniedError,
  );
  await assert.rejects(
    () => updateSettings(userViewer, buildUpdateInput(cloneDefaultSettings(), 0)),
    PermissionDeniedError,
  );

  const forgedAdmin = { ...userViewer, role: "ADMIN" as const, isActive: true };
  await assert.rejects(() => getSettings(forgedAdmin), PermissionDeniedError);
  await assert.rejects(
    () => updateSettings(forgedAdmin, buildUpdateInput(cloneDefaultSettings(), 0)),
    isSettingsError("FORBIDDEN"),
  );
  assert.equal(await prisma.systemSetting.count({ where: { key: HELPDESK_SETTINGS_KEY } }), 0);

  await prisma.user.update({ where: { id: admin.id }, data: { isActive: false } });
  await assert.rejects(() => getSettings(adminViewer), AuthenticationRequiredError);
  await assert.rejects(
    () => updateSettings(adminViewer, buildUpdateInput(cloneDefaultSettings(), 0)),
    isSettingsError("FORBIDDEN"),
  );

  const inactiveViewer = { ...adminViewer, isActive: false };
  await assert.rejects(() => getSettings(inactiveViewer), AuthenticationRequiredError);
  await assert.rejects(
    () => updateSettings(inactiveViewer, buildUpdateInput(cloneDefaultSettings(), 0)),
    AuthenticationRequiredError,
  );
  await assert.rejects(() => getSettings({ ...adminViewer, id: "" }), AuthenticationRequiredError);
});

test("settings updates persist, audit once, and no-ops or stale writes change nothing", async () => {
  const admin = await createUser("ADMIN", "persist-admin");
  const adminViewer = await viewerFor(admin.id);

  const updated = await updateSettings(adminViewer, {
    ticketDefaultPriority: "HIGH",
    attachmentMaxFileSizeMb: 8,
    attachmentMaxPerMessage: 3,
    notifications: {
      ticketAssigned: true,
      publicReply: false,
      statusChanged: false,
      priorityChanged: true,
    },
    expectedVersion: 0,
  });

  assert.equal(updated.version, 1);
  assert.equal(updated.exists, true);
  assert.ok(updated.updatedAt instanceof Date);
  assert.deepEqual(updated.settings, {
    ticketDefaultPriority: "HIGH",
    attachmentMaxFileSizeMb: 8,
    attachmentMaxPerMessage: 3,
    notifications: {
      ticketAssigned: true,
      publicReply: false,
      statusChanged: false,
      priorityChanged: true,
    },
  });
  assert.deepEqual((await getSettings(adminViewer)).settings, updated.settings);

  const storedRow = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  assert.deepEqual(storedRow.value, {
    version: 1,
    settings: updated.settings,
  });

  const logsAfterUpdate = await prisma.auditLog.findMany({
    where: {
      action: AUDIT_ACTIONS.SETTINGS_UPDATED,
      entityType: AUDIT_ENTITY_TYPES.SETTINGS,
      entityId: HELPDESK_SETTINGS_KEY,
      actorId: admin.id,
    },
  });
  assert.equal(logsAfterUpdate.length, 1);
  assert.deepEqual(logsAfterUpdate[0].metadata, {
    changedFields: [
      "ticketDefaultPriority",
      "attachmentMaxFileSizeMb",
      "attachmentMaxPerMessage",
      "notifications.publicReply",
      "notifications.statusChanged",
    ],
  });
  const serializedAudit = JSON.stringify(logsAfterUpdate[0].metadata);
  for (const value of ["MEDIUM", "HIGH", "false", "storagePath", "password"]) {
    assert.equal(serializedAudit.includes(value), false);
  }

  const noOp = await updateSettings(
    adminViewer,
    buildUpdateInput(updated.settings, updated.version),
  );
  assert.equal(noOp.version, updated.version);
  assert.equal(noOp.updatedAt?.getTime(), updated.updatedAt?.getTime());
  assert.equal(
    await prisma.auditLog.count({
      where: { action: AUDIT_ACTIONS.SETTINGS_UPDATED, entityId: HELPDESK_SETTINGS_KEY },
    }),
    1,
  );
  const afterNoOp = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  assert.deepEqual(afterNoOp.value, storedRow.value);
  assert.equal(afterNoOp.updatedAt.getTime(), storedRow.updatedAt.getTime());

  await assert.rejects(
    () =>
      updateSettings(
        adminViewer,
        buildUpdateInput(updated.settings, 0, { ticketDefaultPriority: "URGENT" }),
      ),
    isSettingsError("CONFLICT"),
  );
  await assert.rejects(
    () =>
      updateSettings(adminViewer, {
        ...buildUpdateInput(updated.settings, updated.version),
        storagePath: "/tmp/override",
      } as unknown as UpdateSettingsInput),
    isSettingsError("INVALID_INPUT"),
  );

  const afterRejected = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  assert.deepEqual(afterRejected.value, storedRow.value);
  assert.equal(
    await prisma.auditLog.count({
      where: { action: AUDIT_ACTIONS.SETTINGS_UPDATED, entityId: HELPDESK_SETTINGS_KEY },
    }),
    1,
  );
  assert.equal(toSettingsErrorCode(new SettingsError("CONFLICT")), "CONFLICT");
  assert.equal(toSettingsErrorCode(new AuthenticationRequiredError()), "UNAUTHENTICATED");
  assert.equal(toSettingsErrorCode(new PermissionDeniedError()), "FORBIDDEN");
  assert.equal(toSettingsErrorCode(new Error("boom")), "UNKNOWN");
});

test("settings write and audit entry roll back together on audit failure", async () => {
  const admin = await createUser("ADMIN", "rollback-admin");
  const adminViewer = await viewerFor(admin.id);

  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION phase10_fail_settings_audit() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.action = 'SETTINGS_UPDATED' THEN
        RAISE EXCEPTION 'forced settings audit failure';
      END IF;
      RETURN NEW;
    END;
    $$
  `);
  await prisma.$executeRawUnsafe(`
    CREATE TRIGGER phase10_fail_settings_audit
    BEFORE INSERT ON "AuditLog"
    FOR EACH ROW EXECUTE FUNCTION phase10_fail_settings_audit()
  `);

  try {
    await assert.rejects(
      () =>
        updateSettings(
          adminViewer,
          buildUpdateInput(cloneDefaultSettings(), 0, { ticketDefaultPriority: "URGENT" }),
        ),
      /forced settings audit failure|Invalid `prisma/,
    );

    assert.equal(await prisma.systemSetting.count({ where: { key: HELPDESK_SETTINGS_KEY } }), 0);
    assert.equal(
      await prisma.auditLog.count({
        where: { actorId: admin.id, action: AUDIT_ACTIONS.SETTINGS_UPDATED },
      }),
      0,
    );
  } finally {
    await prisma.$executeRawUnsafe(
      'DROP TRIGGER IF EXISTS phase10_fail_settings_audit ON "AuditLog"',
    );
    await prisma.$executeRawUnsafe("DROP FUNCTION IF EXISTS phase10_fail_settings_audit()");
  }

  const recovered = await updateSettings(
    adminViewer,
    buildUpdateInput(cloneDefaultSettings(), 0, { ticketDefaultPriority: "URGENT" }),
  );
  assert.equal(recovered.version, 1);
  assert.equal(recovered.settings.ticketDefaultPriority, "URGENT");
  assert.equal(
    await prisma.auditLog.count({
      where: { actorId: admin.id, action: AUDIT_ACTIONS.SETTINGS_UPDATED },
    }),
    1,
  );
});

test("concurrent settings updates reject stale submissions deterministically", async () => {
  const admin = await createUser("ADMIN", "concurrency-admin");
  const adminViewer = await viewerFor(admin.id);
  const base = cloneDefaultSettings();

  const results = await Promise.allSettled([
    updateSettings(adminViewer, buildUpdateInput(base, 0, { ticketDefaultPriority: "HIGH" })),
    updateSettings(adminViewer, buildUpdateInput(base, 0, { ticketDefaultPriority: "LOW" })),
  ]);

  const fulfilled = results.filter(
    (result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof updateSettings>>> =>
      result.status === "fulfilled",
  );
  const rejected = results.filter(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.ok(rejected[0].reason instanceof SettingsError);
  assert.equal(rejected[0].reason.code, "CONFLICT");

  const winnerPriority = fulfilled[0].value.settings.ticketDefaultPriority;
  const stored = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  assert.equal(parseStoredSettings(stored.value).settings.ticketDefaultPriority, winnerPriority);

  const logs = await prisma.auditLog.findMany({
    where: {
      actorId: admin.id,
      action: AUDIT_ACTIONS.SETTINGS_UPDATED,
      entityType: AUDIT_ENTITY_TYPES.SETTINGS,
      entityId: HELPDESK_SETTINGS_KEY,
    },
  });
  assert.equal(logs.length, 1);
  assert.deepEqual(logs[0].metadata, { changedFields: ["ticketDefaultPriority"] });
});

test("non-object malformed stored settings are repaired by a valid save", async () => {
  const admin = await createUser("ADMIN", "corrupt-json-admin");
  const adminViewer = await viewerFor(admin.id);

  await setStoredValue("corrupt-json-payload");

  const before = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  assert.equal(before.value, "corrupt-json-payload");

  const view = await getSettings(adminViewer);
  assert.equal(view.version, 0);
  assert.equal(view.exists, true);
  assert.deepEqual(view.settings, DEFAULT_HELPDESK_SETTINGS);

  const repaired = await updateSettings(
    adminViewer,
    buildUpdateInput(DEFAULT_HELPDESK_SETTINGS, 0),
  );
  assert.equal(repaired.version, 1);
  assert.deepEqual(repaired.settings, DEFAULT_HELPDESK_SETTINGS);

  const storedAfter = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  assert.deepEqual(storedAfter.value, {
    version: 1,
    settings: DEFAULT_HELPDESK_SETTINGS,
  });
  assert.equal(
    await prisma.auditLog.count({
      where: {
        actorId: admin.id,
        action: AUDIT_ACTIONS.SETTINGS_UPDATED,
        entityId: HELPDESK_SETTINGS_KEY,
      },
    }),
    1,
  );
});

test("malformed stored settings are repaired by a valid default save", async () => {
  const admin = await createUser("ADMIN", "repair-admin");
  const adminViewer = await viewerFor(admin.id);

  await setStoredValue({
    version: 0,
    settings: {
      ticketDefaultPriority: "MEDIUM",
      attachmentMaxFileSizeMb: 10,
      attachmentMaxPerMessage: 5,
      notifications: {
        ticketAssigned: true,
        publicReply: true,
        statusChanged: true,
      },
      unknownField: "should-be-removed",
    },
  });

  const before = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  assert.equal(
    "unknownField" in ((before.value as Record<string, unknown>).settings as object),
    true,
  );

  const repaired = await updateSettings(adminViewer, buildUpdateInput(cloneDefaultSettings(), 0));

  assert.equal(repaired.version, 1);
  assert.equal(repaired.exists, true);
  assert.deepEqual(repaired.settings, DEFAULT_HELPDESK_SETTINGS);

  const storedAfter = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  assert.deepEqual(storedAfter.value, {
    version: 1,
    settings: DEFAULT_HELPDESK_SETTINGS,
  });

  const repairLogs = await prisma.auditLog.findMany({
    where: {
      actorId: admin.id,
      action: AUDIT_ACTIONS.SETTINGS_UPDATED,
      entityType: AUDIT_ENTITY_TYPES.SETTINGS,
      entityId: HELPDESK_SETTINGS_KEY,
    },
  });
  assert.equal(repairLogs.length, 1);
  assert.deepEqual(repairLogs[0].metadata, { changedFields: [] });

  // A valid no-op after the repair still does not write or create audit logs.
  const afterRepairNoOp = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  const noOp = await updateSettings(adminViewer, buildUpdateInput(DEFAULT_HELPDESK_SETTINGS, 1));
  assert.equal(noOp.version, 1);
  assert.equal(
    await prisma.auditLog.count({
      where: { actorId: admin.id, action: AUDIT_ACTIONS.SETTINGS_UPDATED },
    }),
    1,
  );
  const afterNoOp = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  assert.deepEqual(afterNoOp.value, afterRepairNoOp.value);
  assert.equal(afterNoOp.updatedAt.getTime(), afterRepairNoOp.updatedAt.getTime());
});

test("malformed stored settings preserve optimistic concurrency while repairing", async () => {
  const admin = await createUser("ADMIN", "repair-conflict-admin");
  const adminViewer = await viewerFor(admin.id);

  await setStoredValue({
    version: 3,
    settings: {
      ticketDefaultPriority: "MEDIUM",
      attachmentMaxFileSizeMb: 10,
      attachmentMaxPerMessage: 5,
      notifications: {
        ticketAssigned: true,
        publicReply: true,
        statusChanged: true,
      },
    },
  });
  const original = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });

  let conflict: unknown;
  try {
    await updateSettings(adminViewer, buildUpdateInput(cloneDefaultSettings(), 2));
  } catch (error) {
    conflict = error;
  }

  assert.ok(conflict instanceof SettingsError);
  assert.equal(conflict.code, "CONFLICT");
  assert.equal(conflict.latestVersion, 3);
  assert.equal(
    await prisma.auditLog.count({
      where: { actorId: admin.id, action: AUDIT_ACTIONS.SETTINGS_UPDATED },
    }),
    0,
  );
  const afterConflict = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  assert.deepEqual(afterConflict.value, original.value);
  assert.equal(afterConflict.updatedAt.getTime(), original.updatedAt.getTime());

  const repaired = await updateSettings(adminViewer, buildUpdateInput(cloneDefaultSettings(), 3));
  assert.equal(repaired.version, 4);
  const storedAfter = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  assert.deepEqual(storedAfter.value, {
    version: 4,
    settings: DEFAULT_HELPDESK_SETTINGS,
  });
  assert.equal(
    await prisma.auditLog.count({
      where: { actorId: admin.id, action: AUDIT_ACTIONS.SETTINGS_UPDATED },
    }),
    1,
  );
});

test("stale settings conflicts expose latestVersion for immediate retry", async () => {
  const admin = await createUser("ADMIN", "latest-version-admin");
  const adminViewer = await viewerFor(admin.id);
  const base = cloneDefaultSettings();

  const first = await updateSettings(
    adminViewer,
    buildUpdateInput(base, 0, { ticketDefaultPriority: "HIGH" }),
  );
  assert.equal(first.version, 1);

  let conflict: unknown;
  try {
    await updateSettings(adminViewer, buildUpdateInput(base, 0, { ticketDefaultPriority: "LOW" }));
  } catch (error) {
    conflict = error;
  }

  assert.ok(conflict instanceof SettingsError);
  assert.equal(conflict.code, "CONFLICT");
  assert.equal(conflict.latestVersion, 1);

  const retried = await updateSettings(
    adminViewer,
    buildUpdateInput(base, conflict.latestVersion, { ticketDefaultPriority: "LOW" }),
  );
  assert.equal(retried.version, 2);
  assert.equal(retried.settings.ticketDefaultPriority, "LOW");
  assert.equal(
    await prisma.auditLog.count({
      where: { actorId: admin.id, action: AUDIT_ACTIONS.SETTINGS_UPDATED },
    }),
    2,
  );
});

test("settings version overflow fails safely without corrupting stored settings", async () => {
  const admin = await createUser("ADMIN", "overflow-admin");
  const adminViewer = await viewerFor(admin.id);
  const maxVersion = Number.MAX_SAFE_INTEGER;

  await setStoredValue({
    version: maxVersion,
    settings: cloneDefaultSettings(),
  });
  const original = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });

  let overflow: unknown;
  try {
    await updateSettings(
      adminViewer,
      buildUpdateInput(cloneDefaultSettings(), maxVersion, {
        ticketDefaultPriority: "URGENT",
      }),
    );
  } catch (error) {
    overflow = error;
  }

  assert.ok(overflow instanceof SettingsError);
  assert.equal(overflow.code, "VERSION_EXHAUSTED");
  assert.equal(overflow.latestVersion, undefined);

  const storedAfter = await prisma.systemSetting.findUniqueOrThrow({
    where: { key: HELPDESK_SETTINGS_KEY },
  });
  assert.deepEqual(storedAfter.value, original.value);
  assert.equal(storedAfter.updatedAt.getTime(), original.updatedAt.getTime());
  assert.equal(
    await prisma.auditLog.count({
      where: { actorId: admin.id, action: AUDIT_ACTIONS.SETTINGS_UPDATED },
    }),
    0,
  );

  const noOp = await updateSettings(
    adminViewer,
    buildUpdateInput(cloneDefaultSettings(), maxVersion),
  );
  assert.equal(noOp.version, maxVersion);
  assert.deepEqual(noOp.settings, DEFAULT_HELPDESK_SETTINGS);
});

test("new tickets use the configured default priority consistently", async () => {
  const admin = await createUser("ADMIN", "priority-admin");
  const creator = await createUser("USER", "priority-creator");
  const category = await createCategory("priority");
  const adminViewer = await viewerFor(admin.id);
  const creatorViewer = await viewerFor(creator.id);

  const defaultTicket = await createTestTicket(creatorViewer, category.id, "Default priority");
  assert.equal(defaultTicket.priority, "MEDIUM");

  const updated = await saveSettings(adminViewer, { ticketDefaultPriority: "HIGH" });
  assert.equal(updated.settings.ticketDefaultPriority, "HIGH");

  const highTicket = await createTestTicket(creatorViewer, category.id, "High priority");

  assert.equal(highTicket.priority, "HIGH");
  const refreshedDefault = await prisma.ticket.findUniqueOrThrow({
    where: { id: defaultTicket.id },
    select: { priority: true },
  });
  assert.equal(refreshedDefault.priority, "MEDIUM");

  const creationHistory = await prisma.ticketHistory.findFirstOrThrow({
    where: { ticketId: highTicket.id, action: "TICKET_CREATED" },
  });
  assert.deepEqual(creationHistory.metadata, {
    status: "OPEN",
    priority: "HIGH",
    categoryId: category.id,
    assigneeId: null,
  });

  const creationAudit = await prisma.auditLog.findFirstOrThrow({
    where: { entityId: highTicket.id, action: AUDIT_ACTIONS.TICKET_CREATED },
  });
  assert.deepEqual(creationAudit.metadata, {
    number: highTicket.number,
    status: "OPEN",
    priority: "HIGH",
    categoryId: category.id,
  });
});

test("attachment limits are enforced server-side and mirrored client-side", async () => {
  const admin = await createUser("ADMIN", "attachment-admin");
  const creator = await createUser("USER", "attachment-creator");
  const category = await createCategory("attachment");
  const adminViewer = await viewerFor(admin.id);
  const creatorViewer = await viewerFor(creator.id);
  const { dir, storage } = await createTempStorage();

  await saveSettings(adminViewer, { attachmentMaxFileSizeMb: 1, attachmentMaxPerMessage: 1 });

  const effectiveSettings = await loadEffectiveSettings();
  const limits = attachmentLimitsFromSettings(effectiveSettings);
  assert.deepEqual(limits, {
    maxFileSizeMb: 1,
    maxFileSizeBytes: 1024 * 1024,
    maxPerMessage: 1,
  });

  const detail = await getTicketDetail(
    creatorViewer,
    (await createTestTicket(creatorViewer, category.id, "Limits ticket")).id,
  );
  assert.ok(detail);
  assert.deepEqual(detail.attachmentLimits, limits);

  const oversizedBytes = Buffer.alloc(1024 * 1024 + 1, 0x61);
  assert.throws(
    () =>
      validateAttachmentFile(
        { originalName: "big.txt", data: oversizedBytes },
        { maxFileSizeBytes: limits.maxFileSizeBytes },
      ),
    isAttachmentError("ATTACHMENT_TOO_LARGE"),
  );
  assert.equal(
    validateAttachmentFile(
      { originalName: "small.txt", data: TEXT_BYTES },
      { maxFileSizeBytes: limits.maxFileSizeBytes },
    ).size,
    TEXT_BYTES.length,
  );

  await assert.rejects(
    () =>
      parseAttachmentUploadFormData(
        makeFormData([
          { name: "one.txt", data: TEXT_BYTES },
          { name: "two.txt", data: TEXT_BYTES },
        ]),
        limits,
      ),
    isAttachmentError("ATTACHMENT_LIMIT_EXCEEDED"),
  );
  await assert.rejects(
    () =>
      parseAttachmentUploadFormData(
        makeFormData([{ name: "big.txt", data: oversizedBytes }]),
        limits,
      ),
    isAttachmentError("ATTACHMENT_TOO_LARGE"),
  );
  await assert.rejects(
    () =>
      parseAttachmentUploadRequest(
        new Request("http://localhost/api/messages/message-1/attachments", {
          method: "POST",
          body: makeFormData([
            { name: "one.txt", data: TEXT_BYTES },
            { name: "two.txt", data: TEXT_BYTES },
          ]),
        }),
        limits,
      ),
    isAttachmentError("ATTACHMENT_LIMIT_EXCEEDED"),
  );

  const ticket = await createTestTicket(creatorViewer, category.id, "Upload limits ticket");
  const message = await createPublicMessage(creatorViewer, {
    ticketId: ticket.id,
    body: "message with limits",
  });

  await assert.rejects(
    () =>
      uploadMessageAttachments(
        creatorViewer,
        message.id,
        [
          { originalName: "one.txt", data: TEXT_BYTES },
          { originalName: "two.txt", data: TEXT_BYTES },
        ],
        { storage },
      ),
    isTicketError("ATTACHMENT_LIMIT_EXCEEDED"),
  );
  assert.equal((await readdir(dir)).length, 0);
  assert.equal(await prisma.ticketAttachment.count({ where: { messageId: message.id } }), 0);

  await assert.rejects(
    () =>
      uploadMessageAttachments(
        creatorViewer,
        message.id,
        [{ originalName: "big.txt", data: oversizedBytes }],
        { storage },
      ),
    isTicketError("ATTACHMENT_TOO_LARGE"),
  );
  assert.equal((await readdir(dir)).length, 0);
  assert.equal(await prisma.ticketAttachment.count({ where: { messageId: message.id } }), 0);

  const uploaded = await uploadMessageAttachments(
    creatorViewer,
    message.id,
    [{ originalName: "one.txt", data: TEXT_BYTES }],
    { storage },
  );
  assert.equal(uploaded.attachments.length, 1);
  assert.equal((await readdir(dir)).length, 1);

  await assert.rejects(
    () =>
      uploadMessageAttachments(
        creatorViewer,
        message.id,
        [{ originalName: "second.txt", data: TEXT_BYTES }],
        { storage },
      ),
    isTicketError("ATTACHMENT_LIMIT_EXCEEDED"),
  );
  assert.equal((await readdir(dir)).length, 1);
  assert.equal(await prisma.ticketAttachment.count({ where: { messageId: message.id } }), 1);

  const ceilingLimits = attachmentLimitsFromSettings({
    attachmentMaxFileSizeMb: 999,
    attachmentMaxPerMessage: 999,
  });
  assert.equal(ceilingLimits.maxFileSizeMb, 20);
  assert.equal(ceilingLimits.maxFileSizeBytes, 20 * 1024 * 1024);
  assert.equal(ceilingLimits.maxPerMessage, 10);
  assert.deepEqual(normalizeAttachmentLimits({ maxFileSizeMb: 999, maxPerMessage: 999 }), {
    maxFileSizeBytes: 20 * 1024 * 1024,
    maxPerMessage: 10,
  });
  assert.throws(
    () =>
      validateAttachmentFile(
        { originalName: "too-big.txt", data: Buffer.alloc(20 * 1024 * 1024 + 1, 0x61) },
        { maxFileSizeMb: 999 },
      ),
    isAttachmentError("ATTACHMENT_TOO_LARGE"),
  );

  const clientLimits = {
    maxFileSizeBytes: limits.maxFileSizeBytes,
    maxPerMessage: limits.maxPerMessage,
  };
  assert.equal(
    validateSelectedAttachments([{ size: 10 }, { size: 10 }], clientLimits),
    "ATTACHMENT_LIMIT_EXCEEDED",
  );
  assert.equal(
    validateSelectedAttachments([{ size: limits.maxFileSizeBytes + 1 }], clientLimits),
    "ATTACHMENT_TOO_LARGE",
  );
  assert.equal(validateSelectedAttachments([{ size: 0 }], clientLimits), "ATTACHMENT_INVALID");
  assert.equal(validateSelectedAttachments([{ size: TEXT_BYTES.length }], clientLimits), null);

  assert.equal(
    formatAttachmentTemplate(
      "Up to {count} files, {size} MB each.",
      { maxFileSizeMb: 1, maxPerMessage: 2 },
      "en",
    ),
    "Up to 2 files, 1 MB each.",
  );
  const persian = formatAttachmentTemplate(
    "حداکثر {count} فایل، هر فایل تا {size} مگابایت.",
    { maxFileSizeMb: 1, maxPerMessage: 2 },
    "fa",
  );
  assert.ok(persian.includes("۲"));
  assert.ok(persian.includes("۱"));
});

test("each notification toggle suppresses only its own event", async () => {
  const admin = await createUser("ADMIN", "notify-admin");
  const creator = await createUser("USER", "notify-creator");
  const agent = await createUser("SUPPORT_AGENT", "notify-agent");
  const category = await createCategory("notify");
  const adminViewer = await viewerFor(admin.id);
  const creatorViewer = await viewerFor(creator.id);

  const allNotificationsEnabled = {
    ticketAssigned: true,
    publicReply: true,
    statusChanged: true,
    priorityChanged: true,
  };

  async function notificationCount(ticketId: string, type: string) {
    return prisma.notification.count({
      where: { ticketId, type: type as never },
    });
  }

  async function setNotifications(overrides: Partial<typeof allNotificationsEnabled>) {
    return saveSettings(adminViewer, {
      notifications: { ...allNotificationsEnabled, ...overrides },
    });
  }

  // Assignment toggle off: assignment history/audit still created, status notifications work.
  await setNotifications({ ticketAssigned: false });
  const assignmentTicket = await createTestTicket(
    creatorViewer,
    category.id,
    "Disabled assignment notifications",
  );
  await assignTicket(adminViewer, assignmentTicket.id, agent.id);
  assert.equal(await notificationCount(assignmentTicket.id, "TICKET_ASSIGNED"), 0);
  assert.equal(
    await prisma.ticketHistory.count({
      where: { ticketId: assignmentTicket.id, action: "TICKET_ASSIGNED" },
    }),
    1,
  );
  assert.equal(
    await prisma.auditLog.count({
      where: { entityId: assignmentTicket.id, action: AUDIT_ACTIONS.TICKET_ASSIGNED },
    }),
    1,
  );
  await changeTicketStatus(adminViewer, assignmentTicket.id, "IN_PROGRESS");
  assert.ok((await notificationCount(assignmentTicket.id, "STATUS_CHANGED")) > 0);

  // Public reply toggle off: reply audit still created, status notifications work.
  await setNotifications({ publicReply: false });
  const replyTicket = await createTestTicket(
    creatorViewer,
    category.id,
    "Disabled reply notifications",
  );
  const reply = await createPublicMessage(adminViewer, {
    ticketId: replyTicket.id,
    body: "reply with notifications disabled",
  });
  assert.equal(await notificationCount(replyTicket.id, "NEW_REPLY"), 0);
  assert.equal(
    await prisma.auditLog.count({
      where: { entityId: reply.id, action: AUDIT_ACTIONS.PUBLIC_REPLY_CREATED },
    }),
    1,
  );
  await changeTicketStatus(adminViewer, replyTicket.id, "IN_PROGRESS");
  assert.ok((await notificationCount(replyTicket.id, "STATUS_CHANGED")) > 0);

  // Status toggle off: status history/audit still created, priority notifications work.
  await setNotifications({ statusChanged: false });
  const statusTicket = await createTestTicket(
    creatorViewer,
    category.id,
    "Disabled status notifications",
  );
  await changeTicketStatus(adminViewer, statusTicket.id, "IN_PROGRESS");
  assert.equal(await notificationCount(statusTicket.id, "STATUS_CHANGED"), 0);
  assert.equal(
    await prisma.ticketHistory.count({
      where: { ticketId: statusTicket.id, action: "TICKET_STATUS_CHANGED" },
    }),
    1,
  );
  assert.equal(
    await prisma.auditLog.count({
      where: { entityId: statusTicket.id, action: AUDIT_ACTIONS.TICKET_STATUS_CHANGED },
    }),
    1,
  );
  await changeTicketPriority(adminViewer, statusTicket.id, "URGENT");
  assert.ok((await notificationCount(statusTicket.id, "PRIORITY_CHANGED")) > 0);

  // Priority toggle off: priority history/audit still created, status notifications work.
  await setNotifications({ priorityChanged: false });
  const priorityTicket = await createTestTicket(
    creatorViewer,
    category.id,
    "Disabled priority notifications",
  );
  await changeTicketPriority(adminViewer, priorityTicket.id, "LOW");
  assert.equal(await notificationCount(priorityTicket.id, "PRIORITY_CHANGED"), 0);
  assert.equal(
    await prisma.ticketHistory.count({
      where: { ticketId: priorityTicket.id, action: "TICKET_PRIORITY_CHANGED" },
    }),
    1,
  );
  assert.equal(
    await prisma.auditLog.count({
      where: { entityId: priorityTicket.id, action: AUDIT_ACTIONS.TICKET_PRIORITY_CHANGED },
    }),
    1,
  );
  await changeTicketStatus(adminViewer, priorityTicket.id, "IN_PROGRESS");
  assert.ok((await notificationCount(priorityTicket.id, "STATUS_CHANGED")) > 0);
});
