import Link from "next/link";

import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { requirePermissionForPage } from "@/lib/auth/guard";
import { PERMISSIONS } from "@/lib/auth/permissions";
import type { AuditEventAction } from "@/lib/repositories/audit-log";
import { listAuditLogs } from "@/lib/services/audit";
import { AUDIT_LOGS_PAGE_SIZE, parseAuditLogsQuery } from "@/lib/validation/audit";

type AdminAuditPageProps = {
  searchParams: Promise<{
    page?: string | string[];
  }>;
};

function formatCount(locale: "fa" | "en", value: number) {
  return new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US").format(value);
}

function buildPageHref(page: number) {
  return `/admin/audit?page=${page}`;
}

export default async function AdminAuditPage({ searchParams }: AdminAuditPageProps) {
  const viewer = await requirePermissionForPage(PERMISSIONS.AUDIT_READ);
  const locale = await getLocale();
  const dictionary = dictionaries[locale];
  const query = parseAuditLogsQuery(await searchParams);

  const result = await listAuditLogs(viewer, {
    page: query.page,
    pageSize: AUDIT_LOGS_PAGE_SIZE,
  });

  const dateFormatter = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const actionLabels = dictionary.admin.audit.actions;
  const entityTypes = dictionary.admin.audit.entityTypes as Record<string, string>;

  return (
    <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <header className="max-w-3xl">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          {dictionary.admin.audit.title}
        </h1>
        <p className="mt-2 text-muted">{dictionary.admin.audit.description}</p>
      </header>

      <p className="mt-4 text-sm text-muted">
        {dictionary.admin.audit.results.replace("{total}", formatCount(locale, result.total))}
      </p>

      <div className="mt-3 overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full min-w-[56rem] text-sm">
          <thead className="border-b border-border bg-surface-muted text-start">
            <tr>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.admin.audit.createdAt}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.admin.audit.action}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.admin.audit.actor}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.admin.audit.entityType}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.admin.audit.entityId}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.admin.audit.metadata}
              </th>
            </tr>
          </thead>
          <tbody>
            {result.logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted">
                  {dictionary.admin.audit.empty}
                </td>
              </tr>
            ) : (
              result.logs.map((log) => (
                <tr key={log.id} className="border-b border-border align-top last:border-0">
                  <td className="px-4 py-3 whitespace-nowrap text-muted">
                    {dateFormatter.format(log.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    {actionLabels[log.action as AuditEventAction] ?? log.action}
                  </td>
                  <td className="px-4 py-3">
                    {log.actor?.name ?? log.actorId ?? dictionary.admin.audit.system}
                  </td>
                  <td className="px-4 py-3">{entityTypes[log.entityType] ?? log.entityType}</td>
                  <td className="px-4 py-3 font-mono text-xs" dir="ltr">
                    {log.entityId}
                  </td>
                  <td className="px-4 py-3">
                    {log.metadata === null ? (
                      "—"
                    ) : (
                      <code className="block max-w-xs font-mono text-xs break-all" dir="ltr">
                        {JSON.stringify(log.metadata)}
                      </code>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <nav
        aria-label={dictionary.admin.audit.paginationLabel}
        className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm"
      >
        <span className="text-muted">
          {dictionary.admin.audit.pagination
            .replace("{page}", formatCount(locale, result.page))
            .replace("{pages}", formatCount(locale, result.totalPages))}
        </span>

        <div className="flex gap-2">
          {result.page > 1 ? (
            <Link
              href={buildPageHref(result.page - 1)}
              className="rounded-full border border-border bg-surface px-4 py-2 font-medium transition-colors hover:bg-surface-muted"
            >
              {dictionary.admin.audit.previous}
            </Link>
          ) : (
            <span className="rounded-full border border-border px-4 py-2 text-muted opacity-60">
              {dictionary.admin.audit.previous}
            </span>
          )}

          {result.page < result.totalPages ? (
            <Link
              href={buildPageHref(result.page + 1)}
              className="rounded-full border border-border bg-surface px-4 py-2 font-medium transition-colors hover:bg-surface-muted"
            >
              {dictionary.admin.audit.next}
            </Link>
          ) : (
            <span className="rounded-full border border-border px-4 py-2 text-muted opacity-60">
              {dictionary.admin.audit.next}
            </span>
          )}
        </div>
      </nav>
    </main>
  );
}
