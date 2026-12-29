import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

const MAX_SERIALIZABLE_ATTEMPTS = 6;
const RETRY_BASE_DELAY_MS = 10;

function waitBeforeRetry(attempt: number): Promise<void> {
  // Jitter breaks the lockstep retry herd when several transactions conflict
  // on the same row (for example concurrent ticket number allocation).
  const maxDelay = RETRY_BASE_DELAY_MS * 2 ** attempt;
  const delay = 1 + Math.floor(Math.random() * maxDelay);
  return new Promise((resolve) => setTimeout(resolve, delay));
}

export class TransactionConflictError extends Error {
  readonly code = "CONFLICT";

  constructor() {
    super("The transaction could not be completed after concurrent changes");
    this.name = "TransactionConflictError";
  }
}

function isKnownPrismaError(
  error: unknown,
  code: string,
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

function isWriteConflictCause(value: unknown): boolean {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const { kind, originalCode, code } = value as {
    kind?: unknown;
    originalCode?: unknown;
    code?: unknown;
  };
  return kind === "TransactionWriteConflict" || originalCode === "40001" || code === "40001";
}

function hasPrismaErrorCode(error: unknown, code: string): boolean {
  if (isKnownPrismaError(error, code)) {
    return true;
  }

  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === code;
}

/**
 * Prisma 7's PostgreSQL driver adapter reports serialization failures as
 * DriverAdapterError with kind TransactionWriteConflict (SQLSTATE 40001),
 * not as the classic P2034 error.
 *
 * Raw queries add another layer: `$queryRaw` failures arrive as P2010 with the
 * adapter error nested under `meta.driverAdapterError.cause`. All of these
 * shapes must be retried, otherwise concurrent ticket number allocation fails
 * instead of retrying.
 */
export function isTransactionWriteConflict(error: unknown): boolean {
  if (hasPrismaErrorCode(error, "P2034")) {
    return true;
  }

  if (typeof error !== "object" || error === null) {
    return false;
  }

  if (isWriteConflictCause((error as { cause?: unknown }).cause)) {
    return true;
  }

  const meta = (error as { meta?: unknown }).meta;
  if (typeof meta !== "object" || meta === null) {
    return false;
  }

  if (isWriteConflictCause(meta)) {
    return true;
  }

  const driverAdapterError = (meta as { driverAdapterError?: unknown }).driverAdapterError;
  if (typeof driverAdapterError !== "object" || driverAdapterError === null) {
    return false;
  }

  return (
    isWriteConflictCause(driverAdapterError) ||
    isWriteConflictCause((driverAdapterError as { cause?: unknown }).cause)
  );
}

/**
 * Runs a short serializable transaction and retries write conflicts.
 *
 * Mutations that read a row before deciding whether to update it must use this
 * helper so two concurrent requests cannot both act on the same old state.
 */
export async function runSerializableTransaction<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < MAX_SERIALIZABLE_ATTEMPTS; attempt += 1) {
    try {
      // A wider window than Prisma's 2s/5s defaults avoids turning ordinary
      // contention into a spurious P2028 failure.
      return await prisma.$transaction(operation, {
        isolationLevel: "Serializable",
        maxWait: 5_000,
        timeout: 10_000,
      });
    } catch (error) {
      if (isTransactionWriteConflict(error)) {
        if (attempt < MAX_SERIALIZABLE_ATTEMPTS - 1) {
          await waitBeforeRetry(attempt);
          continue;
        }

        throw new TransactionConflictError();
      }

      throw error;
    }
  }

  throw new TransactionConflictError();
}
