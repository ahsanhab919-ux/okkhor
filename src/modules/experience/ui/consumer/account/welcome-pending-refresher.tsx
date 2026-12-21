"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const POLL_INTERVAL_MS = 2500;
const MAX_POLLS = 12;

/**
 * Polls `router.refresh()` while `/account/welcome` is in the `pending` state so a slow bKash or
 * Stripe webhook settles into the confirmed receipt automatically without a manual reload.
 */
export function WelcomePendingRefresher() {
  const router = useRouter();

  useEffect(() => {
    let polls = 0;
    const timer = window.setInterval(() => {
      polls += 1;
      router.refresh();
      if (polls >= MAX_POLLS) {
        window.clearInterval(timer);
      }
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [router]);

  return null;
}
