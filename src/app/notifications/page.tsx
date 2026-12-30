import Link from "next/link";

import {
  MarkAllNotificationsReadButton,
  MarkNotificationReadButton,
} from "@/components/notifications/notification-actions";
import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { requireViewerForPage } from "@/lib/auth/guard";
import { listNotifications } from "@/lib/services/notifications";
import {
  NOTIFICATIONS_PAGE_SIZE,
  parseNotificationsPageQuery,
} from "@/lib/validation/notifications";

type NotificationsPageProps = {
  searchParams: Promise<{
    page?: string | string[];
  }>;
};

function formatCount(locale: "fa" | "en", value: number) {
  return new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US").format(value);
}

function buildPageHref(page: number) {
  return `/notifications?page=${page}`;
}

export default async function NotificationsPage({ searchParams }: NotificationsPageProps) {
  const viewer = await requireViewerForPage();
  const locale = await getLocale();
  const dictionary = dictionaries[locale];
  const page = parseNotificationsPageQuery(await searchParams);
  const result = await listNotifications(viewer, {
    page,
    pageSize: NOTIFICATIONS_PAGE_SIZE,
  });

  const dateFormatter = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {dictionary.notifications.title}
          </h1>
          <p className="mt-2 text-muted">{dictionary.notifications.description}</p>
          <p className="mt-2 text-sm text-muted">
            {dictionary.notifications.unreadCount.replace(
              "{count}",
              formatCount(locale, result.unreadCount),
            )}
          </p>
        </div>

        {result.unreadCount > 0 ? (
          <MarkAllNotificationsReadButton dictionary={dictionary.notifications} />
        ) : null}
      </header>

      {result.notifications.length === 0 ? (
        <p className="mt-8 rounded-card border border-border bg-surface p-6 text-muted">
          {dictionary.notifications.empty}
        </p>
      ) : (
        <ul className="mt-8 space-y-3">
          {result.notifications.map((notification) => (
            <li
              key={notification.id}
              className={
                notification.isRead
                  ? "rounded-card border border-border bg-surface p-4"
                  : "rounded-card border border-primary/40 bg-surface p-4"
              }
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">
                      {dictionary.notifications.types[notification.type]}
                    </h2>
                    <span
                      className={
                        notification.isRead
                          ? "rounded-full bg-surface-muted px-2 py-0.5 text-xs text-muted"
                          : "rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary"
                      }
                    >
                      {notification.isRead
                        ? dictionary.notifications.read
                        : dictionary.notifications.unread}
                    </span>
                  </div>

                  {notification.ticket ? (
                    <p className="mt-2 text-sm text-muted">
                      {dictionary.notifications.ticketReference.replace(
                        "{number}",
                        notification.ticket.number,
                      )}{" "}
                      · {dictionary.tickets.statuses[notification.ticket.status]}
                    </p>
                  ) : null}

                  <p className="mt-1 text-xs text-muted">
                    {dateFormatter.format(notification.createdAt)}
                  </p>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-2">
                  {notification.ticket ? (
                    <Link
                      href={`/tickets/${notification.ticket.id}`}
                      className="rounded-md text-sm font-medium text-primary hover:underline"
                    >
                      {dictionary.notifications.viewTicket}
                    </Link>
                  ) : null}

                  {!notification.isRead ? (
                    <MarkNotificationReadButton
                      notificationId={notification.id}
                      dictionary={dictionary.notifications}
                    />
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <nav
        aria-label={dictionary.notifications.paginationLabel}
        className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm"
      >
        <span className="text-muted">
          {dictionary.notifications.pagination
            .replace("{page}", formatCount(locale, result.page))
            .replace("{pages}", formatCount(locale, result.totalPages))}
        </span>

        <div className="flex gap-2">
          {result.page > 1 ? (
            <Link
              href={buildPageHref(result.page - 1)}
              className="rounded-full border border-border bg-surface px-4 py-2 font-medium transition-colors hover:bg-surface-muted"
            >
              {dictionary.notifications.previous}
            </Link>
          ) : (
            <span className="rounded-full border border-border px-4 py-2 text-muted opacity-60">
              {dictionary.notifications.previous}
            </span>
          )}

          {result.page < result.totalPages ? (
            <Link
              href={buildPageHref(result.page + 1)}
              className="rounded-full border border-border bg-surface px-4 py-2 font-medium transition-colors hover:bg-surface-muted"
            >
              {dictionary.notifications.next}
            </Link>
          ) : (
            <span className="rounded-full border border-border px-4 py-2 text-muted opacity-60">
              {dictionary.notifications.next}
            </span>
          )}
        </div>
      </nav>
    </main>
  );
}
