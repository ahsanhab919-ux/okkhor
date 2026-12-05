import Link from "next/link";
import React from "react";

import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import { Icon } from "@/src/modules/experience/ui";
import {
  RemoveSavedItemButton,
  type RemoveSavedItemButtonLabels,
} from "@/src/modules/library/ui/save-item-button";

export type LibraryEntry = {
  item: ResearchItem;
  savedAt: string;
};

/** The localized copy the saved-items grid renders, resolved server-side. */
export type LibraryListLabels = {
  emptyLead: string;
  emptyLink: string;
  emptyTrail: string;
  badge: string;
  savedOn: string;
  readSummary: string;
  /** Threaded to the remove island each card renders. */
  remove: RemoveSavedItemButtonLabels;
};

/**
 * The saved-items grid, aligned to the Stitch "Saved Archives" artifact grid: each card carries a
 * kind badge and tag chips, the item title, its Bangla summary, and a footer with the read link and
 * the Remove affordance. An empty library shows the empty state. Only real item fields are shown.
 */
export function LibraryList({ entries, labels }: { entries: LibraryEntry[]; labels: LibraryListLabels }) {
  if (entries.length === 0) {
    return (
      <p>
        {labels.emptyLead}{" "}
        <Link className="inline-link" href="/archive">
          {labels.emptyLink}
        </Link>{" "}
        {labels.emptyTrail}
      </p>
    );
  }

  return (
    <div className="library-grid">
      {entries.map(({ item, savedAt }) => (
        <article key={item.id} className="library-card">
          <div className="library-card__top">
            <span className="discussion-card__badge">{labels.badge}</span>
            {item.tags.slice(0, 2).map((tag) => (
              <span key={tag} className="pill">
                {tag}
              </span>
            ))}
          </div>

          <h3 className="library-card__title">
            <Link className="inline-link" href={`/content/${item.id}`}>
              {item.title}
            </Link>
          </h3>

          <p className="library-card__summary" lang="bn">
            {item.summaryBn}
          </p>

          <div className="library-card__footer">
            <span className="library-card__meta">
              {item.sourceLanguage.toUpperCase()} · {labels.savedOn.replace("{date}", savedAt.slice(0, 10))}
            </span>

            <div className="library-card__actions">
              <Link className="inline-link" href={`/content/${item.id}`}>
                {labels.readSummary}
                <Icon className="icon-sm" name="arrow-right" />
              </Link>
              <RemoveSavedItemButton itemId={item.id} labels={labels.remove} />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
