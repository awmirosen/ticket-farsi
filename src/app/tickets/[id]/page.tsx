import Link from "next/link";
import { notFound } from "next/navigation";

import { TicketConversation } from "@/components/tickets/ticket-conversation";
import {
  TicketAssignmentForm,
  TicketCategoryForm,
  TicketPriorityForm,
  TicketStatusForm,
} from "@/components/tickets/ticket-forms";
import type { TicketPriority, TicketStatus } from "@/generated/prisma/enums";
import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { requireViewerForPage } from "@/lib/auth/guard";
import { getTicketDetail, type TicketHistoryRecord } from "@/lib/services/tickets";
import { getTicketCategoryName } from "@/lib/tickets/display";
import { TICKET_HISTORY_ACTIONS } from "@/lib/tickets/history";

type TicketDetailPageProps = {
  params: Promise<{ id: string }>;
};

type DetailDictionary = (typeof dictionaries)["fa"]["tickets"];

function historyActionLabel(action: string, dictionary: DetailDictionary): string {
  switch (action) {
    case TICKET_HISTORY_ACTIONS.TICKET_CREATED:
      return dictionary.detail.createdTicket;
    case TICKET_HISTORY_ACTIONS.TICKET_ASSIGNED:
      return dictionary.detail.assignedChanged;
    case TICKET_HISTORY_ACTIONS.TICKET_STATUS_CHANGED:
      return dictionary.detail.statusChanged;
    case TICKET_HISTORY_ACTIONS.TICKET_PRIORITY_CHANGED:
      return dictionary.detail.priorityChanged;
    case TICKET_HISTORY_ACTIONS.TICKET_CATEGORY_CHANGED:
      return dictionary.detail.categoryChanged;
    default:
      return action;
  }
}

function statusLabel(value: string | null, dictionary: DetailDictionary): string {
  if (!value) {
    return dictionary.detail.noChange;
  }

  return dictionary.statuses[value as TicketStatus] ?? value;
}

function priorityLabel(value: string | null, dictionary: DetailDictionary): string {
  if (!value) {
    return dictionary.detail.noChange;
  }

  return dictionary.priorities[value as TicketPriority] ?? value;
}

function HistoryEntry({
  entry,
  userNames,
  categoryNames,
  dictionary,
  dateFormatter,
}: {
  entry: TicketHistoryRecord;
  userNames: Record<string, string>;
  categoryNames: Record<string, string>;
  dictionary: DetailDictionary;
  dateFormatter: Intl.DateTimeFormat;
}) {
  const actorName = entry.actor?.name ?? dictionary.detail.system;
  const actionLabel = historyActionLabel(entry.action, dictionary);

  let change: string | null = null;

  if (entry.action === TICKET_HISTORY_ACTIONS.TICKET_ASSIGNED) {
    const from = entry.fromValue
      ? (userNames[entry.fromValue] ?? entry.fromValue)
      : dictionary.detail.unassigned;
    const to = entry.toValue
      ? (userNames[entry.toValue] ?? entry.toValue)
      : dictionary.detail.unassigned;
    change = `${dictionary.detail.from} ${from} ${dictionary.detail.to} ${to}`;
  } else if (entry.action === TICKET_HISTORY_ACTIONS.TICKET_STATUS_CHANGED) {
    change = `${dictionary.detail.from} ${statusLabel(entry.fromValue, dictionary)} ${dictionary.detail.to} ${statusLabel(entry.toValue, dictionary)}`;
  } else if (entry.action === TICKET_HISTORY_ACTIONS.TICKET_PRIORITY_CHANGED) {
    change = `${dictionary.detail.from} ${priorityLabel(entry.fromValue, dictionary)} ${dictionary.detail.to} ${priorityLabel(entry.toValue, dictionary)}`;
  } else if (entry.action === TICKET_HISTORY_ACTIONS.TICKET_CATEGORY_CHANGED) {
    const from = entry.fromValue
      ? (categoryNames[entry.fromValue] ?? entry.fromValue)
      : dictionary.detail.noChange;
    const to = entry.toValue
      ? (categoryNames[entry.toValue] ?? entry.toValue)
      : dictionary.detail.noChange;
    change = `${dictionary.detail.from} ${from} ${dictionary.detail.to} ${to}`;
  }

  return (
    <li className="border-b border-border py-4 last:border-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">{actionLabel}</p>
        <time className="text-xs text-muted" dateTime={entry.createdAt.toISOString()}>
          {dateFormatter.format(entry.createdAt)}
        </time>
      </div>
      <p className="mt-1 text-sm text-muted">{actorName}</p>
      {change ? <p className="mt-1 text-sm">{change}</p> : null}
    </li>
  );
}

