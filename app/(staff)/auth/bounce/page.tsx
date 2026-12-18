"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";

/**
 * The same-site bounce hop (2d §6.6). A cross-site deep link arrives without the `SameSite=Strict`
 * auth cookies, so the middleware routes it here; this island immediately performs a **same-site**
 * navigation to `next`, which does carry the cookies. If the member is still unauthenticated, the
 * middleware then falls through to the normal `/auth` redirect — and never back to the bounce.
 */
export default function AuthBouncePage() {
  const router = useRouter();

  useEffect(() => {
    const next = new URLSearchParams(window.location.search).get("next");
    router.replace(resolveSafeNextPath(next, "/archive"));
  }, [router]);

  return null;
}
