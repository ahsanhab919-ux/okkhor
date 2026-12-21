"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { TurnstileWidget } from "@/src/modules/platform/ui/turnstile-widget";

import type { CommunityReply, CommunityThread } from "@/src/modules/community/domain/community-types";
import type {
  ModerationAction,
  ModerationState,
  ReportReason,
  ReportTargetType,
} from "@/src/modules/community/domain/community-types";
import type { ModerationControlsLabels } from "@/src/modules/community/ui/moderation-controls";
import type { ReplyFormLabels } from "@/src/modules/community/ui/reply-form";
import type { ReportControlsLabels } from "@/src/modules/community/ui/report-controls";

import { HeroFrame, PrimaryAction, SecondaryAction } from "../primitives";

/** The thread-surface chrome copy, resolved server-side (`ADR-002`). */
export type CommunityThreadLabels = {
  eyebrow: string;
  back: string;
  startedTemplate: string;
  locked: string;
  lockedNotice: string;
  repliesTitle: string;
  noReplies: string;
  /** The guest affordance shown in place of the reply form (the single-door gate). */
  replySignIn: string;
};

const REPORT_REASONS: ReportReason[] = ["spam", "harassment", "misinformation", "off-topic", "other"];

/**
 * The member report island, ported to `okhor-new` chrome. It posts to the unchanged
 * `/api/community/reports` and, on success, confirms inline — a report never changes what the member
 * sees (`member-reporting-slice.md` §6.1, §13 decision 3).
 */
