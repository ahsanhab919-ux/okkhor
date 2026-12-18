import React from "react";

import { t, type Locale } from "@/src/modules/experience/i18n";
import { listDistinctPublishedTags, listPublishedItems } from "@/src/modules/content/application/content-service";
import { resolveResearchCover } from "@/src/modules/experience/ui/consumer/cover-art";
import type {
  ConsumerSearchFormLabels,
  ConsumerSearchFormValues,
} from "@/src/modules/experience/ui/consumer/search/search-form";
import {
  SearchScreen,
  type SearchScreenHit,
  type SearchScreenLabels,
  type SearchScreenSpotlightCard,
} from "@/src/modules/experience/ui/consumer/search/search-screen";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";
import { search } from "@/src/modules/search/application/search-service";
import { SearchError } from "@/src/modules/search/domain/search-errors";
import type { SearchHit, SearchKind } from "@/src/modules/search/domain/search-types";

import { getLocaleFromParams } from "../../../i18n";
import { ConsumerShellServer } from "../../../consumer-shell-server";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Search · Okkhor",
  description: "Search published research and community threads across the Okkhor corpus.",
};

type SearchPageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }

  return value ?? "";
}

function normalizeKind(value: string): "all" | SearchKind {
  return value === "research" || value === "thread" ? value : "all";
}

/** How many popular-topic chips and how many newest-monograph posters the before-type state shows. */
const SUGGESTION_LIMIT = 8;
const SPOTLIGHT_LIMIT = 6;

/** Resolves the discovery-form copy the island renders, server-side (`ADR-002`). */
function buildFormLabels(locale: Locale): ConsumerSearchFormLabels {
  return {
    heading: t(locale, "search.form.heading"),
    lead: t(locale, "search.form.lead"),
    queryLabel: t(locale, "search.form.queryLabel"),
    placeholder: t(locale, "search.form.placeholder"),
    kindLabel: t(locale, "search.form.kindLabel"),
    kindAll: t(locale, "search.form.kindAll"),
    kindResearch: t(locale, "search.form.kindResearch"),
    kindThread: t(locale, "search.form.kindThread"),
    sortLabel: t(locale, "search.form.sortLabel"),
    sortRelevance: t(locale, "search.form.sortRelevance"),
    sortNewest: t(locale, "search.form.sortNewest"),
    tagLabel: t(locale, "search.form.tagLabel"),
    categoryLabel: t(locale, "search.form.categoryLabel"),
    authorLabel: t(locale, "search.form.authorLabel"),
    anyAuthor: t(locale, "search.form.anyAuthor"),
    submit: t(locale, "search.form.submit"),
  };
}

/**
 * The unified discovery page, in the `okhor-new` consumer shell (`ADR-010`). The migration swaps the
 * legacy `search-page`/`ArchiveHero` chrome for the shell and the shared Stitch form/results for
 * okhor components; the server-side reads (`?q/?tag/?category/?author/?kind/?sort`) and the corpus
 * query are unchanged (`D9`). Copy is resolved server-side and passed to the form island as plain
 * strings (`ADR-002`).
 */
export default async function SearchPage({ params, searchParams }: SearchPageProps) {
  const sp = await searchParams;
  const q = firstValue(sp.q).trim();
  const tag = firstValue(sp.tag).trim();
  const category = firstValue(sp.category).trim();
  const author = firstValue(sp.author).trim();
  const kind = normalizeKind(firstValue(sp.kind));
  const sort = firstValue(sp.sort) === "newest" ? "newest" : "relevance";
  const locale = await getLocaleFromParams(params);

  let hits: SearchHit[] = [];
  let total = 0;
  let authorPoolHits: SearchHit[] = [];
  let errorMessage = "";

  if (q) {
    try {
      const result = await search({
        q,
        kind,
        tag: tag || undefined,
        category: category || undefined,
        author: author || undefined,
        sort,
      });

      hits = result.hits;
      total = result.total;
      authorPoolHits = hits;

      if (author) {
        const pool = await search({ q, kind, tag: tag || undefined, category: category || undefined, sort });

        authorPoolHits = pool.hits;
      }
    } catch (error) {
      if (error instanceof SearchError) {
        errorMessage = error.message;
      } else {
        throw error;
      }
    }
  }

  // The before-type state: with no query there is nothing to rank, so the corpus' own most-used
  // tags and its newest published monographs stand in — every chip and poster is real catalogue data.
  let suggestions: string[] = [];
  let spotlight: SearchScreenSpotlightCard[] = [];

  if (!q) {
    const [tagCounts, newestPage] = await Promise.all([
      listDistinctPublishedTags(),
      listPublishedItems({ limit: SPOTLIGHT_LIMIT }),
    ]);

    suggestions = tagCounts.slice(0, SUGGESTION_LIMIT).map((entry) => entry.tag);
    spotlight = newestPage.items.map((item) => ({
      id: item.id,
      title: item.title,
      href: `/content/${item.id}`,
      image: resolveResearchCover(item),
      meta: item.tags[0],
    }));
  }

  const authorIds = Array.from(
    new Set(authorPoolHits.map((hit) => hit.authorId).filter((id): id is string => Boolean(id))),
  );
  const profiles = authorIds.length > 0 ? await getUserProfilesByIds(authorIds) : [];
  const authorNames: Record<string, string> = Object.fromEntries(
    profiles.map((profile) => [profile.id, profile.displayName]),
  );
  const authorOptions = authorIds.map((id) => ({
    id,
    displayName: authorNames[id] ?? t(locale, "search.unknownAuthor"),
  }));

  const unknownAuthor = t(locale, "search.unknownAuthor");
  const screenHits: SearchScreenHit[] = hits.map((hit) => ({
    kind: hit.kind,
    id: hit.id,
    title: hit.title,
    excerpt: hit.excerpt,
    tags: hit.tags,
    href: hit.href,
    authorName: hit.authorId ? (authorNames[hit.authorId] ?? unknownAuthor) : undefined,
    createdAt: hit.createdAt,
  }));

  const initial: ConsumerSearchFormValues = { q, kind, tag, category, author, sort };

  const labels: SearchScreenLabels = {
    eyebrow: t(locale, "layout.search.eyebrow"),
    title: t(locale, "search.hero.title"),
    lead: t(locale, "search.hero.lead"),
    form: buildFormLabels(locale),
    resultsTitle: t(locale, "search.results.title"),
    matchCount:
      total === 1
        ? t(locale, "search.results.matchOne", { count: total })
        : t(locale, "search.results.matchOther", { count: total }),
    query: t(locale, "search.results.query", { query: q }),
    empty: t(locale, "search.results.empty"),
    prompt: t(locale, "search.results.prompt"),
    promptTitle: t(locale, "search.prompt.title"),
    suggestionsTitle: t(locale, "search.prompt.popular"),
    spotlightTitle: t(locale, "search.prompt.spotlight"),
    researchBadge: t(locale, "search.results.researchBadge"),
    communityBadge: t(locale, "search.results.communityBadge"),
    byline: t(locale, "search.results.byline"),
  };

  return (
    <ConsumerShellServer locale={locale}>
      <section className="max-w-6xl flex flex-col gap-6">
        <SearchScreen
          authors={authorOptions}
          errorMessage={errorMessage}
          hasQuery={Boolean(q)}
          hits={screenHits}
          initial={initial}
          labels={labels}
          spotlight={spotlight}
          suggestions={suggestions}
        />
      </section>
    </ConsumerShellServer>
  );
}
