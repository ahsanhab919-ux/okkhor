import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import React from "react";

import { getChromeContext } from "@/app/i18n";
import { listThreadsByAuthor } from "@/src/modules/community/application/community-service";
import { ThreadList } from "@/src/modules/community/ui/thread-list";
import { listPublishedItemsByAuthor } from "@/src/modules/content/application/content-service";
import { ContentItemList, type ContentItemListLabels } from "@/src/modules/content/ui/content-views";
import { t } from "@/src/modules/experience/i18n";
import { PublicTopNav } from "@/src/modules/experience/ui";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import { ProfileCard } from "@/src/modules/identity/ui/profile-card";

import { getProfileViewer } from "../../profile-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Member Profile | Okkhor",
};

type MemberProfilePageProps = {
  params: Promise<{ id: string }>;
};

export default async function MemberProfilePage({ params }: MemberProfilePageProps) {
  const { id } = await params;
  const profile = await getPublicProfile(id);

  if (!profile) {
    notFound();
  }

  const { locale, labels, navItems } = await getChromeContext();
  const viewer = await getProfileViewer();
  const items = await listPublishedItemsByAuthor(id, { limit: 20 });
  // Community is a members-only surface, so a thread list is only shown to a signed-in viewer; an
  // anonymous visitor gets a sign-in prompt instead (`member-profile-slice.md` §7).
  const threads = viewer ? await listThreadsByAuthor(id, { limit: 20 }) : [];

  const contentListLabels: ContentItemListLabels = {
    empty: t(locale, "content.empty"),
    readSummary: t(locale, "content.readSummary"),
    openInStudio: t(locale, "content.openInStudio"),
  };

  return (
    <div className="marketing-shell">
      <PublicTopNav items={navItems} labels={labels} />

      <main className="page-shell page-shell--wide">
        <section className="content-band">
          <ProfileCard labels={{ memberSince: t(locale, "identity.profileCard.memberSince") }} profile={profile} />

          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">{t(locale, "identity.profile.authoredEyebrow")}</p>
              <h2>{t(locale, "identity.profile.researchItemsTitle")}</h2>
            </div>
          </div>
          <ContentItemList
            emptyMessage={t(locale, "identity.memberProfile.emptyResearch", { name: profile.displayName })}
            items={items}
            labels={contentListLabels}
            locale={locale}
          />

          <div className="section-heading">
            <div>
              <p className="eyebrow eyebrow--blue">{t(locale, "identity.profile.authoredEyebrow")}</p>
              <h2>{t(locale, "identity.profile.threadsTitle")}</h2>
            </div>
          </div>
          {viewer ? (
            <ThreadList
              emptyMessage={t(locale, "identity.memberProfile.emptyThreads", { name: profile.displayName })}
              threads={threads}
            />
          ) : (
            <p>
              <Link className="inline-link" href={`/auth?next=${encodeURIComponent(`/u/${id}`)}`}>
                {t(locale, "identity.memberProfile.signIn")}
              </Link>{" "}
              {t(locale, "identity.memberProfile.threadsSignInSuffix", { name: profile.displayName })}
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
