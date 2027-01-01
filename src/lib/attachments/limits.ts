export const ATTACHMENT_DEFAULT_MAX_FILE_SIZE_MB = 10;
export const ATTACHMENT_DEFAULT_MAX_PER_MESSAGE = 5;
export const ATTACHMENT_MAX_FILE_SIZE_MB_LIMIT = 20;
export const ATTACHMENT_MAX_PER_MESSAGE_LIMIT = 10;

/** Default per-file byte limit, kept for existing callers and tests. */
export const ATTACHMENT_MAX_FILE_SIZE = ATTACHMENT_DEFAULT_MAX_FILE_SIZE_MB * 1024 * 1024;
/** Default per-message attachment count, kept for existing callers and tests. */
export const ATTACHMENT_MAX_PER_MESSAGE = ATTACHMENT_DEFAULT_MAX_PER_MESSAGE;

/** Hard safety ceilings that configured settings can never exceed. */
export const ATTACHMENT_MAX_FILE_SIZE_CEILING = ATTACHMENT_MAX_FILE_SIZE_MB_LIMIT * 1024 * 1024;
export const ATTACHMENT_MAX_PER_MESSAGE_CEILING = ATTACHMENT_MAX_PER_MESSAGE_LIMIT;

export type AttachmentLimits = {
  maxFileSizeMb: number;
  maxFileSizeBytes: number;
  maxPerMessage: number;
};

export const DEFAULT_ATTACHMENT_LIMITS: AttachmentLimits = {
  maxFileSizeMb: ATTACHMENT_DEFAULT_MAX_FILE_SIZE_MB,
  maxFileSizeBytes: ATTACHMENT_MAX_FILE_SIZE,
  maxPerMessage: ATTACHMENT_MAX_PER_MESSAGE,
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(Math.max(Math.trunc(value), min), max);
}

export function attachmentLimitsFromSettings(settings: {
  attachmentMaxFileSizeMb: number;
  attachmentMaxPerMessage: number;
}): AttachmentLimits {
  const maxFileSizeMb = clamp(
    settings.attachmentMaxFileSizeMb,
    1,
    ATTACHMENT_MAX_FILE_SIZE_MB_LIMIT,
  );
  const maxPerMessage = clamp(
    settings.attachmentMaxPerMessage,
    1,
    ATTACHMENT_MAX_PER_MESSAGE_LIMIT,
  );

  return {
    maxFileSizeMb,
    maxFileSizeBytes: maxFileSizeMb * 1024 * 1024,
    maxPerMessage,
  };
}

export function normalizeAttachmentLimits(
  limits?: Partial<Pick<AttachmentLimits, "maxFileSizeBytes" | "maxPerMessage">> & {
    maxFileSizeMb?: number;
  },
): Pick<AttachmentLimits, "maxFileSizeBytes" | "maxPerMessage"> {
  if (limits?.maxFileSizeMb !== undefined) {
    const maxFileSizeMb = clamp(limits.maxFileSizeMb, 1, ATTACHMENT_MAX_FILE_SIZE_MB_LIMIT);
    return {
      maxFileSizeBytes: maxFileSizeMb * 1024 * 1024,
      maxPerMessage: clamp(
        limits.maxPerMessage ?? ATTACHMENT_DEFAULT_MAX_PER_MESSAGE,
        1,
        ATTACHMENT_MAX_PER_MESSAGE_LIMIT,
      ),
    };
  }

  const maxFileSizeBytes =
    limits?.maxFileSizeBytes === undefined
      ? ATTACHMENT_MAX_FILE_SIZE
      : clamp(limits.maxFileSizeBytes, 1, ATTACHMENT_MAX_FILE_SIZE_CEILING);
  const maxPerMessage =
    limits?.maxPerMessage === undefined
      ? ATTACHMENT_MAX_PER_MESSAGE
      : clamp(limits.maxPerMessage, 1, ATTACHMENT_MAX_PER_MESSAGE_CEILING);

  return { maxFileSizeBytes, maxPerMessage };
}
