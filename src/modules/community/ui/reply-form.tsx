"use client";

import { useRouter } from "next/navigation";
import React, { useState } from "react";

/** The localized reply-form copy, resolved server-side and passed in as plain strings. */
export type ReplyFormLabels = {
  title: string;
  lead: string;
  label: string;
  posting: string;
  post: string;
  error: string;
};

/** English fallbacks, so a surface that has not threaded labels through still renders copy. */
const DEFAULT_LABELS: ReplyFormLabels = {
  title: "Add a reply",
  lead: "Keep the discussion constructive and on topic.",
  label: "Reply",
  posting: "Posting...",
  post: "Post reply",
  error: "The reply could not be posted.",
};

type ReplyFormProps = {
  threadId: string;
  labels?: ReplyFormLabels;
};

type ApiErrorShape = {
  error?: {
    message?: string;
  };
};

/**
 * The reply island. It posts to `POST /api/community/threads/[id]/replies` and refreshes the
 * server-rendered thread on success, so the new reply appears in order.
 */
export function ReplyForm({ threadId, labels = DEFAULT_LABELS }: ReplyFormProps) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) {
      return;
    }

    setSubmitting(true);
    setErrorMessage("");

    try {
      const response = await fetch(`/api/community/threads/${threadId}/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ body }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => undefined)) as ApiErrorShape | undefined;

        setErrorMessage(payload?.error?.message || labels.error);
        return;
      }

      setBody("");
      router.refresh();
    } catch {
      setErrorMessage(labels.error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="composer" onSubmit={handleSubmit}>
      <div className="composer__header">
        <h2>{labels.title}</h2>
        <p>{labels.lead}</p>
      </div>

      {errorMessage ? (
        <p className="session-banner session-banner--error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <label className="composer__field">
        <span className="composer__label">{labels.label}</span>
        <textarea
          className="composer__input composer__input--body"
          name="body"
          onChange={(event) => setBody(event.target.value)}
          required
          rows={4}
          value={body}
        />
      </label>

      <div className="composer__actions">
        <button
          className="button button--primary button--large composer__submit"
          disabled={submitting}
          type="submit"
        >
          {submitting ? labels.posting : labels.post}
        </button>
      </div>
    </form>
  );
}
