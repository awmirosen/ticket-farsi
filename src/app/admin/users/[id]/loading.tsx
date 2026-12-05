import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";

export default async function AdminUserLoading() {
  const locale = await getLocale();
  const dictionary = dictionaries[locale];

  return (
    <main id="main" aria-busy="true" className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <p role="status" className="sr-only">
        {dictionary.admin.detail.loading}
      </p>

      <div className="animate-pulse">
        <div className="h-4 w-40 rounded bg-surface-muted" />
        <div className="mt-4 h-9 w-56 max-w-full rounded-md bg-surface-muted" />
        <div className="mt-2 h-4 w-64 max-w-full rounded bg-surface-muted" />

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <div className="h-20 rounded-card border border-border bg-surface" />
          <div className="h-20 rounded-card border border-border bg-surface" />
        </div>

        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <div className="h-72 rounded-card border border-border bg-surface lg:col-span-2" />
          <div className="h-56 rounded-card border border-border bg-surface" />
          <div className="h-56 rounded-card border border-border bg-surface" />
        </div>
      </div>
    </main>
  );
}
