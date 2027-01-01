"use client";

import Link from "next/link";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { dictionaries } from "@/i18n/config";
import { useLocale } from "@/i18n/client";

type AdminRouteErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
  backHref?: string;
  backLabel?: string;
};

/**
 * Shared fallback for the admin route error boundaries.
 *
 * It deliberately shows a generic message; internal error details never reach
 * the browser UI.
 */
export function AdminRouteError({
  error,
  reset,
  backHref = "/admin/users",
  backLabel,
}: AdminRouteErrorProps) {
  const locale = useLocale();
  const dictionary = dictionaries[locale];

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 items-center px-6 py-12">
      <section
        role="alert"
        className="w-full rounded-card border border-border bg-surface p-8 text-center"
      >
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {dictionary.admin.error.title}
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-muted">{dictionary.admin.error.description}</p>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button type="button" size="md" onClick={reset}>
            {dictionary.admin.error.retry}
          </Button>
          <Link
            href={backHref}
            className="inline-flex items-center justify-center rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium transition-colors hover:bg-surface-muted"
          >
            {backLabel ?? dictionary.admin.error.back}
          </Link>
        </div>
      </section>
    </main>
  );
}
