import { randomUUID } from "node:crypto";

import { isDestinationSuppressed } from "@/src/modules/notifications/application/notification-suppression-service";
import { NotificationError } from "@/src/modules/notifications/domain/notification-errors";
import { suppressionAddressFor } from "@/src/modules/notifications/domain/notification-suppression";
import { listNotificationsSchema } from "@/src/modules/notifications/domain/notification-schemas";
import { categoryForType } from "@/src/modules/notifications/domain/notification-types";
import type {
  ComposeWeeklyDigestInput,
  CreateNotificationInput,
  CreateNotificationResult,
  ListNotificationsInput,
  ListNotificationsOptions,
  Notification,
  NotificationActor,
  WeeklyDigest,
  WeeklyDigestSection,
} from "@/src/modules/notifications/domain/notification-types";
import { isoWeekKey } from "@/src/modules/notifications/domain/notification-weeks";
import { getNotificationRepository } from "@/src/modules/notifications/infrastructure/notification-repository";
import type {
  NotificationChannel,
  NotificationDestination,
  NotificationMessage,
} from "@/src/modules/platform/domain/notification-types";
import { getNotificationChannels } from "@/src/modules/platform/infrastructure/notification-channel";
import { getEventPublisher, userChannel } from "@/src/modules/platform/infrastructure/redis-pubsub";

/**
 * Delivers a message through every resolved channel, isolating failures: a failing channel is
 * logged and never thrown, so it cannot stop another channel and never changes the caller's
 * response (`notifications-slice.md` §7, §9.2). A channel whose destination is **suppressed** — an
 * address that bounced or was complained about, or an administrator's own block — is skipped before
 * the send, so a known-bad contact point never reaches the gateway again. The suppression lookup is
 * best-effort: if the store cannot be read the send proceeds, so a store outage never silently
 * drops a legitimate message.
 */
async function deliverNotification(channels: NotificationChannel[], message: NotificationMessage) {
  if (channels.length === 0) {
    console.error("[notification] No delivery channel is configured; the message was not sent.");
    return;
  }

  await Promise.all(
    channels.map(async (channel) => {
      const target = suppressionAddressFor(channel.kind, message.destination);

      if (target) {
        try {
          if (await isDestinationSuppressed(target.channel, target.address)) {
            console.info(`[notification] ${channel.kind} delivery skipped for a suppressed destination.`);
            return;
          }
        } catch (error) {
          console.error("[notification] Suppression lookup failed; delivering anyway.", error);
        }
      }

      try {
        await channel.send(message);
      } catch (error) {
        console.error(`[notification] ${channel.kind} delivery failed.`, error);
      }
    }),
  );
}

/**
 * Creates a member notification: it **persists first** (so the inbox always has the outcome) and
 * then delivers **best-effort** — and only when the row was newly created, so a retried moderation
 * call neither re-notifies nor re-sends (`notifications-slice.md` §7, §9.2). Delivery is skipped
 * entirely when no `destination` could be resolved. A failed send is logged and swallowed, so the
 * producer's moderation action is never affected.
 */
export async function createNotification(input: CreateNotificationInput): Promise<CreateNotificationResult> {
  const result = await getNotificationRepository().createNotification({
    id: randomUUID(),
    recipientId: input.recipientId,
    type: input.type,
    category: categoryForType(input.type), // derived once, here — callers never pass it (`D8`)
    title: input.title,
    body: input.body,
    href: input.href,
    dedupeKey: input.dedupeKey,
    params: input.params,
    createdAt: new Date().toISOString(),
  });

  if (result.created) {
    if (input.destination) {
      await deliverNotification(getNotificationChannels(), {
        destination: input.destination,
        subject: result.notification.title,
        body: result.notification.body,
      });
    }

    // §4.6 — the unread badge updates live on the member's other devices. Best-effort, and only on
    // a genuinely new row, so a retried create never re-publishes.
    const unread = await getNotificationRepository().countUnread(input.recipientId);

    await getEventPublisher()
      .publish(userChannel(input.recipientId), {
        type: "unread-count",
        payload: { unread },
        occurredAt: new Date().toISOString(),
      })
      .catch(() => {});
  }

  return result;
}

