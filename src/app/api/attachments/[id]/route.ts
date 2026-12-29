import { NextResponse } from "next/server";

import { buildContentDisposition } from "@/lib/attachments/files";
import { statusForMessageError } from "@/lib/attachments/http";
import { getViewer } from "@/lib/auth/session";
import { getAttachmentDownload } from "@/lib/services/messages";
import { toTicketErrorCode } from "@/lib/services/tickets";
import type { TicketErrorCode } from "@/lib/validation/tickets";

export const runtime = "nodejs";

function errorResponse(code: TicketErrorCode) {
  return NextResponse.json({ error: code }, { status: statusForMessageError(code) });
}

type AttachmentDownloadRouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: AttachmentDownloadRouteContext) {
  const viewer = await getViewer();
  if (!viewer) {
    return errorResponse("UNAUTHENTICATED");
  }

  try {
    const { id } = await context.params;
    const attachment = await getAttachmentDownload(viewer, id);

    // Missing, inaccessible and internal-note attachments are indistinguishable.
    if (!attachment) {
      return errorResponse("NOT_FOUND");
    }

    const contentType =
      attachment.mimeType === "text/plain" ? "text/plain; charset=utf-8" : attachment.mimeType;

    return new Response(new Uint8Array(attachment.data), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(attachment.data.length),
        "Content-Disposition": buildContentDisposition(attachment.originalName),
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(toTicketErrorCode(error));
  }
}
