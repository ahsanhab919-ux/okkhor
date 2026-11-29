import Link from "next/link";
import { notFound } from "next/navigation";
import React from "react";

import { getItemForReview } from "@/src/modules/content/application/content-service";
import { ContentError } from "@/src/modules/content/domain/content-errors";
import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import { contentStatusLabel } from "@/src/modules/content/ui/content-status-labels";
import { ContentReviewDecisionForm } from "@/src/modules/content/ui/content-review";
import { Icon } from "@/src/modules/experience/ui";

import { getCommunityViewer } from "../../../../community-session";

export const dynamic = "force-dynamic";

type AdminContentReviewDetailPageProps = {
  params: Promise<{ id: string }>;
};

type ArchivalStep = {
  title: string;
  /** The real timestamp or state note for the stage, never a mock. */
  meta: string;
  status: "completed" | "active" | "upcoming";
};

function formatStamp(value?: string): string | undefined {
  return value ? value.slice(0, 10) : undefined;
}

/**
 * The Stitch "Archival Status" timeline, derived from the item's real lifecycle fields rather than
 * static mocks. The four stages map to the four lifecycle checkpoints (`submittedAt`, the review
 * claim, the decision, and `publishedAt`).
 */
function buildArchivalSteps(item: ResearchItem): ArchivalStep[] {
  const submitted = formatStamp(item.submittedAt);
  const reviewed = formatStamp(item.reviewedAt);
  const published = formatStamp(item.publishedAt);

  if (item.status === "draft") {
    return [
      { title: "Submitted", meta: "Not yet submitted.", status: "active" },
      { title: "Under Review", meta: "Awaiting submission.", status: "upcoming" },
      { title: "Archival Decision", meta: "Awaiting review.", status: "upcoming" },
      { title: "Published", meta: "Awaiting decision.", status: "upcoming" },
    ];
  }

  if (item.status === "published") {
    return [
      { title: "Submitted", meta: submitted ?? "Recorded", status: "completed" },
      { title: "Under Review", meta: reviewed ?? "Reviewed", status: "completed" },
      { title: "Archival Decision", meta: "Approved for the archive.", status: "completed" },
      { title: "Published", meta: published ?? "Published", status: "completed" },
    ];
  }

  if (item.status === "changes_requested") {
    return [
      { title: "Submitted", meta: submitted ?? "Recorded", status: "completed" },
      { title: "Under Review", meta: reviewed ?? "Reviewed", status: "completed" },
      { title: "Archival Decision", meta: "Changes requested — returned to the author.", status: "completed" },
      { title: "Published", meta: "Awaiting resubmission.", status: "upcoming" },
    ];
  }

  // `submitted` and `under_review`: the item is parked at the review stage.
  return [
    { title: "Submitted", meta: submitted ?? "Recorded", status: "completed" },
    {
      title: "Under Review",
      meta: item.status === "under_review" ? "In progress — a reviewer has claimed the item." : "Awaiting a reviewer.",
      status: "active",
    },
    { title: "Archival Decision", meta: "Awaiting decision.", status: "upcoming" },
    { title: "Published", meta: "Awaiting decision.", status: "upcoming" },
  ];
}

function ArchivalTimeline({ item }: { item: ResearchItem }) {
  const steps = buildArchivalSteps(item);

  return (
    <aside aria-labelledby="archival-status-title" className="verification-rail">
      <div className="verification-rail__head">
        <p className="eyebrow eyebrow--blue">Status</p>
        <h2 id="archival-status-title" className="verification-rail__title">
          Archival Status
        </h2>
      </div>

      <ol className="verification-steps">
        {steps.map((step) => (
          <li key={step.title} className={`verification-step verification-step--${step.status}`}>
            <span aria-hidden="true" className="verification-step__icon">
              {step.status === "completed" ? <Icon className="icon-xs" name="check" /> : null}
            </span>
            <div>
              <strong>{step.title}</strong>
              <p>{step.meta}</p>
            </div>
          </li>
        ))}
      </ol>
    </aside>
  );
}

export default async function AdminContentReviewDetailPage({ params }: AdminContentReviewDetailPageProps) {
  const { id } = await params;
  const viewer = await getCommunityViewer();

  if (!viewer) {
    notFound();
  }

  const item = await getItemForReview(viewer.actor, id).catch((error: unknown) => {
    if (error instanceof ContentError && error.code === "CONTENT_ITEM_NOT_FOUND") {
      notFound();
    }

    throw error;
  });

  const reviewable = item.status === "submitted" || item.status === "under_review";

  return (
    <section className="content-band">
      <header className="page-hero">
        <div>
          <div className="page-hero__tags">
            <span className="pill">{contentStatusLabel(item.status, "en")}</span>
            {item.submittedAt ? <span className="chip">{`Submitted ${formatStamp(item.submittedAt)}`}</span> : null}
          </div>
          <h1 className="page-hero__title">{item.title}</h1>
          <p className="page-hero__lead">
            Review the source abstract beside the Bangla summary, then publish the item or request
            changes.
          </p>
        </div>
        <div className="page-hero__actions">
          <Link className="inline-link" href="/admin/content/review">
            Back to the queue
          </Link>
        </div>
      </header>

      <div className="review-console">
        <div className="console-stack">
          <section className="form-panel">
            <div className="form-panel__header">
              <div>
                <h2>Source Abstract</h2>
                <p>
                  Written in {item.sourceLanguage.toUpperCase()}
                  {item.sourceUrl ? (
                    <>
                      {" · "}
                      <a className="inline-link" href={item.sourceUrl} rel="noreferrer" target="_blank">
                        Original source
                      </a>
                    </>
                  ) : null}
                </p>
              </div>
            </div>
            <p lang={item.sourceLanguage}>{item.abstract}</p>
          </section>

          <section className="form-panel">
            <div className="form-panel__header">
              <div>
                <h2>Bangla Summary</h2>
                <p>The comprehension summary readers will see. A publish requires it to be present.</p>
              </div>
            </div>
            {item.summaryBn.trim().length > 0 ? (
              <p lang="bn">{item.summaryBn}</p>
            ) : (
              <p className="session-banner">This item does not carry a Bangla summary yet.</p>
            )}
          </section>

          <section className="form-panel">
            <div className="form-panel__header">
              <div>
                <h2>Classification</h2>
              </div>
            </div>
            {item.tags.length === 0 ? (
              <p>No tags recorded.</p>
            ) : (
              <div className="page-hero__tags">
                {item.tags.map((tag) => (
                  <span key={tag} className="chip">
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </section>

          {item.reviewNote ? (
            <section className="form-panel">
              <div className="form-panel__header">
                <div>
                  <h2>Latest review note</h2>
                  <p>{item.reviewNote}</p>
                </div>
              </div>
            </section>
          ) : null}
        </div>

        <aside className="review-console__rail">
          <ContentReviewDecisionForm
            itemId={item.id}
            labels={{
              error: "The decision could not be saved.",
              decided: "This submission has already been decided.",
              noteLabel: "Review note (shared with the author on request changes)",
              start: "Start review",
              requestChanges: "Request changes",
              publish: "Publish",
              saving: "Saving...",
            }}
            reviewable={reviewable}
            status={item.status}
            updatedAt={item.updatedAt}
          />
          <ArchivalTimeline item={item} />
        </aside>
      </div>
    </section>
  );
}
