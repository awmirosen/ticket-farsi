import { redirect } from "next/navigation";

import { LoginForm } from "@/components/auth/login-form";
import { getViewer } from "@/lib/auth/session";
import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";

export default async function LoginPage() {
  const viewer = await getViewer();
  if (viewer) {
    redirect("/dashboard");
  }

  const locale = await getLocale();
  const dictionary = dictionaries[locale];

  return (
    <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 items-center px-6 py-12">
      <LoginForm dictionary={dictionary.auth} />
    </main>
  );
}
