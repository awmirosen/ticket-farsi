import Link from "next/link";

import {
  UserIdentityForm,
  UserRoleForm,
  UserStatusForm,
} from "@/components/admin/user-management-forms";
import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { requirePermissionForPage } from "@/lib/auth/guard";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getUserDetail } from "@/lib/services/user-management";

type AdminUserPageProps = {
  params: Promise<{ id: string }>;
};

export default async function AdminUserPage({ params }: AdminUserPageProps) {
  const viewer = await requirePermissionForPage(PERMISSIONS.USERS_READ);
  const locale = await getLocale();
  const dictionary = dictionaries[locale];
  const { id } = await params;

  const detail = await getUserDetail(viewer, id);

  if (!detail) {
    return (
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
        <div className="rounded-card border border-border bg-surface p-6">
          <p className="text-muted">{dictionary.admin.detail.notFound}</p>
          <Link
            href="/admin/users"
            className="mt-4 inline-flex rounded-md text-primary hover:underline"
          >
            {dictionary.admin.detail.back}
          </Link>
        </div>
      </main>
    );
  }

  const { user, activeAdminCount } = detail;
  const isSelf = viewer.id === user.id;
  const isLastActiveAdmin = user.role === "ADMIN" && user.isActive && activeAdminCount <= 1;
  const dateFormatter = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <Link href="/admin/users" className="text-sm text-primary hover:underline">
        {dictionary.admin.detail.back}
      </Link>

      <header className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{user.name}</h1>
          <p className="mt-1 text-muted" dir="ltr">
            {user.email}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isSelf ? (
            <span className="rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted">
              {dictionary.admin.detail.selfBadge}
            </span>
          ) : null}
          {isLastActiveAdmin ? (
            <span className="rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted">
              {dictionary.admin.detail.lastAdminBadge}
            </span>
          ) : null}
        </div>
      </header>

      <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
        <div className="rounded-card border border-border bg-surface p-4">
          <dt className="text-muted">{dictionary.admin.detail.createdAt}</dt>
          <dd className="mt-1">{dateFormatter.format(user.createdAt)}</dd>
        </div>
        <div className="rounded-card border border-border bg-surface p-4">
          <dt className="text-muted">{dictionary.admin.detail.updatedAt}</dt>
          <dd className="mt-1">{dateFormatter.format(user.updatedAt)}</dd>
        </div>
      </dl>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <section className="rounded-card border border-border bg-surface p-6 lg:col-span-2">
          <h2 className="text-lg font-semibold">{dictionary.admin.detail.identityTitle}</h2>
          <p className="mt-1 text-sm text-muted">{dictionary.admin.detail.identityDescription}</p>

          <div className="mt-5 max-w-xl">
            <UserIdentityForm
              userId={user.id}
              name={user.name}
              email={user.email}
              phone={user.phone}
              dictionary={dictionary.admin}
            />
          </div>
        </section>

        <section className="rounded-card border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold">{dictionary.admin.detail.roleTitle}</h2>
          <p className="mt-1 text-sm text-muted">{dictionary.admin.detail.roleDescription}</p>

          <div className="mt-5">
            <UserRoleForm
              userId={user.id}
              currentRole={user.role}
              disabled={isSelf || isLastActiveAdmin}
              disabledNote={
                isSelf
                  ? dictionary.admin.detail.selfRoleNote
                  : isLastActiveAdmin
                    ? dictionary.admin.detail.lastAdminRoleNote
                    : undefined
              }
              dictionary={dictionary.admin}
            />
          </div>
        </section>

        <section className="rounded-card border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold">{dictionary.admin.detail.statusTitle}</h2>
          <p className="mt-1 text-sm text-muted">{dictionary.admin.detail.statusDescription}</p>

          <div className="mt-5">
            <UserStatusForm
              userId={user.id}
              isActive={user.isActive}
              disabled={isSelf || isLastActiveAdmin}
              disabledNote={
                isSelf
                  ? dictionary.admin.detail.selfDeactivationNote
                  : isLastActiveAdmin
                    ? dictionary.admin.detail.lastAdminNote
                    : undefined
              }
              dictionary={dictionary.admin}
            />
          </div>
        </section>
      </div>
    </main>
  );
}
