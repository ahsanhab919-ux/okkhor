"use client";

import React, { useState } from "react";

import type { FeedbackCategory } from "@/src/modules/feedback/domain/feedback-types";

type StatusTone = "neutral" | "success" | "error";

/** The localized feedback-form copy, resolved server-side and passed in as plain strings. */
export type FeedbackFormLabels = {
  statusDefault: string;
  categoryLabel: string;
  categoryBug: string;
  categoryFeature: string;
  categoryGeneral: string;
  categoryAccuracy: string;
  messageLabel: string;
  messagePlaceholder: string;
  emailLabel: string;
  emailPlaceholder: string;
  sending: string;
  send: string;
  note: string;
  statusSuccess: string;
  error: string;
};

/** English fallbacks, so a surface that has not threaded labels through still renders copy. */
const DEFAULT_LABELS: FeedbackFormLabels = {
  statusDefault: "Tell us what's on your mind; we read every note.",
  categoryLabel: "Feedback category",
  categoryBug: "Bug Report",
  categoryFeature: "Feature Suggestion",
  categoryGeneral: "General Comment",
  categoryAccuracy: "Content Accuracy",
  messageLabel: "Tell us what's on your mind...",
  messagePlaceholder: "Tell us what's on your mind...",
  emailLabel: "Email address (optional)",
  emailPlaceholder: "scholar@example.ok",
  sending: "Sending...",
  send: "Send feedback",
  note: "We typically respond to inquiries within 48 hours.",
  statusSuccess: "Thank you — your feedback is on its way to the archive team.",
  error: "Could not send your feedback.",
};

const CATEGORY_OPTIONS: {
  value: FeedbackCategory;
  labelKey: "categoryBug" | "categoryFeature" | "categoryGeneral" | "categoryAccuracy";
}[] = [
  { value: "bug", labelKey: "categoryBug" },
  { value: "feature", labelKey: "categoryFeature" },
  { value: "general", labelKey: "categoryGeneral" },
  { value: "accuracy", labelKey: "categoryAccuracy" },
];

/**
 * The `/feedback` island, aligned to the Stitch "Share Your Thoughts" screen. It is a `"use client"`
 * leaf holding the form's local state and posting to `POST /api/feedback`; the server renders it
 * with the member's own contact email prefilled (`feedback-slice.md` §7, §8).
 */
export function FeedbackForm({ initialEmail, labels = DEFAULT_LABELS }: { initialEmail?: string; labels?: FeedbackFormLabels }) {
  const [category, setCategory] = useState<FeedbackCategory>("general");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState(initialEmail ?? "");
  const [sending, setSending] = useState(false);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState(labels.statusDefault);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);

    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ category, message, email }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || labels.error);
      }

      setStatusTone("success");
      setStatusMessage(labels.statusSuccess);
      setMessage("");
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.error);
    } finally {
      setSending(false);
    }
  }

  const inputClass =
    "w-full bg-surface-container border border-outline-variant/30 rounded-xl px-3.5 py-2.5 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary";
  const labelClass = "block text-[11px] font-bold uppercase tracking-widest text-outline mb-1.5";
  const statusClass =
    statusTone === "error"
      ? "rounded-xl bg-error/10 border border-error/30 px-4 py-2.5 text-xs text-error"
      : statusTone === "success"
        ? "rounded-xl bg-primary/10 border border-primary/30 px-4 py-2.5 text-xs text-primary"
        : "text-sm text-on-surface-variant";

  return (
    <form
      className="p-6 sm:p-8 rounded-3xl bg-surface-container border border-outline-variant/25 space-y-5 max-w-2xl"
      onSubmit={handleSubmit}
    >
      <label className="block">
        <span className={labelClass}>{labels.categoryLabel}</span>
        <select
          className={inputClass}
          name="feedback-category"
          onChange={(event) => setCategory(event.target.value as FeedbackCategory)}
          value={category}
        >
          {CATEGORY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {labels[option.labelKey]}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className={labelClass}>{labels.messageLabel}</span>
        <textarea
          className={`${inputClass} resize-y`}
          name="feedback-message"
          onChange={(event) => setMessage(event.target.value)}
          placeholder={labels.messagePlaceholder}
          rows={6}
          value={message}
        />
      </label>

      <label className="block">
        <span className={labelClass}>{labels.emailLabel}</span>
        <input
          className={inputClass}
          name="feedback-email"
          onChange={(event) => setEmail(event.target.value)}
          placeholder={labels.emailPlaceholder}
          type="email"
          value={email}
        />
      </label>

      <p className={statusClass} role={statusTone === "error" ? "alert" : "status"}>
        {statusMessage}
      </p>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          className="px-4 py-2.5 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold shadow-md shadow-primary/15 disabled:opacity-60"
          disabled={sending}
          type="submit"
        >
          {sending ? labels.sending : labels.send}
        </button>
        <span className="text-xs text-on-surface-variant">{labels.note}</span>
      </div>
    </form>
  );
}
