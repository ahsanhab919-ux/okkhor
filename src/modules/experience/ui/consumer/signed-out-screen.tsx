"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** The pre-resolved copy for the `/signed-out` farewell island. */
export type SignedOutLabels = {
  title: string;
  lead: string;
  reassure: string;
  /** Carries `{seconds}` — the live countdown before the automatic return. */
  redirect: string;
  goNow: string;
  signIn: string;
};

/**
 * The farewell surface a member lands on straight after signing out — Okkhor's answer to Netflix's
 * "Leaving So Soon?" page (`account-menu.tsx` now steers here instead of dropping silently to the
 * landing page). It confirms the sign-out, carries the reassurance that a session only has to be
 * closed on a shared or public device, and offers the two ways on: sign back in, or head to the
 * archive now rather than waiting out the countdown.
 */
export function SignedOutScreen({
  labels,
  homeHref,
  signInHref,
  seconds = 10,
}: {
  labels: SignedOutLabels;
  /** The archive home for the active locale (e.g. `/bn`). */
  homeHref: string;
  /** The member sign-in screen. */
  signInHref: string;
  /** The pause before the automatic return; `Go now` skips it. */
  seconds?: number;
}) {
  const router = useRouter();
  const [remaining, setRemaining] = useState(seconds);

  // One tick per second. The timeout is cleared whenever `remaining` changes, so the chain stops the
  // instant it reaches zero and the return below runs exactly once.
  useEffect(() => {
    if (remaining <= 0) return;

    const timer = setTimeout(() => setRemaining((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);

  // The auto-return. The pause keeps the confirmation legible; `Go now` bypasses it entirely.
  useEffect(() => {
    if (remaining <= 0) {
      router.replace(homeHref);
    }
  }, [remaining, router, homeHref]);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col items-center px-4 py-16 text-center sm:py-24">
      <div className="w-full rounded-3xl border border-outline-variant/25 bg-surface-container-lowest p-8 sm:p-10">
        <span aria-hidden className="material-symbols-outlined text-5xl text-primary">
          logout
        </span>
        <h1 className="mt-4 font-headline text-2xl font-bold text-on-surface sm:text-3xl">
          {labels.title}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-on-surface-variant">{labels.lead}</p>
        <p className="mt-4 rounded-xl bg-surface-container-low px-4 py-3 text-xs leading-relaxed text-on-surface-variant">
          {labels.reassure}
        </p>

        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Link
            href={homeHref}
            className="inline-flex items-center justify-center rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-colors hover:bg-primary-container"
          >
            {labels.goNow}
          </Link>
          <Link
            href={signInHref}
            className="inline-flex items-center justify-center rounded-xl border border-outline-variant/35 px-5 py-2.5 text-sm font-bold text-on-surface transition-colors hover:bg-surface-container-high"
          >
            {labels.signIn}
          </Link>
        </div>

        <p aria-live="polite" role="status" className="mt-6 text-xs text-on-surface-variant">
          {labels.redirect.replace("{seconds}", String(Math.max(remaining, 0)))}
        </p>
      </div>
    </div>
  );
}
