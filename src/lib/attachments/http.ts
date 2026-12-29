import type { TicketErrorCode } from "@/lib/validation/tickets";

export function statusForMessageError(code: TicketErrorCode): number {
  switch (code) {
    case "UNAUTHENTICATED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "ATTACHMENT_TOO_LARGE":
      return 413;
    case "TICKET_CLOSED":
    case "CONFLICT":
      return 409;
    case "UNKNOWN":
      return 500;
    default:
      return 400;
  }
}
