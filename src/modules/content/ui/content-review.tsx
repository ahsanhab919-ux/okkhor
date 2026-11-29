"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

import type { ResearchItemStatus, ReviewStatus } from "@/src/modules/content/domain/content-types";

type ContentReviewDecisionFormProps = {
  itemId: string;
  status: ResearchItemStatus;
  updatedAt: string;
  reviewable: boolean;
  /** The resolved copy, built by the server parent so the catalog stays off the client boundary. */
  labels: ContentReviewDecisionFormLabels;
};

/** The resolved copy the reviewer decision island renders. */
export type ContentReviewDecisionFormLabels = {
  error: string;
  decided: string;
  noteLabel: string;
  start: string;
  requestChanges: string;
  publish: string;
  saving: string;
};

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

/**
 * The reviewer decision island. It claims a submitted item (`under_review`), publishes it, or
 * requests changes, with `PATCH /api/content/reviews/[id]`. Publishing stamps `publishedAt` and
 * requires the Bangla summary the item already carries; `updatedAt` guards against deciding a
 * stale item.
 */
export function ContentReviewDecisionForm({
  itemId,
  status,
  updatedAt,
  reviewable,
  labels,
}: ContentReviewDecisionFormProps) {
  const router = useRouter();
  const [reviewNote, setReviewNote] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function decide(next: ReviewStatus) {
    if (busy) {
      return;
    }

    setBusy(true);
    setErrorMessage("");

    try {
      const response = await fetch(`/api/content/reviews/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status: next, reviewNote: reviewNote.trim() || undefined, updatedAt }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;

        setErrorMessage(body?.error?.message || labels.error);
        return;
      }

      router.refresh();
    } catch {
      setErrorMessage(labels.error);
    } finally {
      setBusy(false);
    }
  }

  if (!reviewable) {
    return <p className="session-banner">{labels.decided}</p>;
  }

  return (
    <section className="form-panel">
      {errorMessage ? (
        <p className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <div className="field-grid">
        <label className="field field--full">
          <span>{labels.noteLabel}</span>
          <textarea
            name="reviewNote"
            onChange={(event) => setReviewNote(event.target.value)}
            rows={4}
            value={reviewNote}
          />
        </label>
      </div>

      <div className="verification-actions">
        {status === "submitted" ? (
          <button
            className="button button--ghost button--large"
            disabled={busy}
            onClick={() => void decide("under_review")}
            type="button"
          >
            {busy ? labels.saving : labels.start}
          </button>
        ) : null}
        <button
          className="button button--ghost button--large"
          disabled={busy}
          onClick={() => void decide("changes_requested")}
          type="button"
        >
          {busy ? labels.saving : labels.requestChanges}
        </button>
        <button
          className="button button--primary button--large"
          disabled={busy}
          onClick={() => void decide("published")}
          type="button"
        >
          {busy ? labels.saving : labels.publish}
        </button>
      </div>
    </section>
  );
}
