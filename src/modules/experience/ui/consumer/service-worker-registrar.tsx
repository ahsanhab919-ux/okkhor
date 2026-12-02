"use client";

import { useEffect } from "react";

/**
 * Installs the offline app-shell service worker (`ADR-007`, P2). Mounted once from the okhor shell
 * layout; renders nothing. Skipped outside production and where the browser has no `serviceWorker`,
 * so the server render and the test environment are unaffected. Shell caching only — no offline
 * write queue (spec §4.12).
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      return;
    }

    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  return null;
}
