"use client";

import { AdminRouteError } from "@/components/admin/admin-route-error";

type AdminAuditErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function AdminAuditError({ error, reset }: AdminAuditErrorProps) {
  return <AdminRouteError error={error} reset={reset} />;
}
