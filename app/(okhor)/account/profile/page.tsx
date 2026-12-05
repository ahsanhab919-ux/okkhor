import Link from "next/link";
import { redirect } from "next/navigation";

import { listThreadsByAuthor } from "@/src/modules/community/application/community-service";
import { ThreadList } from "@/src/modules/community/ui/thread-list";
import { listContentItems } from "@/src/modules/content/application/content-service";
import { ContentItemList, type ContentItemListLabels } from "@/src/modules/content/ui/content-views";
import { t } from "@/src/modules/experience/i18n";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import { EmailSettingsForm } from "@/src/modules/identity/ui/email-settings-form";
import { PhoneEnrollmentForm } from "@/src/modules/identity/ui/phone-enrollment-form";
import { ProfileCard } from "@/src/modules/identity/ui/profile-card";
import { countSavedItems } from "@/src/modules/library/application/library-service";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Profile · Okkhor" };

/** The Hub Profile tab: the member's profile card, contact forms, library, research items, and threads. */
export default async function AccountProfilePage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fprofile");
  }

  const memberId = viewer.user.id;
  const locale = await getLocale();
  const [profile, items, threads, savedCount] = await Promise.all([
    getPublicProfile(memberId),
    listContentItems({ id: memberId, roles: viewer.user.roles }),
    listThreadsByAuthor(memberId, { limit: 20 }),
    countSavedItems({ id: memberId, roles: viewer.user.roles }),
  ]);

  if (!profile) {
    redirect("/auth?next=%2Faccount%2Fprofile");
  }

  const contentListLabels: ContentItemListLabels = {
    empty: t(locale, "content.empty"),
    readSummary: t(locale, "content.readSummary"),
    openInStudio: t(locale, "content.openInStudio"),
  };

  return (
    <section className="max-w-4xl flex flex-col gap-6">
      <header>
        <h1 className="font-headline text-2xl font-bold text-on-surface">
          {t(locale, "account.page.profile.title")}
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          {t(locale, "account.page.profile.lead")}
        </p>
      </header>

      <ProfileCard labels={{ memberSince: t(locale, "identity.profileCard.memberSince") }} profile={profile} />

      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "identity.profile.accountEyebrow")}</p>
          <h2>{t(locale, "identity.profile.accountTitle")}</h2>
        </div>
        <p>{t(locale, "identity.profile.accountLead")}</p>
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

      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "identity.profile.readingListEyebrow")}</p>
          <h2>{t(locale, "identity.profile.libraryTitle")}</h2>
        </div>
        <p>
          <Link className="inline-link" href="/library">
            {savedCount === 1
              ? t(locale, "identity.profile.savedOne", { count: savedCount })
              : t(locale, "identity.profile.savedOther", { count: savedCount })}
          </Link>
        </p>
      </div>

      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "identity.profile.authoredEyebrow")}</p>
          <h2>{t(locale, "identity.profile.researchItemsTitle")}</h2>
        </div>
      </div>
      <ContentItemList
        emptyMessage={t(locale, "identity.profile.emptyResearch")}
        items={items}
        labels={contentListLabels}
        locale={locale}
        showStatus
      />

      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "identity.profile.authoredEyebrow")}</p>
          <h2>{t(locale, "identity.profile.threadsTitle")}</h2>
        </div>
      </div>
      <ThreadList emptyMessage={t(locale, "identity.profile.emptyThreads")} threads={threads} />
    </section>
  );
}
