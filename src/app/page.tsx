import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";

export default async function HomePage() {
  const locale = await getLocale();
  const dictionary = dictionaries[locale];

  return (
    <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-6 py-12 sm:py-16">
      <section className="max-w-3xl">
        <span className="text-sm font-semibold tracking-wide text-primary">
          {dictionary.home.eyebrow}
        </span>

        <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">
          {dictionary.home.title}
        </h1>

        <p className="mt-5 max-w-2xl text-lg text-muted">{dictionary.home.description}</p>
      </section>

      <section className="mt-10 grid gap-4 sm:mt-12 sm:grid-cols-3">
        {dictionary.home.features.map((feature) => (
          <article key={feature.title} className="rounded-card border border-border bg-surface p-5">
            <h2 className="text-base font-semibold">{feature.title}</h2>
            <p className="mt-2 text-sm text-muted">{feature.body}</p>
          </article>
        ))}
      </section>

      <section className="mt-8 rounded-card border border-border bg-surface p-6 sm:flex sm:items-center sm:justify-between sm:gap-6">
        <div>
          <h2 className="text-base font-semibold">{dictionary.home.status.title}</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">{dictionary.home.status.body}</p>
        </div>

        <a
          href="/api/health"
          className="mt-4 inline-flex shrink-0 items-center rounded-full border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-surface-muted sm:mt-0"
        >
          {dictionary.home.health}
        </a>
      </section>

      <p className="mt-6 text-sm text-muted">{dictionary.home.note}</p>
    </main>
  );
}
