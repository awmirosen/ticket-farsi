import type { OtpChannel, OtpPurpose } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";

type NewOtp = {
  identifier: string;
  channel: OtpChannel;
  purpose: OtpPurpose;
  codeHash: string;
  expiresAt: Date;
  userId: string | null;
};

export async function findRecentOtp(
  identifier: string,
  channel: OtpChannel,
  purpose: OtpPurpose,
  since: Date,
) {
  return prisma.otpCode.findFirst({
    where: { identifier, channel, purpose, createdAt: { gt: since } },
    select: { id: true },
  });
}

export async function findActiveOtp(
  identifier: string,
  channel: OtpChannel,
  purpose: OtpPurpose,
  now: Date,
) {
  return prisma.otpCode.findFirst({
    where: {
      identifier,
      channel,
      purpose,
      consumedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function replaceActiveOtp(otp: NewOtp, now: Date) {
  await prisma.$transaction([
    prisma.otpCode.updateMany({
      where: {
        identifier: otp.identifier,
        channel: otp.channel,
        purpose: otp.purpose,
        consumedAt: null,
      },
      data: { consumedAt: now },
    }),
    prisma.otpCode.create({ data: otp }),
  ]);
}

export async function incrementOtpAttempts(id: string) {
  return prisma.otpCode.update({
    where: { id },
    data: { attempts: { increment: 1 } },
    select: { attempts: true },
  });
}

export async function consumeOtpIfActive(id: string, now: Date) {
  const result = await prisma.otpCode.updateMany({
    where: { id, consumedAt: null, expiresAt: { gt: now } },
    data: { consumedAt: now },
  });

  return result.count === 1;
}

export async function consumeOtp(id: string, now: Date) {
  await prisma.otpCode.updateMany({
    where: { id, consumedAt: null },
    data: { consumedAt: now },
  });
}
