import Link from "next/link";

import { dictionaries, type Dictionary, type Locale } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { requireViewerForPage } from "@/lib/auth/guard";
import { DASHBOARD_TICKET_STATUSES } from "@/lib/repositories/dashboard";
import type { TicketListItem } from "@/lib/repositories/tickets";
import { getDashboardOverview } from "@/lib/services/dashboard";

const dashboardRoles = ["USER", "SUPPORT_AGENT", "ADMIN"] as const;

function formatCount(locale: Locale, value: number) {
  return new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US").format(value);
}

function statusHref(status: string) {
  return `/tickets?status=${status}`;
}

function Card({
  label,
  value,
  locale,
  href,
}: {
  label: string;
  value: number;
  locale: Locale;
  href?: string;
}) {
  const content = (
    <>
      <span className="text-sm text-muted">{label}</span>
      <span className="mt-2 block text-2xl font-semibold tabular-nums">
        {formatCount(locale, value)}
      </span>
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="rounded-card border border-border bg-surface p-4 transition-colors hover:bg-surface-muted"
      >
        {content}
      </Link>
    );
  }

  return <div className="rounded-card border border-border bg-surface p-4">{content}</div>;
}

function StatusCards({
  counts,
  locale,
  dictionary,
  linkToTickets = false,
}: {
  counts: Record<(typeof DASHBOARD_TICKET_STATUSES)[number], number>;
  locale: Locale;
  dictionary: Dictionary;
  linkToTickets?: boolean;
}) {
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {DASHBOARD_TICKET_STATUSES.map((status) => (
        <Card
          key={status}
          label={dictionary.tickets.statuses[status]}
          value={counts[status]}
          locale={locale}
          href={linkToTickets ? statusHref(status) : undefined}
        />
      ))}
    </div>
  );
}

function RecentTickets({
  tickets,
  locale,
  dictionary,
  title,
  empty,
  viewAllHref,
}: {
  tickets: TicketListItem[];
  locale: Locale;
  dictionary: Dictionary;
  title: string;
  empty: string;
  viewAllHref: string;
}) {
  const dateFormatter = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", {
    dateStyle: "medium",
  });

  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{title}</h2>
        <Link href={viewAllHref} className="text-sm text-primary hover:underline">
          {dictionary.dashboard.links.allTickets}
        </Link>
      </div>

      <div className="mt-3 overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full min-w-[42rem] text-sm">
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
                {dictionary.tickets.list.createdAt}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                <span className="sr-only">{dictionary.tickets.list.view}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {tickets.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted">
                  {empty}
                </td>
              </tr>
            ) : (
              tickets.map((ticket) => (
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
    </section>
  );
}

export default async function DashboardPage() {
  const viewer = await requireViewerForPage();
  const locale = await getLocale();
  const dictionary = dictionaries[locale];
  const overview = await getDashboardOverview(viewer);

  return (
    <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {dictionary.dashboard.title}
          </h1>
          <p className="mt-2 text-muted">{dictionary.dashboard.description}</p>
          <p className="mt-2 text-sm text-muted">
            {dictionary.dashboard.descriptions[overview.role]}
          </p>
          <p className="mt-1 text-xs text-muted">
            {dictionary.dashboard.roleSummary.replace(
              "{role}",
              dictionary.admin.roles[overview.role],
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {overview.role === "USER" ? (
            <Link
              href="/tickets/new"
              className="inline-flex items-center justify-center rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              {dictionary.dashboard.links.createTicket}
            </Link>
          ) : null}
          <Link
            href="/tickets"
            className="inline-flex items-center justify-center rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
          >
            {dictionary.dashboard.links.allTickets}
          </Link>
          {overview.role === "ADMIN" ? (
            <Link
              href="/admin/users"
              className="inline-flex items-center justify-center rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
            >
              {dictionary.dashboard.links.allUsers}
            </Link>
          ) : null}
        </div>
      </header>

      {overview.role === "USER" ? (
        <>
          <section className="mt-8">
            <h2 className="text-xl font-semibold">{dictionary.dashboard.sections.myTickets}</h2>
            <StatusCards
              counts={overview.statusCounts}
              locale={locale}
              dictionary={dictionary}
              linkToTickets
            />
          </section>

          <RecentTickets
            tickets={overview.recentTickets}
            locale={locale}
            dictionary={dictionary}
            title={dictionary.dashboard.sections.recentTickets}
            empty={dictionary.dashboard.empty.recentTickets}
            viewAllHref="/tickets"
          />
        </>
      ) : null}

      {overview.role === "SUPPORT_AGENT" ? (
        <>
          <section className="mt-8">
            <h2 className="text-xl font-semibold">{dictionary.dashboard.sections.assignedToMe}</h2>
            <StatusCards
              counts={overview.assignedStatusCounts}
              locale={locale}
              dictionary={dictionary}
            />
          </section>

          <section className="mt-10">
            <h2 className="text-xl font-semibold">
              {dictionary.dashboard.sections.systemWorkload}
            </h2>
            <StatusCards
              counts={overview.systemStatusCounts}
              locale={locale}
              dictionary={dictionary}
              linkToTickets
            />
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Card
                label={dictionary.dashboard.cards.unassignedActive}
                value={overview.unassignedActiveCount}
                locale={locale}
              />
            </div>
          </section>

          <RecentTickets
            tickets={overview.recentAssignedTickets}
            locale={locale}
            dictionary={dictionary}
            title={dictionary.dashboard.sections.recentAssignedTickets}
            empty={dictionary.dashboard.empty.recentAssignedTickets}
            viewAllHref="/tickets"
          />
        </>
      ) : null}

      {overview.role === "ADMIN" ? (
        <>
          <section className="mt-8">
            <h2 className="text-xl font-semibold">
              {dictionary.dashboard.sections.systemWorkload}
            </h2>
            <StatusCards
              counts={overview.systemStatusCounts}
              locale={locale}
              dictionary={dictionary}
              linkToTickets
            />
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Card
                label={dictionary.dashboard.cards.unassignedActive}
                value={overview.unassignedActiveCount}
                locale={locale}
              />
            </div>
          </section>

          <section className="mt-10">
            <h2 className="text-xl font-semibold">{dictionary.dashboard.sections.userSummary}</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Card
                label={dictionary.dashboard.cards.usersTotal}
                value={overview.userSummary.total}
                locale={locale}
                href="/admin/users"
              />
              <Card
                label={dictionary.dashboard.cards.usersActive}
                value={overview.userSummary.active}
                locale={locale}
                href="/admin/users?status=active"
              />
              <Card
                label={dictionary.dashboard.cards.usersInactive}
                value={overview.userSummary.inactive}
                locale={locale}
                href="/admin/users?status=inactive"
              />
              {dashboardRoles.map((role) => (
                <Card
                  key={role}
                  label={dictionary.admin.roles[role]}
                  value={overview.userSummary.byRole[role]}
                  locale={locale}
                  href={`/admin/users?role=${role}`}
                />
              ))}
            </div>
          </section>

          <RecentTickets
            tickets={overview.recentTickets}
            locale={locale}
            dictionary={dictionary}
            title={dictionary.dashboard.sections.recentAllTickets}
            empty={dictionary.dashboard.empty.recentAllTickets}
            viewAllHref="/tickets"
          />
        </>
      ) : null}
    </main>
  );
}
