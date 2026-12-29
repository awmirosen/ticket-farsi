import Link from "next/link";

import { Button } from "@/components/ui/button";
import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { requireViewerForPage } from "@/lib/auth/guard";
import { PERMISSIONS, can } from "@/lib/auth/permissions";
import { listTicketCategories, listTickets } from "@/lib/services/tickets";
import { getTicketCategoryName } from "@/lib/tickets/display";
import {
  TICKETS_PAGE_SIZE,
  parseListTicketsQuery,
  type ListTicketsQuery,
} from "@/lib/validation/tickets";

type TicketsPageProps = {
  searchParams: Promise<{
    status?: string | string[];
    priority?: string | string[];
    category?: string | string[];
    page?: string | string[];
  }>;
};

const statuses = ["OPEN", "IN_PROGRESS", "WAITING_FOR_USER", "RESOLVED", "CLOSED"] as const;
const priorities = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

function formatCount(locale: "fa" | "en", value: number) {
  return new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US").format(value);
}

function buildPageHref(query: ListTicketsQuery, page: number) {
  const params = new URLSearchParams();

  if (query.status) {
    params.set("status", query.status);
  }
  if (query.priority) {
    params.set("priority", query.priority);
  }
  if (query.categoryId) {
    params.set("category", query.categoryId);
  }
  params.set("page", String(page));

  return `/tickets?${params.toString()}`;
}

export default async function TicketsPage({ searchParams }: TicketsPageProps) {
  const viewer = await requireViewerForPage();
  const locale = await getLocale();
  const dictionary = dictionaries[locale];
  const query = parseListTicketsQuery(await searchParams);

  const [result, categories] = await Promise.all([
    listTickets(viewer, { ...query, pageSize: TICKETS_PAGE_SIZE }),
    listTicketCategories(viewer),
  ]);

  const canReadAll = can(viewer.role, PERMISSIONS.TICKETS_READ_ALL);
  const dateFormatter = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", {
    dateStyle: "medium",
  });

  return (
    <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {dictionary.tickets.title}
          </h1>
          <p className="mt-2 text-muted">{dictionary.tickets.description}</p>
          <p className="mt-2 text-sm text-muted">
            {canReadAll ? dictionary.tickets.list.allScope : dictionary.tickets.list.ownScope}
          </p>
        </div>

        <Link
          href="/tickets/new"
          className="inline-flex items-center justify-center rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          {dictionary.tickets.list.create}
        </Link>
      </header>

      <form method="get" className="mt-8 rounded-card border border-border bg-surface p-4">
        <div className="grid gap-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto] sm:items-end">
          <div>
            <label htmlFor="tickets-status" className="text-sm font-medium">
              {dictionary.tickets.list.statusLabel}
            </label>
            <select
              id="tickets-status"
              name="status"
              defaultValue={query.status ?? ""}
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="">{dictionary.tickets.list.allStatuses}</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {dictionary.tickets.statuses[status]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tickets-priority" className="text-sm font-medium">
              {dictionary.tickets.list.priorityLabel}
            </label>
            <select
              id="tickets-priority"
              name="priority"
              defaultValue={query.priority ?? ""}
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="">{dictionary.tickets.list.allPriorities}</option>
              {priorities.map((priority) => (
                <option key={priority} value={priority}>
                  {dictionary.tickets.priorities[priority]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tickets-category" className="text-sm font-medium">
              {dictionary.tickets.list.categoryLabel}
            </label>
            <select
              id="tickets-category"
              name="category"
              defaultValue={query.categoryId ?? ""}
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="">{dictionary.tickets.list.allCategories}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {getTicketCategoryName(category, locale)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2">
            <Button type="submit" size="md">
              {dictionary.tickets.list.apply}
            </Button>
            <Link
              href="/tickets"
              className="inline-flex items-center justify-center rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
            >
              {dictionary.tickets.list.reset}
            </Link>
          </div>
        </div>
      </form>

      <p className="mt-4 text-sm text-muted">
        {dictionary.tickets.list.results.replace("{total}", formatCount(locale, result.total))}
      </p>

      <div className="mt-3 overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full min-w-[54rem] text-sm">
          <thead className="border-b border-border bg-surface-muted text-start">
            <tr>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.tickets.list.number}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.tickets.list.titleColumn}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.tickets.list.status}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.tickets.list.priority}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.tickets.list.category}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.tickets.list.creator}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.tickets.list.assignee}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.tickets.list.createdAt}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                <span className="sr-only">{dictionary.tickets.list.view}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {result.tickets.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-muted">
                  {dictionary.tickets.list.empty}
                </td>
              </tr>
            ) : (
              result.tickets.map((ticket) => (
                <tr key={ticket.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-3 font-mono text-xs" dir="ltr">
                    {ticket.number}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/tickets/${ticket.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {ticket.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs">
                      {dictionary.tickets.statuses[ticket.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3">{dictionary.tickets.priorities[ticket.priority]}</td>
                  <td className="px-4 py-3">{getTicketCategoryName(ticket.category, locale)}</td>
                  <td className="px-4 py-3">{ticket.creator.name}</td>
                  <td className="px-4 py-3">
                    {ticket.assignee ? ticket.assignee.name : dictionary.tickets.list.unassigned}
                  </td>
                  <td className="px-4 py-3 text-muted">{dateFormatter.format(ticket.createdAt)}</td>
                  <td className="px-4 py-3 text-end">
                    <Link
                      href={`/tickets/${ticket.id}`}
                      className="rounded-md text-primary hover:underline"
                    >
                      {dictionary.tickets.list.view}
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <nav
        aria-label={dictionary.tickets.list.paginationLabel}
        className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm"
      >
        <span className="text-muted">
          {dictionary.tickets.list.pagination
            .replace("{page}", formatCount(locale, result.page))
            .replace("{pages}", formatCount(locale, result.totalPages))}
        </span>

        <div className="flex gap-2">
          {result.page > 1 ? (
            <Link
              href={buildPageHref(query, result.page - 1)}
              className="rounded-full border border-border bg-surface px-4 py-2 font-medium transition-colors hover:bg-surface-muted"
            >
              {dictionary.tickets.list.previous}
            </Link>
          ) : (
            <span className="rounded-full border border-border px-4 py-2 text-muted opacity-60">
              {dictionary.tickets.list.previous}
            </span>
          )}

          {result.page < result.totalPages ? (
            <Link
              href={buildPageHref(query, result.page + 1)}
              className="rounded-full border border-border bg-surface px-4 py-2 font-medium transition-colors hover:bg-surface-muted"
            >
              {dictionary.tickets.list.next}
            </Link>
          ) : (
            <span className="rounded-full border border-border px-4 py-2 text-muted opacity-60">
              {dictionary.tickets.list.next}
            </span>
          )}
        </div>
      </nav>
    </main>
  );
}
