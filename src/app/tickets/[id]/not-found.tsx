import Link from "next/link";

import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";

export default async function TicketNotFound() {
  const locale = await getLocale();
  const dictionary = dictionaries[locale];

  return (
    <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 items-center px-6 py-12">
      <section className="w-full rounded-card border border-border bg-surface p-8 text-center">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {dictionary.tickets.detail.notFound}
        </h1>
        <Link
          href="/tickets"
          className="mt-6 inline-flex items-center justify-center rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          {dictionary.tickets.detail.back}
        </Link>
      </section>
    </main>
  );
}
