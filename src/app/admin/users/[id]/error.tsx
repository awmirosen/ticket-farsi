"use client";

import { AdminRouteError } from "@/components/admin/admin-route-error";

type AdminUserErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function AdminUserError({ error, reset }: AdminUserErrorProps) {
  return <AdminRouteError error={error} reset={reset} />;
}
