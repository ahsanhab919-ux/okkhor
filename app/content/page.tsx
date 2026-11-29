import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { getChromeContext } from "@/app/i18n";
import {
  listDistinctPublishedTags,
  listPublishedItems,
} from "@/src/modules/content/application/content-service";
import { ContentExploreGrid } from "@/src/modules/content/ui/content-views";
import { t } from "@/src/modules/experience/i18n";
import { PublicTopNav } from "@/src/modules/experience/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Research Archive | Okkhor",
  description: "Read Bangla summaries of research items in the Okkhor archive.",
};

/**
 * The public archive index. It stays unauthenticated (it is not in the edge middleware matcher) but
 * adopts the Stitch "Explore - Okkhor Desktop" layout: a discovery hero, tag filters wired to the
 * existing `/tags/[tag]` pages, and a bento grid of real archive items.
 */
export default async function ContentListPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string }>;
}) {
  const { cursor } = await searchParams;
  const [{ items, nextCursor }, tags, { locale, labels, navItems }] = await Promise.all([
    listPublishedItems({ limit: 20, cursor }),
    listDistinctPublishedTags(),
    getChromeContext(),
  ]);

  return (
    <div className="marketing-shell">
      <PublicTopNav items={navItems} labels={labels} />

      <main className="page-shell page-shell--wide">
        <section className="explore-hero">
          <div>
            <p className="eyebrow eyebrow--blue">{t(locale, "content.hero.eyebrow")}</p>
            <h1 className="explore-hero__title">
              {t(locale, "content.hero.title")}
              <br />
              <span className="explore-hero__accent">{t(locale, "content.hero.titleAccent")}</span>
            </h1>
            <p className="explore-hero__lead">{t(locale, "content.hero.lead")}</p>
          </div>
          <span className="explore-sort">{t(locale, "content.hero.sort")}</span>
        </section>

        <nav className="explore-filters" aria-label={t(locale, "content.filters.aria")}>
          <Link className="explore-pill explore-pill--active" href="/content">
            {t(locale, "content.filters.all")}
          </Link>
          {tags.map((tag) => (
            <Link className="explore-pill" href={`/tags/${encodeURIComponent(tag.tag)}`} key={tag.tag}>
              {tag.tag}
            </Link>
          ))}
        </nav>

        <ContentExploreGrid
          items={items}
          labels={{
            empty: t(locale, "content.empty"),
            categoryFallback: t(locale, "content.categoryFallback"),
            newLabel: t(locale, "content.new"),
            readAria: t(locale, "content.readAria"),
          }}
        />

        <section className="explore-load-more">
          <div className="explore-load-more__rule" />
          <p>
            {items.length === 1
              ? t(locale, "content.showing.one", { count: items.length })
              : t(locale, "content.showing.other", { count: items.length })}
          </p>
          {nextCursor ? (
            <Link className="explore-load-more__button" href={`/content?cursor=${encodeURIComponent(nextCursor)}`}>
              {t(locale, "content.loadMore")}
            </Link>
          ) : null}
        </section>

        <footer className="marketing-footer">
          <div className="marketing-footer__links">
            <a href="#privacy">{t(locale, "content.footer.privacy")}</a>
            <a href="#terms">{t(locale, "content.footer.terms")}</a>
            <a href="#ethics">{t(locale, "content.footer.ethics")}</a>
            <a href="#support">{t(locale, "content.footer.support")}</a>
          </div>
          <p>{t(locale, "content.footer.copyright")}</p>
        </footer>
      </main>
    </div>
  );
}
