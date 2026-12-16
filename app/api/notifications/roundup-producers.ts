import { MAX_CONTENT_PAGE_SIZE, listPublishedItems } from "@/src/modules/content/application/content-service";
import {
  MAX_COMMUNITY_PAGE_SIZE,
  listRecentReplies,
  listThreads,
} from "@/src/modules/community/application/community-service";
import { getNotificationDestinationById } from "@/src/modules/identity/application/auth-service";
import {
  composeWeeklyDigest,
  createWeeklyDigestNotification,
} from "@/src/modules/notifications/application/notification-service";
import type { WeeklyDigestActivity } from "@/src/modules/notifications/domain/notification-types";
import {
  mapWithConcurrency,
  NOTIFICATION_FANOUT_CONCURRENCY,
} from "@/src/modules/platform/resilience/application/concurrency";
import { listSessions } from "@/src/modules/sessions/application/session-service";
import { listWeeklyRoundupRecipients } from "@/src/modules/settings/application/settings-service";

/**
 * Composition-root producer for the weekly roundups digest (`weekly-roundups-slice.md` §5, §9.4).
 * It joins `settings`, `content`, `community`, `sessions`, `identity`, and `notifications` without
 * any of them importing another: every cross-module read happens here, and the `notifications`
 * module's only edge stays `platform` (`ADR-001`, `module-boundaries.md` §5, §6).
 *
 * The producer is **callable but unscheduled**: no cron, no route, no UI. `deliverWeeklyRoundups`
 * is the single documented hook the future `ADR-008` operational-calendar scheduler will call
 * (`weekly-roundups-slice.md` §4.1, §14).
 */

/** A sane upper bound for the week's session read, matching the other modules' list pages. */
const MAX_SESSIONS_PAGE_SIZE = 50;

/**
 * Resolves the platform-wide activity a digest is composed from — once per run, not once per
 * recipient. Every figure is a **real** count read from existing public reads; nothing is
 * fabricated (`ADR-001`, `weekly-roundups-slice.md` §3, §9.4).
 */
async function resolveWeekActivity(): Promise<WeeklyDigestActivity> {
  const [contentPage, threadPage, recentReplies, sessions] = await Promise.all([
    listPublishedItems({ limit: MAX_CONTENT_PAGE_SIZE }),
    listThreads({ limit: MAX_COMMUNITY_PAGE_SIZE }),
    listRecentReplies(MAX_COMMUNITY_PAGE_SIZE),
    listSessions({ limit: MAX_SESSIONS_PAGE_SIZE }),
  ]);

  return {
    publishedItems: contentPage.items.map((item) => ({
      id: item.id,
      title: item.title,
      publishedAt: item.publishedAt,
    })),
    threads: threadPage.threads.map((thread) => ({
      id: thread.id,
      title: thread.title,
      createdAt: thread.createdAt,
    })),
    replies: recentReplies.map((recent) => ({
      id: recent.reply.id,
      threadId: recent.reply.threadId,
      createdAt: recent.reply.createdAt,
    })),
    sessions: sessions.map((session) => ({
      id: session.id,
      title: session.title,
      scheduledAt: session.scheduledAt,
      status: session.status,
    })),
  };
}

/**
 * Delivers one `weekly_roundup` notification per opted-in member for the ISO week containing `now`,
 * and (only when the member's `emailDispatch` is `true`) a best-effort outbound email through the
 * resolved destination. Best-effort throughout: the activity read and the recipient lookup are
 * isolated, and each recipient's compose/send is isolated so a single failure never stops the others
 * — the same shape as `broadcastAnnouncement` (`broadcast-center-slice.md` §6, §12).
 *
 * **Idempotent by construction**: the digest's `dedupeKey` is `weekly_roundup:<weekKey>` and the
 * existing `(recipient_id, dedupe_key)` unique index makes a second run in the same ISO week a no-op
 * for both the row and the email; the next week produces a distinct row
 * (`weekly-roundups-slice.md` §5, §9.1, §9.3).
 */
export async function deliverWeeklyRoundups(
  now: Date = new Date(),
): Promise<{ attempted: number; created: number }> {
  let activity: WeeklyDigestActivity;
  let recipients: Awaited<ReturnType<typeof listWeeklyRoundupRecipients>>;

  try {
    [activity, recipients] = await Promise.all([resolveWeekActivity(), listWeeklyRoundupRecipients()]);
  } catch (error) {
    console.error("[notification] Failed to resolve the weekly-roundups inputs.", error);
    return { attempted: 0, created: 0 };
  }

  // The recipient set is the fan-out set: it must stay complete (a bound would silently drop a real
  // member's digest), so only the *concurrency* is capped — the same waiting bound the outbox
  // handlers use (spec D4/F-2, `mapWithConcurrency`).
  const results = await mapWithConcurrency(
    recipients,
    NOTIFICATION_FANOUT_CONCURRENCY,
    async (recipient) => {
      try {
        const digest = composeWeeklyDigest({ userId: recipient.userId, now, activity });
        // The in-app row is always written; `emailDispatch` only decides whether a destination is
        // resolved, so a member who muted email still gets an in-app digest (§5, §9.3).
        const destination = recipient.emailDispatch
          ? await getNotificationDestinationById(recipient.userId)
          : undefined;

        const result = await createWeeklyDigestNotification({
          recipientId: recipient.userId,
          digest,
          destination,
        });

        return result.created;
      } catch (error) {
        console.error("[notification] Failed to create a weekly roundup notification.", error);
        return false;
      }
    },
  );

  return {
    attempted: recipients.length,
    created: results.filter(Boolean).length,
  };
}
