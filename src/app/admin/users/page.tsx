import Link from "next/link";

import { Button } from "@/components/ui/button";
import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermissionForPage } from "@/lib/auth/guard";
import { listUsers } from "@/lib/services/user-management";
import {
  ADMIN_USERS_PAGE_SIZE,
  parseListUsersQuery,
  type ListUsersQuery,
} from "@/lib/validation/admin-users";

type AdminUsersPageProps = {
  searchParams: Promise<{
    q?: string | string[];
    role?: string | string[];
    status?: string | string[];
    page?: string | string[];
  }>;
};

function formatCount(locale: "fa" | "en", value: number) {
  return new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US").format(value);
}

function buildPageHref(query: ListUsersQuery, page: number) {
  const params = new URLSearchParams();

  if (query.search) {
    params.set("q", query.search);
  }
  if (query.role) {
    params.set("role", query.role);
  }
  if (typeof query.isActive === "boolean") {
    params.set("status", query.isActive ? "active" : "inactive");
  }
  params.set("page", String(page));

  return `/admin/users?${params.toString()}`;
}

export default async function AdminUsersPage({ searchParams }: AdminUsersPageProps) {
  const viewer = await requirePermissionForPage(PERMISSIONS.USERS_READ);
  const locale = await getLocale();
  const dictionary = dictionaries[locale];
  const query = parseListUsersQuery(await searchParams);

  const result = await listUsers(viewer, {
    ...query,
    pageSize: ADMIN_USERS_PAGE_SIZE,
  });

  const dateFormatter = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", {
    dateStyle: "medium",
  });

  return (
    <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <header className="max-w-3xl">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{dictionary.admin.title}</h1>
        <p className="mt-2 text-muted">{dictionary.admin.description}</p>
      </header>

      <form method="get" className="mt-8 rounded-card border border-border bg-surface p-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_10rem_10rem_auto] sm:items-end">
          <div>
            <label htmlFor="admin-search" className="text-sm font-medium">
              {dictionary.admin.list.searchLabel}
            </label>
            <input
              id="admin-search"
              name="q"
              type="search"
              defaultValue={query.search}
              placeholder={dictionary.admin.list.searchPlaceholder}
              maxLength={100}
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted"
            />
          </div>

          <div>
            <label htmlFor="admin-role" className="text-sm font-medium">
              {dictionary.admin.list.roleLabel}
            </label>
            <select
              id="admin-role"
              name="role"
              defaultValue={query.role ?? ""}
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="">{dictionary.admin.list.allRoles}</option>
              <option value="USER">{dictionary.admin.roles.USER}</option>
              <option value="SUPPORT_AGENT">{dictionary.admin.roles.SUPPORT_AGENT}</option>
              <option value="ADMIN">{dictionary.admin.roles.ADMIN}</option>
            </select>
          </div>

          <div>
            <label htmlFor="admin-status" className="text-sm font-medium">
              {dictionary.admin.list.statusLabel}
            </label>
            <select
              id="admin-status"
              name="status"
              defaultValue={
                query.isActive === true ? "active" : query.isActive === false ? "inactive" : ""
              }
              className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground"
            >
              <option value="">{dictionary.admin.list.allStatuses}</option>
              <option value="active">{dictionary.admin.status.active}</option>
              <option value="inactive">{dictionary.admin.status.inactive}</option>
            </select>
          </div>

          <div className="flex gap-2">
            <Button type="submit" size="md">
              {dictionary.admin.list.apply}
            </Button>
            <Link
              href="/admin/users"
              className="inline-flex items-center justify-center rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
            >
              {dictionary.admin.list.reset}
            </Link>
          </div>
        </div>
      </form>

      <p className="mt-4 text-sm text-muted">
        {dictionary.admin.list.results.replace("{total}", formatCount(locale, result.total))}
      </p>

      <div className="mt-3 overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="border-b border-border bg-surface-muted text-start">
            <tr>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.admin.list.name}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.admin.list.email}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.admin.list.phone}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.admin.list.role}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.admin.list.status}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                {dictionary.admin.list.createdAt}
              </th>
              <th scope="col" className="px-4 py-3 text-start font-medium">
                <span className="sr-only">{dictionary.admin.list.view}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {result.users.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-muted">
                  {dictionary.admin.list.empty}
                </td>
              </tr>
            ) : (
              result.users.map((user) => (
                <tr key={user.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-3">{user.name}</td>
                  <td className="px-4 py-3" dir="ltr">
                    {user.email}
                  </td>
                  <td className="px-4 py-3" dir="ltr">
                    {user.phone ?? "—"}
                  </td>
                  <td className="px-4 py-3">{dictionary.admin.roles[user.role]}</td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        user.isActive
                          ? "rounded-full bg-success/10 px-2 py-0.5 text-xs text-success"
                          : "rounded-full bg-surface-muted px-2 py-0.5 text-xs text-muted"
                      }
                    >
                      {user.isActive
                        ? dictionary.admin.status.active
                        : dictionary.admin.status.inactive}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted">{dateFormatter.format(user.createdAt)}</td>
                  <td className="px-4 py-3 text-end">
                    <Link
                      href={`/admin/users/${user.id}`}
                      className="rounded-md text-primary hover:underline"
                    >
                      {dictionary.admin.list.view}
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <nav
        aria-label={dictionary.admin.list.paginationLabel}
        className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm"
      >
        <span className="text-muted">
          {dictionary.admin.list.pagination
            .replace("{page}", formatCount(locale, result.page))
            .replace("{pages}", formatCount(locale, result.totalPages))}
        </span>

        <div className="flex gap-2">
          {result.page > 1 ? (
            <Link
              href={buildPageHref(query, result.page - 1)}
              className="rounded-full border border-border bg-surface px-4 py-2 font-medium transition-colors hover:bg-surface-muted"
            >
              {dictionary.admin.list.previous}
            </Link>
          ) : (
            <span className="rounded-full border border-border px-4 py-2 text-muted opacity-60">
              {dictionary.admin.list.previous}
            </span>
          )}

          {result.page < result.totalPages ? (
            <Link
              href={buildPageHref(query, result.page + 1)}
              className="rounded-full border border-border bg-surface px-4 py-2 font-medium transition-colors hover:bg-surface-muted"
            >
              {dictionary.admin.list.next}
            </Link>
          ) : (
            <span className="rounded-full border border-border px-4 py-2 text-muted opacity-60">
              {dictionary.admin.list.next}
            </span>
          )}
        </div>
      </nav>
    </main>
  );
}
