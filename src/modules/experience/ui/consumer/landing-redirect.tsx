"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * `/`'s signed-in landing redirect, isolated as a hole (`cacheable-public-surface.md` §7.3, ADR-012
 * 2c). The landing page is a static artifact; this island asks `/api/viewer` whether the visitor is a
 * member and, if so, replaces the URL with their reading desk (`/home`). In Phase 4 the edge Worker
 * makes the same decision before the cache (§7.2), and this island is deleted.
 */
export function LandingRedirect({ homeHref }: { homeHref: string }) {
  const router = useRouter();

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const response = await fetch("/api/viewer", { credentials: "include", signal: controller.signal });
        if (!response.ok) return;
        const body = (await response.json()) as { viewer: unknown };
        if (body.viewer) router.replace(homeHref);
      } catch {
        // An abort on unmount is expected; any other failure leaves the anonymous artifact in place.
      }
    })();

    return () => controller.abort();
  }, [router, homeHref]);

  return null;
}
