import type { ReactNode } from "react";

import { ServiceWorkerRegistrar } from "@/src/modules/experience/ui/consumer/service-worker-registrar";

import "./theme.css";

/**
 * Shell layout for the okhor-new design foundation (`ADR-002`).
 *
 * This route group is the only place Tailwind 4 is loaded: `theme.css` imports `tailwindcss`
 * (theme + preflight + utilities), so the reset is scoped to the shell subtree and the 46 legacy
 * routes — which load `app/globals.css` alone — are unaffected.
 *
 * okhor-new ships dark by default (`<html class="dark">`). The app's root `<html>` is shared with
 * the legacy routes, so `.dark` is applied to the shell wrapper here instead; `theme.css` mirrors
 * the dark canvas onto `<html>` via `html:has(.okhor-shell)`.
 */
export default function OkhorLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/* Material Symbols Outlined — the icon font every okhor-new screen relies on. */}
      {/* eslint-disable-next-line @next/next/no-page-custom-font -- next/font has no Material Symbols entry, so the stylesheet is linked directly; that rule only targets a Pages Router _document.js. */}
      <link
        rel="stylesheet"
        precedence="default"
        href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
      />
      <div className="okhor-shell-root min-h-screen font-body antialiased">
        <ServiceWorkerRegistrar />
        {children}
      </div>
    </>
  );
}
