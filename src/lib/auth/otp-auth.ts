import { verifyOtp } from "@/lib/otp/service";
import { findActiveUserByIdentifier } from "@/lib/repositories/users";
import { inferOtpChannel, otpLoginSchema } from "@/lib/validation/auth";

import type { AuthenticatedUser } from "./password-auth";

export async function authenticateWithOtp(
  identifier: string,
  code: string,
): Promise<AuthenticatedUser | null> {
  const parsed = otpLoginSchema.safeParse({ identifier, code });
  if (!parsed.success) {
    return null;
  }

  const channel = inferOtpChannel(parsed.data.identifier);
  const verification = await verifyOtp({
    identifier: parsed.data.identifier,
    channel,
    purpose: "LOGIN",
    code: parsed.data.code,
  });

  if (!verification.ok) {
    return null;
  }

  const user = await findActiveUserByIdentifier(parsed.data.identifier, channel);
  if (!user) {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}
