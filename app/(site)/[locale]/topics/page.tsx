import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { listDistinctCategories } from "@/src/modules/community/application/community-service";
import { listDistinctPublishedTags } from "@/src/modules/content/application/content-service";
import { t } from "@/src/modules/experience/i18n";

import { getCommunityViewer } from "../../../community-session";
import { getLocaleFromParams } from "../../../i18n";
import { ConsumerShellServer } from "../../../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Topics | Okkhor",
  description: "Browse research by tag and community discussions by category.",
};

/**
 * The public browse index (`topic-browse-slice.md` §7), in the `okhor-new` consumer shell
 * (`ADR-010`). The research-tag section renders for everyone; the community-category half is a
 * members-only surface, so it only renders for a signed-in viewer and is replaced by a sign-in
 * prompt otherwise. The migration swaps the legacy `marketing-shell`/`PublicTopNav` chrome for the
 * shell and re-renders the grids with okhor utilities; the two catalogue reads are unchanged.
 */
export default async function TopicsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await getLocaleFromParams(params);
  const tags = await listDistinctPublishedTags();
  const viewer = await getCommunityViewer();
  const categories = viewer ? await listDistinctCategories() : [];

  return (
    <ConsumerShellServer locale={locale}>
      <div className="max-w-5xl flex flex-col gap-8">
        <section className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-surface-container via-surface-container to-primary/10 border border-outline-variant/25">
          <p className="text-[11px] font-bold uppercase tracking-widest text-primary">
            {t(locale, "marketing.topics.eyebrow")}
          </p>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-2">
            {t(locale, "marketing.topics.title")}
          </h1>
          <p className="text-sm text-on-surface-variant mt-2 max-w-2xl">{t(locale, "marketing.topics.lead")}</p>
        </section>

        <section>
          {tags.length === 0 ? (
            <p className="text-sm text-on-surface-variant">{t(locale, "marketing.topics.empty")}</p>
          ) : (
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {tags.map((topic) => (
                <li
                  className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors"
                  key={topic.tag}
                >
                  <Link
                    className="font-headline font-bold text-on-surface hover:text-primary transition-colors"
                    href={`/tags/${encodeURIComponent(topic.tag)}`}
                  >
                    {topic.tag}
                  </Link>
                  <span className="text-[11px] font-semibold text-on-surface-variant">
                    {t(locale, topic.count === 1 ? "marketing.topics.itemCount" : "marketing.topics.itemsCount", {
                      count: topic.count,
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-primary">
              {t(locale, "marketing.topics.communityEyebrow")}
            </p>
            <h2 className="font-headline text-xl font-bold text-on-surface mt-1">
              {t(locale, "marketing.topics.categoriesTitle")}
            </h2>
          </div>

          {viewer ? (
            categories.length === 0 ? (
              <p className="text-sm text-on-surface-variant">{t(locale, "marketing.topics.categoriesEmpty")}</p>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {categories.map((topic) => (
                  <li
                    className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors"
                    key={topic.category}
                  >
                    <Link
                      className="font-headline font-bold text-on-surface hover:text-primary transition-colors"
                      href={`/categories/${encodeURIComponent(topic.category)}`}
                    >
                      {topic.category}
                    </Link>
                    <span className="text-[11px] font-semibold text-on-surface-variant">
                      {t(
                        locale,
                        topic.count === 1 ? "marketing.topics.threadCount" : "marketing.topics.threadsCount",
                        { count: topic.count },
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <p className="text-sm text-on-surface-variant">
              <Link className="text-primary hover:underline font-bold" href={`/auth?next=${encodeURIComponent("/topics")}`}>
                {t(locale, "marketing.topics.signIn")}
              </Link>{" "}
              {t(locale, "marketing.topics.signInSuffix")}
            </p>
          )}
        </section>
      </div>
    </ConsumerShellServer>
  );
}
