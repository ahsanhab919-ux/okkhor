import Link from "next/link";
import React from "react";

import { listThreadsByCategory } from "@/src/modules/community/application/community-service";
import { ThreadList, type ThreadListLabels } from "@/src/modules/community/ui/thread-list";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../i18n";

export const dynamic = "force-dynamic";

type CategoryBrowsePageProps = {
  params: Promise<{ category: string }>;
};

/** Resolves the discussion-card copy the category surface threads into `ThreadList`, server-side. */
function buildThreadListLabels(locale: Awaited<ReturnType<typeof getLocale>>): ThreadListLabels {
  return {
    hidden: t(locale, "community.card.hidden"),
    locked: t(locale, "community.card.locked"),
    postedBy: t(locale, "community.card.postedBy"),
    justNow: t(locale, "community.card.justNow"),
    minutesAgo: t(locale, "community.card.minutesAgo"),
    hoursAgo: t(locale, "community.card.hoursAgo"),
    daysAgo: t(locale, "community.card.daysAgo"),
    replyCountOne: t(locale, "community.count.replyOne"),
    replyCountOther: t(locale, "community.count.replyOther"),
    save: {
      save: t(locale, "community.save.save"),
      saved: t(locale, "community.save.saved"),
      signIn: t(locale, "community.save.signIn"),
      error: t(locale, "community.save.error"),
    },
    vote: {
      upvote: t(locale, "community.vote.upvote"),
      downvote: t(locale, "community.vote.downvote"),
      error: t(locale, "community.vote.error"),
    },
  };
}

/**
 * The members-only threads-by-category page (`topic-browse-slice.md` §3). The repository read is
 * visible-only, so a hidden thread never appears here; an unknown or empty category renders the
 * empty state rather than a 404.
 */
export default async function CategoryBrowsePage({ params }: CategoryBrowsePageProps) {
  const { category } = await params;
  const { threads } = await listThreadsByCategory(category, { limit: 20 });
  const locale = await getLocale();

  return (
    <section className="content-band">
      <header className="page-hero">
        <div>
          <div className="page-hero__tags">
            <span className="pill">{t(locale, "community.category.pill")}</span>
          </div>
          <h1 className="page-hero__title">{category}</h1>
          <p className="page-hero__lead">{t(locale, "community.category.lead")}</p>
        </div>
        <div className="page-hero__actions">
          <Link className="inline-link" href="/topics">
            {t(locale, "community.category.back")}
          </Link>
        </div>
      </header>

      <ThreadList
        emptyMessage={t(locale, "community.category.empty", { category })}
        labels={buildThreadListLabels(locale)}
        threads={threads}
      />
    </section>
  );
}
