import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/auth/login-form";
import { authOptions } from "@/lib/auth/options";
import { dictionaries } from "@/i18n/config";
import { getLocale } from "@/i18n/server";

export default async function LoginPage() {
  const session = await getServerSession(authOptions);
  if (session) {
    redirect("/");
  }

  const locale = await getLocale();
  const dictionary = dictionaries[locale];

  return (
    <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 items-center px-6 py-12">
      <LoginForm dictionary={dictionary.auth} />
    </main>
  );
}
