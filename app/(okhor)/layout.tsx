import type { ReactNode } from "react";

import { BrandSignInSting } from "@/src/modules/experience/ui/consumer/brand-sign-in-sting";
import { FailureCopyProvider } from "@/src/modules/experience/ui/consumer/failure-copy";
import { ServiceWorkerRegistrar } from "@/src/modules/experience/ui/consumer/service-worker-registrar";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../i18n";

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
export default async function OkhorLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();

  const failureCopy = {
    notFoundEyebrow: t(locale, "failure.notFound.eyebrow"),
    notFoundTitle: t(locale, "failure.notFound.title"),
    notFoundLead: t(locale, "failure.notFound.lead"),
    notFoundWatch: t(locale, "failure.notFound.watch"),
    notFoundHome: t(locale, "failure.notFound.home"),
    errorEyebrow: t(locale, "failure.error.eyebrow"),
    errorTitle: t(locale, "failure.error.title"),
    errorLead: t(locale, "failure.error.lead"),
    errorRetry: t(locale, "failure.error.retry"),
    errorWatch: t(locale, "failure.error.watch"),
  };

  return (
    <>
      {/* Material Symbols Outlined — the icon font every okhor-new screen relies on. */}
      {/* eslint-disable-next-line @next/next/no-page-custom-font -- next/font has no Material Symbols entry, so the stylesheet is linked directly; that rule only targets a Pages Router _document.js. */}
      <link
        rel="stylesheet"
        precedence="default"
        href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap"
      />
      <FailureCopyProvider copy={failureCopy}>
        <div className="okhor-shell-root min-h-screen font-body antialiased">
          <ServiceWorkerRegistrar />
          {children}
          <BrandSignInSting
            skipLabel={t(locale, "brand.stingSkip")}
            tagline={t(locale, "brand.tagline")}
          />
        </div>
      </FailureCopyProvider>
    </>
  );
}
