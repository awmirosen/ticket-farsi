import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { encode, decode } from "next-auth/jwt";

import { authenticateWithOtp } from "@/lib/auth/otp-auth";
import { authenticateWithPassword, PASSWORD_LOGIN_LIMIT } from "@/lib/auth/password-auth";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { isWithinRateLimit } from "@/lib/security/rate-limit";
import {
  issueOtp,
  OTP_MAX_ATTEMPTS,
  OTP_REQUEST_LIMIT,
  OTP_TTL_MS,
  OtpRateLimitError,
  verifyOtp,
} from "@/lib/otp/service";
import { assertIsolatedTestDatabase } from "../support/test-database";

assertIsolatedTestDatabase();

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const email = `phase4-user-${suffix}@example.invalid`;
const phone = `+1555${String(Date.now()).slice(-9)}`;
const password = "correct horse battery staple";

let userId = "";

function otpEmail(label: string) {
  return `phase4-otp-${label}-${suffix}@example.invalid`;
}

async function bypassCooldown(identifier: string) {
  await prisma.otpCode.updateMany({
    where: { identifier },
    data: { createdAt: new Date(Date.now() - 2 * 60 * 1000) },
  });
}

before(async () => {
  const user = await prisma.user.create({
    data: {
      name: "Phase 4 Test User",
      email,
      phone,
      role: "SUPPORT_AGENT",
      passwordHash: await hashPassword(password),
    },
  });
  userId = user.id;
});

after(async () => {
  await prisma.otpCode.deleteMany({ where: { identifier: { contains: suffix } } });
  await prisma.rateLimitCounter.deleteMany({ where: { key: { contains: suffix } } });
  await prisma.user.deleteMany({ where: { email: { contains: suffix } } });
  await prisma.$disconnect();
});

test("password hashing round-trips and rejects wrong or malformed input", async () => {
  const hash = await hashPassword(password);

  assert.match(hash, /^scrypt\$/);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword("wrong password", hash), false);
  assert.equal(await verifyPassword(password, "not-a-valid-hash"), false);
  assert.equal(await verifyPassword("x".repeat(129), hash), false);
});

test("password authentication succeeds for an active user", async () => {
  const user = await authenticateWithPassword(email, password);

  assert.ok(user);
  assert.equal(user.id, userId);
  assert.equal(user.role, "SUPPORT_AGENT");
  assert.equal(user.email, email);
  assert.equal("passwordHash" in user, false);
});

test("password authentication accepts normalized case and rejects bad credentials", async () => {
  assert.ok(await authenticateWithPassword(email.toUpperCase(), password));
  assert.equal(await authenticateWithPassword(email, "wrong password"), null);
  assert.equal(await authenticateWithPassword(`missing-${suffix}@example.invalid`, password), null);
});

test("password authentication rejects inactive users", async () => {
  await prisma.user.update({ where: { id: userId }, data: { isActive: false } });

  try {
    assert.equal(await authenticateWithPassword(email, password), null);
  } finally {
    await prisma.user.update({ where: { id: userId }, data: { isActive: true } });
  }
});

test("password login rate limiting blocks after the configured limit", async () => {
  const key = `password:login:rate-limit-${suffix}`;

  for (let index = 0; index < PASSWORD_LOGIN_LIMIT; index += 1) {
    assert.equal(await isWithinRateLimit(key, PASSWORD_LOGIN_LIMIT, 15 * 60 * 1000), true);
  }

  assert.equal(await isWithinRateLimit(key, PASSWORD_LOGIN_LIMIT, 15 * 60 * 1000), false);
});

test("issued OTP is hashed, scoped to the user, and expires", async () => {
  const identifier = otpEmail("issue");
  const issued = await issueOtp({ identifier, channel: "EMAIL", purpose: "LOGIN" });

  assert.match(issued.code, /^\d{6}$/);
  assert.equal(issued.identifier, identifier);
  assert.ok(issued.expiresAt.getTime() > Date.now() + OTP_TTL_MS - 5_000);

  const stored = await prisma.otpCode.findFirstOrThrow({
    where: { identifier, channel: "EMAIL" },
    orderBy: { createdAt: "desc" },
  });
  assert.notEqual(stored.codeHash, issued.code);
  assert.match(stored.codeHash, /^[0-9a-f]{64}$/);
  assert.equal(stored.attempts, 0);
  assert.equal(stored.consumedAt, null);
  assert.equal(stored.userId, null);
});

test("issued OTP links to an active user when the identifier matches", async () => {
  const issued = await issueOtp({ identifier: email, channel: "EMAIL", purpose: "LOGIN" });
  const stored = await prisma.otpCode.findFirstOrThrow({
    where: { identifier: email },
    orderBy: { createdAt: "desc" },
  });

  assert.equal(stored.userId, userId);
  assert.match(issued.code, /^\d{6}$/);
});

test("OTP verification succeeds once and prevents reuse", async () => {
  const identifier = otpEmail("reuse");
  const issued = await issueOtp({ identifier, channel: "EMAIL", purpose: "LOGIN" });

  const first = await verifyOtp({
    identifier,
    channel: "EMAIL",
    purpose: "LOGIN",
    code: issued.code,
  });
  const second = await verifyOtp({
    identifier,
    channel: "EMAIL",
    purpose: "LOGIN",
    code: issued.code,
  });

  assert.deepEqual(first, { ok: true, userId: null });
  assert.deepEqual(second, { ok: false, reason: "expired" });
});

