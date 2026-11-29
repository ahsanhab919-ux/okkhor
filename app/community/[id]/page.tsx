import Link from "next/link";
import { notFound } from "next/navigation";
import React from "react";

import { getThread } from "@/src/modules/community/application/community-service";
import { canModerate } from "@/src/modules/community/domain/community-authorization";
import { CommunityError } from "@/src/modules/community/domain/community-errors";
import {
  ModerationControls,
  type ModerationControlsLabels,
} from "@/src/modules/community/ui/moderation-controls";
import { ReportControls, type ReportControlsLabels } from "@/src/modules/community/ui/report-controls";
import { ReplyForm, type ReplyFormLabels } from "@/src/modules/community/ui/reply-form";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../i18n";
import { getCommunityViewer } from "../../community-session";

export const dynamic = "force-dynamic";

type CommunityThreadPageProps = {
  params: Promise<{ id: string }>;
};

/** Resolves the member/moderator island copy for the thread surface, server-side. */
function buildIslandLabels(locale: Awaited<ReturnType<typeof getLocale>>): {
  reply: ReplyFormLabels;
  report: ReportControlsLabels;
  moderation: ModerationControlsLabels;
} {
  return {
    reply: {
      title: t(locale, "community.reply.title"),
      lead: t(locale, "community.reply.lead"),
      label: t(locale, "community.reply.label"),
      posting: t(locale, "community.reply.posting"),
      post: t(locale, "community.reply.post"),
      error: t(locale, "community.reply.error"),
    },
    report: {
      report: t(locale, "community.report.report"),
      reason: t(locale, "community.report.reason"),
      detail: t(locale, "community.report.detail"),
      submit: t(locale, "community.report.submit"),
      cancel: t(locale, "community.report.cancel"),
      confirmed: t(locale, "community.report.confirmed"),
      error: t(locale, "community.report.error"),
      reasons: {
        spam: t(locale, "community.report.reason.spam"),
        harassment: t(locale, "community.report.reason.harassment"),
        misinformation: t(locale, "community.report.reason.misinformation"),
        "off-topic": t(locale, "community.report.reason.offTopic"),
        other: t(locale, "community.report.reason.other"),
      },
    },
    moderation: {
      title: t(locale, "community.moderation.title"),
      hidden: t(locale, "community.moderation.hidden"),
      visible: t(locale, "community.moderation.visible"),
      note: t(locale, "community.moderation.note"),
      restore: t(locale, "community.moderation.restore"),
      hide: t(locale, "community.moderation.hide"),
      unlock: t(locale, "community.moderation.unlock"),
      lock: t(locale, "community.moderation.lock"),
      error: t(locale, "community.moderation.error"),
    },
  };
}

/**
 * The thread view. Stitch has no dedicated thread-detail screen, so this page carries the hub's
 * card language — a bordered lead post with the category pill and byline, then a replies feed —
 * rather than inventing a separate visual system.
 */
export default async function CommunityThreadPage({ params }: CommunityThreadPageProps) {
  const { id } = await params;
  const { thread, replies } = await getThread(id).catch((error: unknown) => {
    if (error instanceof CommunityError && error.code === "COMMUNITY_THREAD_NOT_FOUND") {
      notFound();
    }

    throw error;
  });

  const viewer = await getCommunityViewer();
  const moderator = viewer ? canModerate(viewer.user.roles) : false;
  const signedIn = Boolean(viewer);
  const locale = await getLocale();
  const labels = buildIslandLabels(locale);

  return (
    <div className="thread-page">
      <header className="thread-hero">
        <div className="thread-hero__meta">
          <Link className="pill" href={`/categories/${encodeURIComponent(thread.category)}`}>
            {thread.category}
          </Link>
          {thread.locked ? <span className="pill">{t(locale, "community.card.locked")}</span> : null}
          <span className="thread-hero__ago">
            {t(locale, "community.thread.started", { date: thread.createdAt.slice(0, 10) })}
          </span>
        </div>
        <h1 className="thread-hero__title">{thread.title}</h1>
        <Link className="inline-link" href="/community">
          {t(locale, "community.back")}
        </Link>
      </header>

      <article className="thread-post">
        <p>{thread.body}</p>
        {signedIn ? (
          <div className="thread-post__actions">
            <ReportControls id={thread.id} labels={labels.report} target="thread" />
          </div>
        ) : null}
      </article>

      {thread.locked ? (
        <p className="session-banner" role="status">
          {t(locale, "community.thread.lockedNotice")}
        </p>
      ) : null}

      <section className="thread-replies">
        <div className="thread-replies__head">
          <h2>{t(locale, "community.thread.repliesTitle")}</h2>
          <span className="thread-replies__count">{replies.length}</span>
        </div>
        {replies.length === 0 ? (
          <p>{t(locale, "community.thread.noReplies")}</p>
        ) : (
          <ul className="reply-list">
            {replies.map((reply) => (
              <li key={reply.id} className="reply-card">
                <span className="reply-card__meta">{reply.createdAt.slice(0, 10)}</span>
                <p>{reply.body}</p>
                <div className="reply-card__actions">
                  {signedIn ? (
                    <ReportControls id={reply.id} labels={labels.report} target="reply" />
                  ) : null}
                  {moderator ? (
                    <ModerationControls
                      id={reply.id}
                      labels={labels.moderation}
                      moderationState={reply.moderationState}
                      target="reply"
                    />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {thread.locked ? null : <ReplyForm labels={labels.reply} threadId={thread.id} />}

      {moderator ? (
        <ModerationControls
          id={thread.id}
          labels={labels.moderation}
          locked={thread.locked}
          moderationState={thread.moderationState}
          target="thread"
        />
      ) : null}
    </div>
  );
}
