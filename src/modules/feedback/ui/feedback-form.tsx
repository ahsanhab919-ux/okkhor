"use client";

import React, { useState } from "react";

import type { FeedbackCategory } from "@/src/modules/feedback/domain/feedback-types";

type StatusTone = "neutral" | "success" | "error";

const CATEGORY_OPTIONS: { value: FeedbackCategory; label: string }[] = [
  { value: "bug", label: "Bug Report" },
  { value: "feature", label: "Feature Suggestion" },
  { value: "general", label: "General Comment" },
  { value: "accuracy", label: "Content Accuracy" },
];

/**
 * The `/feedback` island, aligned to the Stitch "Share Your Thoughts" screen. It is a `"use client"`
 * leaf holding the form's local state and posting to `POST /api/feedback`; the server renders it
 * with the member's own contact email prefilled (`feedback-slice.md` §7, §8).
 */
export function FeedbackForm({ initialEmail }: { initialEmail?: string }) {
  const [category, setCategory] = useState<FeedbackCategory>("general");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState(initialEmail ?? "");
  const [sending, setSending] = useState(false);
  const [statusTone, setStatusTone] = useState<StatusTone>("neutral");
  const [statusMessage, setStatusMessage] = useState("Tell us what's on your mind; we read every note.");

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
        throw new Error(payload.error?.message || "Could not send your feedback.");
      }

      setStatusTone("success");
      setStatusMessage("Thank you — your feedback is on its way to the archive team.");
      setMessage("");
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : "Could not send your feedback.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="feedback-form" onSubmit={handleSubmit}>
      <label className="feedback-form__field">
        <span className="feedback-form__label">Feedback category</span>
        <select
          name="feedback-category"
          onChange={(event) => setCategory(event.target.value as FeedbackCategory)}
          value={category}
        >
          {CATEGORY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <label className="feedback-form__field">
        <span className="feedback-form__label">Tell us what&rsquo;s on your mind...</span>
        <textarea
          name="feedback-message"
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Tell us what's on your mind..."
          rows={6}
          value={message}
        />
      </label>

      <label className="feedback-form__field">
        <span className="feedback-form__label">Email address (optional)</span>
        <input
          name="feedback-email"
          onChange={(event) => setEmail(event.target.value)}
          placeholder="scholar@example.ok"
          type="email"
          value={email}
        />
      </label>

      <p className={`auth-status auth-status--${statusTone}`} role={statusTone === "error" ? "alert" : "status"}>
        {statusMessage}
      </p>

      <div className="feedback-form__actions">
        <button className="button button--primary" disabled={sending} type="submit">
          {sending ? "Sending..." : "Send feedback"}
        </button>
        <span className="feedback-form__note">We typically respond to inquiries within 48 hours.</span>
      </div>
    </form>
  );
}
