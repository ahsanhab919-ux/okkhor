import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import React from "react";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import {
  EmailVerificationPanel,
  type EmailVerificationPanelLabels,
} from "@/src/modules/identity/ui/email-verification-panel";
import { t } from "@/src/modules/experience/i18n";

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
  searchParams: Promise<{ next?: string }>;
}) {
  const locale = await getLocale();
  const viewer = await resolveVerifyViewer();

  if (!viewer) {
    redirect("/auth?next=/auth/verify");
  }

  const params = await searchParams;

  if (viewer.user.emailVerifiedAt) {
    redirect(resolveSafeNextPath(params.next));
  }

  const verificationLabels: EmailVerificationPanelLabels = {
    fieldCode: t(locale, "identity.verify.fieldCode"),
    submit: t(locale, "identity.verify.submit"),
    submitting: t(locale, "identity.verify.submitting"),
    resend: t(locale, "identity.verify.resend"),
    resendIn: t(locale, "identity.verify.resendIn"),
    resent: t(locale, "identity.verify.resent"),
    invalid: t(locale, "identity.verify.invalid"),
    requestFailed: t(locale, "identity.verify.requestFailed"),
    signOut: t(locale, "identity.verify.signOut"),
  };

  return (
    <div className="okhor-shell min-h-screen bg-surface text-on-surface flex flex-col justify-between editorial-grid">
      <header className="h-16 px-6 lg:px-12 flex items-center justify-between border-b border-outline-variant/20 bg-surface/80 backdrop-blur-md">
        <Link
          href="/"
          className="text-2xl font-extrabold font-headline tracking-tight text-on-surface"
        >
          Okkhor
        </Link>
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="text-xs font-semibold text-on-surface-variant hover:text-on-surface transition-colors"
          >
            {t(locale, "identity.auth.landingLink")}
          </Link>
          <span className="px-3 py-1.5 rounded-lg bg-surface-container-high border border-outline-variant/30 text-xs font-bold flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-primary">language</span>
            {t(locale, "identity.auth.language")}
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <section className="w-full max-w-md p-8 sm:p-10 space-y-6">
          <div>
            <h1 className="font-headline font-extrabold text-2xl sm:text-3xl text-on-surface">
              {t(locale, "identity.verify.title")}
            </h1>
            <p className="text-xs text-on-surface-variant mt-1">
              {t(locale, "identity.verify.lead").replace("{email}", maskEmail(viewer.user.email))}
            </p>
          </div>

          <EmailVerificationPanel
            labels={verificationLabels}
            nextPath={resolveSafeNextPath(params.next)}
          />
        </section>
      </main>

      <footer className="py-5 px-6 text-center text-[11px] text-outline">
        {t(locale, "identity.auth.federatedNote")}
      </footer>
    </div>
  );
}
