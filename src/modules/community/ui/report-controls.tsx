"use client";

import React, { useState } from "react";

import type { ReportReason, ReportTargetType } from "@/src/modules/community/domain/community-types";

const REASONS: ReportReason[] = ["spam", "harassment", "misinformation", "off-topic", "other"];

/** The localized report-control copy, resolved server-side and passed in as plain strings. */
export type ReportControlsLabels = {
  report: string;
  reason: string;
  detail: string;
  submit: string;
  cancel: string;
  confirmed: string;
  error: string;
  reasons: Record<ReportReason, string>;
};

/** English fallbacks, so a surface that has not threaded labels through still renders copy. */
const DEFAULT_LABELS: ReportControlsLabels = {
  report: "Report",
  reason: "Reason",
  detail: "Detail (optional)",
  submit: "Submit report",
  cancel: "Cancel",
  confirmed: "Reported. Thank you — a moderator will review it.",
  error: "The report could not be submitted.",
  reasons: {
    spam: "Spam",
    harassment: "Harassment",
    misinformation: "Misinformation",
    "off-topic": "Off topic",
    other: "Other",
  },
};

type ReportControlsProps = {
  target: ReportTargetType;
  id: string;
  labels?: ReportControlsLabels;
};

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

/**
 * The member report island. It posts to `/api/community/reports` and, on success, confirms inline —
 * a report never changes what the member sees (`member-reporting-slice.md` §6.1, §13 decision 3).
 */
export function ReportControls({ target, id, labels = DEFAULT_LABELS }: ReportControlsProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("spam");
  const [detail, setDetail] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [reported, setReported] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) {
      return;
    }

    setBusy(true);
    setErrorMessage("");

    try {
      const response = await fetch("/api/community/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          targetType: target,
          targetId: id,
          reason,
          detail: detail.trim() || undefined,
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;

        setErrorMessage(payload?.error?.message || labels.error);
        return;
      }

      await response.json().catch(() => undefined);
      setReported(true);
      setOpen(false);
    } catch {
      setErrorMessage(labels.error);
    } finally {
      setBusy(false);
    }
  }

  if (reported) {
    return (
      <p className="inline-action" role="status">
        {labels.confirmed}
      </p>
    );
  }

  if (!open) {
    return (
      <button className="inline-link" onClick={() => setOpen(true)} type="button">
        {labels.report}
      </button>
    );
  }

  return (
    <div className="form-panel">
      <div className="field-grid">
        <label className="field">
          <span>{labels.reason}</span>
          <select
            name="reportReason"
            onChange={(event) => setReason(event.target.value as ReportReason)}
            value={reason}
          >
            {REASONS.map((value) => (
              <option key={value} value={value}>
                {labels.reasons[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="field field--full">
          <span>{labels.detail}</span>
          <textarea
            name="reportDetail"
            onChange={(event) => setDetail(event.target.value)}
            rows={2}
            value={detail}
          />
        </label>
      </div>

      {errorMessage ? (
        <p className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <div className="verification-actions">
        <button
          className="button button--primary button--large"
          disabled={busy}
          onClick={() => void submit()}
          type="button"
        >
          {labels.submit}
        </button>
        <button
          className="button button--ghost button--large"
          disabled={busy}
          onClick={() => setOpen(false)}
          type="button"
        >
          {labels.cancel}
        </button>
      </div>
    </div>
  );
}
