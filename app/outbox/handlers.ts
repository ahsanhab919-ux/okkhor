import { z } from "zod";

import { notifyMember } from "@/app/notifications/notify-member";
import { getAnnouncementRepository } from "@/src/modules/communications/infrastructure/announcement-repository";
import { getCommunityRepository } from "@/src/modules/community/infrastructure/community-repository";
import { getContentRepository } from "@/src/modules/content/infrastructure/content-repository";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { getSessionRepository } from "@/src/modules/sessions/infrastructure/session-repository";
import {
  NOTIFICATION_FANOUT_CONCURRENCY,
  mapWithConcurrency,
} from "@/src/modules/platform/resilience/application/concurrency";
import { getVerificationRepository } from "@/src/modules/verification/infrastructure/verification-repository";

import type { OutboxHandler } from "./relay";

/** The page width the announcement broadcast reads the member roster in. */
const ANNOUNCEMENT_PAGE_SIZE = 200;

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

    await mapWithConcurrency([...recipientIds], NOTIFICATION_FANOUT_CONCURRENCY, (recipientId) =>
      notifyMember({
        actorId,
        recipientId,
        type: "reply_posted",
        title: "New reply in a discussion you're part of",
        body: "Someone replied to a community thread you're part of. Open it to catch up.",
        href: `/community/${threadId}`,
        dedupeKey: `reply_posted:${replyId}`,
      }),
    );
  },

  /**
   * A payment was confirmed and the membership activated (`transactional-outbox-design.md` §8).
   * There is no acting member — the paying member is the recipient — so no `actorId` is set and the
   * notice is delivered directly. The dedupe key carries the new `accessEndsAt`, so a relay retry of
   * the same activation is a no-op while a genuine renewal (a later window) notifies again.
   */
  "membership.activated": async (payload) => {
    const { userId, planLabel, accessEndsAt, planCode } = z
      .object({
        userId: z.string().min(1),
        planLabel: z.string().min(1),
        accessEndsAt: z.string().min(1).optional(),
        planCode: z.string().min(1).optional(),
      })
      .parse(payload);

    await notifyMember({
      recipientId: userId,
      type: "membership_activated",
      title: "Your membership is active",
      body: `Your ${planLabel} membership is now active. Enjoy the full archive.`,
      href: "/account/plan",
      dedupeKey: `membership_activated:${userId}:${accessEndsAt ?? planCode ?? "active"}`,
      params: { planLabel },
    });
  },

  /**
   * A scholar application was decided (`transactional-outbox-design.md` §8). The handler reads the
   * row for the applicant and the outcome; a decision on a vanished or non-decided row no-ops (R5).
   * The recipient is never messaged about their own decision — `notifyMember` suppresses an actor
   * equal to the recipient. The dedupe key carries the decision instant, so a relay replay is a
   * no-op while a later decision on an edited, resubmitted application notifies again.
   */
  "verification.decided": async (payload) => {
    const { applicationId, actorId, reviewedAt } = z
      .object({
        applicationId: z.string().min(1),
        actorId: z.string().min(1),
        reviewedAt: z.string().min(1).optional(),
      })
      .parse(payload);

    const application = await getVerificationRepository().getById(applicationId);

    if (!application) {
      return;
    }

    const isApproved = application.status === "approved";
    const isRejected = application.status === "rejected";

    if (!isApproved && !isRejected) {
      return;
    }

    await notifyMember({
      actorId,
      recipientId: application.applicantId,
      type: isApproved ? "verification_approved" : "verification_rejected",
      title: isApproved
        ? "Your scholar verification was approved"
        : "Your scholar verification was rejected",
      body: isApproved
        ? "An administrator approved your scholar verification. Your profile now shows the Scholar badge."
        : "An administrator reviewed your scholar verification and did not approve it. You can update and resubmit your application.",
      href: "/scholar-verify",
      dedupeKey: `${isApproved ? "verification_approved" : "verification_rejected"}:${application.id}:${application.reviewedAt ?? reviewedAt}`,
    });
  },

  /**
   * A research submission was reviewed (`transactional-outbox-design.md` §8). Only a `published`
   * (approved) or `changes_requested` decision notifies the author; the handler reads the row and
   * no-ops on a vanished row or one with no recorded author (R5). The dedupe key carries the decision
   * instant so a relay replay is a no-op while a later decision on a resubmitted item notifies again.
   */
  "content.review_decided": async (payload) => {
    const { itemId, actorId, reviewedAt } = z
      .object({
        itemId: z.string().min(1),
        actorId: z.string().min(1),
        reviewedAt: z.string().min(1).optional(),
      })
      .parse(payload);

    const item = await getContentRepository().getItemById(itemId);

    if (!item || !item.authorId) {
      return;
    }

    const isPublished = item.status === "published";
    const isChangesRequested = item.status === "changes_requested";

    if (!isPublished && !isChangesRequested) {
      return;
    }

    await notifyMember({
      actorId,
      recipientId: item.authorId,
      type: isPublished ? "content_approved" : "content_changes_requested",
      title: isPublished ? "Your submission was published" : "Changes were requested on your submission",
      body: isPublished
        ? "An editor approved and published your research submission. It now appears in the public archive."
        : "A reviewer requested changes to your research submission. Open it in the Studio to revise and resubmit.",
      href: isPublished ? `/content/${item.id}` : `/studio/${item.id}`,
      dedupeKey: `${isPublished ? "content_approved" : "content_changes_requested"}:${item.id}:${item.reviewedAt ?? reviewedAt}`,
    });
  },

  /**
   * A member confirmed their own RSVP (`transactional-outbox-design.md` §8). The recipient **is**
   * the acting member, so the notice is delivered directly and is never self-suppressed — it is a
   * self-confirmation, not a host messaging themselves. The `session_confirmed:<sessionId>:<memberId>`
   * dedupe key keeps it to at most one row per member per session, so every member who RSVPs going
   * is notified while a re-RSVP from the same member stays a no-op.
   */
  "session.confirmed": async (payload) => {
    const { sessionId, memberId } = z
      .object({ sessionId: z.string().min(1), memberId: z.string().min(1) })
      .parse(payload);

    await notifyMember({
      recipientId: memberId,
      type: "session_confirmed",
      title: "You're registered",
      body: "Your RSVP is confirmed. Open the session to see the time and join details.",
      href: `/sessions/${sessionId}`,
      dedupeKey: `session_confirmed:${sessionId}:${memberId}`,
    });
  },

  /**
   * A session was rescheduled (`transactional-outbox-design.md` §8). The handler reads the row for
   * its title and the going registrants, then notifies each except the acting host (`notifyMember`
   * also suppresses an actor equal to the recipient). The dedupe key carries the new `scheduledAt`,
   * so a relay replay or a repeat edit to the same time notifies no one twice.
   */
  "session.updated": async (payload) => {
    const { sessionId, actorId, scheduledAt } = z
      .object({
        sessionId: z.string().min(1),
        actorId: z.string().min(1),
        scheduledAt: z.string().min(1),
      })
      .parse(payload);

    const repository = getSessionRepository();
    const session = await repository.getSessionById(sessionId);

    if (!session) {
      return;
    }

    const rsvps = await repository.listRsvpsBySessionId(sessionId);
    const recipientIds = new Set(rsvps.filter((rsvp) => rsvp.status === "going").map((rsvp) => rsvp.memberId));
    recipientIds.delete(actorId);

    await mapWithConcurrency([...recipientIds], NOTIFICATION_FANOUT_CONCURRENCY, (recipientId) =>
      notifyMember({
        actorId,
        recipientId,
        type: "session_updated",
        title: "A journal-club session was rescheduled",
        body: `The session "${session.title}" is now scheduled for ${scheduledAt}.`,
        href: `/sessions/${sessionId}`,
        dedupeKey: `session_updated:${sessionId}:${scheduledAt}`,
        params: { title: session.title, scheduledAt },
      }),
    );
  },

  /**
   * A session was cancelled (`transactional-outbox-design.md` §8). The handler reads the row and the
   * going registrants and notifies each except the acting host. The `session_cancelled:<sessionId>`
   * dedupe key makes a repeat cancel notify no one twice.
   */
  "session.cancelled": async (payload) => {
    const { sessionId, actorId } = z
      .object({ sessionId: z.string().min(1), actorId: z.string().min(1) })
      .parse(payload);

    const repository = getSessionRepository();
    const session = await repository.getSessionById(sessionId);

    if (!session) {
      return;
    }

    const rsvps = await repository.listRsvpsBySessionId(sessionId);
    const recipientIds = new Set(rsvps.filter((rsvp) => rsvp.status === "going").map((rsvp) => rsvp.memberId));
    recipientIds.delete(actorId);

    await mapWithConcurrency([...recipientIds], NOTIFICATION_FANOUT_CONCURRENCY, (recipientId) =>
      notifyMember({
        actorId,
        recipientId,
        type: "session_cancelled",
        title: "A journal-club session was cancelled",
        body: `The session "${session.title}" was cancelled by its host.`,
        href: `/sessions/${sessionId}`,
        dedupeKey: `session_cancelled:${sessionId}`,
        params: { title: session.title },
      }),
    );
  },

  /**
   * An announcement was published (`transactional-outbox-design.md` §8). The handler reads the row
   * for its `segment`, `title`, and `body` (a vanished row or one no longer `published` no-ops, R5),
   * then fans out one `announcement` notification per recipient of that segment. The composing
   * administrator is a member too, so — unlike a host notifying others — this deliberately sets **no**
   * `actorId`: the `all` broadcast reaches the composer as well, and the `announcement:<id>` dedupe
   * key makes a reopen-then-republish idempotent (`broadcast-center-slice.md` §6, §8).
   */
  "communications.announcement_published": async (payload) => {
    const { announcementId } = z
      .object({ announcementId: z.string().min(1), actorId: z.string().min(1) })
      .parse(payload);

    const announcement = await getAnnouncementRepository().getAnnouncementById(announcementId);

    if (!announcement || announcement.status !== "published") {
      return;
    }

    // The audience is every member (`all`) or every member holding `scholar`. It is read one bounded
    // page at a time, so a large member base neither truncates the broadcast (the repository's old
    // `LIMIT 500` silently stopped at the 500 newest members) nor materialises the whole roster at
    // once; each page then fans out with bounded concurrency, so the handler cannot open one write
    // per recipient and exhaust the pool.
    for (let offset = 0; ; offset += ANNOUNCEMENT_PAGE_SIZE) {
      const page = await getAuthRepository().listUsersPage({
        limit: ANNOUNCEMENT_PAGE_SIZE,
        offset,
      });
      const recipients =
        announcement.segment === "scholars"
          ? page.filter((user) => user.roles.includes("scholar"))
          : page;

      await mapWithConcurrency(recipients, NOTIFICATION_FANOUT_CONCURRENCY, (recipient) =>
        notifyMember({
          recipientId: recipient.id,
          type: "announcement",
          title: announcement.title,
          body: announcement.body,
          href: "/notifications",
          dedupeKey: `announcement:${announcement.id}`,
        }),
      );

      if (page.length < ANNOUNCEMENT_PAGE_SIZE) {
        return;
      }
    }
  },

  /**
   * A new device signed in (`transactional-outbox-design.md` §8). The recipient is the member whose
   * account was accessed and there is no acting member, so no `actorId` is set and the notice is
   * delivered directly. The device id is the dedupe key, so a relay replay is a no-op while a
   * genuinely new device notifies again. A `security` notice is never muted (`D9`), so
   * `notifyMember`'s preference gate always delivers it.
   */
  "security.new_device": async (payload) => {
    const { userId, deviceId, deviceName } = z
      .object({
        userId: z.string().min(1),
        deviceId: z.string().min(1),
        deviceName: z.string(),
      })
      .parse(payload);

    await notifyMember({
      recipientId: userId,
      type: "security_new_device",
      title: "New sign-in to your account",
      body: `Your account was accessed from a new device (${deviceName}). If this was you, no action is needed; otherwise change your password now.`,
      href: "/account/security",
      dedupeKey: `security_new_device:${deviceId}`,
      params: { deviceName },
    });
  },

  /**
   * The member's password was changed (`transactional-outbox-design.md` §8, §12). The deciding
   * instant is carried in the payload and is never read from the clock here, so a relay retry mints
   * the same dedupe key and does not duplicate (`D4`). No `actorId` is set: the change is the
   * member's own action and the notice reports on their account.
   */
  "security.password_changed": async (payload) => {
    const { userId, changedAt } = z
      .object({ userId: z.string().min(1), changedAt: z.string().min(1) })
      .parse(payload);

    await notifyMember({
      recipientId: userId,
      type: "security_password_changed",
      title: "Your password was changed",
      body:
        "Your Okkhor password was changed and your other sessions were signed out. If this wasn't you, reset your password immediately.",
      href: "/account/security",
      dedupeKey: `security_password_changed:${userId}:${changedAt}`,
    });
  },

  /**
   * A password reset was requested (`transactional-outbox-design.md` §8, §12). The deciding instant
   * is carried in the payload so the dedupe key is stable across a relay retry (`D4`). No `actorId`
   * is set: the notice is about the member's own account.
   */
  "security.reset_requested": async (payload) => {
    const { userId, requestedAt } = z
      .object({ userId: z.string().min(1), requestedAt: z.string().min(1) })
      .parse(payload);

    await notifyMember({
      recipientId: userId,
      type: "security_reset_requested",
      title: "Password reset requested",
      body: "A password reset was requested for your account. If this wasn't you, you can safely ignore this message.",
      href: "/account/security",
      dedupeKey: `security_reset_requested:${userId}:${requestedAt}`,
    });
  },
};
