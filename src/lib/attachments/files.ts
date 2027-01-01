import { AttachmentValidationError } from "@/lib/attachments/errors";
import {
  ATTACHMENT_MAX_FILE_SIZE,
  ATTACHMENT_MAX_PER_MESSAGE,
  normalizeAttachmentLimits,
  type AttachmentLimits,
} from "@/lib/attachments/limits";

export { ATTACHMENT_MAX_FILE_SIZE, ATTACHMENT_MAX_PER_MESSAGE };

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
] as const;

export type AllowedAttachmentMimeType = (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number];

const MIME_EXTENSIONS: Readonly<Record<AllowedAttachmentMimeType, readonly string[]>> = {
  "application/pdf": [".pdf"],
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/webp": [".webp"],
  "text/plain": [".txt"],
};

const CANONICAL_EXTENSIONS: Readonly<Record<AllowedAttachmentMimeType, string>> = {
  "application/pdf": ".pdf",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "text/plain": ".txt",
};

export type AttachmentValidationInput = {
  originalName: string;
  data: Buffer;
};

export type ValidatedAttachment = {
  originalName: string;
  mimeType: AllowedAttachmentMimeType;
  size: number;
  data: Buffer;
};

function startsWithBytes(data: Buffer, signature: readonly number[]): boolean {
  if (data.length < signature.length) {
    return false;
  }

  return signature.every((byte, index) => data[index] === byte);
}

function isPlainText(data: Buffer): boolean {
  if (data.length === 0 || data.includes(0)) {
    return false;
  }

  try {
    new TextDecoder("utf-8", { fatal: true }).decode(data);
    return true;
  } catch {
    return false;
  }
}

function detectMimeType(data: Buffer): AllowedAttachmentMimeType | null {
  if (startsWithBytes(data, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    // %PDF-
    return "application/pdf";
  }

  if (startsWithBytes(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }

  if (startsWithBytes(data, [0xff, 0xd8, 0xff])) {
    return "image/jpeg";
  }

  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  if (isPlainText(data)) {
    return "text/plain";
  }

  return null;
}

export function isAllowedAttachmentMimeType(value: string): value is AllowedAttachmentMimeType {
  return (ALLOWED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(value);
}

function extensionOf(name: string): string {
  const index = name.lastIndexOf(".");
  if (index <= 0) {
    return "";
  }

  return name.slice(index).toLowerCase();
}

function baseOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(0, index) : name;
}

/**
 * Sanitizes a client-supplied display filename.
 *
 * The result is only ever used for metadata and Content-Disposition. Physical
 * storage names are generated separately on the server and never derive from
 * this value.
 */
export function sanitizeOriginalFilename(
  rawName: string,
  mimeType: AllowedAttachmentMimeType,
): string {
  const basename = rawName.split(/[\\/]/).pop() ?? "";
  const normalized = basename
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[<>:"/\\|?*]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .trim();

  const detectedExtension = extensionOf(normalized);
  const allowedExtensions = MIME_EXTENSIONS[mimeType];
  let extension = CANONICAL_EXTENSIONS[mimeType];

  if (detectedExtension.length > 0) {
    if (!allowedExtensions.includes(detectedExtension)) {
      throw new AttachmentValidationError("ATTACHMENT_TYPE_NOT_ALLOWED");
    }

    extension = detectedExtension === ".jpeg" ? ".jpeg" : detectedExtension;
  }

  let base = normalized.length > 0 ? baseOf(normalized) : "";
  base = base.replace(/^\.+|\.+$/g, "").trim();

  if (base.length === 0) {
    base = "file";
  }

  const maxBaseCharacters = 200 - extension.length;
  const truncatedBase = Array.from(base).slice(0, maxBaseCharacters).join("");

  return `${truncatedBase}${extension}`;
}

export function validateAttachmentFile(
  input: AttachmentValidationInput,
  limits?: Partial<Pick<AttachmentLimits, "maxFileSizeMb" | "maxFileSizeBytes">>,
): ValidatedAttachment {
  if (
    typeof input !== "object" ||
    input === null ||
    Object.keys(input).some((key) => key !== "originalName" && key !== "data") ||
    typeof input.originalName !== "string"
  ) {
    throw new AttachmentValidationError("INVALID_INPUT");
  }

  const { originalName, data } = input;
  const { maxFileSizeBytes } = normalizeAttachmentLimits(limits);

  if (!Buffer.isBuffer(data) || data.length === 0) {
    throw new AttachmentValidationError("ATTACHMENT_INVALID");
  }

  if (data.length > maxFileSizeBytes) {
    throw new AttachmentValidationError("ATTACHMENT_TOO_LARGE");
  }

  const mimeType = detectMimeType(data);
  if (!mimeType) {
    throw new AttachmentValidationError("ATTACHMENT_TYPE_NOT_ALLOWED");
  }

  const sanitizedName = sanitizeOriginalFilename(originalName, mimeType);

  return {
    originalName: sanitizedName,
    mimeType,
    size: data.length,
    data,
  };
}

export function buildContentDisposition(filename: string): string {
  const asciiFallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
