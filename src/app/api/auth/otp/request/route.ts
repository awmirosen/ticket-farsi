import { NextResponse } from "next/server";

import { deliverOtp, isOtpDeliveryConfigured } from "@/lib/otp/delivery";
import { issueOtp, OtpCooldownError, OtpRateLimitError } from "@/lib/otp/service";
import { inferOtpChannel, otpRequestSchema } from "@/lib/validation/auth";

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");

  if (!origin || !host) {
    return false;
  }

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 1024) {
    return NextResponse.json({ error: "invalid_request" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const parsed = otpRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  if (!isOtpDeliveryConfigured()) {
    return NextResponse.json({ error: "delivery_unavailable" }, { status: 503 });
  }

  try {
    const otp = await issueOtp({
      identifier: parsed.data.identifier,
      channel: inferOtpChannel(parsed.data.identifier),
      purpose: "LOGIN",
    });
    await deliverOtp(otp);

    return NextResponse.json({ ok: true }, { status: 202 });
  } catch (error) {
    if (error instanceof OtpCooldownError || error instanceof OtpRateLimitError) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    return NextResponse.json({ error: "request_failed" }, { status: 500 });
  }
}
