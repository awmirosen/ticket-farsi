"use client";

import { TicketRouteError } from "@/components/tickets/ticket-route-error";

type TicketsErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function TicketsError({ error, reset }: TicketsErrorProps) {
  return <TicketRouteError error={error} reset={reset} />;
}
