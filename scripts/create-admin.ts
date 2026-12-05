import { existsSync, writeFileSync } from "node:fs";
import { stdin as input, stdout as output } from "node:process";
import { emitKeypressEvents } from "node:readline";
import { createInterface } from "node:readline/promises";

import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";

import { Prisma, PrismaClient } from "../src/generated/prisma/client";
import { assertCan } from "../src/lib/auth/authorization";
import { hashPassword, verifyPassword } from "../src/lib/auth/password";
import { ALL_PERMISSIONS } from "../src/lib/auth/permissions";
import type { Viewer } from "../src/lib/auth/viewer";

// Match the application's environment loading (Prisma 7 does not load .env itself).
for (const file of [".env", ".env.local"]) {
  if (existsSync(file)) {
    process.loadEnvFile(file);
  }
}

const credentialsSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(12).max(128),
});

type Credentials = z.infer<typeof credentialsSchema>;

type ResultPayload = {
  ok: boolean;
  email?: string;
  role?: string;
  isActive?: boolean;
  passwordVerified?: boolean;
  permissionsVerified?: boolean;
  error?: string;
};

/**
 * Writes a non-secret verification result for automated checks.
 * Never include the password, its hash, or any credential material here.
 */
function writeResult(payload: ResultPayload) {
  const resultPath = process.env.ADMIN_CREATE_RESULT_FILE;

  if (!resultPath) {
    return;
  }

  writeFileSync(resultPath, JSON.stringify(payload, null, 2), "utf8");
}

/** Reads a value with terminal echo disabled. */
async function askHidden(query: string): Promise<string> {
  if (!input.isTTY) {
    throw new Error("An interactive terminal is required for hidden password input.");
  }

  output.write(query);
  input.setRawMode(true);
  input.resume();

  return new Promise((resolve, reject) => {
    let value = "";

    const cleanup = () => {
      input.removeListener("keypress", onKeypress);
      input.setRawMode(false);
      input.pause();
    };

    const onKeypress = (
      character: string | undefined,
      key: { name?: string; ctrl?: boolean; meta?: boolean },
    ) => {
      if (key.ctrl && key.name === "c") {
        cleanup();
        output.write("\n");
        reject(new Error("Cancelled. No account was created."));
        return;
      }

      if (key.name === "return" || key.name === "enter") {
        cleanup();
        output.write("\n");
        resolve(value);
        return;
      }

      if (key.name === "backspace") {
        value = value.slice(0, -1);
        return;
      }

      if (!key.ctrl && !key.meta && character) {
        value += character;
      }
    };

    input.on("keypress", onKeypress);
  });
}

async function promptCredentials(): Promise<Credentials> {
  if (!input.isTTY || !output.isTTY) {
    throw new Error(
      "An interactive terminal is required. Run this command directly in your terminal, or set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD for non-interactive use.",
    );
  }

  const rl = createInterface({ input, output, terminal: true });
  let email: string;
  let name: string;

  try {
    email = (await rl.question("Administrator email: ")).trim().toLowerCase();
    name = (await rl.question("Administrator name: ")).trim();
  } finally {
    rl.close();
  }

  input.setEncoding("utf8");
  emitKeypressEvents(input);

  output.write("Password must be 12-128 characters.\n");
  const password = await askHidden("Password (hidden): ");
  const confirmation = await askHidden("Confirm password (hidden): ");

  if (password !== confirmation) {
    throw new Error("Passwords do not match. No account was created.");
  }

  return { name, email, password };
}

async function resolveCredentials(): Promise<Credentials> {
  const fromEnv = {
    name: process.env.ADMIN_NAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  };

  const hasEnvValue = Boolean(fromEnv.name || fromEnv.email || fromEnv.password);

  if (hasEnvValue) {
    if (!fromEnv.name || !fromEnv.email || !fromEnv.password) {
      throw new Error(
        "ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD must all be set, or all omitted for interactive input.",
      );
    }

    return credentialsSchema.parse(fromEnv);
  }

  return credentialsSchema.parse(await promptCredentials());
}

function isExistingEmailError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

async function main() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is required to create an administrator.");
  }

  const credentials = await resolveCredentials();
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  try {
    const existing = await prisma.user.findUnique({
      where: { email: credentials.email },
      select: { id: true },
    });

    if (existing) {
      throw new Error("An account with this email already exists. No changes were made.");
    }

    const passwordHash = await hashPassword(credentials.password);

    const created = await prisma.user.create({
      data: {
        name: credentials.name,
        email: credentials.email,
        passwordHash,
        role: "ADMIN",
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        passwordHash: true,
      },
    });

    const passwordVerified =
      created.passwordHash !== null &&
      (await verifyPassword(credentials.password, created.passwordHash));

    const viewer: Viewer = {
      id: created.id,
      name: created.name,
      email: created.email,
      role: created.role,
      isActive: created.isActive,
    };

    const permissionsVerified = ALL_PERMISSIONS.every((permission) => {
      try {
        assertCan(viewer, permission);
        return true;
      } catch {
        return false;
      }
    });

    if (
      !passwordVerified ||
      !permissionsVerified ||
      created.role !== "ADMIN" ||
      !created.isActive
    ) {
      throw new Error(
        "The account was created, but verification failed. Review the account before using it.",
      );
    }

    writeResult({
      ok: true,
      email: created.email,
      role: created.role,
      isActive: created.isActive,
      passwordVerified,
      permissionsVerified,
    });

    console.log("Administrator account created.");
    console.log(`Email: ${created.email}`);
    console.log(`Role: ${created.role}`);
    console.log(`Active: ${created.isActive}`);
    console.log("Password hash verified with the project implementation: yes");
    console.log("All Phase 5 admin permissions verified: yes");
  } catch (error) {
    if (isExistingEmailError(error)) {
      throw new Error("An account with this email already exists. No changes were made.");
    }

    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

function safeErrorMessage(error: unknown): string {
  if (error instanceof z.ZodError) {
    const field = error.issues[0]?.path[0];

    if (field === "password") {
      return "Password must be between 12 and 128 characters. No account was created.";
    }

    if (field === "email") {
      return "Enter a valid email address. No account was created.";
    }

    if (field === "name") {
      return "Name is required (1-100 characters). No account was created.";
    }

    return "Invalid administrator details. No account was created.";
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Failed to create the administrator account.";
}

main().catch((error: unknown) => {
  const message = safeErrorMessage(error);
  writeResult({ ok: false, error: message });
  // Only controlled messages are printed; credentials and hashes never reach the logs.
  console.error(message);
  process.exitCode = 1;
});
