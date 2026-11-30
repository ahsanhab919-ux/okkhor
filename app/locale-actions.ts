"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { LOCALE_COOKIE, isLocale, type Locale } from "@/src/modules/experience/i18n";

/**
 * Persists the member's locale choice as a request-scoped cookie and re-renders the tree in the new
 * locale (`bangla-localization-slice.md` §13.4 O1 — the cookie form needs no migration). It is a
 * dependency-free server action so the client switch can call it directly; only the `Locale` type
 * and this action cross the client boundary, keeping the catalog server-side (`ADR-002`, §8).
 */
export async function setLocaleAction(locale: Locale): Promise<void> {
  // The action is reachable from a client island, so re-validate at the boundary rather than trust
  // the (compile-time) `Locale` annotation.
  if (!isLocale(locale)) {
    return;
  }

  const store = await cookies();

  store.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });

  // Re-render the whole tree so the new locale's chrome and page copy resolve server-side.
  revalidatePath("/", "layout");
}
