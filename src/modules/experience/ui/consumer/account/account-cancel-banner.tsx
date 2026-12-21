"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { AccountBanner } from "../primitives/account-banner";
import type { AccountCancelBannerLabels } from "./account-labels";

export type AccountCancelBannerProps = {
  /** The locale, so the Membership-tab guard can match the locale-prefixed path. */
  locale: string;
  /** The date access ends, e.g. `"2026-06-02"`. */
  expiresOn: string;
  labels: AccountCancelBannerLabels;
};

/**
 * The hub-wide cancellation notice (Netflix's pink "your membership will end" strip, adapted). The
 * account layout renders it on every `/account/*` page while `MembershipState.cancelAtPeriodEnd` is
 * set, so a member who cancelled is reminded wherever they are. It clears a pending cancellation
 * through the same `DELETE /api/membership/cancel` route the Membership tab uses, then refreshes so
 * the layout re-reads the new state and the banner disappears.
 *
 * It renders nothing on the Membership tab itself: that screen already carries the richer inline
 * control ("Your membership ends on …" + Resume), and two Resume buttons on one page would be a
 * duplicate — not a reinforcement.
 */
export function AccountCancelBanner({
  locale,
  expiresOn,
  labels,
}: AccountCancelBannerProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (pathname === `/${locale}/account/membership`) {
    return null;
  }

  async function resume() {
    setBusy(true);
    setFailed(false);

    try {
      const response = await fetch("/api/membership/cancel", {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(labels.resumeFailed);
      }

      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1188px] px-6 pt-4 lg:px-12">
      <AccountBanner tone={failed ? "error" : "success"}>
        <span className="flex flex-wrap items-center gap-3">
          <span>{failed ? labels.resumeFailed : labels.message.replace("{date}", expiresOn)}</span>
          <button
            type="button"
            onClick={() => void resume()}
            disabled={busy}
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary disabled:opacity-60"
          >
            {labels.resume}
          </button>
        </span>
      </AccountBanner>
    </div>
  );
}
