import type { Metadata } from "next";
import React from "react";

import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { AuthCanvas } from "@/src/modules/identity/ui/auth-canvas";
import { AdminSigninPanel, type AdminSigninPanelLabels } from "@/src/modules/identity/ui/admin-signin-panel";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../../i18n-cookie";

export const metadata: Metadata = {
  title: "Administrator Sign-In | Okkhor",
};

/**
 * The dedicated administrator sign-in screen (WP-C, C2/C3). Like `/auth/step-up` it resolves no
 * privileged data — the account is bound by the `okkhor_admin_totp` cookie, not the URL — and only
 * reads `next` (where to continue). `/auth/admin` is not in the middleware matcher, so it renders
 * before any session exists. It mirrors the `(okhor)` shell of the member sign-in screen.
 */
export default async function AdminSigninPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const locale = await getLocale();
  const params = await searchParams;

  const labels: AdminSigninPanelLabels = {
    heading: t(locale, "identity.adminAuth.heading"),
    lead: t(locale, "identity.adminAuth.lead"),
    fieldEmail: t(locale, "identity.adminAuth.fieldEmail"),
    fieldPassword: t(locale, "identity.adminAuth.fieldPassword"),
    signIn: t(locale, "identity.adminAuth.signIn"),
    signingIn: t(locale, "identity.adminAuth.signingIn"),
    totpTitle: t(locale, "identity.adminAuth.totpTitle"),
    totpLead: t(locale, "identity.adminAuth.totpLead"),
    fieldCode: t(locale, "identity.adminAuth.fieldCode"),
    verify: t(locale, "identity.adminAuth.verify"),
    verifying: t(locale, "identity.adminAuth.verifying"),
    useRecovery: t(locale, "identity.adminAuth.useRecovery"),
    useAuthenticator: t(locale, "identity.adminAuth.useAuthenticator"),
    recoveryTitle: t(locale, "identity.adminAuth.recoveryTitle"),
    recoveryLead: t(locale, "identity.adminAuth.recoveryLead"),
    recoveryField: t(locale, "identity.adminAuth.recoveryField"),
    redeem: t(locale, "identity.adminAuth.redeem"),
    redeeming: t(locale, "identity.adminAuth.redeeming"),
    enrolTitle: t(locale, "identity.adminAuth.enrolTitle"),
    enrolLead: t(locale, "identity.adminAuth.enrolLead"),
    secretLabel: t(locale, "identity.adminAuth.secretLabel"),
    uriLabel: t(locale, "identity.adminAuth.uriLabel"),
    copy: t(locale, "identity.adminAuth.copy"),
    copied: t(locale, "identity.adminAuth.copied"),
    enrolConfirm: t(locale, "identity.adminAuth.enrolConfirm"),
    enrolling: t(locale, "identity.adminAuth.enrolling"),
    recoveryCodesTitle: t(locale, "identity.adminAuth.recoveryCodesTitle"),
    recoveryCodesLead: t(locale, "identity.adminAuth.recoveryCodesLead"),
    recoveryCodesNote: t(locale, "identity.adminAuth.recoveryCodesNote"),
    continue: t(locale, "identity.adminAuth.continue"),
    notAdmin: t(locale, "identity.adminAuth.notAdmin"),
    backToMember: t(locale, "identity.adminAuth.backToMember"),
    invalid: t(locale, "identity.adminAuth.invalid"),
    requestFailed: t(locale, "identity.adminAuth.requestFailed"),
  };

  return (
    <AuthCanvas locale={locale}>
      <section>
        <AdminSigninPanel labels={labels} nextPath={resolveSafeNextPath(params.next, "/admin-console")} />
      </section>
    </AuthCanvas>
  );
}
