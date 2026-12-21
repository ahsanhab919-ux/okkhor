"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { TurnstileWidget } from "@/src/modules/platform/ui/turnstile-widget";

import { AccountBanner, HeroFrame } from "../primitives";

const DEFAULT_CATEGORY = "General";

/** The create-thread form copy, resolved server-side and passed as plain strings (`ADR-002`). */
export type CommunityComposerFormLabels = {
  title: string;
  titlePlaceholder: string;
  category: string;
  categoryAria: string;
  suggestedAria: string;
  categoryPlaceholder: string;
  body: string;
  bodyPlaceholder: string;
  cancel: string;
  posting: string;
  post: string;
  error: string;
};

/**
 * The `okhor-new` create-thread screen. The shell supplies the chrome; this screen owns the hero and
 * the composer. It posts to the unchanged `POST /api/community/threads` and, on success, sends the
 * member to the new thread — the server stamps the author from the session. The category stays free
 * text; the chips are only suggestions drawn from the live category index, so a member can always
 * name a new domain.
 */
export function CommunityComposerScreen({
  backLabel,
  suggestedCategories,
  heroEyebrow,
  heroTitle,
  heroLead,
  labels,
}: {
  backLabel: string;
  suggestedCategories: string[];
  heroEyebrow: string;
  heroTitle: string;
  heroLead: string;
  labels: CommunityComposerFormLabels;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState(DEFAULT_CATEGORY);
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const categoryOptions = Array.from(new Set([DEFAULT_CATEGORY, ...suggestedCategories])).slice(0, 6);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) {
      return;
    }

    setSubmitting(true);
    setErrorMessage("");

    try {
      const response = await fetch("/api/community/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          title,
          body,
          category,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => undefined)) as
          | { error?: { message?: string } }
          | undefined;

        setErrorMessage(payload?.error?.message || labels.error);
        setTurnstileToken(null);
        setTurnstileResetKey((k) => k + 1);
        return;
      }

      const payload = (await response.json()) as { thread: { id: string } };

      router.push(`/community/${payload.thread.id}`);
      router.refresh();
    } catch {
      setErrorMessage(labels.error);
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    "w-full bg-surface-container border border-outline-variant/30 rounded-xl px-3.5 py-2.5 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary";

  return (
    <div className="max-w-3xl mx-auto">
      <HeroFrame eyebrow={heroEyebrow} title={heroTitle} lead={heroLead} />
      <Link
        href="/community"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline my-4"
      >
        <span className="material-symbols-outlined text-base">arrow_back</span>
        {backLabel}
      </Link>

      <form
        className="p-6 sm:p-8 rounded-3xl bg-surface-container border border-outline-variant/25 space-y-5"
        onSubmit={handleSubmit}
      >
        {errorMessage ? <AccountBanner tone="error">{errorMessage}</AccountBanner> : null}

        <label className="block">
          <span className="block text-[11px] font-bold uppercase tracking-widest text-outline mb-1.5">
            {labels.title}
          </span>
          <input
            className={`${inputClass} font-headline text-base font-bold`}
            name="title"
            onChange={(event) => setTitle(event.target.value)}
            placeholder={labels.titlePlaceholder}
            required
            value={title}
          />
        </label>

        <div>
          <span className="block text-[11px] font-bold uppercase tracking-widest text-outline mb-1.5">
            {labels.category}
          </span>
          <div aria-label={labels.suggestedAria} className="flex flex-wrap gap-2 mb-2" role="group">
            {categoryOptions.map((option) => (
              <button
                aria-pressed={option === category}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                  option === category
                    ? "bg-primary text-on-primary border-primary"
                    : "bg-surface-container-high border-outline-variant/35 text-on-surface-variant hover:border-outline"
                }`}
                key={option}
                onClick={() => setCategory(option)}
                type="button"
              >
                {option}
              </button>
            ))}
          </div>
          <input
            aria-label={labels.categoryAria}
            className={inputClass}
            name="category"
            onChange={(event) => setCategory(event.target.value)}
            placeholder={labels.categoryPlaceholder}
            value={category}
          />
        </div>

        <label className="block">
          <span className="block text-[11px] font-bold uppercase tracking-widest text-outline mb-1.5">
            {labels.body}
          </span>
          <textarea
            className={`${inputClass} resize-y`}
            name="body"
            onChange={(event) => setBody(event.target.value)}
            placeholder={labels.bodyPlaceholder}
            required
            rows={8}
            value={body}
          />
        </label>

        <TurnstileWidget
          action="community_post"
          onToken={setTurnstileToken}
          resetKey={turnstileResetKey}
        />

        <div className="flex items-center justify-end gap-3 pt-2">
          <Link
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-on-surface-variant hover:text-on-surface"
            href="/community"
          >
            {labels.cancel}
          </Link>
          <button
            className="inline-flex items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-colors hover:bg-primary-container disabled:opacity-60"
            disabled={submitting}
            type="submit"
          >
            {submitting ? labels.posting : labels.post}
          </button>
        </div>
      </form>
    </div>
  );
}
