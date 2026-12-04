"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";

import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/i18n/config";

type AuthMenuProps = {
  user: { name?: string | null; email?: string | null } | null;
  dictionary: Dictionary["auth"];
};

export function AuthMenu({ user, dictionary }: AuthMenuProps) {
  if (!user) {
    return (
      <Link
        href="/login"
        className="inline-flex items-center justify-center rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
      >
        {dictionary.login}
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <span
        className="hidden max-w-40 truncate text-sm text-muted sm:inline"
        title={user.email ?? ""}
      >
        {user.name || user.email || dictionary.account}
      </span>
      <Button variant="ghost" onClick={() => void signOut({ callbackUrl: "/login" })}>
        {dictionary.logout}
      </Button>
    </div>
  );
}
