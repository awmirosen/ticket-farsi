import { randomBytes } from "node:crypto";
import { mkdir, open, readFile, unlink, type FileHandle } from "node:fs/promises";
import path from "node:path";

import { env } from "@/lib/env";

const STORED_NAME_PATTERN = /^[A-Za-z0-9_-]{24,128}$/;
const MAX_STORED_NAME_ATTEMPTS = 5;

/**
 * Private attachment byte storage boundary.
 *
 * Only this interface is exposed to services, so a future object-storage
 * backend can replace the local implementation without changing business code.
 */
export interface AttachmentStorage {
  /** Stores bytes under a freshly generated opaque name. */
  save(data: Buffer): Promise<{ storedName: string }>;
  /** Reads bytes for a previously-issued opaque name; null when absent. */
  read(storedName: string): Promise<Buffer | null>;
  /** Removes bytes for an opaque name; safe when the file is already absent. */
  delete(storedName: string): Promise<void>;
}

function isMissingFileError(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && (error as { code?: unknown }).code === "ENOENT"
  );
}

export class LocalAttachmentStorage implements AttachmentStorage {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveStoredPath(storedName: string): string {
    if (!STORED_NAME_PATTERN.test(storedName) || path.basename(storedName) !== storedName) {
      throw new Error("Invalid stored attachment name");
    }

    const resolved = path.resolve(this.rootDir, storedName);
    const relative = path.relative(this.rootDir, resolved);

    if (relative.length === 0 || relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error("Attachment path escaped the storage root");
    }

    return resolved;
  }

  private async ensureRoot(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true, mode: 0o700 });
  }

  async save(data: Buffer): Promise<{ storedName: string }> {
    await this.ensureRoot();

    for (let attempt = 0; attempt < MAX_STORED_NAME_ATTEMPTS; attempt += 1) {
      const storedName = randomBytes(24).toString("base64url");
      const filePath = this.resolveStoredPath(storedName);
      let handle: FileHandle;

      try {
        // "wx" is exclusive create: an existing file is never overwritten.
        handle = await open(filePath, "wx", 0o600);
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          (error as { code?: unknown }).code === "EEXIST"
        ) {
          continue;
        }

        throw error;
      }

      try {
        await handle.writeFile(data);
        await handle.close();
        return { storedName };
      } catch (error) {
        await handle.close().catch(() => undefined);
        await unlink(filePath).catch((cleanupError: unknown) => {
          if (!isMissingFileError(cleanupError)) {
            console.error("Failed to clean up a partially written attachment file.");
          }
        });
        throw error;
      }
    }

    throw new Error("Could not allocate a unique attachment storage name");
  }

  async read(storedName: string): Promise<Buffer | null> {
    const filePath = this.resolveStoredPath(storedName);

    try {
      return await readFile(filePath);
    } catch (error) {
      if (isMissingFileError(error)) {
        return null;
      }

      throw error;
    }
  }

  async delete(storedName: string): Promise<void> {
    const filePath = this.resolveStoredPath(storedName);

    try {
      await unlink(filePath);
    } catch (error) {
      if (isMissingFileError(error)) {
        return;
      }

      throw error;
    }
  }
}

let defaultStorage: AttachmentStorage | null = null;

export function getAttachmentStorage(): AttachmentStorage {
  if (!defaultStorage) {
    defaultStorage = new LocalAttachmentStorage(env.ATTACHMENT_STORAGE_DIR);
  }

  return defaultStorage;
}
