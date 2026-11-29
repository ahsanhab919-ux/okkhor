import React from "react";

import { getLocale } from "@/app/i18n";
import { t } from "@/src/modules/experience/i18n";
import { getUserProfilesByIds } from "@/src/modules/identity/application/auth-service";
import { search } from "@/src/modules/search/application/search-service";
import { SearchError } from "@/src/modules/search/domain/search-errors";
import type { SearchHit, SearchKind } from "@/src/modules/search/domain/search-types";
import { SearchForm, type SearchFormValues } from "@/src/modules/search/ui/search-form";
import { SearchResults } from "@/src/modules/search/ui/search-results";

export const dynamic = "force-dynamic";

type SearchPageProps = {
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

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const params = await searchParams;
  const q = firstValue(params.q).trim();
  const tag = firstValue(params.tag).trim();
  const category = firstValue(params.category).trim();
  const author = firstValue(params.author).trim();
  const kind = normalizeKind(firstValue(params.kind));
  const sort = firstValue(params.sort) === "newest" ? "newest" : "relevance";
  const locale = await getLocale();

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

  const initial: SearchFormValues = { q, kind, tag, category, author, sort };

  return (
    <div className="search-page">
      <section className="archive-hero">
        <h1 className="archive-hero__title">{t(locale, "search.hero.title")}</h1>
        <p className="archive-hero__lead">{t(locale, "search.hero.lead")}</p>
      </section>

      <SearchForm
        authors={authorOptions}
        initial={initial}
        labels={{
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
        }}
      />

      {errorMessage ? (
        <p className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {q ? (
        <section className="search-results-section">
          <div className="search-results-head">
            <h2>{t(locale, "search.results.title")}</h2>
            <span className="search-results-head__count">
              {total === 1
                ? t(locale, "search.results.matchOne", { count: total })
                : t(locale, "search.results.matchOther", { count: total })}
            </span>
            <span className="search-results-head__query">{t(locale, "search.results.query", { query: q })}</span>
          </div>

          <SearchResults
            authorNames={authorNames}
            hits={hits}
            labels={{
              empty: t(locale, "search.results.empty"),
              researchBadge: t(locale, "search.results.researchBadge"),
              communityBadge: t(locale, "search.results.communityBadge"),
              byline: t(locale, "search.results.byline"),
              unknownAuthor: t(locale, "search.unknownAuthor"),
            }}
          />
        </section>
      ) : (
        <p>{t(locale, "search.results.prompt")}</p>
      )}
    </div>
  );
}
