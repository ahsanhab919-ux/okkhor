import Link from "next/link";

import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../i18n-cookie";

/**
 * The shell not-found boundary (`D7`). It renders inside `app/(site)/[locale]/layout.tsx`, so it
 * resolves the failure copy server-side via `t(locale, …)` (`ADR-002`) — the i18n catalog never
 * reaches the client. A route-segment `not-found.tsx` receives no `params`, so the cookie locale is
 * the fallback here; unmatched top-level paths are handled by `app/global-not-found.tsx` instead.
 */
export default async function OkhorNotFound() {
  const locale = await getLocale();

  return (
    <div className="dark okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-surface-container border border-outline-variant/25 p-7 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
          <span className="material-symbols-outlined text-2xl">search_off</span>
        </div>
        <p className="text-[11px] font-bold uppercase tracking-widest text-outline">
          {t(locale, "failure.notFound.eyebrow")}
        </p>
        <h1 className="font-headline text-xl font-extrabold text-on-surface">
          {t(locale, "failure.notFound.title")}
        </h1>
        <p className="text-sm text-on-surface-variant">{t(locale, "failure.notFound.lead")}</p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Link
            href="/archive"
            className="px-4 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold"
          >
            {t(locale, "failure.notFound.watch")}
          </Link>
          <Link
            href="/home"
            className="px-4 py-2 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary"
          >
            {t(locale, "failure.notFound.home")}
          </Link>
        </div>
      </div>
    </div>
  );
}
