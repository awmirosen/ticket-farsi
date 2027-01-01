import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";

export default async function AdminSettingsLoading() {
  const locale = await getLocale();
  const dictionary = dictionaries[locale];

  return (
    <main id="main" aria-busy="true" className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <p role="status" className="sr-only">
        {dictionary.admin.settings.loading}
      </p>

      <div className="animate-pulse">
        <div className="h-9 w-64 max-w-full rounded-md bg-surface-muted" />
        <div className="mt-3 h-4 w-96 max-w-full rounded bg-surface-muted" />
        <div className="mt-6 h-14 rounded-card border border-border bg-surface" />
        <div className="mt-8 h-48 rounded-card border border-border bg-surface" />
        <div className="mt-4 h-52 rounded-card border border-border bg-surface" />
      </div>
    </main>
  );
}
