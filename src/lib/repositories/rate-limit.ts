import { prisma } from "@/lib/db";

/** Increments the counter for the current fixed window and returns the new value. */
export async function incrementRateLimit(key: string, windowStart: Date) {
  const counter = await prisma.rateLimitCounter.upsert({
    where: { key_windowStart: { key, windowStart } },
    create: { key, windowStart, count: 1 },
    update: { count: { increment: 1 } },
    select: { count: true },
  });

  return counter.count;
}

export async function deleteRateLimit(key: string) {
  await prisma.rateLimitCounter.deleteMany({ where: { key } });
}
