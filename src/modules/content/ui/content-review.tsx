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

/** The resolved copy the administrator takedown island renders. */
export type ContentTakedownFormLabels = {
  heading: string;
  intro: string;
  reasonLabel: string;
  reasonPlaceholder: string;
  confirm: string;
  cancel: string;
  unpublish: string;
  error: string;
  removed: string;
};

type ContentTakedownFormProps = {
  itemId: string;
  status: ResearchItemStatus;
  labels: ContentTakedownFormLabels;
};

/**
 * The administrator takedown island: an immediate, permanent removal for copyright, abuse, or any
 * policy violation. The control is always reachable for an administrator, expands to a required
 * reason, and posts to `/api/content/items/[id]/takedown`; the action is recorded in the immutable
 * audit ledger. A separate `unpublish` retracts a published item without removing it.
 */
export function ContentTakedownForm({ itemId, status, labels }: ContentTakedownFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function post(path: string, body?: unknown) {
    if (busy) {
      return;
    }

    setBusy(true);
    setErrorMessage("");

    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: body === undefined ? undefined : JSON.stringify(body),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;

        setErrorMessage(payload?.error?.message || labels.error);
        return;
      }

      setOpen(false);
      setReason("");
      router.refresh();
    } catch {
      setErrorMessage(labels.error);
    } finally {
      setBusy(false);
    }
  }

  if (status === "removed") {
    return <p className="session-banner">{labels.removed}</p>;
  }

  return (
    <section className="form-panel">
      <h2 className="font-headline font-bold text-base text-on-surface">{labels.heading}</h2>
      <p className="text-xs text-on-surface-variant mt-1">{labels.intro}</p>

      {errorMessage ? (
        <p className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {open ? (
        <div className="field-grid">
          <label className="field field--full">
            <span id={`takedown-reason-${itemId}`}>{labels.reasonLabel}</span>
            <textarea
              aria-describedby={`takedown-reason-${itemId}`}
              name="removalReason"
              onChange={(event) => setReason(event.target.value)}
              placeholder={labels.reasonPlaceholder}
              rows={3}
              value={reason}
            />
          </label>
        </div>
      ) : null}

      <div className="verification-actions">
        {status === "published" ? (
          <button
            className="button button--ghost button--large"
            disabled={busy}
            onClick={() => void post(`/api/content/items/${encodeURIComponent(itemId)}/unpublish`)}
            type="button"
          >
            {labels.unpublish}
          </button>
        ) : null}
        {open ? (
          <>
            <button
              className="button button--ghost button--large"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setReason("");
                setErrorMessage("");
              }}
              type="button"
            >
              {labels.cancel}
            </button>
            <button
              className="button button--primary button--large"
              disabled={busy || reason.trim().length === 0}
              onClick={() =>
                void post(`/api/content/items/${encodeURIComponent(itemId)}/takedown`, {
                  reason: reason.trim(),
                })
              }
              type="button"
            >
              {labels.confirm}
            </button>
          </>
        ) : (
          <button
            aria-expanded={open}
            className="button button--ghost button--large"
            disabled={busy}
            onClick={() => setOpen(true)}
            type="button"
          >
            {labels.heading}
          </button>
        )}
      </div>
    </section>
  );
}