function ReportControl({
  target,
  id,
  labels,
}: {
  target: ReportTargetType;
  id: string;
  labels: ReportControlsLabels;
}) {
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
        const payload = (await response.json().catch(() => undefined)) as
          | { error?: { message?: string } }
          | undefined;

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
      <p className="text-[11px] text-on-surface-variant inline-flex items-center gap-1.5" role="status">
        <span className="material-symbols-outlined text-base text-primary">check_circle</span>
        {labels.confirmed}
      </p>
    );
  }

  if (!open) {
    return (
      <button
        className="inline-flex items-center gap-1.5 text-[11px] font-bold text-on-surface-variant hover:text-error transition-colors"
        onClick={() => setOpen(true)}
        type="button"
      >
        <span className="material-symbols-outlined text-base">flag</span>
        {labels.report}
      </button>
    );
  }

  return (
    <div className="w-full p-4 rounded-2xl bg-surface-container-low border border-outline-variant/25 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-[11px] font-bold uppercase tracking-widest text-outline mb-1.5">
            {labels.reason}
          </span>
          <select
            className="w-full bg-surface-container border border-outline-variant/30 rounded-xl px-3 py-2 text-xs text-on-surface focus:outline-none focus:border-primary"
            name="reportReason"
            onChange={(event) => setReason(event.target.value as ReportReason)}
            value={reason}
          >
            {REPORT_REASONS.map((value) => (
              <option key={value} value={value}>
                {labels.reasons[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className="block text-[11px] font-bold uppercase tracking-widest text-outline mb-1.5">
            {labels.detail}
          </span>
          <textarea
            className="w-full bg-surface-container border border-outline-variant/30 rounded-xl px-3 py-2 text-xs text-on-surface resize-y focus:outline-none focus:border-primary"
            name="reportDetail"
            onChange={(event) => setDetail(event.target.value)}
            rows={2}
            value={detail}
          />
        </label>
      </div>

      {errorMessage ? (
        <p className="text-xs text-error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <button
          className="px-4 py-2 rounded-xl border border-outline-variant/40 bg-surface-container/60 text-xs font-bold text-on-surface hover:border-primary/60 hover:text-primary disabled:opacity-60"
          disabled={busy}
          onClick={() => void submit()}
          type="button"
        >
          {labels.submit}
        </button>
        <button
          className="px-4 py-2 rounded-xl text-xs font-bold text-on-surface-variant hover:text-on-surface"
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

/**
 * The reply island, ported to `okhor-new` chrome. It posts to the unchanged
 * `POST /api/community/threads/[id]/replies` and refreshes the server-rendered thread on success, so
 * the new reply appears in order.
 */
function ReplyForm({ threadId, labels }: { threadId: string; labels: ReplyFormLabels }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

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
        body: JSON.stringify({ body, ...(turnstileToken ? { turnstileToken } : {}) }),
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

      setBody("");
      setTurnstileToken(null);
      setTurnstileResetKey((k) => k + 1);
      router.refresh();
    } catch {
      setErrorMessage(labels.error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      className="p-5 rounded-2xl bg-surface-container border border-outline-variant/25 space-y-3"
      onSubmit={handleSubmit}
    >
      <div>
        <h2 className="font-headline font-bold text-base text-on-surface">{labels.title}</h2>
        <p className="text-xs text-on-surface-variant mt-0.5">{labels.lead}</p>
      </div>

      {errorMessage ? (
        <p className="text-xs text-error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <label className="block">
        <span className="block text-[11px] font-bold uppercase tracking-widest text-outline mb-1.5">
          {labels.label}
        </span>
        <textarea
          className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-3.5 py-2.5 text-sm text-on-surface resize-y focus:outline-none focus:border-primary"
          name="body"
          onChange={(event) => setBody(event.target.value)}
          required
          rows={4}
          value={body}
        />
      </label>

      <TurnstileWidget
        action="community_post"
        onToken={setTurnstileToken}
        resetKey={turnstileResetKey}
      />

      <div className="flex justify-end">
        <button
          className="inline-flex items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-colors hover:bg-primary-container disabled:opacity-60"
          disabled={submitting}
          type="submit"
        >
          {submitting ? labels.posting : labels.post}
        </button>
      </div>
    </form>
  );
}

/**
 * The moderator action island, ported to `okhor-new` chrome. It posts to the unchanged community
 * moderation endpoints and refreshes the server-rendered surface on success.
 */
function ModerationControl({
  target,
  id,
  moderationState,
  locked,
  labels,
}: {
  target: "thread" | "reply";
  id: string;
  moderationState: ModerationState;
  locked: boolean;
  labels: ModerationControlsLabels;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const hidden = moderationState === "hidden";
  const url =
    target === "thread"
      ? `/api/community/moderation/threads/${id}`
      : `/api/community/moderation/replies/${id}`;

  async function apply(action: ModerationAction) {
    if (busy) {
      return;
    }

    setBusy(true);
    setErrorMessage("");

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action, note: note.trim() || undefined }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => undefined)) as
          | { error?: { message?: string } }
          | undefined;

        setErrorMessage(payload?.error?.message || labels.error);
        return;
      }

      setNote("");
      router.refresh();
    } catch {
      setErrorMessage(labels.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="p-5 rounded-2xl bg-tertiary/5 border border-tertiary/25 space-y-3">
      <div className="flex items-center gap-2">
        <span className="material-symbols-outlined text-tertiary text-lg">gavel</span>
        <div>
          <h2 className="font-headline font-bold text-sm text-on-surface">{labels.title}</h2>
          <p className="text-[11px] text-on-surface-variant">
            {hidden ? labels.hidden : labels.visible}
          </p>
        </div>
      </div>

      {errorMessage ? (
        <p className="text-xs text-error" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <label className="block">
        <span className="block text-[11px] font-bold uppercase tracking-widest text-outline mb-1.5">
          {labels.note}
        </span>
        <textarea
          className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-3 py-2 text-xs text-on-surface resize-y focus:outline-none focus:border-primary"
          name="moderationNote"
          onChange={(event) => setNote(event.target.value)}
          rows={2}
          value={note}
        />
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          className="px-4 py-2 rounded-xl bg-surface-container-high border border-outline-variant/35 text-xs font-bold text-on-surface disabled:opacity-60"
          disabled={busy}
          onClick={() => void apply(hidden ? "restore" : "hide")}
          type="button"
        >
          {hidden ? labels.restore : labels.hide}
        </button>
        {target === "thread" ? (
          <button
            className="px-4 py-2 rounded-xl bg-tertiary/15 text-tertiary text-xs font-bold disabled:opacity-60"
            disabled={busy}
            onClick={() => void apply(locked ? "unlock" : "lock")}
            type="button"
          >
            {locked ? labels.unlock : labels.lock}
          </button>
        ) : null}
      </div>
    </section>
  );
}

/**
 * The `okhor-new` thread view. The shell supplies the chrome; this screen owns the lead post, the
 * replies feed, the reply/report islands, and the moderator controls. It carries the hub's card
 * language rather than inventing a separate visual system.
 */
export function CommunityThreadScreen({
  thread,
  replies,
  signedIn,
  moderator,
  labels,
  reportLabels,
  replyLabels,
  moderationLabels,
}: {
  thread: CommunityThread;
  replies: CommunityReply[];
  signedIn: boolean;
  moderator: boolean;
  labels: CommunityThreadLabels;
  reportLabels: ReportControlsLabels;
  replyLabels: ReplyFormLabels;
  moderationLabels: ModerationControlsLabels;
}) {
  const started = labels.startedTemplate.replace("{date}", thread.createdAt.slice(0, 10));

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <HeroFrame
        eyebrow={labels.eyebrow}
        lead={started}
        title={thread.title}
        actions={
          <>
            <Link
              className="px-2.5 py-0.5 rounded bg-primary/15 text-primary text-[11px] font-bold uppercase tracking-wide"
              href={`/categories/${encodeURIComponent(thread.category)}`}
            >
              {thread.category}
            </Link>
            {thread.locked ? (
              <span className="px-2.5 py-0.5 rounded bg-surface-container-high text-[11px] font-bold text-on-surface-variant">
                {labels.locked}
              </span>
            ) : null}
            <SecondaryAction href="/community">{labels.back}</SecondaryAction>
          </>
        }
      />

      <article className="p-6 rounded-3xl bg-surface-container border border-outline-variant/25 space-y-4">
        <p className="text-sm text-on-surface leading-relaxed whitespace-pre-wrap">{thread.body}</p>
        {signedIn ? (
          <div className="pt-3 border-t border-outline-variant/15">
            <ReportControl id={thread.id} labels={reportLabels} target="thread" />
          </div>
        ) : null}
      </article>

      {thread.locked ? (
        <p
          className="rounded-xl bg-surface-container-high border border-outline-variant/25 px-4 py-2.5 text-xs text-on-surface-variant"
          role="status"
        >
          {labels.lockedNotice}
        </p>
      ) : null}

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="font-headline text-lg font-extrabold text-on-surface">{labels.repliesTitle}</h2>
          <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-[11px] font-bold text-on-surface-variant">
            {replies.length}
          </span>
        </div>

        {replies.length === 0 ? (
          <p className="text-sm text-on-surface-variant">{labels.noReplies}</p>
        ) : (
          <ul className="space-y-3">
            {replies.map((reply) => (
              <li
                className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 space-y-2"
                key={reply.id}
              >
                <span className="text-[11px] text-outline">{reply.createdAt.slice(0, 10)}</span>
                <p className="text-sm text-on-surface leading-relaxed whitespace-pre-wrap">
                  {reply.body}
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-1">
                  {signedIn ? (
                    <ReportControl id={reply.id} labels={reportLabels} target="reply" />
                  ) : null}
                </div>
                {moderator ? (
                  <ModerationControl
                    id={reply.id}
                    labels={moderationLabels}
                    locked={false}
                    moderationState={reply.moderationState}
                    target="reply"
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {thread.locked ? null : signedIn ? (
        <ReplyForm labels={replyLabels} threadId={thread.id} />
      ) : (
        // The single-door gate: a guest may read the whole thread, but replying is a write, so they
        // are asked to sign in here — before typing — rather than failing on submit.
        <div className="p-5 rounded-2xl bg-surface-container border border-outline-variant/25 space-y-3">
          <div>
            <h2 className="font-headline font-bold text-base text-on-surface">{replyLabels.title}</h2>
            <p className="text-xs text-on-surface-variant mt-0.5">{replyLabels.lead}</p>
          </div>
          <PrimaryAction href={`/auth?next=${encodeURIComponent(`/community/${thread.id}`)}`}>
            <span className="material-symbols-outlined text-base">login</span>
            {labels.replySignIn}
          </PrimaryAction>
        </div>
      )}

      {moderator ? (
        <ModerationControl
          id={thread.id}
          labels={moderationLabels}
          locked={thread.locked}
          moderationState={thread.moderationState}
          target="thread"
        />
      ) : null}
    </div>
  );
}
