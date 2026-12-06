import { runOutboxHandlerBestEffort } from "@/app/outbox/dispatch-sync";
import { isOutboxEnabled } from "@/app/outbox/relay-config";
import type { ResearchItem } from "@/src/modules/content/domain/content-types";

/**
 * Composition-root helper: the content-review producer's **memory-mode fallback**.
 *
 * When the durable outbox is the delivery path (`isOutboxEnabled()`), the content repository already
 * appended the `content.review_decided` event inside the decision transaction and the relay
 * delivers, so this helper is a no-op (`transactional-outbox-design.md` §5, §8). It matters only in
 * memory-mode development and tests, where there is no transaction to join: it dispatches the very
 * same handler synchronously, and swallows a failure so a best-effort notification never fails the
 * decision it reports on.
 *
 * The handler body, copy, and dedupe key live in exactly one place (`app/outbox/handlers.ts`), so the
 * durable and in-memory paths cannot drift (`content-review-notifications-slice.md`).
 */
export async function notifyContentReviewDecision(actorId: string, item: ResearchItem): Promise<void> {
  if (isOutboxEnabled()) {
    return;
  }

  await runOutboxHandlerBestEffort("content.review_decided", {
    itemId: item.id,
    actorId,
    reviewedAt: item.reviewedAt,
  });
}