test("OTP is locked after the attempt limit", async () => {
  const identifier = otpEmail("attempts");
  const issued = await issueOtp({ identifier, channel: "EMAIL", purpose: "LOGIN" });

  for (let attempt = 1; attempt < OTP_MAX_ATTEMPTS; attempt += 1) {
    const result = await verifyOtp({
      identifier,
      channel: "EMAIL",
      purpose: "LOGIN",
      code: "000000",
    });
    assert.deepEqual(result, { ok: false, reason: "invalid" });
  }

  const locked = await verifyOtp({
    identifier,
    channel: "EMAIL",
    purpose: "LOGIN",
    code: "000000",
  });
  const correctAfterLock = await verifyOtp({
    identifier,
    channel: "EMAIL",
    purpose: "LOGIN",
    code: issued.code,
  });

  assert.deepEqual(locked, { ok: false, reason: "locked" });
  assert.deepEqual(correctAfterLock, { ok: false, reason: "expired" });
});

test("expired OTP is rejected", async () => {
  const identifier = otpEmail("expired");
  const issued = await issueOtp({ identifier, channel: "EMAIL", purpose: "LOGIN" });

  await prisma.otpCode.updateMany({
    where: { identifier },
    data: { expiresAt: new Date(Date.now() - 1_000) },
  });

  const result = await verifyOtp({
    identifier,
    channel: "EMAIL",
    purpose: "LOGIN",
    code: issued.code,
  });

  assert.deepEqual(result, { ok: false, reason: "expired" });
});

test("new OTP invalidates the previous active code", async () => {
  const identifier = otpEmail("rotate");
  const first = await issueOtp({ identifier, channel: "EMAIL", purpose: "LOGIN" });

  await bypassCooldown(identifier);
  const second = await issueOtp({ identifier, channel: "EMAIL", purpose: "LOGIN" });

  const firstAttempt = await verifyOtp({
    identifier,
    channel: "EMAIL",
    purpose: "LOGIN",
    code: first.code,
  });
  const secondAttempt = await verifyOtp({
    identifier,
    channel: "EMAIL",
    purpose: "LOGIN",
    code: second.code,
  });

  assert.deepEqual(firstAttempt, { ok: false, reason: "invalid" });
  assert.deepEqual(secondAttempt, { ok: true, userId: null });
});

test("OTP issuance is rate limited per identifier", async () => {
  const identifier = otpEmail("request-limit");

  for (let index = 0; index < OTP_REQUEST_LIMIT; index += 1) {
    await issueOtp({ identifier, channel: "EMAIL", purpose: "LOGIN" });
    await bypassCooldown(identifier);
  }

  await assert.rejects(
    () => issueOtp({ identifier, channel: "EMAIL", purpose: "LOGIN" }),
    OtpRateLimitError,
  );
});

test("OTP verification is rate limited per identifier", async () => {
  const identifier = otpEmail("verify-limit");

  for (let index = 0; index < 10; index += 1) {
    const result = await verifyOtp({
      identifier,
      channel: "EMAIL",
      purpose: "LOGIN",
      code: "000000",
    });
    assert.equal(result.ok, false);
  }

  const limited = await verifyOtp({
    identifier,
    channel: "EMAIL",
    purpose: "LOGIN",
    code: "000000",
  });

  assert.deepEqual(limited, { ok: false, reason: "rate_limited" });
});

test("OTP login succeeds for an active user and rejects reuse", async () => {
  await bypassCooldown(email);
  const issued = await issueOtp({ identifier: email, channel: "EMAIL", purpose: "LOGIN" });

  const user = await authenticateWithOtp(email, issued.code);
  assert.ok(user);
  assert.equal(user.id, userId);

  const reused = await authenticateWithOtp(email, issued.code);
  assert.equal(reused, null);
});

test("OTP login rejects invalid and expired codes", async () => {
  const invalidIdentifier = otpEmail("bad-login");
  await issueOtp({ identifier: invalidIdentifier, channel: "EMAIL", purpose: "LOGIN" });
  assert.equal(await authenticateWithOtp(invalidIdentifier, "000000"), null);

  const expiredIdentifier = otpEmail("expired-login");
  const issued = await issueOtp({
    identifier: expiredIdentifier,
    channel: "EMAIL",
    purpose: "LOGIN",
  });
  await prisma.otpCode.updateMany({
    where: { identifier: expiredIdentifier },
    data: { expiresAt: new Date(Date.now() - 1_000) },
  });

  assert.equal(await authenticateWithOtp(expiredIdentifier, issued.code), null);
});

test("JWT sessions include identity and reject tampered or foreign tokens", async () => {
  const token = await encode({
    token: { sub: userId, id: userId, role: "SUPPORT_AGENT" },
    secret: env.AUTH_SECRET,
  });

  const decoded = await decode({ token, secret: env.AUTH_SECRET });
  assert.equal(decoded?.id, userId);
  assert.equal(decoded?.role, "SUPPORT_AGENT");

  const middle = Math.floor(token.length / 2);
  const tampered = `${token.slice(0, middle)}${token[middle] === "a" ? "b" : "a"}${token.slice(middle + 1)}`;
  await assert.rejects(() => decode({ token: tampered, secret: env.AUTH_SECRET }));

  const foreignSecret = `${env.AUTH_SECRET.slice(0, -1)}x`;
  await assert.rejects(() => decode({ token, secret: foreignSecret }));
});
