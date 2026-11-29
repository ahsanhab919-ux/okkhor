import Link from "next/link";
import React from "react";

import type { SearchHit } from "@/src/modules/search/domain/search-types";

type SearchResultsProps = {
  hits: SearchHit[];
  authorNames: Record<string, string>;
  /** The resolved copy, built by the server parent so the catalog stays off the client boundary. */
  labels: SearchResultsLabels;
};

/** The resolved copy the results view renders. */
export type SearchResultsLabels = {
  empty: string;
  researchBadge: string;
  communityBadge: string;
  byline: string;
  unknownAuthor: string;
};

/**
 * The result card grid, aligned to the Stitch "Deep Archive Explorer": a dense multi-column grid
 * of bordered cards carrying a kind badge, tag chips, the excerpt, and a footer byline. Only real
 * hit fields are shown — there are no archive scores or era chips, so none are invented.
 */
export function SearchResults({ hits, authorNames, labels }: SearchResultsProps) {
  if (hits.length === 0) {
    return <p>{labels.empty}</p>;
  }

  return (
    <section className="discussion-list search-results">
      {hits.map((hit) => (
        <article key={`${hit.kind}-${hit.id}`} className="discussion-card result-card">
          <div className="discussion-card__body">
            <div className="discussion-card__meta">
              <span className="discussion-card__badge">
                {hit.kind === "research" ? labels.researchBadge : labels.communityBadge}
              </span>
              {hit.tags.map((tag) => (
                <span key={tag} className="pill">
                  {tag}
                </span>
              ))}
            </div>

            <h3>
              <Link className="inline-link" href={hit.href}>
                {hit.title}
              </Link>
            </h3>

            <p>{hit.excerpt}</p>

            <div className="result-card__footer">
              {hit.authorId ? (
                <span className="result-card__author">
                  {labels.byline.replace("{name}", authorNames[hit.authorId] ?? labels.unknownAuthor)}
                </span>
              ) : (
                <span />
              )}
              <span className="discussion-card__ago">{hit.createdAt.slice(0, 10)}</span>
            </div>
          </div>
        </article>
      ))}
    </section>
  );
}
