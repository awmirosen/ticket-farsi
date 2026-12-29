"use client";

import { TicketRouteError } from "@/components/tickets/ticket-route-error";

type TicketDetailErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function TicketDetailError({ error, reset }: TicketDetailErrorProps) {
  return <TicketRouteError error={error} reset={reset} />;
}
