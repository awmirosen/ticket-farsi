"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/i18n/config";

const inputClass =
  "mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted";

type PendingAction = "password" | "otp" | "request" | null;

export function LoginForm({ dictionary }: { dictionary: Dictionary["auth"] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<PendingAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function finish() {
    router.replace("/dashboard");
    router.refresh();
  }

  async function onPasswordSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setPending("password");

    try {
      const result = await signIn("password", { email, password, redirect: false });
      if (!result || result.error) {
        setError(dictionary.invalidCredentials);
        return;
      }
      finish();
    } catch {
      setError(dictionary.invalidCredentials);
    } finally {
      setPending(null);
    }
  }

  async function onOtpSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setPending("otp");

    try {
      const result = await signIn("otp", { identifier, code, redirect: false });
      if (!result || result.error) {
        setError(dictionary.invalidOtp);
        return;
      }
      finish();
    } catch {
      setError(dictionary.invalidOtp);
    } finally {
      setPending(null);
    }
  }

  async function onRequestCode() {
    setError(null);
    setNotice(null);

    if (!identifier.trim()) {
      setError(dictionary.invalidIdentifier);
      return;
    }

    setPending("request");

    try {
      const response = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier }),
      });

      if (response.ok) {
        setNotice(dictionary.otpSent);
      } else if (response.status === 503) {
        setError(dictionary.otpUnavailable);
      } else if (response.status === 429) {
        setError(dictionary.rateLimited);
      } else {
        setError(dictionary.invalidIdentifier);
      }
    } catch {
      setError(dictionary.otpUnavailable);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="w-full max-w-4xl">
      <div className="text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{dictionary.title}</h1>
        <p className="mt-2 text-muted">{dictionary.description}</p>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <section className="rounded-card border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold">{dictionary.passwordTitle}</h2>

          <form className="mt-4 space-y-4" onSubmit={onPasswordSubmit}>
            <div>
              <label htmlFor="email" className="text-sm font-medium">
                {dictionary.email}
              </label>
              <input
                id="email"
                name="email"
                type="email"
                dir="ltr"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="password" className="text-sm font-medium">
                {dictionary.password}
              </label>
              <input
                id="password"
                name="password"
                type="password"
                dir="ltr"
                autoComplete="current-password"
                required
                maxLength={128}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={inputClass}
              />
            </div>

            <Button type="submit" size="md" className="w-full" disabled={pending !== null}>
              {dictionary.signIn}
            </Button>
          </form>
        </section>

        <section className="rounded-card border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold">{dictionary.otpTitle}</h2>

          <form className="mt-4 space-y-4" onSubmit={onOtpSubmit}>
            <div>
              <label htmlFor="identifier" className="text-sm font-medium">
                {dictionary.identifier}
              </label>
              <input
                id="identifier"
                name="identifier"
                type="text"
                dir="ltr"
                autoComplete="username"
                required
                maxLength={254}
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="code" className="text-sm font-medium">
                {dictionary.code}
              </label>
              <input
                id="code"
                name="code"
                type="text"
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                pattern="[0-9]{6}"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className={inputClass}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="md"
                variant="ghost"
                onClick={onRequestCode}
                disabled={pending !== null}
              >
                {dictionary.requestCode}
              </Button>
              <Button type="submit" size="md" disabled={pending !== null}>
                {dictionary.signIn}
              </Button>
            </div>
          </form>
        </section>
      </div>

      <div aria-live="polite" className="mt-4 space-y-2 text-center text-sm">
        {error ? (
          <p role="alert" className="text-danger">
            {error}
          </p>
        ) : null}
        {notice ? <p className="text-success">{notice}</p> : null}
      </div>
    </div>
  );
}
