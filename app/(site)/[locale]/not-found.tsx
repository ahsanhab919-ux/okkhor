"use client";

import Link from "next/link";

import { useFailureCopy } from "@/src/modules/experience/ui/consumer/failure-copy";

/**
 * The shell not-found boundary (`D7`). It renders inside `app/(site)/[locale]/layout.tsx`, which
 * resolves the locale from the path parameter and provides the already-localized copy through
 * `FailureCopyProvider` (`ADR-002`), so no catalog reaches the client. Resolving the locale from the
 * request cookie here would put `cookies()` on *every* `(site)` route's graph — a segment-level
 * `not-found.tsx` is shared by the whole subtree — which forces the entire public surface to render
 * per request and starves the edge delivery artifacts (`cacheable-public-surface.md` §6, §7).
 * Unmatched top-level paths are handled by `app/global-not-found.tsx` instead.
 */
export default function OkhorNotFound() {
  const copy = useFailureCopy();

  return (
    <div className="dark okhor-shell min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-surface-container border border-outline-variant/25 p-7 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-primary/15 text-primary flex items-center justify-center">
          <span className="material-symbols-outlined text-2xl">search_off</span>
        </div>
        <p className="text-[11px] font-bold uppercase tracking-widest text-outline">
          {copy.notFoundEyebrow}
        </p>
        <h1 className="font-headline text-xl font-extrabold text-on-surface">{copy.notFoundTitle}</h1>
        <p className="text-sm text-on-surface-variant">{copy.notFoundLead}</p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Link
            href="/archive"
            className="px-4 py-2 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold"
          >
            {copy.notFoundWatch}
          </Link>
          <Link
            href="/home"
            className="px-4 py-2 rounded-xl bg-surface-container-high border border-outline-variant/25 text-xs font-bold text-on-surface hover:border-primary"
          >
            {copy.notFoundHome}
          </Link>
        </div>
      </div>
    </div>
  );
}
