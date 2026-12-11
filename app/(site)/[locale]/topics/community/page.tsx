import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { listDistinctCategories } from "@/src/modules/community/application/community-service";
import { t } from "@/src/modules/experience/i18n";

import { getCommunityViewer } from "../../../../community-session";
import { getLocaleFromParams } from "../../../../i18n";
import { ConsumerShellServer } from "../../../../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Community Categories | Okkhor",
  description: "Browse the members-only community discussion categories.",
};

/**
 * The members-only category index (`cacheable-public-surface.md` §7.2, §7.3). Phase 3 rendered this
 * half of `/topics` as a client island; §7.2 makes the decision at the edge instead, so it is its own
 * Lane D route here — it reads the session cookie, which a cached Lane B artifact cannot do. The
 * page-edge Worker sends a cookie-bearing `/topics` request here; a direct visit without a session
 * still gets the sign-in prompt rather than the categories.
 */
export default async function TopicsCommunityPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await getLocaleFromParams(params);
  const viewer = await getCommunityViewer();
  const categories = viewer ? await listDistinctCategories() : [];

  return (
    <ConsumerShellServer locale={locale}>
      <div className="max-w-5xl flex flex-col gap-8">
        <section className="space-y-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-primary">
              {t(locale, "marketing.topics.communityEyebrow")}
            </p>
            <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-2">
              {t(locale, "marketing.topics.categoriesTitle")}
            </h1>
          </div>

          {!viewer ? (
            <p className="text-sm text-on-surface-variant">
              <Link
                className="text-primary hover:underline font-bold"
                href={`/auth?next=${encodeURIComponent("/topics")}`}
              >
                {t(locale, "marketing.topics.signIn")}
              </Link>{" "}
              {t(locale, "marketing.topics.signInSuffix")}
            </p>
          ) : categories.length === 0 ? (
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
                    {t(locale, topic.count === 1 ? "marketing.topics.threadCount" : "marketing.topics.threadsCount", {
                      count: topic.count,
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </ConsumerShellServer>
  );
}
