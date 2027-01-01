import type { AttachmentLimits } from "@/lib/attachments/limits";
import type { Locale } from "@/i18n/config";

export type ClientAttachmentError =
  "ATTACHMENT_LIMIT_EXCEEDED" | "ATTACHMENT_TOO_LARGE" | "ATTACHMENT_INVALID";

/**
 * Client-side mirror of the server attachment rules.
 *
 * This is only for early feedback; the server parser and service always
 * enforce the same effective settings independently.
 */
export function validateSelectedAttachments(
  files: readonly { size: number }[],
  limits: Pick<AttachmentLimits, "maxFileSizeBytes" | "maxPerMessage">,
): ClientAttachmentError | null {
  if (files.length > limits.maxPerMessage) {
    return "ATTACHMENT_LIMIT_EXCEEDED";
  }

  if (files.some((file) => file.size > limits.maxFileSizeBytes)) {
    return "ATTACHMENT_TOO_LARGE";
  }

  if (files.some((file) => file.size === 0)) {
    return "ATTACHMENT_INVALID";
  }

  return null;
}

export function formatAttachmentTemplate(
  template: string,
  limits: Pick<AttachmentLimits, "maxFileSizeMb" | "maxPerMessage">,
  locale: Locale,
): string {
  const formatter = new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US");

  return template
    .replaceAll("{count}", formatter.format(limits.maxPerMessage))
    .replaceAll("{size}", formatter.format(limits.maxFileSizeMb));
}
