import { NextResponse } from "next/server";

/**
 * Liveness probe. Database readiness is added in Phase 2.
 */
export function GET() {
  return NextResponse.json({ status: "ok" });
}
