import type { IssuedOtp } from "@/lib/otp/service";

export class OtpDeliveryUnavailableError extends Error {
  constructor() {
    super("OTP delivery is not configured");
    this.name = "OtpDeliveryUnavailableError";
  }
}

export function isOtpDeliveryConfigured(): boolean {
  return false;
}

/**
 * Delivery is intentionally not wired to a provider in Phase 4: no SMTP/SMS
 * service or credentials are approved yet. The OTP service is complete and
 * tested independently; this function fails closed instead of logging raw codes.
 */
export async function deliverOtp(_otp: IssuedOtp): Promise<void> {
  throw new OtpDeliveryUnavailableError();
}
