import Link from "next/link";

import type { SearchKind } from "@/src/modules/search/domain/search-types";

import {
  ConsumerSearchForm,
  type ConsumerSearchAuthor,
  type ConsumerSearchFormLabels,
  type ConsumerSearchFormValues,
} from "./search-form";
import { HeroFrame, PosterCard } from "../primitives";

/** One ranked result, already reduced to the fields the card renders (`ADR-002`). */
export type SearchScreenHit = {
  kind: SearchKind;
  id: string;
  title: string;
  excerpt: string;
  tags: string[];
  href: string;
  /** The resolved author name, or `undefined` when the hit carries no author. */
  authorName?: string;
  createdAt: string;
};

/**
 * One newest-monograph poster in the before-type shelf. The cover and the leading tag come from the
 * real published item; nothing is synthesized here.
 */
export type SearchScreenSpotlightCard = {
  id: string;
  title: string;
  href: string;
  image: string;
  /** The item's leading tag, or `undefined` when it carries none. */
  meta?: string;
};

/** The resolved copy the discovery screen renders, built server-side (`ADR-002`). */
export type SearchScreenLabels = {
  eyebrow: string;
  title: string;
  lead: string;
  form: ConsumerSearchFormLabels;
  resultsTitle: string;
  /** Already pluralized/interpolated with the result count. */
  matchCount: string;
  /** The "showing results for …" line, already interpolated with the query. */
  query: string;
  empty: string;
  prompt: string;
  /** The before-type state's heading, above `prompt`. */
  promptTitle: string;
  /** The heading above the popular-topic suggestion chips. */
  suggestionsTitle: string;
  /** The heading above the newest-monograph poster shelf. */
  spotlightTitle: string;
  researchBadge: string;
  communityBadge: string;
  /** The byline template; its `{name}` placeholder is filled per card. */
  byline: string;
};

/** The section heading used by both before-type blocks. */
const PROMPT_SECTION_HEADING =
  "text-[11px] font-bold uppercase tracking-widest text-on-surface-variant";

/** One result card: a kind badge, the tag chips, the title, the excerpt, and the byline. */
function ResultCard({ hit, labels }: { hit: SearchScreenHit; labels: SearchScreenLabels }) {
  return (
    <article className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 hover:border-primary/40 transition-colors flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="px-2 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold uppercase tracking-wide">
          {hit.kind === "research" ? labels.researchBadge : labels.communityBadge}
        </span>
        {hit.tags.slice(0, 3).map((tag) => (
          <span
            className="px-2 py-0.5 rounded-full bg-surface-container-high text-[10px] font-semibold text-on-surface-variant"
            key={tag}
          >
            {tag}
          </span>
        ))}
      </div>

      <h3 className="font-headline font-bold text-base text-on-surface">
        <Link className="hover:text-primary transition-colors" href={hit.href}>
          {hit.title}
        </Link>
      </h3>

      <p className="text-xs text-on-surface-variant leading-relaxed line-clamp-3">{hit.excerpt}</p>

      <div className="mt-auto pt-3 border-t border-outline-variant/15 flex flex-wrap items-center justify-between gap-3">
        {hit.authorName ? (
          <span className="text-[11px] text-outline">
            {labels.byline.replace("{name}", hit.authorName)}
          </span>
        ) : (
          <span />
        )}
        <span className="text-[11px] text-outline">{hit.createdAt.slice(0, 10)}</span>
      </div>
    </article>
  );
}

/**
 * The state a visitor sees before they have typed anything: the prompt, the corpus' most-used tags
 * as one-tap searches, and the newest published monographs as posters. Every chip and poster is
 * derived from real published data the route supplies — there are no editorial or invented picks.
 */
function BeforeYouType({
  labels,
  suggestions,
  spotlight,
}: {
  labels: SearchScreenLabels;
  suggestions: string[];
  spotlight: SearchScreenSpotlightCard[];
}) {
  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h2 className="font-headline text-lg font-bold text-on-surface">{labels.promptTitle}</h2>
        <p className="text-sm text-on-surface-variant">{labels.prompt}</p>
      </div>

      {suggestions.length > 0 ? (
        <div className="space-y-3">
          <h3 className={PROMPT_SECTION_HEADING}>{labels.suggestionsTitle}</h3>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((tag) => (
              <Link
                key={tag}
                href={`/search?q=${encodeURIComponent(tag)}`}
                className="px-3 py-1.5 rounded-full bg-surface-container-high border border-outline-variant/25 text-xs font-semibold text-on-surface-variant hover:border-primary/50 hover:text-primary transition-colors"
              >
                {tag}
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      {spotlight.length > 0 ? (
        <div className="space-y-3">
          <h3 className={PROMPT_SECTION_HEADING}>{labels.spotlightTitle}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
            {spotlight.map((card) => (
              <PosterCard
                key={card.id}
                href={card.href}
                title={card.title}
                imageSrc={card.image}
                meta={card.meta}
              />
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

/**
 * The `okhor-new` Deep Archive Explorer. The shell supplies the header, sidebar, and mobile nav;
 * this screen owns the hero, the filter form, and the unified research/community result grid. Only
 * real hit fields are shown — there are no archive scores or era chips, so none are invented.
 */
export function SearchScreen({
  initial,
  authors,
  hits,
  hasQuery,
  errorMessage,
  labels,
  suggestions,
  spotlight,
}: {
  initial: ConsumerSearchFormValues;
  authors: ConsumerSearchAuthor[];
  hits: SearchScreenHit[];
  hasQuery: boolean;
  errorMessage: string;
  labels: SearchScreenLabels;
  /** The corpus' most-used published tags, ranked — rendered only before a query is entered. */
  suggestions: string[];
  /** The newest published monographs, newest first — rendered only before a query is entered. */
  spotlight: SearchScreenSpotlightCard[];
}) {
  return (
    <div className="space-y-6">
      <HeroFrame eyebrow={labels.eyebrow} title={labels.title} lead={labels.lead} />

      <ConsumerSearchForm authors={authors} initial={initial} labels={labels.form} />

      {errorMessage ? (
        <p className="p-4 rounded-xl bg-error-container text-on-error-container text-sm" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {hasQuery ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h2 className="font-headline text-lg font-bold text-on-surface">{labels.resultsTitle}</h2>
            <span className="text-xs font-bold text-on-surface-variant">{labels.matchCount}</span>
            <span className="text-xs text-outline">{labels.query}</span>
          </div>

          {hits.length === 0 ? (
            <p className="p-8 rounded-2xl bg-surface-container border border-outline-variant/20 text-sm text-on-surface-variant text-center">
              {labels.empty}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {hits.map((hit) => (
                <ResultCard hit={hit} key={`${hit.kind}-${hit.id}`} labels={labels} />
              ))}
            </div>
          )}
        </section>
      ) : (
        <BeforeYouType labels={labels} suggestions={suggestions} spotlight={spotlight} />
      )}
    </div>
  );
}
