import type { Metadata } from "next";
import React from "react";

import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { AuthCanvas } from "@/src/modules/identity/ui/auth-canvas";
import {
  OwnerSigninPanel,
  type OwnerSigninPanelLabels,
} from "@/src/modules/identity/ui/owner-signin-panel";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../../i18n-cookie";

export const metadata: Metadata = {
  title: "Owner Sign-In | Okkhor",
};

/**
 * The dedicated owner sign-in screen (spec §4.4). Like `/auth/admin` it resolves no privileged data —
 * the account is bound by the `okkhor_owner_totp` cookie, not the URL — and only reads `next`. It is
 * not in the middleware matcher, so it renders before any session exists.
 */
export default async function OwnerSigninPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const locale = await getLocale();
  const params = await searchParams;

  const labels: OwnerSigninPanelLabels = {
    heading: t(locale, "identity.ownerAuth.heading"),
    lead: t(locale, "identity.ownerAuth.lead"),
    fieldEmail: t(locale, "identity.ownerAuth.fieldEmail"),
    fieldPassword: t(locale, "identity.ownerAuth.fieldPassword"),
    signIn: t(locale, "identity.ownerAuth.signIn"),
    signingIn: t(locale, "identity.ownerAuth.signingIn"),
    totpTitle: t(locale, "identity.ownerAuth.totpTitle"),
    totpLead: t(locale, "identity.ownerAuth.totpLead"),
    fieldCode: t(locale, "identity.ownerAuth.fieldCode"),
    verify: t(locale, "identity.ownerAuth.verify"),
    verifying: t(locale, "identity.ownerAuth.verifying"),
    useRecovery: t(locale, "identity.ownerAuth.useRecovery"),
    useAuthenticator: t(locale, "identity.ownerAuth.useAuthenticator"),
    recoveryTitle: t(locale, "identity.ownerAuth.recoveryTitle"),
    recoveryLead: t(locale, "identity.ownerAuth.recoveryLead"),
    recoveryField: t(locale, "identity.ownerAuth.recoveryField"),
    redeem: t(locale, "identity.ownerAuth.redeem"),
    redeeming: t(locale, "identity.ownerAuth.redeeming"),
    enrolTitle: t(locale, "identity.ownerAuth.enrolTitle"),
    enrolLead: t(locale, "identity.ownerAuth.enrolLead"),
    secretLabel: t(locale, "identity.ownerAuth.secretLabel"),
    uriLabel: t(locale, "identity.ownerAuth.uriLabel"),
    copy: t(locale, "identity.ownerAuth.copy"),
    copied: t(locale, "identity.ownerAuth.copied"),
    enrolConfirm: t(locale, "identity.ownerAuth.enrolConfirm"),
    enrolling: t(locale, "identity.ownerAuth.enrolling"),
    recoveryCodesTitle: t(locale, "identity.ownerAuth.recoveryCodesTitle"),
    recoveryCodesLead: t(locale, "identity.ownerAuth.recoveryCodesLead"),
    recoveryCodesNote: t(locale, "identity.ownerAuth.recoveryCodesNote"),
    continue: t(locale, "identity.ownerAuth.continue"),
    backToMember: t(locale, "identity.ownerAuth.backToMember"),
    invalid: t(locale, "identity.ownerAuth.invalid"),
    requestFailed: t(locale, "identity.ownerAuth.requestFailed"),
  };

  return (
    <AuthCanvas locale={locale}>
      <section>
        <OwnerSigninPanel labels={labels} nextPath={resolveSafeNextPath(params.next, "/owner")} />
      </section>
    </AuthCanvas>
  );
}
