import Link from "next/link";

import { CreateTicketForm } from "@/components/tickets/ticket-forms";
import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { requirePermissionForPage } from "@/lib/auth/guard";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { listTicketCategories } from "@/lib/services/tickets";
import { getTicketCategoryName } from "@/lib/tickets/display";

export default async function NewTicketPage() {
  const viewer = await requirePermissionForPage(PERMISSIONS.TICKETS_CREATE);
  const locale = await getLocale();
  const dictionary = dictionaries[locale];
  const categories = await listTicketCategories(viewer, { activeOnly: true });

  return (
    <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Link href="/tickets" className="text-sm text-primary hover:underline">
        {dictionary.tickets.detail.back}
      </Link>

      <header className="mt-4 max-w-2xl">
        <h1 className="text-3xl font-bold tracking-tight">{dictionary.tickets.list.create}</h1>
        <p className="mt-2 text-muted">{dictionary.tickets.description}</p>
      </header>

      <section className="mt-8 rounded-card border border-border bg-surface p-6">
        <CreateTicketForm
          categories={categories.map((category) => ({
            id: category.id,
            label: getTicketCategoryName(category, locale),
            isActive: category.isActive,
          }))}
          dictionary={dictionary.tickets}
        />
      </section>
    </main>
  );
}
