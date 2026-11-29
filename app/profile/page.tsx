import Link from "next/link";
import { redirect } from "next/navigation";
import React from "react";

import { listThreadsByAuthor } from "@/src/modules/community/application/community-service";
import { ThreadList } from "@/src/modules/community/ui/thread-list";
import { listContentItems } from "@/src/modules/content/application/content-service";
import { ContentItemList, type ContentItemListLabels } from "@/src/modules/content/ui/content-views";
import { t } from "@/src/modules/experience/i18n";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import { EmailSettingsForm } from "@/src/modules/identity/ui/email-settings-form";
import { ProfileCard } from "@/src/modules/identity/ui/profile-card";
import { countSavedItems } from "@/src/modules/library/application/library-service";

import { getLocale } from "../i18n";
import { getProfileViewer } from "../profile-session";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const viewer = await getProfileViewer();

  if (!viewer) {
    redirect("/auth?next=/profile");
  }

  const memberId = viewer.user.id;
  const locale = await getLocale();
  const [profile, allItems, threads, savedCount] = await Promise.all([
    getPublicProfile(memberId),
    listContentItems(),
    listThreadsByAuthor(memberId, { limit: 20 }),
    countSavedItems({ id: memberId, roles: viewer.user.roles }),
  ]);

  if (!profile) {
    redirect("/auth?next=/profile");
  }

  // The owner's own view includes their drafts, flagged with a status pill; another member never
  // sees a draft (`member-profile-slice.md` §13 decision 4).
  const items = allItems.filter((item) => item.authorId === memberId);

  const contentListLabels: ContentItemListLabels = {
    empty: t(locale, "content.empty"),
    readSummary: t(locale, "content.readSummary"),
    openInStudio: t(locale, "content.openInStudio"),
  };

  return (
    <section className="content-band">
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
