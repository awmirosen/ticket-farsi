import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

import type { OtpChannel, OtpPurpose } from "@/generated/prisma/enums";
import { env } from "@/lib/env";
import {
  consumeOtp,
  consumeOtpIfActive,
  findActiveOtp,
  findRecentOtp,
  incrementOtpAttempts,
  replaceActiveOtp,
} from "@/lib/repositories/otp";
import { isWithinRateLimit } from "@/lib/security/rate-limit";
import { findActiveUserIdByIdentifier } from "@/lib/repositories/users";

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const OTP_REQUEST_WINDOW_MS = 15 * 60 * 1000;
export const OTP_REQUEST_LIMIT = 5;
export const OTP_VERIFY_WINDOW_MS = 15 * 60 * 1000;
export const OTP_VERIFY_LIMIT = 10;

export class OtpCooldownError extends Error {
  constructor() {
    super("OTP resend cooldown is active");
    this.name = "OtpCooldownError";
  }
}

export class OtpRateLimitError extends Error {
  constructor() {
    super("OTP rate limit exceeded");
    this.name = "OtpRateLimitError";
  }
}

export type IssuedOtp = {
  identifier: string;
  channel: OtpChannel;
  purpose: OtpPurpose;
  code: string;
  expiresAt: Date;
};

export type OtpVerification =
  | { ok: true; userId: string | null }
  | { ok: false; reason: "invalid" | "expired" | "locked" | "rate_limited" };

function normalizeIdentifier(identifier: string, channel: OtpChannel) {
  const trimmed = identifier.trim();
  return channel === "EMAIL" ? trimmed.toLowerCase() : trimmed;
}

function hashOtpCode(identifier: string, channel: OtpChannel, purpose: OtpPurpose, code: string) {
  return createHmac("sha256", env.OTP_PEPPER)
    .update([purpose, channel, identifier, code].join(":"))
    .digest("hex");
}

function hashesMatch(storedHash: string, candidateHash: string) {
  const stored = Buffer.from(storedHash, "hex");
  const candidate = Buffer.from(candidateHash, "hex");

  return stored.length === candidate.length && timingSafeEqual(stored, candidate);
}

/**
 * Creates a single-use, time-limited OTP and returns the raw code to the caller.
 * The raw code must be delivered immediately and never persisted or logged.
 */
export async function issueOtp(input: {
  identifier: string;
  channel: OtpChannel;
  purpose?: OtpPurpose;
}): Promise<IssuedOtp> {
  const purpose = input.purpose ?? "LOGIN";
  const identifier = normalizeIdentifier(input.identifier, input.channel);
  const now = new Date();

  const withinRateLimit = await isWithinRateLimit(
    `otp:request:${input.channel}:${identifier}`,
    OTP_REQUEST_LIMIT,
    OTP_REQUEST_WINDOW_MS,
    now,
  );
  if (!withinRateLimit) {
    throw new OtpRateLimitError();
  }

  const recent = await findRecentOtp(
    identifier,
    input.channel,
    purpose,
    new Date(now.getTime() - OTP_RESEND_COOLDOWN_MS),
  );
  if (recent) {
    throw new OtpCooldownError();
  }

  const user = await findActiveUserIdByIdentifier(identifier, input.channel);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

  await replaceActiveOtp(
    {
      identifier,
      channel: input.channel,
      purpose,
      codeHash: hashOtpCode(identifier, input.channel, purpose, code),
      expiresAt,
      userId: user?.id ?? null,
    },
    now,
  );

  return { identifier, channel: input.channel, purpose, code, expiresAt };
}

/**
 * Verifies and consumes an OTP. Wrong codes increment the per-code attempt counter;
 * rate limiting is applied per identifier before any database lookup.
 */
export async function verifyOtp(input: {
  identifier: string;
  channel: OtpChannel;
  purpose?: OtpPurpose;
  code: string;
}): Promise<OtpVerification> {
  const purpose = input.purpose ?? "LOGIN";
  const identifier = normalizeIdentifier(input.identifier, input.channel);
  const now = new Date();

  const withinRateLimit = await isWithinRateLimit(
    `otp:verify:${input.channel}:${identifier}`,
    OTP_VERIFY_LIMIT,
    OTP_VERIFY_WINDOW_MS,
    now,
  );
  if (!withinRateLimit) {
    return { ok: false, reason: "rate_limited" };
  }

  const otp = await findActiveOtp(identifier, input.channel, purpose, now);
  if (!otp) {
    return { ok: false, reason: "expired" };
  }

  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    await consumeOtp(otp.id, now);
    return { ok: false, reason: "locked" };
  }

  const matches = hashesMatch(
    otp.codeHash,
    hashOtpCode(identifier, input.channel, purpose, input.code),
  );

  if (!matches) {
    const updated = await incrementOtpAttempts(otp.id);
    if (updated.attempts >= OTP_MAX_ATTEMPTS) {
      await consumeOtp(otp.id, now);
      return { ok: false, reason: "locked" };
    }
    return { ok: false, reason: "invalid" };
  }

  const consumed = await consumeOtpIfActive(otp.id, now);
  if (!consumed) {
    return { ok: false, reason: "invalid" };
  }

  return { ok: true, userId: otp.userId };
}
