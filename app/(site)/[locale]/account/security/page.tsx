import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives";
import { listActiveSessions } from "@/src/modules/identity/application/auth-service";
import { EmailSettingsForm } from "@/src/modules/identity/ui/email-settings-form";
import { PhoneEnrollmentForm } from "@/src/modules/identity/ui/phone-enrollment-form";
import { SecurityWorkbench } from "@/src/modules/identity/ui/security-workbench";

import { getLocaleFromParams } from "../../../../i18n";
import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Security · Okkhor" };

/**
 * The Hub Security tab: password change, the signed-in session list, and the "Sign-in & contact"
 * section that hosts the account-email and phone-enrollment forms (moved off the profile page in
 * `WP4 §6`, because the email is the account identifier and recovery channel).
 */
export default async function AccountSecurityPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fsecurity");
  }

  const locale = await getLocaleFromParams(params);
  const sessions = await listActiveSessions({ id: viewer.user.id }, viewer.sessionId);

  return (
    <div className="max-w-3xl space-y-6">
      <HeroFrame
        eyebrow={t(locale, "layout.settings.eyebrow")}
        lead={t(locale, "account.page.security.lead")}
        title={t(locale, "account.page.security.title")}
      />

      <SecurityWorkbench sessions={sessions} />

      <div className="mt-8 flex flex-wrap items-end justify-between gap-2 pt-2">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
            {t(locale, "account.security.contactEyebrow")}
          </p>
          <h2 className="font-headline text-xl font-extrabold text-on-surface">
            {t(locale, "account.security.contactTitle")}
          </h2>
        </div>
        <p className="text-xs text-on-surface-variant">{t(locale, "account.security.contactLead")}</p>
      </div>

      <EmailSettingsForm
        initialEmail={viewer.user.email}
        labels={{
          statusSet: t(locale, "identity.emailForm.statusSet"),
          statusUnset: t(locale, "identity.emailForm.statusUnset"),
          errorUpdate: t(locale, "identity.emailForm.errorUpdate"),
          saved: t(locale, "identity.emailForm.saved"),
          cleared: t(locale, "identity.emailForm.cleared"),
          fieldEmail: t(locale, "identity.emailForm.fieldEmail"),
          saving: t(locale, "identity.emailForm.saving"),
          save: t(locale, "identity.emailForm.save"),
        }}
      />

      <PhoneEnrollmentForm
        initialPhoneNumber={viewer.user.phoneNumber}
        initialVerified={Boolean(viewer.user.phoneVerifiedAt)}
        labels={{
          fieldPhone: t(locale, "identity.phoneForm.fieldPhone"),
          statusNone: t(locale, "identity.phoneForm.statusNone"),
          statusUnverified: t(locale, "identity.phoneForm.statusUnverified"),
          statusVerified: t(locale, "identity.phoneForm.statusVerified"),
          send: t(locale, "identity.phoneForm.send"),
          sendHint: t(locale, "identity.phoneForm.sendHint"),
          sending: t(locale, "identity.phoneForm.sending"),
          fieldCode: t(locale, "identity.phoneForm.fieldCode"),
          confirm: t(locale, "identity.phoneForm.confirm"),
          confirming: t(locale, "identity.phoneForm.confirming"),
          resend: t(locale, "identity.phoneForm.resend"),
          resendIn: t(locale, "identity.phoneForm.resendIn"),
          resent: t(locale, "identity.phoneForm.resent"),
          change: t(locale, "identity.phoneForm.change"),
          remove: t(locale, "identity.phoneForm.remove"),
          removing: t(locale, "identity.phoneForm.removing"),
          invalid: t(locale, "identity.phoneForm.invalid"),
          requestFailed: t(locale, "identity.phoneForm.requestFailed"),
          saved: t(locale, "identity.phoneForm.saved"),
          savedVerified: t(locale, "identity.phoneForm.savedVerified"),
        }}
      />
    </div>
  );
}