export default async function TicketDetailPage({ params }: TicketDetailPageProps) {
  const viewer = await requireViewerForPage();
  const locale = await getLocale();
  const dictionary = dictionaries[locale];
  const { id } = await params;

  const detail = await getTicketDetail(viewer, id);

  if (!detail) {
    notFound();
  }

  const { ticket, history, messages, categories, assignableAgents, userNames, permissions } =
    detail;
  const dateFormatter = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const categoryNames = Object.fromEntries(
    categories.map((category) => [category.id, getTicketCategoryName(category, locale)]),
  );
  const currentCategory = {
    id: ticket.category.id,
    label: getTicketCategoryName(ticket.category, locale),
    isActive: ticket.category.isActive,
  };
  const activeCategories = categories
    .filter((category) => category.isActive)
    .map((category) => ({
      id: category.id,
      label: getTicketCategoryName(category, locale),
      isActive: category.isActive,
    }));
  const canManage =
    permissions.canAssign ||
    permissions.canChangeStatus ||
    permissions.canChangePriority ||
    permissions.canChangeCategory;

  return (
    <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <Link href="/tickets" className="text-sm text-primary hover:underline">
        {dictionary.tickets.detail.back}
      </Link>

      <header className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <p className="font-mono text-sm text-muted" dir="ltr">
            {ticket.number}
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{ticket.title}</h1>
        </div>

        <div className="flex flex-wrap gap-2">
          <span className="rounded-full bg-surface-muted px-3 py-1 text-xs">
            {dictionary.tickets.statuses[ticket.status]}
          </span>
          <span className="rounded-full border border-border bg-surface px-3 py-1 text-xs">
            {dictionary.tickets.priorities[ticket.priority]}
          </span>
        </div>
      </header>

      <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-card border border-border bg-surface p-4">
          <dt className="text-muted">{dictionary.tickets.detail.creator}</dt>
          <dd className="mt-1">{ticket.creator.name}</dd>
        </div>
        <div className="rounded-card border border-border bg-surface p-4">
          <dt className="text-muted">{dictionary.tickets.detail.assignee}</dt>
          <dd className="mt-1">{ticket.assignee?.name ?? dictionary.tickets.detail.unassigned}</dd>
        </div>
        <div className="rounded-card border border-border bg-surface p-4">
          <dt className="text-muted">{dictionary.tickets.detail.category}</dt>
          <dd className="mt-1">{getTicketCategoryName(ticket.category, locale)}</dd>
        </div>
        <div className="rounded-card border border-border bg-surface p-4">
          <dt className="text-muted">{dictionary.tickets.detail.createdAt}</dt>
          <dd className="mt-1">{dateFormatter.format(ticket.createdAt)}</dd>
        </div>
        <div className="rounded-card border border-border bg-surface p-4">
          <dt className="text-muted">{dictionary.tickets.detail.updatedAt}</dt>
          <dd className="mt-1">{dateFormatter.format(ticket.updatedAt)}</dd>
        </div>
        {ticket.resolvedAt ? (
          <div className="rounded-card border border-border bg-surface p-4">
            <dt className="text-muted">{dictionary.tickets.detail.resolvedAt}</dt>
            <dd className="mt-1">{dateFormatter.format(ticket.resolvedAt)}</dd>
          </div>
        ) : null}
        {ticket.closedAt ? (
          <div className="rounded-card border border-border bg-surface p-4">
            <dt className="text-muted">{dictionary.tickets.detail.closedAt}</dt>
            <dd className="mt-1">{dateFormatter.format(ticket.closedAt)}</dd>
          </div>
        ) : null}
      </dl>

      <section className="mt-6 rounded-card border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold">{dictionary.tickets.detail.description}</h2>
        <p className="mt-3 text-sm break-words whitespace-pre-wrap" dir="auto">
          {ticket.description}
        </p>
      </section>

      <TicketConversation
        ticketId={ticket.id}
        ticketStatus={ticket.status}
        messages={messages}
        permissions={permissions}
        dictionary={dictionary.tickets}
        locale={locale}
        attachmentLimits={detail.attachmentLimits}
      />

      {canManage ? (
        <section className="mt-8">
          <h2 className="text-xl font-semibold">{dictionary.tickets.detail.managementTitle}</h2>
          <p className="mt-1 text-sm text-muted">
            {dictionary.tickets.detail.managementDescription}
          </p>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {permissions.canChangeStatus ? (
              <div className="rounded-card border border-border bg-surface p-6">
                <h3 className="text-base font-semibold">{dictionary.tickets.detail.statusTitle}</h3>
                <p className="mt-1 text-sm text-muted">
                  {dictionary.tickets.detail.statusDescription}
                </p>
                <div className="mt-5">
                  <TicketStatusForm
                    ticketId={ticket.id}
                    currentStatus={ticket.status}
                    allowedNextStatuses={detail.allowedNextStatuses}
                    dictionary={dictionary.tickets}
                  />
                </div>
              </div>
            ) : null}

            {permissions.canChangePriority ? (
              <div className="rounded-card border border-border bg-surface p-6">
                <h3 className="text-base font-semibold">
                  {dictionary.tickets.detail.priorityTitle}
                </h3>
                <div className="mt-5">
                  <TicketPriorityForm
                    ticketId={ticket.id}
                    currentPriority={ticket.priority}
                    dictionary={dictionary.tickets}
                  />
                </div>
              </div>
            ) : null}

            {permissions.canChangeCategory ? (
              <div className="rounded-card border border-border bg-surface p-6">
                <h3 className="text-base font-semibold">
                  {dictionary.tickets.detail.categoryTitle}
                </h3>
                <div className="mt-5">
                  <TicketCategoryForm
                    ticketId={ticket.id}
                    currentCategory={currentCategory}
                    categories={activeCategories}
                    dictionary={dictionary.tickets}
                  />
                </div>
              </div>
            ) : null}

            {permissions.canAssign ? (
              <div className="rounded-card border border-border bg-surface p-6">
                <h3 className="text-base font-semibold">
                  {dictionary.tickets.detail.assignmentTitle}
                </h3>
                <p className="mt-1 text-sm text-muted">
                  {dictionary.tickets.detail.assignmentDescription}
                </p>
                <div className="mt-5">
                  <TicketAssignmentForm
                    ticketId={ticket.id}
                    currentAssignee={
                      ticket.assignee
                        ? {
                            id: ticket.assignee.id,
                            name: ticket.assignee.name,
                            isActive: ticket.assignee.isActive,
                          }
                        : null
                    }
                    agents={assignableAgents}
                    dictionary={dictionary.tickets}
                  />
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="mt-8 rounded-card border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold">{dictionary.tickets.detail.historyTitle}</h2>
        <p className="mt-1 text-sm text-muted">{dictionary.tickets.detail.historyDescription}</p>

        {history.length === 0 ? (
          <p className="mt-4 text-sm text-muted">{dictionary.tickets.detail.historyEmpty}</p>
        ) : (
          <ol className="mt-2">
            {history.map((entry) => (
              <HistoryEntry
                key={entry.id}
                entry={entry}
                userNames={userNames}
                categoryNames={categoryNames}
                dictionary={dictionary.tickets}
                dateFormatter={dateFormatter}
              />
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
