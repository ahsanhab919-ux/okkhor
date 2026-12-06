import { outboxHandlers } from "@/app/outbox/handlers";
import { isOutboxEnabled } from "@/app/outbox/relay-config";
import type {
  CommunityReport,
  CommunityReply,
  CommunityThread,
} from "@/src/modules/community/domain/community-types";
import { createLogger } from "@/src/modules/platform/infrastructure/logger";

/**
 * Composition-root helper: the community producers' **memory-mode fallback**.
 *
 * When the durable outbox is the delivery path (`isOutboxEnabled()` — a database is configured and
 * the relay is on), the producing repository already appended the event inside its domain
 * transaction, so these helpers are **no-ops** and the relay delivers (`transactional-outbox-
 * design.md` §5, §8). They matter only in memory-mode development and tests, where there is no
 * transaction to join: they dispatch the very same handler synchronously, and swallow a failure so a
 * best-effort notification never fails the moderation action it reports on.
 *
 * The handler bodies and copy live in exactly one place (`app/outbox/handlers.ts`), so the two paths
 * cannot drift.
 */

const log = createLogger("notifications.producer");

/** Runs the shared handler for `type` synchronously; a throw is logged and swallowed (best-effort). */
async function runBestEffort(type: string, payload: unknown): Promise<void> {
  const handler = outboxHandlers[type];

  if (handler === undefined) {
    return;
  }

  try {
    await handler(payload);
  } catch (error) {
    log.error("Best-effort notification failed.", { type }, error);
  }
}

/** Notifies a thread's author that their thread was hidden. A non-`hide` action notifies no one. */
export async function notifyThreadModeration(
  actorId: string,
  action: string,
  thread: CommunityThread,
): Promise<void> {
  if (isOutboxEnabled() || action !== "hide") {
    return;
  }

  await runBestEffort("community.thread_hidden", { threadId: thread.id, actorId });
}

/** Notifies a reply's author that their reply was hidden. A `restore` notifies no one. */
export async function notifyReplyModeration(
  actorId: string,
  action: string,
  reply: CommunityReply,
): Promise<void> {
  if (isOutboxEnabled() || action !== "hide") {
    return;
  }

  await runBestEffort("community.reply_hidden", { replyId: reply.id, actorId });
}

/** Notifies a report's reporter of the outcome. Any action other than resolve/dismiss notifies no one. */
export async function notifyReportOutcome(
  actorId: string,
  action: string,
  report: CommunityReport,
): Promise<void> {
  const isResolve = action === "resolve";
  const isDismiss = action === "dismiss";

  if (isOutboxEnabled() || (!isResolve && !isDismiss)) {
    return;
  }

  await runBestEffort(isResolve ? "community.report_resolved" : "community.report_dismissed", {
    reportId: report.id,
    actorId,
  });
}

/**
 * Notifies every member who is part of a thread — its author and the authors of its prior visible
 * replies — that a new reply was posted, excluding the replier (`reply-notifications-slice.md` §6, §7).
 */
export async function notifyNewReply(
  actorId: string,
  threadId: string,
  replyId: string,
): Promise<void> {
  if (isOutboxEnabled()) {
    return;
  }

  await runBestEffort("community.reply_posted", { threadId, replyId, actorId });
}
