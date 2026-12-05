"use client";

import { AdminRouteError } from "@/components/admin/admin-route-error";

type AdminUsersErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function AdminUsersError({ error, reset }: AdminUsersErrorProps) {
  return <AdminRouteError error={error} reset={reset} />;
}
