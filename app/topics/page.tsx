import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { getChromeContext } from "@/app/i18n";
import { listDistinctCategories } from "@/src/modules/community/application/community-service";
import { listDistinctPublishedTags } from "@/src/modules/content/application/content-service";
import { t } from "@/src/modules/experience/i18n";
import { PublicTopNav } from "@/src/modules/experience/ui";

import { getCommunityViewer } from "../community-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Topics | Okkhor",
  description: "Browse research by tag and community discussions by category.",
};

/**
 * The public browse index (`topic-browse-slice.md` §7). The research-tag section renders for
 * everyone; the community-category half is a members-only surface, so it only renders for a
 * signed-in viewer and is replaced by a sign-in prompt otherwise.
 */
export default async function TopicsPage() {
  const { locale, labels, navItems } = await getChromeContext();
  const tags = await listDistinctPublishedTags();
  const viewer = await getCommunityViewer();
  const categories = viewer ? await listDistinctCategories() : [];

  return (
    <div className="marketing-shell">
      <PublicTopNav items={navItems} labels={labels} />

      <main className="page-shell page-shell--wide">
        <section className="content-band">
          <header className="page-hero">
            <div>
              <p className="eyebrow eyebrow--blue">{t(locale, "marketing.topics.eyebrow")}</p>
              <h1 className="page-hero__title">{t(locale, "marketing.topics.title")}</h1>
              <p className="page-hero__lead">{t(locale, "marketing.topics.lead")}</p>
            </div>
          </header>

          {tags.length === 0 ? (
            <p>{t(locale, "marketing.topics.empty")}</p>
          ) : (
            <ul className="topic-grid">
              {tags.map((topic) => (
                <li key={topic.tag} className="topic-card">
                  <Link className="topic-card__link" href={`/tags/${encodeURIComponent(topic.tag)}`}>
                    {topic.tag}
                  </Link>
                  <span className="topic-card__count">
                    {t(locale, topic.count === 1 ? "marketing.topics.itemCount" : "marketing.topics.itemsCount", {
                      count: topic.count,
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <section className="topic-section">
            <p className="eyebrow eyebrow--blue">{t(locale, "marketing.topics.communityEyebrow")}</p>
            <h2 className="topic-section__heading">{t(locale, "marketing.topics.categoriesTitle")}</h2>

            {viewer ? (
              categories.length === 0 ? (
                <p>{t(locale, "marketing.topics.categoriesEmpty")}</p>
              ) : (
                <ul className="topic-grid">
                  {categories.map((topic) => (
                    <li key={topic.category} className="topic-card">
                      <Link
                        className="topic-card__link"
                        href={`/categories/${encodeURIComponent(topic.category)}`}
                      >
                        {topic.category}
                      </Link>
                      <span className="topic-card__count">
                        {t(locale, topic.count === 1 ? "marketing.topics.threadCount" : "marketing.topics.threadsCount", {
                          count: topic.count,
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <p>
                <Link className="inline-link" href={`/auth?next=${encodeURIComponent("/topics")}`}>
                  {t(locale, "marketing.topics.signIn")}
                </Link>{" "}
                {t(locale, "marketing.topics.signInSuffix")}
              </p>
            )}
          </section>
        </section>
      </main>
    </div>
  );
}
