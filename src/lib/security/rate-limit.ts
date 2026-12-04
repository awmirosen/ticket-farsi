import { incrementRateLimit } from "@/lib/repositories/rate-limit";

export function getRateLimitWindowStart(now: Date, windowMs: number) {
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs);
}

/** Records a hit and reports whether it is still within the allowed window. */
export async function isWithinRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = new Date(),
) {
  const count = await incrementRateLimit(key, getRateLimitWindowStart(now, windowMs));
  return count <= limit;
}
