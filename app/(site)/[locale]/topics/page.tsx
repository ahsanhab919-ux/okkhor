import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { listDistinctPublishedTags } from "@/src/modules/content/application/content-service";
import { t } from "@/src/modules/experience/i18n";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { getLocaleFromParams } from "../../../i18n";
import { ConsumerShellServer } from "../../../consumer-shell-server";

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);

  return buildPageMetadata({
    locale,
    path: "/topics",
    title: t(locale, "marketing.topics.metaTitle"),
    description: t(locale, "marketing.topics.metaDescription"),
  });
}

/**
 * The public browse index (`topic-browse-slice.md` §7), in the `okhor-new` consumer shell
 * (`ADR-010`). The research-tag section renders for everyone; the community-category half is a
 * members-only surface that now lives on its own Lane D route (`/topics/community`,
 * `cacheable-public-surface.md` §7.2), which the page-edge Worker routes a signed-in visitor to. So
 * this page is a pure Lane B artifact with no cookie read; a visitor with a session never reaches it.
 * The migration swaps the legacy `marketing-shell`/`PublicTopNav` chrome for the shell and re-renders
 * the grids with okhor utilities; the catalogue read is unchanged.
 */
export default async function TopicsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await getLocaleFromParams(params);
  const tags = await listDistinctPublishedTags();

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

          <p className="text-sm text-on-surface-variant">
            <Link
              className="text-primary hover:underline font-bold"
              href={`/auth?next=${encodeURIComponent("/topics/community")}`}
            >
              {t(locale, "marketing.topics.signIn")}
            </Link>{" "}
            {t(locale, "marketing.topics.signInSuffix")}
          </p>
        </section>
      </div>
    </ConsumerShellServer>
  );
}
