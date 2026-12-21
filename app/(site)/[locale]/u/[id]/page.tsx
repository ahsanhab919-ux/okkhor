import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { listPublishedItemsByAuthor } from "@/src/modules/content/application/content-service";
import { ContentItemList, type ContentItemListLabels } from "@/src/modules/content/ui/content-views";
import { t } from "@/src/modules/experience/i18n";
import { ThreadsIsland } from "@/src/modules/experience/ui/consumer/threads-island";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import { ProfileHero } from "@/src/modules/identity/ui/profile-hero";
import { ProfileStats } from "@/src/modules/identity/ui/profile-stats";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { getLocaleFromParams } from "../../../../i18n";
import { attachPublicScholar } from "../../../../profile-scholar";
import { ConsumerShellServer } from "../../../../consumer-shell-server";

export const revalidate = 300;

/**
 * Lane B, on-demand ISR (`cacheable-public-surface.md` §6, ADR-012 Phase 2a). Member ids are created at
 * sign-up, so there is no build-known set to enumerate and this returns nothing — the whole point is
 * to avoid reading the database (or the in-memory store) during the build. Exporting an empty array
 * (rather than omitting the export) is what makes Next.js 15.5.29 treat the segment as a blocking
 * static render instead of a fully dynamic one: the first request for an id renders and caches under
 * `revalidate`, and every later request is a cache hit. `dynamicParams` stays default (`true`), so an
 * unseen id still renders on demand rather than 404ing.
 */
export function generateStaticParams(): { id: string }[] {
  return [];
}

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
  const locale = await getLocaleFromParams(params);
  const profile = await loadPublicProfile(id);

  if (!profile) {
    return { title: "Member Profile · Okkhor" };
  }

  return buildPageMetadata({
    locale,
    path: `/u/${id}`,
    title: `${profile.displayName} · Okkhor`,
    description: profile.bio,
  });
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
  // The public profile is read without a session; the actor is the profile owner as a member, so the
  // synthesized claim set carries their roles and no scopes (the attach reads only `actor.id`).
  const profile = await attachPublicScholar(baseProfile, {
    id,
    roles: baseProfile.roles,
    claims: { sub: id, sessionId: "", emailVerified: false, aud: "member", roles: baseProfile.roles, type: "access" },
  });
  const items = await listPublishedItemsByAuthor(id, { limit: 20 });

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

        {/* Saved is private and the thread count is members-only; the members-only thread island
            below owns that count, so the server-rendered stats keep only the published-item count
            (`WP4 §6`; the narrowing is accepted in `member-profile-slice.md` §7). */}
        <ProfileStats
          authored={items.length}
          labels={{
            saved: t(locale, "account.profile.statSaved"),
            authored: t(locale, "account.profile.statAuthored"),
            threads: t(locale, "account.profile.statThreads"),
          }}
          threads={undefined}
        />

        <div className="flex flex-wrap items-end justify-between gap-2 pt-2">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
              {t(locale, "identity.profile.authoredEyebrow")}
            </p>
            <h2 className="font-headline text-xl font-extrabold text-on-surface">
              {t(locale, "identity.profile.researchItemsTitle")}
            </h2>
          </div>
        </div>
        <ContentItemList
          emptyMessage={t(locale, "identity.memberProfile.emptyResearch", { name: profile.displayName })}
          items={items}
          labels={contentListLabels}
          locale={locale}
        />

        <div className="flex flex-wrap items-end justify-between gap-2 pt-2">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
              {t(locale, "identity.profile.authoredEyebrow")}
            </p>
            <h2 className="font-headline text-xl font-extrabold text-on-surface">
              {t(locale, "identity.profile.threadsTitle")}
            </h2>
          </div>
        </div>
        <ThreadsIsland
          authorId={id}
          labels={{
            empty: t(locale, "identity.memberProfile.emptyThreads", { name: profile.displayName }),
            signIn: t(locale, "identity.memberProfile.signIn"),
            signInSuffix: t(locale, "identity.memberProfile.threadsSignInSuffix", { name: profile.displayName }),
            href: `/auth?next=${encodeURIComponent(`/u/${id}`)}`,
          }}
        />
      </section>
    </ConsumerShellServer>
  );
}
