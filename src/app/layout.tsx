import type { Metadata } from "next";
import { Vazirmatn } from "next/font/google";

import { AppThemeProvider } from "@/components/layout/theme-provider";
import { SiteHeader } from "@/components/layout/site-header";
import { dictionaries, getDirection } from "@/i18n/config";
import { getLocale } from "@/i18n/server";
import { env } from "@/lib/env";

import "./globals.css";

const vazirmatn = Vazirmatn({
  subsets: ["arabic", "latin"],
  variable: "--font-vazirmatn",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const dictionary = dictionaries[locale];

  return {
    metadataBase: new URL(env.NEXT_PUBLIC_APP_URL),
    title: {
      default: dictionary.meta.title,
      template: `%s | ${dictionary.common.brand}`,
    },
    description: dictionary.meta.description,
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  const dictionary = dictionaries[locale];

  return (
    <html
      lang={locale}
      dir={getDirection(locale)}
      className={vazirmatn.variable}
      suppressHydrationWarning
    >
      <body className="flex min-h-dvh flex-col">
        <AppThemeProvider>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
          >
            {dictionary.common.skipToContent}
          </a>

          <SiteHeader locale={locale} dictionary={dictionary} />

          {children}

          <footer className="border-t border-border">
            <div className="mx-auto w-full max-w-5xl px-6 py-5 text-sm text-muted">
              {dictionary.footer.note}
            </div>
          </footer>
        </AppThemeProvider>
      </body>
    </html>
  );
}
