import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";

export default async function AdminUsersLoading() {
  const locale = await getLocale();
  const dictionary = dictionaries[locale];

  return (
    <main id="main" aria-busy="true" className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <p role="status" className="sr-only">
        {dictionary.admin.list.loading}
      </p>

      <div className="animate-pulse">
        <div className="h-9 w-64 max-w-full rounded-md bg-surface-muted" />
        <div className="mt-3 h-4 w-96 max-w-full rounded bg-surface-muted" />
        <div className="mt-8 h-24 rounded-card border border-border bg-surface" />
        <div className="mt-6 h-4 w-32 rounded bg-surface-muted" />

        <div className="mt-3 overflow-hidden rounded-card border border-border bg-surface">
          <div className="h-11 bg-surface-muted" />
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="h-12 border-t border-border" />
          ))}
        </div>
      </div>
    </main>
  );
}
