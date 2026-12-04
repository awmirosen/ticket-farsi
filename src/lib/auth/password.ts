import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const PARAMS: ScryptOptions = { N: 16384, r: 8, p: 1 };
const PASSWORD_MAX_LENGTH = 128;

function deriveKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, key) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(key);
    });
  });
}

/** Hashes a password with scrypt. Format: scrypt$N$r$p$salt$hash (base64url). */
export async function hashPassword(password: string): Promise<string> {
  if (password.length === 0 || password.length > PASSWORD_MAX_LENGTH) {
    throw new Error("Password length is outside the supported range");
  }

  const salt = randomBytes(SALT_LENGTH);
  const key = await deriveKey(password, salt, KEY_LENGTH, PARAMS);

  return [
    "scrypt",
    PARAMS.N,
    PARAMS.r,
    PARAMS.p,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$");
}

/** Constant-time password verification. Returns false for malformed hashes. */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (password.length > PASSWORD_MAX_LENGTH) {
    return false;
  }

  const [scheme, n, r, p, saltValue, hashValue] = storedHash.split("$");
  if (scheme !== "scrypt" || !n || !r || !p || !saltValue || !hashValue) {
    return false;
  }

  const N = Number(n);
  const rValue = Number(r);
  const pValue = Number(p);
  if (
    !Number.isSafeInteger(N) ||
    !Number.isSafeInteger(rValue) ||
    !Number.isSafeInteger(pValue) ||
    N < 1024 ||
    N > 1_048_576 ||
    rValue < 1 ||
    rValue > 32 ||
    pValue < 1 ||
    pValue > 16
  ) {
    return false;
  }

  const expected = Buffer.from(hashValue, "base64url");
  if (expected.length !== KEY_LENGTH) {
    return false;
  }

  const actual = await deriveKey(password, Buffer.from(saltValue, "base64url"), expected.length, {
    N,
    r: rValue,
    p: pValue,
  });

  return timingSafeEqual(actual, expected);
}

// A valid hash used to keep failed logins for unknown users at a similar cost.
export const dummyPasswordHash = hashPassword("ticketfarsi-dummy-password");