/**
 * Normalizes the caller's list input through the schema (the clamped `limit`, the cursor edges, and
 * the two filters), then assembles the repository options. The cursor is only set when **both**
 * `beforeCreatedAt` and `beforeId` are present, so a half-supplied cursor is silently ignored.
 */
function toListOptions(input: ListNotificationsInput): ListNotificationsOptions {
  const parsed = listNotificationsSchema.parse({
    limit: input.limit,
    beforeCreatedAt: input.beforeCreatedAt,
    beforeId: input.beforeId,
    category: input.category,
    unread: input.unread,
  });

  return {
    limit: parsed.limit,
    cursor:
      parsed.beforeCreatedAt && parsed.beforeId
        ? { createdAt: parsed.beforeCreatedAt, id: parsed.beforeId }
        : undefined,
    category: parsed.category,
    unread: parsed.unread,
  };
}

/**
 * The acting member's inbox, newest first, capped at the clamped page size. The optional keyset
 * cursor (`beforeCreatedAt`/`beforeId`) resumes strictly after the previous page, and the optional
 * `category` and `unread` narrow the page server-side (`notifications-slice.md` §6).
 */
export async function listNotifications(
  actor: NotificationActor,
  input: ListNotificationsInput = {},
): Promise<Notification[]> {
  return getNotificationRepository().listNotifications(actor.id, toListOptions(input));
}

/**
 * Marks one of the acting member's notifications read. An unknown id **or** a notification that
 * belongs to another member raises the same `NOTIFICATION_NOT_FOUND` (404), so the endpoint is not
 * an existence oracle for other members' notifications (`notifications-slice.md` §6, §7).
 */
export async function markNotificationRead(actor: NotificationActor, id: string): Promise<Notification> {
  const existing = await getNotificationRepository().getNotificationById(id);

  if (!existing || existing.recipientId !== actor.id) {
    throw new NotificationError("Notification was not found.", "NOTIFICATION_NOT_FOUND", 404);
  }

  const updated = await getNotificationRepository().markNotificationRead(id, new Date().toISOString());

  return updated ?? existing;
}

/**
 * Hard-deletes one of the acting member's notifications — the inbox per-item dismiss. An unknown id
 * **or** a notification that belongs to another member raises the same `NOTIFICATION_NOT_FOUND`
 * (404), so the endpoint can neither delete nor probe another member's row (`notifications-slice.md`
 * §6, §7). Returns whether a row was actually removed.
 */
export async function dismissNotification(actor: NotificationActor, id: string): Promise<boolean> {
  const existing = await getNotificationRepository().getNotificationById(id);

  if (!existing || existing.recipientId !== actor.id) {
    throw new NotificationError("Notification was not found.", "NOTIFICATION_NOT_FOUND", 404);
  }

  return getNotificationRepository().deleteNotification(id);
}

/** Marks every unread notification of the acting member read; returns how many changed. */
export async function markAllNotificationsRead(actor: NotificationActor): Promise<number> {
  return getNotificationRepository().markAllNotificationsRead(actor.id, new Date().toISOString());
}

/**
 * The acting member's unread count — the number the workspace badge shows. Owner-scoped to the
 * actor; a purely read lookup (`notifications-slice.md` §4, `unread-badge-slice.md` §6.1).
 */
export async function countUnreadNotifications(actor: NotificationActor): Promise<number> {
  return getNotificationRepository().countUnread(actor.id);
}

