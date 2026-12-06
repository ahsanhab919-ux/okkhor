import { z } from "zod";

import { notifyMember } from "@/app/notifications/notify-member";
import { getCommunityRepository } from "@/src/modules/community/infrastructure/community-repository";

import type { OutboxHandler } from "./relay";

/**
 * The outbox handler registry — the `type → handler` map the relay dispatches through.
 *
 * It lives at the composition root so a handler can join modules without either importing the other:
 * a handler reads a domain row (here `community`) and calls `notifyMember` (which joins `identity`,
 * `notification-preferences`, and `notifications`). This is the same join the legacy producer helpers
 * performed *after* the route committed — now it runs after the **event** committed, at least once.
 *
 * Every payload is **zod-validated** at this boundary: a schema miss throws a `ZodError`, which the
 * relay classifies as terminal (`failed`) rather than retrying forever — a code/schema skew should be
 * visible, not silent. A handler tolerates a row changed or vanished since emit (`transactional-
 * outbox-design.md` §6, R5) by reading through the repository and no-op'ing on a miss.
 *
 * The copy, dedupe keys, and recipient derivation are preserved verbatim from the pre-outbox
 * producer helpers, so behavior is unchanged.
 */
export const outboxHandlers: Record<string, OutboxHandler> = {
  "community.thread_hidden": async (payload) => {
    const { threadId, actorId } = z
      .object({ threadId: z.string().min(1), actorId: z.string().min(1) })
      .parse(payload);

    const thread = await getCommunityRepository().getThreadById(threadId);

    if (!thread) {
      return;
    }

    await notifyMember({
      actorId,
      recipientId: thread.authorId,
      type: "content_hidden",
      title: "Your thread was hidden",
      body: "An administrator hid your thread in the community. Review the community guidelines before reposting.",
      href: "/community",
      dedupeKey: `content_hidden:${threadId}`,
    });
  },

  "community.reply_hidden": async (payload) => {
    const { replyId, actorId } = z
      .object({ replyId: z.string().min(1), actorId: z.string().min(1) })
      .parse(payload);

    const reply = await getCommunityRepository().getReplyById(replyId);

    if (!reply) {
      return;
    }

    await notifyMember({
      actorId,
      recipientId: reply.authorId,
      type: "content_hidden",
      title: "Your reply was hidden",
      body: "An administrator hid your reply in a community discussion. Review the community guidelines before replying again.",
      href: `/community/${reply.threadId}`,
      dedupeKey: `content_hidden:${replyId}`,
    });
  },

  "community.report_resolved": async (payload) => {
    const { reportId, actorId } = z
      .object({ reportId: z.string().min(1), actorId: z.string().min(1) })
      .parse(payload);

    const report = await getCommunityRepository().getReportById(reportId);

    if (!report) {
      return;
    }

    await notifyMember({
      actorId,
      recipientId: report.reporterId,
      type: "report_resolved",
      title: "Your report was resolved",
      body: "Thanks for flagging. An administrator reviewed your report and took action.",
      href: "/community",
      dedupeKey: `report_resolved:${reportId}`,
    });
  },

  "community.report_dismissed": async (payload) => {
    const { reportId, actorId } = z
      .object({ reportId: z.string().min(1), actorId: z.string().min(1) })
      .parse(payload);

    const report = await getCommunityRepository().getReportById(reportId);

    if (!report) {
      return;
    }

    await notifyMember({
      actorId,
      recipientId: report.reporterId,
      type: "report_dismissed",
      title: "Your report was dismissed",
      body: "Thanks for flagging. An administrator reviewed your report and found no action was needed.",
      href: "/community",
      dedupeKey: `report_dismissed:${reportId}`,
    });
  },

  "community.reply_posted": async (payload) => {
    const { threadId, replyId, actorId } = z
      .object({ threadId: z.string().min(1), replyId: z.string().min(1), actorId: z.string().min(1) })
      .parse(payload);

    const repository = getCommunityRepository();
    const thread = await repository.getThreadById(threadId);

    if (!thread) {
      return;
    }

    const replies = await repository.listRepliesByThreadId(threadId);
    const recipientIds = new Set<string>([thread.authorId, ...replies.map((reply) => reply.authorId)]);
    recipientIds.delete(actorId);

    await Promise.all(
      [...recipientIds].map((recipientId) =>
        notifyMember({
          actorId,
          recipientId,
          type: "reply_posted",
          title: "New reply in a discussion you're part of",
          body: "Someone replied to a community thread you're part of. Open it to catch up.",
          href: `/community/${threadId}`,
          dedupeKey: `reply_posted:${replyId}`,
        }),
      ),
    );
  },
};
