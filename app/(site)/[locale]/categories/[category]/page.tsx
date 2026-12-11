import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import {
  listDistinctCategories,
  listThreadsByCategory,
} from "@/src/modules/community/application/community-service";
import { ThreadList, type ThreadListLabels } from "@/src/modules/community/ui/thread-list";
import { t, type Locale } from "@/src/modules/experience/i18n";

import { getLocaleFromParams } from "../../../../i18n";
import { ConsumerShellServer } from "../../../../consumer-shell-server";

// Lane A, static/ISR (cacheable-public-surface.md §6, ADR-012 2a).
export const revalidate = 60;

/**
 * Prerenders one page per known category. An unknown category renders the empty state (not a 404),
 * so `dynamicParams` stays default (true): an unseen category renders on demand, then caches.
 */
export function generateStaticParams() {
  return listDistinctCategories().then((categories) =>
    categories.map((entry) => ({ category: encodeURIComponent(entry.category) })),
  );
}

type CategoryBrowsePageProps = {
  params: Promise<{ category: string; locale: string }>;
};

/**
 * `params` carries the raw percent-encoded path segment, so a category such as `AI & NLP` arrives
 * as `AI%20%26%20NLP`. Decode it before it is queried or shown; a malformed escape (a hand-typed
 * URL) falls back to the raw value so the page still renders its empty state rather than throwing.
 */
function decodeCategorySegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function generateMetadata({
  params,
}: CategoryBrowsePageProps): Promise<Metadata> {
  const { category } = await params;

  return { title: `${decodeCategorySegment(category)} | Okkhor` };
}

/** Resolves the discussion-card copy the category surface threads into `ThreadList`, server-side. */
function buildThreadListLabels(locale: Locale): ThreadListLabels {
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
 * The members-only threads-by-category page (`topic-browse-slice.md` §3), in the `okhor-new`
 * consumer shell (`ADR-010`). The repository read is visible-only, so a hidden thread never appears
 * here; an unknown or empty category renders the empty state rather than a 404. The migration swaps
 * the legacy `workspace-shell` chrome for the shell; the read is unchanged and the shared
 * `ThreadList` still renders the cards (retired lazily — D4).
 */
export default async function CategoryBrowsePage({ params }: CategoryBrowsePageProps) {
  const { category: encodedCategory } = await params;
  const category = decodeCategorySegment(encodedCategory);
  const { threads } = await listThreadsByCategory(category, { limit: 20 });
  const locale = await getLocaleFromParams(params);

  return (
    <ConsumerShellServer locale={locale}>
      <section className="max-w-5xl flex flex-col gap-6">
        <header className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-surface-container via-surface-container to-primary/10 border border-outline-variant/25 flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-block px-2 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold uppercase tracking-wide">
              {t(locale, "community.category.pill")}
            </span>
            <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-2">
              {category}
            </h1>
            <p className="text-sm text-on-surface-variant mt-2 max-w-2xl">{t(locale, "community.category.lead")}</p>
          </div>
          <Link
            className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"
            href="/topics"
          >
            <span className="material-symbols-outlined text-base">arrow_back</span>
            {t(locale, "community.category.back")}
          </Link>
        </header>

        <ThreadList
          emptyMessage={t(locale, "community.category.empty", { category })}
          labels={buildThreadListLabels(locale)}
          threads={threads}
        />
      </section>
    </ConsumerShellServer>
  );
}
