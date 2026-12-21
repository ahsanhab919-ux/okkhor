"use client";

import Link from "next/link";
import React, { type ReactNode } from "react";

import { setLocaleAction } from "@/app/locale-actions";
import { LOCALE_COOKIE, type Locale } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { AuthBackdrop } from "./auth-backdrop";

export type AuthFooterLabels = {
  help: string;
  privacy: string;
  terms: string;
  languageLabel: string;
  copyright: string;
};

const DEFAULT_FOOTER_LABELS: AuthFooterLabels = {
  help: "Help Center",
  privacy: "Privacy Policy",
  terms: "Terms of Service",
  languageLabel: "Language",
  copyright: "© 2026 Okkhor",
};

/**
 * The shared canvas for the whole sign-in funnel (`/auth`, `/auth/step-up`, `/auth/verify`,
 * `/auth/admin`, `/auth/owner`).
 *
 * Netflix keeps every step of its sign-in flow — credentials, one-time code, verification — on one
 * continuous canvas, so nothing reads as leaving the flow and re-entering the product. This is that
 * frame: the dimmed cover wall from `AuthBackdrop` under the brand alone, with a single centered
 * column for whichever panel the step renders, and a compact utility footer with language toggle
 * and legal/help links.
 */
export function AuthCanvas({
  children,
  locale = "en",
  footerLabels = DEFAULT_FOOTER_LABELS,
}: {
  children: ReactNode;
  locale?: Locale;
  footerLabels?: AuthFooterLabels;
}) {
  async function handleLocaleChange(nextLocale: Locale) {
    if (nextLocale === locale) {
      return;
    }

    document.cookie = `${LOCALE_COOKIE}=${nextLocale}; path=/; max-age=31536000; samesite=lax`;
    await setLocaleAction(nextLocale).catch(() => undefined);
    window.location.reload();
  }

  return (
    <div className="okhor-shell dark relative flex min-h-screen flex-col overflow-hidden bg-surface text-on-surface">
      <AuthBackdrop />

      <header className="relative z-10 py-6">
        <div className="mx-auto w-full max-w-[1188px] px-6 lg:px-12">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-2xl font-extrabold font-headline tracking-tight text-on-surface"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- decorative brand mark */}
            <img
              alt=""
              aria-hidden="true"
              className="h-7 w-7 shrink-0"
              height={28}
              src="/brand/okkhor-mark.svg"
              width={28}
            />
            <span>Okkhor</span>
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-start justify-center px-4 pt-8 pb-16">
        <div className="w-full max-w-md">{children}</div>
      </main>

      <footer className="relative z-10 border-t border-outline-variant/20 bg-surface/65 backdrop-blur-sm py-6">
        <div className="mx-auto flex w-full max-w-[1188px] flex-col gap-4 px-6 text-xs text-on-surface-variant sm:flex-row sm:items-center sm:justify-between lg:px-12">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link
              className="hover:text-on-surface hover:underline"
              href={localizePath(locale, "/#faq")}
            >
              {footerLabels.help}
            </Link>
            <Link
              className="hover:text-on-surface hover:underline"
              href={localizePath(locale, "/#privacy")}
            >
              {footerLabels.privacy}
            </Link>
            <Link
              className="hover:text-on-surface hover:underline"
              href={localizePath(locale, "/#terms")}
            >
              {footerLabels.terms}
            </Link>
            <span className="text-on-surface-variant/75">{footerLabels.copyright}</span>
          </div>

          <div
            aria-label={footerLabels.languageLabel}
            className="inline-flex w-fit self-start sm:self-auto items-center gap-1 rounded-lg border border-outline-variant/35 bg-surface-container-low p-0.5"
            role="radiogroup"
          >
            <button
              aria-checked={locale === "en"}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                locale === "en"
                  ? "bg-surface-container-highest text-on-surface"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
              onClick={() => void handleLocaleChange("en")}
              role="radio"
              type="button"
            >
              EN
            </button>
            <button
              aria-checked={locale === "bn"}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                locale === "bn"
                  ? "bg-surface-container-highest text-on-surface"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
              onClick={() => void handleLocaleChange("bn")}
              role="radio"
              type="button"
            >
              বাংলা
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
