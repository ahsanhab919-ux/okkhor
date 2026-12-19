import type { Metadata } from "next";

import { t } from "@/src/modules/experience/i18n";
import { buildSignedOutLabels } from "@/src/modules/experience/localize";
import { SignedOutScreen } from "@/src/modules/experience/ui/consumer/signed-out-screen";
import { localizePath } from "@/src/modules/platform/domain/locale-path";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { getLocaleFromParams } from "../../../i18n";

import { ConsumerShellServer } from "../../../consumer-shell-server";

const REDIRECT_SECONDS = 10;

// Always render fresh chunk hashes (matches Netflix's `no-cache, no-store` logout farewell) so a
// cached prerender never serves stale 404 JS/CSS after a deploy.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);

  return buildPageMetadata({
    locale,
    path: "/signed-out",
    title: t(locale, "account.signedOut.metaTitle"),
    description: t(locale, "account.signedOut.metaDescription"),
  });
}

/**
 * `/signed-out` — the farewell a member lands on immediately after signing out (`account-menu.tsx`
 * steers here rather than to the landing page). The Netflix-shaped confirmation: acknowledge the
 * sign-out, reassure that a session only has to be closed on a shared device, and offer a sign-in
 * link and a `Go now` shortcut beside a short countdown back to the archive.
 *
 * Static copy only, so the page carries no per-request read and no `revalidate` — the member is
 * already signed out by the time they arrive, and the shell's viewer island resolves them as a guest.
 */
export default async function SignedOutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);

  return (
    <ConsumerShellServer locale={locale}>
      <SignedOutScreen
        labels={buildSignedOutLabels(locale)}
        homeHref={localizePath(locale, "/")}
        // The staff sign-in screen is deliberately outside the localized surface, so it takes no
        // locale prefix (see the lane manifest's non-localized prefixes).
        signInHref="/auth"
        seconds={REDIRECT_SECONDS}
      />
    </ConsumerShellServer>
  );
}
