export const ATTACHMENT_ERROR_CODES = [
  "INVALID_INPUT",
  "ATTACHMENT_LIMIT_EXCEEDED",
  "ATTACHMENT_TOO_LARGE",
  "ATTACHMENT_TYPE_NOT_ALLOWED",
  "ATTACHMENT_INVALID",
] as const;

export type AttachmentErrorCode = (typeof ATTACHMENT_ERROR_CODES)[number];

export class AttachmentValidationError extends Error {
  readonly code: AttachmentErrorCode;

  constructor(code: AttachmentErrorCode) {
    super(code);
    this.name = "AttachmentValidationError";
    this.code = code;
  }
}
