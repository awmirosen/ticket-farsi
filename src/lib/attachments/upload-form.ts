import { AttachmentValidationError } from "@/lib/attachments/errors";
import type { AttachmentValidationInput } from "@/lib/attachments/files";
import { normalizeAttachmentLimits, type AttachmentLimits } from "@/lib/attachments/limits";

export const ATTACHMENT_UPLOAD_FIELD = "files";

type UploadLimitInput = Partial<
  Pick<AttachmentLimits, "maxFileSizeMb" | "maxFileSizeBytes" | "maxPerMessage">
>;

function bodySizeCeiling(limits: Required<ReturnType<typeof normalizeAttachmentLimits>>): number {
  // Per-file and count limits apply inside the parser as well; this early cap
  // only rejects obviously oversized request bodies before buffering them.
  return limits.maxFileSizeBytes * limits.maxPerMessage + 1024 * 1024;
}

/**
 * Reads an upload request without buffering more than the multipart cap.
 *
 * Content-Length is checked first when present, and the stream itself is
 * counted so chunked requests without a Content-Length header cannot bypass
 * the limit.
 */
export async function parseAttachmentUploadRequest(
  request: Request,
  limits?: UploadLimitInput,
): Promise<AttachmentValidationInput[]> {
  const normalizedLimits = normalizeAttachmentLimits(limits);
  const maxMultipartBodySize = bodySizeCeiling(normalizedLimits);

  const contentType = request.headers.get("content-type");
  if (!contentType || !contentType.toLowerCase().startsWith("multipart/form-data")) {
    throw new AttachmentValidationError("INVALID_INPUT");
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      throw new AttachmentValidationError("INVALID_INPUT");
    }

    if (Number(contentLength) > maxMultipartBodySize) {
      throw new AttachmentValidationError("ATTACHMENT_TOO_LARGE");
    }
  }

  if (!request.body) {
    throw new AttachmentValidationError("INVALID_INPUT");
  }

  const reader = request.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  while (true) {
    const { value, done } = await reader.read();

    if (done) {
      break;
    }

    if (!value) {
      continue;
    }

    totalBytes += value.byteLength;
    if (totalBytes > maxMultipartBodySize) {
      await reader.cancel();
      throw new AttachmentValidationError("ATTACHMENT_TOO_LARGE");
    }

    chunks.push(Buffer.from(value));
  }

  let formData: FormData;
  try {
    formData = await new Response(Buffer.concat(chunks), {
      headers: { "content-type": contentType },
    }).formData();
  } catch {
    throw new AttachmentValidationError("INVALID_INPUT");
  }

  return parseAttachmentUploadFormData(formData, normalizedLimits);
}

/**
 * Parses the only accepted multipart shape for uploads.
 *
 * Only repeated "files" entries are accepted. Client fields such as
 * uploaderId, messageId, storedName or storagePath are rejected instead of
 * being silently ignored.
 */
export async function parseAttachmentUploadFormData(
  formData: FormData,
  limits?: UploadLimitInput,
): Promise<AttachmentValidationInput[]> {
  const normalizedLimits = normalizeAttachmentLimits(limits);
  const files: AttachmentValidationInput[] = [];

  for (const [key, value] of formData.entries()) {
    if (key !== ATTACHMENT_UPLOAD_FIELD) {
      throw new AttachmentValidationError("INVALID_INPUT");
    }

    if (typeof value === "string") {
      throw new AttachmentValidationError("INVALID_INPUT");
    }

    if (value.size === 0) {
      throw new AttachmentValidationError("ATTACHMENT_INVALID");
    }

    if (value.size > normalizedLimits.maxFileSizeBytes) {
      throw new AttachmentValidationError("ATTACHMENT_TOO_LARGE");
    }

    files.push({
      originalName: value.name,
      data: Buffer.from(await value.arrayBuffer()),
    });
  }

  if (files.length === 0) {
    throw new AttachmentValidationError("INVALID_INPUT");
  }

  if (files.length > normalizedLimits.maxPerMessage) {
    throw new AttachmentValidationError("ATTACHMENT_LIMIT_EXCEEDED");
  }

  return files;
}