/** `"1 item"` / `"3 items"` — a count with a pluralised noun. */
function pluralize(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** Joins phrases as a plain-English list: `"a"`, `"a and b"`, or `"a, b, and c"`. */
function joinPhrases(phrases: string[]): string {
  if (phrases.length <= 1) {
    return phrases[0] ?? "";
  }

  if (phrases.length === 2) {
    return `${phrases[0]} and ${phrases[1]}`;
  }

  return `${phrases.slice(0, -1).join(", ")}, and ${phrases[phrases.length - 1]}`;
}

/** Whether an ISO instant string belongs to `weekKey`; a missing or unparseable instant never does. */
function isInIsoWeek(instant: string | undefined, weekKey: string): boolean {
  if (!instant) {
    return false;
  }

  const parsed = new Date(instant);

  if (Number.isNaN(parsed.getTime())) {
    return false;
  }

  return isoWeekKey(parsed) === weekKey;
}

/**
 * Composes one member's weekly digest from the supplied week's activity. **Pure** — it depends only
 * on its inputs (no repository, no I/O), so it is unit-testable without a database
 * (`weekly-roundups-slice.md` §5, §8). It keeps only activity whose own instant
 * (`publishedAt`/`createdAt`/`scheduledAt`) falls in the same ISO week as `input.now`, builds exactly
 * three sections with **real** counts (never fabricated, `ADR-001`), and never throws — an empty week
 * yields a valid digest whose body is `"A quiet week in the archive."` (§3, §11).
 */
export function composeWeeklyDigest(input: ComposeWeeklyDigestInput): WeeklyDigest {
  const weekKey = isoWeekKey(input.now);
  const { activity } = input;

  const publishedCount = activity.publishedItems.filter((item) => isInIsoWeek(item.publishedAt, weekKey)).length;
  const threadCount = activity.threads.filter((thread) => isInIsoWeek(thread.createdAt, weekKey)).length;
  const replyCount = activity.replies.filter((reply) => isInIsoWeek(reply.createdAt, weekKey)).length;
  const sessionCount = activity.sessions.filter(
    (session) => session.status !== "cancelled" && isInIsoWeek(session.scheduledAt, weekKey),
  ).length;

  const communityCount = threadCount + replyCount;
  const sections: WeeklyDigestSection[] = [
    { heading: "Newly published research", count: publishedCount, href: "/archive" },
    { heading: "Community activity", count: communityCount, href: "/community" },
    { heading: "Journal club sessions", count: sessionCount, href: "/sessions" },
  ];

  const phrases: string[] = [];

  if (publishedCount > 0) {
    phrases.push(pluralize(publishedCount, "new item"));
  }

  if (communityCount > 0) {
    phrases.push(pluralize(communityCount, "community post"));
  }

  if (sessionCount > 0) {
    phrases.push(pluralize(sessionCount, "session"));
  }

  const href = sections.find((section) => section.count > 0)?.href ?? "/notifications";
  const body = phrases.length === 0 ? "A quiet week in the archive." : `${joinPhrases(phrases)} this week.`;

  return {
    weekKey,
    title: "Your weekly roundup",
    body,
    href,
    sections,
    params: { published: publishedCount, community: communityCount, sessions: sessionCount },
  };
}

/**
 * Persists one member's weekly digest through `createNotification` — the same persist-then-deliver
 * path every other outcome uses. The `dedupeKey` is `weekly_roundup:<weekKey>`, so the existing
 * `(recipientId, dedupeKey)` unique index makes a second run in the same ISO week a no-op for both
 * the row and the email (`weekly-roundups-slice.md` §5, §9.1, §9.3). `destination` is passed through
 * unchanged for delivery only; when it is `undefined` the row is still persisted and delivery is
 * skipped entirely — the "in-app only" path a member who muted email takes (§5, §9.3).
 */
export async function createWeeklyDigestNotification(input: {
  recipientId: string;
  digest: WeeklyDigest;
  destination?: NotificationDestination;
}): Promise<CreateNotificationResult> {
  return createNotification({
    recipientId: input.recipientId,
    type: "weekly_roundup",
    title: input.digest.title,
    body: input.digest.body,
    href: input.digest.href,
    dedupeKey: `weekly_roundup:${input.digest.weekKey}`,
    params: input.digest.params,
    destination: input.destination,
  });
}
