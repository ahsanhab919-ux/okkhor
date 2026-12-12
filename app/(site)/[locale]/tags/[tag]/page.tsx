import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import {
  listDistinctPublishedTags,
  listPublishedItemsByTag,
} from "@/src/modules/content/application/content-service";
import { ContentItemList } from "@/src/modules/content/ui/content-views";
import { t } from "@/src/modules/experience/i18n";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { getLocaleFromParams } from "../../../../i18n";
import { ConsumerShellServer } from "../../../../consumer-shell-server";

// Lane A, static/ISR (cacheable-public-surface.md §6, ADR-012 2a).
export const revalidate = 60;

/**
 * Prerenders one page per published tag. An unlisted tag is not a 404 — the page's contract is the
 * empty state — so `dynamicParams` stays default (true): an unseen tag renders on demand and is then
 * cached for `revalidate` seconds.
 */
export function generateStaticParams() {
  return listDistinctPublishedTags().then((tags) =>
    tags.map((entry) => ({ tag: encodeURIComponent(entry.tag) })),
  );
}

type TagBrowsePageProps = {
  params: Promise<{ tag: string; locale: string }>;
};

/**
 * `params` carries the raw percent-encoded path segment, so a tag such as `Deep Learning` arrives
 * as `Deep%20Learning`. Decode it before it is queried or shown; a malformed escape (a hand-typed
 * URL) falls back to the raw value so the page still renders its empty state rather than throwing.
 */
function decodeTagSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function generateMetadata({ params }: TagBrowsePageProps): Promise<Metadata> {
  const { tag } = await params;
  const locale = await getLocaleFromParams(params);

  return buildPageMetadata({
    locale,
    // `tag` is the raw percent-encoded path segment; the URL keeps it encoded.
    path: `/tags/${tag}`,
    title: `${decodeTagSegment(tag)} | Okkhor`,
  });
}

/**
 * The public research-by-tag page (`topic-browse-slice.md` §3), in the `okhor-new` consumer shell
 * (`ADR-010`). The dynamic segment arrives percent-encoded, so it is decoded to the exact stored
 * value before the by-tag read; an unknown or tag-less value simply renders the empty state rather
 * than a 404. The migration swaps the legacy `marketing-shell`/`PublicTopNav` chrome for the shell;
 * the by-tag read is unchanged and the shared `ContentItemList` still renders the cards (retired
 * lazily — D4).
 */
export default async function TagBrowsePage({ params }: TagBrowsePageProps) {
  const { tag: encodedTag } = await params;
  const tag = decodeTagSegment(encodedTag);
  const locale = await getLocaleFromParams(params);
  const items = await listPublishedItemsByTag(tag, { limit: 20 });

  return (
    <ConsumerShellServer locale={locale}>
      <section className="max-w-5xl flex flex-col gap-6">
        <header className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-surface-container via-surface-container to-primary/10 border border-outline-variant/25 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-primary">
              {t(locale, "marketing.tags.eyebrow")}
            </p>
            <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-2">
              {tag}
            </h1>
            <p className="text-sm text-on-surface-variant mt-2 max-w-2xl">{t(locale, "marketing.tags.lead")}</p>
          </div>
          <Link
            className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"
            href="/topics"
          >
            <span className="material-symbols-outlined text-base">arrow_back</span>
            {t(locale, "marketing.tags.backToTopics")}
          </Link>
        </header>

        <ContentItemList
          emptyMessage={t(locale, "marketing.tags.empty", { tag })}
          items={items}
          labels={{
            empty: t(locale, "content.empty"),
            readSummary: t(locale, "content.readSummary"),
            openInStudio: t(locale, "content.openInStudio"),
          }}
          locale={locale}
        />
      </section>
    </ConsumerShellServer>
  );
}
