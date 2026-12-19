import Link from "next/link";
import { redirect } from "next/navigation";

import { listThreadsByAuthor } from "@/src/modules/community/application/community-service";
import { ThreadList } from "@/src/modules/community/ui/thread-list";
import { listContentItems } from "@/src/modules/content/application/content-service";
import { ContentItemList, type ContentItemListLabels } from "@/src/modules/content/ui/content-views";
import { t } from "@/src/modules/experience/i18n";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import { MultiProfilePanel } from "@/src/modules/identity/ui/multi-profile-panel";
import { ProfileDetailsForm } from "@/src/modules/identity/ui/profile-details-form";
import { ProfileHero } from "@/src/modules/identity/ui/profile-hero";
import { ProfileStats } from "@/src/modules/identity/ui/profile-stats";
import { countSavedItems } from "@/src/modules/library/application/library-service";

import { getLocaleFromParams } from "../../../../i18n";
import { attachPublicScholar } from "../../../../profile-scholar";
import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Profile · Okkhor" };

/**
 * The Hub Profile tab: the profile hero, the footprint stats, the details editor, and the member's
 * research items and threads. Contact (email/phone) management lives on `/account/security` (`WP4 §6`).
 */
export default async function AccountProfilePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fprofile");
  }

  const memberId = viewer.user.id;
  const locale = await getLocaleFromParams(params);
  const [baseProfile, items, threads, savedCount] = await Promise.all([
    getPublicProfile(memberId),
    listContentItems({ id: memberId, roles: viewer.user.roles, claims: viewer.claims }),
    listThreadsByAuthor(memberId, { limit: 20 }),
    countSavedItems({ id: memberId, roles: viewer.user.roles }),
  ]);

  if (!baseProfile) {
    redirect("/auth?next=%2Faccount%2Fprofile");
  }

  const profile = await attachPublicScholar(baseProfile, {
    id: memberId,
    roles: viewer.user.roles,
    claims: viewer.claims,
  });

  const contentListLabels: ContentItemListLabels = {
    empty: t(locale, "content.empty"),
    readSummary: t(locale, "content.readSummary"),
    openInStudio: t(locale, "content.openInStudio"),
  };

  return (
    <section className="max-w-4xl flex flex-col gap-6">
      <ProfileHero
        eyebrow={t(locale, "layout.profile.eyebrow")}
        isOwner
        labels={{
          memberSince: t(locale, "identity.profileCard.memberSince"),
          bioEmpty: t(locale, "account.profile.bioEmpty"),
          verificationBadge: t(locale, "account.profile.verificationBadge"),
          degreesLabel: t(locale, "account.profile.degreesLabel"),
          localeLabel: t(locale, "account.profile.localeLabel"),
        }}
        locale={viewer.user.locale}
        profile={profile}
      />

      <ProfileStats
        authored={items.length}
        labels={{
          saved: t(locale, "account.profile.statSaved"),
          authored: t(locale, "account.profile.statAuthored"),
          threads: t(locale, "account.profile.statThreads"),
        }}
        saved={savedCount}
        threads={threads.length}
      />

      <div className="flex flex-wrap items-end justify-between gap-2 pt-2">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
            {t(locale, "account.profile.editEyebrow")}
          </p>
          <h2 className="font-headline text-xl font-extrabold text-on-surface">
            {t(locale, "account.profile.editTitle")}
          </h2>
        </div>
        <p className="text-xs text-on-surface-variant">{t(locale, "account.profile.editLead")}</p>
      </div>
      <ProfileDetailsForm
        initialBio={profile.bio ?? ""}
        initialDisplayName={profile.displayName}
        labels={{
          displayName: t(locale, "account.profile.editDisplayName"),
          bio: t(locale, "account.profile.editBio"),
          save: t(locale, "account.profile.save"),
          saving: t(locale, "account.profile.saving"),
          saved: t(locale, "account.profile.saved"),
          saveFailed: t(locale, "account.profile.saveFailed"),
          unchangedHint: t(locale, "account.profile.unchangedHint"),
        }}
      />

      <div className="mt-8">
        <MultiProfilePanel mode="profiles" />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-2 pt-2">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
            {t(locale, "identity.profile.readingListEyebrow")}
          </p>
          <h2 className="font-headline text-xl font-extrabold text-on-surface">
            {t(locale, "identity.profile.libraryTitle")}
          </h2>
        </div>
        <p className="text-sm">
          <Link className="font-semibold text-primary hover:underline" href="/library">
            {savedCount === 1
              ? t(locale, "identity.profile.savedOne", { count: savedCount })
              : t(locale, "identity.profile.savedOther", { count: savedCount })}
          </Link>
        </p>
      </div>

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
        emptyMessage={t(locale, "identity.profile.emptyResearch")}
        items={items}
        labels={contentListLabels}
        locale={locale}
        showStatus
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
      <ThreadList emptyMessage={t(locale, "identity.profile.emptyThreads")} threads={threads} />
    </section>
  );
}
