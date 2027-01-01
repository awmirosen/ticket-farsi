import Link from "next/link";

import { AuthMenu } from "@/components/auth/auth-menu";
import { LocaleSwitcher } from "@/components/layout/locale-switcher";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import type { Dictionary, Locale } from "@/i18n/config";
import { PERMISSIONS, can } from "@/lib/auth/permissions";
import { getViewer } from "@/lib/auth/session";
import { getUnreadNotificationCount } from "@/lib/services/notifications";

type SiteHeaderProps = {
  locale: Locale;
  dictionary: Dictionary;
};

export async function SiteHeader({ locale, dictionary }: SiteHeaderProps) {
  const viewer = await getViewer();
  const unreadNotifications = viewer ? await getUnreadNotificationCount(viewer) : 0;
  const formatCount = (value: number) =>
    new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US").format(value);

  return (
    <header className="border-b border-border bg-surface/80 backdrop-blur">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-4">
        <Link href="/" className="flex items-center gap-3 rounded-md">
          <span
            aria-hidden="true"
            className="grid size-9 place-items-center rounded-card bg-primary text-sm font-bold text-primary-foreground"
          >
            TF
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-bold tracking-wide">{dictionary.common.brand}</span>
            <span className="text-xs text-muted">{dictionary.common.tagline}</span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          {viewer ? (
            <Link
              href="/dashboard"
              className="rounded-full px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-foreground"
            >
              {dictionary.dashboard.nav.dashboard}
            </Link>
          ) : null}
          {viewer &&
          (can(viewer.role, PERMISSIONS.TICKETS_READ_OWN) ||
            can(viewer.role, PERMISSIONS.TICKETS_READ_ALL)) ? (
            <Link
              href="/tickets"
              className="rounded-full px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-foreground"
            >
              {dictionary.tickets.nav.tickets}
            </Link>
          ) : null}
          {viewer ? (
            <Link
              href="/notifications"
              title={
                unreadNotifications > 0
                  ? dictionary.notifications.unreadCount.replace(
                      "{count}",
                      formatCount(unreadNotifications),
                    )
                  : undefined
              }
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-foreground"
            >
              {dictionary.notifications.nav.notifications}
              {unreadNotifications > 0 ? (
                <span className="rounded-full bg-primary px-1.5 py-0.5 text-xs font-semibold text-primary-foreground tabular-nums">
                  {formatCount(unreadNotifications)}
                </span>
              ) : null}
            </Link>
          ) : null}
          {viewer && can(viewer.role, PERMISSIONS.USERS_READ) ? (
            <Link
              href="/admin/users"
              className="rounded-full px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-foreground"
            >
              {dictionary.admin.nav.users}
            </Link>
          ) : null}
          {viewer && can(viewer.role, PERMISSIONS.SETTINGS_READ) ? (
            <Link
              href="/admin/settings"
              className="rounded-full px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-foreground"
            >
              {dictionary.admin.nav.settings}
            </Link>
          ) : null}
          {viewer && can(viewer.role, PERMISSIONS.AUDIT_READ) ? (
            <Link
              href="/admin/audit"
              className="rounded-full px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-foreground"
            >
              {dictionary.admin.nav.audit}
            </Link>
          ) : null}
          <LocaleSwitcher locale={locale} label={dictionary.common.selectLanguage} />
          <ThemeToggle label={dictionary.common.toggleTheme} />
          <AuthMenu
            user={viewer ? { name: viewer.name, email: viewer.email } : null}
            dictionary={dictionary.auth}
          />
        </div>
      </div>
    </header>
  );
}
