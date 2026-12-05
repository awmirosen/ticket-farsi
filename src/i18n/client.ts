"use client";

import { useSyncExternalStore } from "react";

import { defaultLocale, isLocale, type Locale } from "./config";

function readLocaleFromDocument(): Locale {
  if (typeof document === "undefined") {
    return defaultLocale;
  }

  const value = document.documentElement.lang;
  return isLocale(value) ? value : defaultLocale;
}

// The locale only changes on a full navigation, so no subscription is needed.
const subscribe = () => () => {};
const getSnapshot = () => readLocaleFromDocument();
const getServerSnapshot = () => defaultLocale;

/**
 * Locale for client-only UI such as route error boundaries, which cannot call
 * the server-only `getLocale()`. The root layout already sets `<html lang>`.
 *
 * Server Components must keep using `getLocale()` instead of this hook.
 */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
