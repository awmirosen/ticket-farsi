export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <span className="text-sm font-semibold tracking-wide text-primary uppercase">
        Phase 1 foundation
      </span>

      <h1 className="text-4xl font-bold tracking-tight">TICKETFARSI</h1>

      <p className="max-w-prose text-muted">
        Bilingual helpdesk and ticket management system. Project foundation is in place: Next.js App
        Router, TypeScript strict mode, Tailwind CSS v4 and the semantic design tokens.
      </p>

      <div className="rounded-card border border-border bg-surface p-5">
        <h2 className="text-base font-semibold">Next phases</h2>
        <p className="mt-1 text-sm text-muted">
          Database, localization, authentication, ticketing and dashboards are implemented in later
          phases. This page is a temporary placeholder until internationalization lands.
        </p>
        <a
          className="mt-3 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
          href="/api/health"
        >
          Health check
        </a>
      </div>
    </main>
  );
}
