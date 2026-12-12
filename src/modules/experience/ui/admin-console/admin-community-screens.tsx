"use client";

import Link from "next/link";

import { ModerationControls } from "@/src/modules/community/ui/moderation-controls";
import { ReportTriageControls } from "@/src/modules/community/ui/report-triage-controls";

const REASON_LABELS: Record<string, string> = {
  spam: "Spam",
  harassment: "Harassment",
  misinformation: "Misinformation",
  "off-topic": "Off topic",
  other: "Other",
};

export type AdminCommunityThreadRow = {
  id: string;
  title: string;
  category: string;
  excerpt: string;
  moderationState: string;
  locked: boolean;
  replyCount: number;
  createdAt: string;
};

export type AdminCommunityReplyRow = {
  id: string;
  body: string;
  moderationState: string;
  createdAt: string;
};

export type AdminCommunityReportEntry = {
  reportId: string;
  reason: string;
  targetKind: "thread" | "reply";
  threadId: string;
  threadTitle: string;
  content: string;
  detail?: string;
  reporterId: string;
  createdAt: string;
  targetId: string;
  moderationState: string;
  locked: boolean;
};

/** The console's moderation queue (`/admin-console/community`): every thread, hidden ones included. */
export function AdminCommunityConsoleScreen({
  initialThreads,
}: {
  initialThreads: AdminCommunityThreadRow[];
}) {
  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            Moderation
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
            Community Queue
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Every thread in the archive — hidden and locked ones included. Open a thread to hide,
            lock, or review its replies.
          </p>
        </div>
        <Link
          href="/admin-console/community/reports"
          className="text-xs font-bold text-primary hover:underline self-start md:self-auto"
        >
          Reports
        </Link>
      </div>

      {initialThreads.length === 0 ? (
        <section className="p-10 rounded-2xl bg-surface-container border border-outline-variant/20 text-center text-sm text-on-surface-variant">
          No threads to moderate yet.
        </section>
      ) : (
        <div className="space-y-3">
          {initialThreads.map((thread) => (
            <article
              key={thread.id}
              className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[11px] font-bold uppercase">
                  {thread.category}
                </span>
                {thread.moderationState === "hidden" && (
                  <span className="px-2.5 py-0.5 rounded-full bg-error/15 text-error text-[11px] font-bold uppercase">
                    Hidden
                  </span>
                )}
                {thread.locked && (
                  <span className="px-2.5 py-0.5 rounded-full bg-tertiary/15 text-tertiary text-[11px] font-bold uppercase">
                    Locked
                  </span>
                )}
                <span className="text-[11px] text-on-surface-variant">
                  {thread.createdAt.slice(0, 10)}
                </span>
              </div>
              <h2 className="font-headline font-bold text-base text-on-surface mt-2">
                <Link
                  href={`/admin-console/community/${thread.id}`}
                  className="text-primary hover:underline"
                >
                  {thread.title}
                </Link>
              </h2>
              <p className="text-sm text-on-surface-variant mt-1">{thread.excerpt}</p>
              <p className="text-xs text-on-surface-variant mt-2">
                {thread.replyCount} {thread.replyCount === 1 ? "reply" : "replies"}
              </p>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

/** The report queue (`/admin-console/community/reports`): open reports with inline moderation. */
export function AdminCommunityReportsConsoleScreen({
  initialEntries,
}: {
  initialEntries: AdminCommunityReportEntry[];
}) {
  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
            Moderation
          </span>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
            Report Queue
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Open member reports, newest first, each with the reported content and the inline
            moderation controls.
          </p>
        </div>
        <Link
          href="/admin-console/community"
          className="text-xs font-bold text-primary hover:underline self-start md:self-auto"
        >
          Back to the queue
        </Link>
      </div>

      {initialEntries.length === 0 ? (
        <section className="p-10 rounded-2xl bg-surface-container border border-outline-variant/20 text-center text-sm text-on-surface-variant">
          No open reports.
        </section>
      ) : (
        <div className="space-y-4">
          {initialEntries.map((entry) => (
            <article
              key={entry.reportId}
              className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[11px] font-bold uppercase">
                  {REASON_LABELS[entry.reason] ?? entry.reason}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant text-[11px] font-bold uppercase">
                  {entry.targetKind === "reply" ? "Reply" : "Thread"}
                </span>
                <span className="text-[11px] text-on-surface-variant">
                  Reported {entry.createdAt.slice(0, 10)}
                </span>
              </div>

              <h2 className="font-headline font-bold text-base text-on-surface mt-2">
                <Link
                  href={`/admin-console/community/${entry.threadId}`}
                  className="text-primary hover:underline"
                >
                  {entry.threadTitle}
                </Link>
              </h2>

              <p className="text-sm text-on-surface mt-2">{entry.content}</p>
              {entry.detail ? (
                <p className="text-xs text-on-surface-variant mt-1">Report detail: {entry.detail}</p>
              ) : null}
              <p className="text-xs text-on-surface-variant mt-1">Reported by {entry.reporterId}</p>

              <div className="mt-4 space-y-3">
                {entry.targetKind === "reply" ? (
                  <ModerationControls
                    id={entry.targetId}
                    moderationState={entry.moderationState === "hidden" ? "hidden" : "visible"}
                    target="reply"
                  />
                ) : (
                  <ModerationControls
                    id={entry.targetId}
                    locked={entry.locked}
                    moderationState={entry.moderationState === "hidden" ? "hidden" : "visible"}
                    target="thread"
                  />
                )}

                <ReportTriageControls reportId={entry.reportId} />
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

/** A single moderated thread (`/admin-console/community/[id]`) with all of its replies. */
export function AdminCommunityThreadConsoleScreen({
  thread,
  replies,
  canModerate,
}: {
  thread: AdminCommunityThreadRow;
  replies: AdminCommunityReplyRow[];
  canModerate: boolean;
}) {
  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-[11px] font-bold uppercase">
              {thread.category}
            </span>
            {thread.moderationState === "hidden" && (
              <span className="px-2.5 py-0.5 rounded-full bg-error/15 text-error text-[11px] font-bold uppercase">
                Hidden
              </span>
            )}
            {thread.locked && (
              <span className="px-2.5 py-0.5 rounded-full bg-tertiary/15 text-tertiary text-[11px] font-bold uppercase">
                Locked
              </span>
            )}
          </div>
          <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-1.5">
            {thread.title}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Started {thread.createdAt.slice(0, 10)}
          </p>
        </div>
        <Link
          href="/admin-console/community"
          className="text-xs font-bold text-primary hover:underline self-start md:self-auto"
        >
          Back to the queue
        </Link>
      </div>

      <div className="space-y-4">
        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <p className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
            Thread
          </p>
          <p className="text-sm text-on-surface mt-2">{thread.excerpt}</p>
        </section>

        {canModerate ? (
          <ModerationControls
            id={thread.id}
            locked={thread.locked}
            moderationState={thread.moderationState === "hidden" ? "hidden" : "visible"}
            target="thread"
          />
        ) : null}

        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <h2 className="font-headline font-bold text-base text-on-surface">Replies</h2>
          {replies.length === 0 ? (
            <p className="text-sm text-on-surface-variant mt-2">No replies yet.</p>
          ) : (
            <ul className="mt-3 space-y-4">
              {replies.map((reply) => (
                <li
                  key={reply.id}
                  className="pt-4 border-t border-outline-variant/15 first:pt-0 first:border-t-0"
                >
                  <p className="text-sm text-on-surface">{reply.body}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <span className="text-xs text-on-surface-variant">
                      {reply.createdAt.slice(0, 10)}
                    </span>
                    {reply.moderationState === "hidden" && (
                      <span className="px-2 py-0.5 rounded-full bg-error/15 text-error text-[10px] font-bold uppercase">
                        Hidden
                      </span>
                    )}
                  </div>
                  {canModerate ? (
                    <div className="mt-3">
                      <ModerationControls
                        id={reply.id}
                        moderationState={reply.moderationState === "hidden" ? "hidden" : "visible"}
                        target="reply"
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
