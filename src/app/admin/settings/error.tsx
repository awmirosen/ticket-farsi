"use client";

import { AdminRouteError } from "@/components/admin/admin-route-error";
import { dictionaries } from "@/i18n/config";
import { useLocale } from "@/i18n/client";

type AdminSettingsErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function AdminSettingsError({ error, reset }: AdminSettingsErrorProps) {
  const locale = useLocale();
  const dictionary = dictionaries[locale];

  return (
    <AdminRouteError
      error={error}
      reset={reset}
      backHref="/admin/settings"
      backLabel={dictionary.admin.error.backToSettings}
    />
  );
}
