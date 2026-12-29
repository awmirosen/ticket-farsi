import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";

export default async function TicketDetailLoading() {
  const locale = await getLocale();
  const dictionary = dictionaries[locale];

  return (
    <main id="main" aria-busy="true" className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <p role="status" className="sr-only">
        {dictionary.tickets.detail.loading}
      </p>

      <div className="animate-pulse">
        <div className="h-4 w-40 rounded bg-surface-muted" />
        <div className="mt-5 h-5 w-32 rounded bg-surface-muted" />
        <div className="mt-2 h-9 w-72 max-w-full rounded-md bg-surface-muted" />
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="h-20 rounded-card border border-border bg-surface" />
          ))}
        </div>
        <div className="mt-6 h-32 rounded-card border border-border bg-surface" />
        <div className="mt-8 h-48 rounded-card border border-border bg-surface" />
      </div>
    </main>
  );
}
