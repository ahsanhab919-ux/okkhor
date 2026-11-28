import Link from "next/link";
import React from "react";

import { listItemsForReview } from "@/src/modules/content/application/content-service";
import { CONTENT_STATUS_LABELS } from "@/src/modules/content/ui/content-status-labels";

import { getCommunityViewer } from "../../../community-session";

export const dynamic = "force-dynamic";

/**
 * The `/admin/content/review` queue — the honest reading of the Stitch "Submission Review" screen's
 * intake list. It is a read-only view over `content`'s review read (`listItemsForReview`); the
 * `admin` capability is enforced by the route's layout (`ADR-001`).
 */
export default async function AdminContentReviewPage() {
  const viewer = await getCommunityViewer();
  const items = viewer ? await listItemsForReview(viewer.actor, "submitted") : [];

  return (
    <section className="content-band">
      <header className="page-hero">
        <div>
          <p className="eyebrow eyebrow--blue">Review</p>
          <h1 className="page-hero__title">Submission Queue</h1>
          <p className="page-hero__lead">
            Submitted research items awaiting a decision. Open one to read the source abstract and the
            Bangla summary, then publish it or request changes.
          </p>
        </div>
        <div className="page-hero__actions">
          <Link className="inline-link" href="/admin/content">
            Content register
          </Link>
          <span className="page-hero__count">
            <strong>{items.length}</strong>
            <span>Awaiting review</span>
          </span>
        </div>
      </header>

      {items.length === 0 ? (
        <p>No submissions are awaiting review.</p>
      ) : (
        <div className="archive-grid">
          {items.map((item) => (
            <article key={item.id} className="archive-card">
              <div className="archive-card__body">
                <div>
                  <span className="pill">{CONTENT_STATUS_LABELS[item.status]}</span>
                </div>
                <h3>{item.title}</h3>
                <p lang="bn">{item.summaryBn}</p>
                <Link className="inline-link" href={`/admin/content/review/${item.id}`}>
                  Review submission
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
