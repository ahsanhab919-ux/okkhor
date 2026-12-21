import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import React from "react";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { AuthCanvas } from "@/src/modules/identity/ui/auth-canvas";
import {
  EmailVerificationPanel,
  type EmailVerificationPanelLabels,
} from "@/src/modules/identity/ui/email-verification-panel";
import { t } from "@/src/modules/experience/i18n";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocale } from "../../../i18n-cookie";

export const metadata: Metadata = {
  title: "Verify Email | Okkhor",
};

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");

  if (!domain) {
    return email;
  }

  return `${local.slice(0, 1)}${"•".repeat(Math.max(local.length - 1, 1))}@${domain}`;
}

/** Resolve the acting member even while the email gate is closed (`2b` §6.5). */
async function resolveVerifyViewer() {
  const accessToken = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return undefined;
  }

  try {
    return await getSessionFromAccessToken(accessToken, { allowUnverified: true });
  } catch {
    return undefined;
  }
}

/**
 * The proof-of-ownership screen (`2b` §6.6): a calm single-column code entry inside the `(okhor)`
 * shell. No session → `/auth`; an already-verified member → straight to their destination.
 */
export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; sent?: string }>;
}) {
  const locale = await getLocale();
  const params = await searchParams;
  const nextPath = resolveSafeNextPath(params.next, "/archive");
  const viewer = await resolveVerifyViewer();

  if (!viewer) {
    redirect(`/auth?${new URLSearchParams({ next: nextPath })}`);
  }

  if (viewer.user.emailVerifiedAt) {
    redirect(nextPath);
  }

  const codeSent = params.sent === "1";
  const verificationLabels: EmailVerificationPanelLabels = {
    fieldCode: t(locale, "identity.verify.fieldCode"),
    submit: t(locale, "identity.verify.submit"),
    submitting: t(locale, "identity.verify.submitting"),
    send: t(locale, "identity.verify.send"),
    resend: t(locale, "identity.verify.resend"),
    resendIn: t(locale, "identity.verify.resendIn"),
    resent: t(locale, "identity.verify.resent"),
    invalid: t(locale, "identity.verify.invalid"),
    requestFailed: t(locale, "identity.verify.requestFailed"),
    signOut: t(locale, "identity.verify.signOut"),
    signOutFailed: t(locale, "account.menu.signOutFailed"),
  };

  return (
    <AuthCanvas>
      <section className="space-y-6">
        <div>
          <h1 className="font-headline font-extrabold text-2xl sm:text-3xl text-on-surface">
            {t(locale, "identity.verify.title")}
          </h1>
          <p className="text-xs text-on-surface-variant mt-1">
            {t(locale, codeSent ? "identity.verify.lead" : "identity.verify.sendLead").replace("{email}", maskEmail(viewer.user.email))}
          </p>
        </div>

        <EmailVerificationPanel
          labels={verificationLabels}
          nextPath={nextPath}
          codeSent={codeSent}
        />
        <Link href={localizePath(locale, "/archive")} className="inline-block text-sm font-semibold text-primary underline">
          {t(locale, "identity.verify.browseArchive")}
        </Link>
      </section>
    </AuthCanvas>
  );
}
