import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { getThread } from "@/src/modules/community/application/community-service";
import { CommunityError } from "@/src/modules/community/domain/community-errors";
import type { ModerationControlsLabels } from "@/src/modules/community/ui/moderation-controls";
import type { ReplyFormLabels } from "@/src/modules/community/ui/reply-form";
import type { ReportControlsLabels } from "@/src/modules/community/ui/report-controls";
import {
  CommunityThreadScreen,
  type CommunityThreadLabels,
} from "@/src/modules/experience/ui/consumer/community/community-thread-screen";
import { t, type Locale } from "@/src/modules/experience/i18n";

import { getCommunityViewer } from "../../../../community-session";
import { getLocaleFromParams } from "../../../../i18n";
import { ConsumerShellServer } from "../../../../consumer-shell-server";

export const dynamic = "force-dynamic";

type CommunityThreadPageProps = {
  params: Promise<{ id: string; locale: string }>;
};

/**
 * `getThread` is read by both the page and `generateMetadata` in one request; React's `cache`
 * dedupes the lookup so the thread page still performs a single thread read.
 */
const loadThread = cache(getThread);

export async function generateMetadata({
  params,
}: CommunityThreadPageProps): Promise<Metadata> {
  const { id } = await params;

  try {
    const { thread } = await loadThread(id);
    return {
      title: `${thread.title} · Okkhor`,
      description: thread.body.slice(0, 160),
    };
  } catch {
    return { title: "Discussion · Okkhor" };
  }
}

/** Resolves the member/moderator island copy for the thread surface, server-side (`ADR-002`). */
function buildIslandLabels(locale: Locale): {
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

/** Resolves the thread surface's own chrome copy (back link, started stamp, replies head). */
function buildThreadLabels(locale: Locale): CommunityThreadLabels {
  return {
    eyebrow: t(locale, "community.hero.eyebrow"),
    back: t(locale, "community.back"),
    startedTemplate: t(locale, "community.thread.started"),
    locked: t(locale, "community.card.locked"),
    lockedNotice: t(locale, "community.thread.lockedNotice"),
    repliesTitle: t(locale, "community.thread.repliesTitle"),
    noReplies: t(locale, "community.thread.noReplies"),
    replySignIn: t(locale, "community.reply.signIn"),
  };
}

/**
 * The thread view, in the `okhor-new` consumer shell. Stitch has no dedicated thread-detail screen,
 * so this carries the hub's card language — a bordered lead post with the category pill and byline,
 * then a replies feed — rather than inventing a separate visual system. The lead post, replies, and
 * report/reply/moderator islands post to the unchanged community endpoints.
 */
export default async function CommunityThreadPage({ params }: CommunityThreadPageProps) {
  const { id } = await params;
  const { thread, replies } = await loadThread(id).catch((error: unknown) => {
    if (error instanceof CommunityError && error.code === "COMMUNITY_THREAD_NOT_FOUND") {
      notFound();
    }

    throw error;
  });

  const [viewer, locale] = await Promise.all([getCommunityViewer(), getLocaleFromParams(params)]);
  const signedIn = Boolean(viewer);
  const islands = buildIslandLabels(locale);

  return (
    <ConsumerShellServer locale={locale}>
      {/* Staff never reach a member route (Task 11's edge gate), so no viewer of this page can
          moderate. The console keeps the real moderation surface (spec §6.1). */}
      <CommunityThreadScreen
        labels={buildThreadLabels(locale)}
        moderationLabels={islands.moderation}
        moderator={false}
        replies={replies}
        replyLabels={islands.reply}
        reportLabels={islands.report}
        signedIn={signedIn}
        thread={thread}
      />
    </ConsumerShellServer>
  );
}
