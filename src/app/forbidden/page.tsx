import Link from "next/link";
import { redirect } from "next/navigation";

import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { getViewer } from "@/lib/auth/session";

export default async function ForbiddenPage() {
  const viewer = await getViewer();

  if (!viewer) {
    redirect("/login");
  }

  const locale = await getLocale();
  const dictionary = dictionaries[locale];

  return (
    <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 items-center px-6 py-12">
      <section className="w-full rounded-card border border-border bg-surface p-8 text-center">
        <p className="text-sm font-semibold tracking-wide text-primary">
          {dictionary.forbidden.code}
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">{dictionary.forbidden.title}</h1>
        <p className="mx-auto mt-3 max-w-xl text-muted">{dictionary.forbidden.description}</p>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            {dictionary.forbidden.home}
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center justify-center rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium transition-colors hover:bg-surface-muted"
          >
            {dictionary.forbidden.login}
          </Link>
        </div>
      </section>
    </main>
  );
}
