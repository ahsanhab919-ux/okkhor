"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

/** The resolved copy the scholar decision island renders. Built by the server page. */
export type VerificationDecisionFormLabels = {
  errorSave: string;
  decided: string;
  fieldReviewNote: string;
  saving: string;
  reject: string;
  approve: string;
};

/** The English fallback, so the island still renders for consumers that pass no `labels`. */
const DEFAULT_LABELS: VerificationDecisionFormLabels = {
  errorSave: "The decision could not be saved.",
  decided: "This application has already been decided.",
  fieldReviewNote: "Review note",
  saving: "Saving...",
  reject: "Reject",
  approve: "Approve and grant scholar",
};

type VerificationDecisionFormProps = {
  applicationId: string;
  updatedAt: string;
  reviewable: boolean;
  labels?: VerificationDecisionFormLabels;
};

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

/**
 * The admin decision island. It approves or rejects a submitted application with
 * `PATCH /api/verification/applications/[id]`; approval grants the applicant the `scholar`
 * role server-side. `updatedAt` guards against deciding a stale application.
 *
 * `labels` is optional: the studio consumer resolves the catalog server-side, but the island keeps
 * an English fallback so it stays self-contained where no copy is passed (`ADR-002`).
 */
export function VerificationDecisionForm({
  applicationId,
  updatedAt,
  reviewable,
  labels = DEFAULT_LABELS,
}: VerificationDecisionFormProps) {
  const router = useRouter();
  const [reviewNote, setReviewNote] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function decide(status: "approved" | "rejected") {
    if (busy) {
      return;
    }

    setBusy(true);
    setErrorMessage("");

    try {
      const response = await fetch(`/api/verification/applications/${applicationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status, reviewNote: reviewNote.trim() || undefined, updatedAt }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;

        setErrorMessage(body?.error?.message || labels.errorSave);
        return;
      }

      router.refresh();
    } catch {
      setErrorMessage(labels.errorSave);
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
          <span>{labels.fieldReviewNote}</span>
          <textarea
            name="reviewNote"
            onChange={(event) => setReviewNote(event.target.value)}
            rows={4}
            value={reviewNote}
          />
        </label>
      </div>

      <div className="verification-actions">
        <button
          className="button button--ghost button--large"
          disabled={busy}
          onClick={() => void decide("rejected")}
          type="button"
        >
          {busy ? labels.saving : labels.reject}
        </button>
        <button
          className="button button--primary button--large"
          disabled={busy}
          onClick={() => void decide("approved")}
          type="button"
        >
          {busy ? labels.saving : labels.approve}
        </button>
      </div>
    </section>
  );
}
