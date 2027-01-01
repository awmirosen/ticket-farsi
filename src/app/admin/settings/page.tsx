import { SettingsForm } from "@/components/admin/settings-form";
import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { requirePermissionForPage } from "@/lib/auth/guard";
import { PERMISSIONS, can } from "@/lib/auth/permissions";
import { getSettings } from "@/lib/services/settings";

export default async function AdminSettingsPage() {
  const viewer = await requirePermissionForPage(PERMISSIONS.SETTINGS_READ);
  const locale = await getLocale();
  const dictionary = dictionaries[locale];
  const settingsDictionary = dictionary.admin.settings;
  const view = await getSettings(viewer);
  const canUpdate = can(viewer.role, PERMISSIONS.SETTINGS_UPDATE);
  const dateFormatter = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <header className="max-w-3xl">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          {settingsDictionary.title}
        </h1>
        <p className="mt-2 text-muted">{settingsDictionary.description}</p>
      </header>

      <div className="mt-6 rounded-card border border-border bg-surface p-4 text-sm">
        {view.updatedAt ? (
          <p>
            <span className="text-muted">{settingsDictionary.lastUpdated}: </span>
            <time dateTime={view.updatedAt.toISOString()}>
              {dateFormatter.format(view.updatedAt)}
            </time>
          </p>
        ) : (
          <p className="text-muted">{settingsDictionary.usingDefaults}</p>
        )}
      </div>

      <div className="mt-8">
        <SettingsForm
          initialSettings={view.settings}
          version={view.version}
          canUpdate={canUpdate}
          dictionary={dictionary}
        />
      </div>
    </main>
  );
}
