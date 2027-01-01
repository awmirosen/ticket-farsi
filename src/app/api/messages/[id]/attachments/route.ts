import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { AttachmentValidationError } from "@/lib/attachments/errors";
import { statusForMessageError } from "@/lib/attachments/http";
import { attachmentLimitsFromSettings } from "@/lib/attachments/limits";
import { parseAttachmentUploadRequest } from "@/lib/attachments/upload-form";
import { getViewer } from "@/lib/auth/session";
import { uploadMessageAttachments } from "@/lib/services/messages";
import { loadEffectiveSettings } from "@/lib/services/settings";
import { toTicketErrorCode } from "@/lib/services/tickets";
import { messageIdSchema } from "@/lib/validation/messages";
import type { TicketErrorCode } from "@/lib/validation/tickets";

export const runtime = "nodejs";

function errorResponse(code: TicketErrorCode) {
  return NextResponse.json({ error: code }, { status: statusForMessageError(code) });
}

type MessageAttachmentsRouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: MessageAttachmentsRouteContext) {
  const viewer = await getViewer();
  if (!viewer) {
    return errorResponse("UNAUTHENTICATED");
  }

  const { id } = await context.params;
  const parsedMessageId = messageIdSchema.safeParse(id);
  if (!parsedMessageId.success) {
    return errorResponse("NOT_FOUND");
  }

  try {
    const settings = await loadEffectiveSettings();
    const limits = attachmentLimitsFromSettings(settings);
    const files = await parseAttachmentUploadRequest(request, limits);
    const result = await uploadMessageAttachments(viewer, parsedMessageId.data, files);

    revalidatePath("/tickets");
    revalidatePath(`/tickets/${result.ticketId}`);

    return NextResponse.json({ attachments: result.attachments }, { status: 201 });
  } catch (error) {
    if (error instanceof AttachmentValidationError) {
      return errorResponse(error.code);
    }

    return errorResponse(toTicketErrorCode(error));
  }
}
