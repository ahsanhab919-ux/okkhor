import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { listThreadsByAuthor } from "@/src/modules/community/application/community-service";
import { ThreadList } from "@/src/modules/community/ui/thread-list";
import { listPublishedItemsByAuthor } from "@/src/modules/content/application/content-service";
import { ContentItemList, type ContentItemListLabels } from "@/src/modules/content/ui/content-views";
import { t } from "@/src/modules/experience/i18n";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import { ProfileHero } from "@/src/modules/identity/ui/profile-hero";
import { ProfileStats } from "@/src/modules/identity/ui/profile-stats";

import { getLocaleFromParams } from "../../../../i18n";
import { attachPublicScholar } from "../../../../profile-scholar";
import { getProfileViewer } from "../../../../profile-session";
import { ConsumerShellServer } from "../../../../consumer-shell-server";

export const dynamic = "force-dynamic";

/**
 * `getPublicProfile` is read by both the page and `generateMetadata` in one request; React's `cache`
 * dedupes the lookup so the profile page still performs a single identity read.
 */
const loadPublicProfile = cache(getPublicProfile);

type MemberProfilePageProps = {
  params: Promise<{ id: string; locale: string }>;
};

export async function generateMetadata({
  params,
}: MemberProfilePageProps): Promise<Metadata> {
  const { id } = await params;
  const profile = await loadPublicProfile(id);

  if (!profile) {
    return { title: "Member Profile · Okkhor" };
  }

  return {
    title: `${profile.displayName} · Okkhor`,
    description: profile.bio,
  };
}

/**
 * The public member profile, in the `okhor-new` consumer shell (`ADR-010`). The author profile block
 * (WP4 `ProfileHero`/`ProfileStats`) is unchanged; the migration only swaps the legacy
 * `marketing-shell`/`PublicTopNav` chrome for the shell (navigation is the shell's now). Saved stays
 * private and the thread list stays members-only, so an anonymous visitor sees only the published
 * research-item count (`member-profile-slice.md` §7). Copy is resolved server-side (`ADR-002`).
 */
export default async function MemberProfilePage({ params }: MemberProfilePageProps) {
  const { id } = await params;
  const baseProfile = await loadPublicProfile(id);

  if (!baseProfile) {
    notFound();
  }

  const locale = await getLocaleFromParams(params);
  const viewer = await getProfileViewer();
  const profile = await attachPublicScholar(baseProfile, { id, roles: baseProfile.roles });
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
    <ConsumerShellServer locale={locale}>
      <section className="max-w-4xl flex flex-col gap-6">
        <ProfileHero
          isOwner={false}
          labels={{
            memberSince: t(locale, "identity.profileCard.memberSince"),
            bioEmpty: t(locale, "account.profile.bioEmpty"),
            verificationBadge: t(locale, "account.profile.verificationBadge"),
            degreesLabel: t(locale, "account.profile.degreesLabel"),
            localeLabel: t(locale, "account.profile.localeLabel"),
          }}
          locale={null}
          profile={profile}
        />

        {/* Saved is private and the thread count is members-only, so an anonymous visitor sees only
            the published research-item count (`WP4 §6`). */}
        <ProfileStats
          authored={items.length}
          labels={{
            saved: t(locale, "account.profile.statSaved"),
            authored: t(locale, "account.profile.statAuthored"),
            threads: t(locale, "account.profile.statThreads"),
          }}
          threads={viewer ? threads.length : undefined}
        />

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
    </ConsumerShellServer>
  );
}
