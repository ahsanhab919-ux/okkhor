"use client";

import {
  CredentialAuthPanel,
  type CredentialAuthPanelLabels,
  type SignupPlanOption,
} from "./credential-auth-panel";
import type { Locale } from "@/src/modules/platform/domain/locale";

/**
 * The sign-in card. The former phone-OTP demo island was removed (audit M4, spec §6.8); the
 * credential island is the sign-in surface until the server-backed step-up flow lands in sub-phase 2d.
 *
 * Framing follows Netflix's auth screen: a bare content column straight on the page canvas — no
 * card, border, or shadow — so the form reads as the page itself rather than a panel inside it. The
 * column itself is supplied by `AuthCanvas`, which every step of the funnel renders inside.
 */
export function AuthPageShell({
  credentialLabels,
  plans,
  locale,
}: {
  credentialLabels: CredentialAuthPanelLabels;
  plans: SignupPlanOption[];
  locale: Locale;
}) {
  return (
    <CredentialAuthPanel
      labels={credentialLabels}
      locale={locale}
      panelId="credential-auth-panel"
      plans={plans}
    />
  );
}
