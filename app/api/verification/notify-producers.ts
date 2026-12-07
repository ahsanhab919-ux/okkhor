import { runOutboxHandlerBestEffort } from "@/app/outbox/dispatch-sync";
import { isOutboxEnabled } from "@/app/outbox/relay-config";
import type { ScholarVerification } from "@/src/modules/verification/domain/verification-types";

/**
 * Composition-root helper: the verification producer's **memory-mode fallback**.
 *
 * When the durable outbox is the delivery path (`isOutboxEnabled()`), the verification repository
 * already appended the `verification.decided` event inside the decision transaction and the relay
 * delivers, so this helper is a no-op (`transactional-outbox-design.md` §5, §8). It matters only in
 * memory-mode development and tests, where there is no transaction to join: it dispatches the very
 * same handler synchronously, and swallows a failure so a best-effort notification never fails the
 * decision it reports on.
 *
 * The handler body, copy, and dedupe key live in exactly one place (`app/outbox/handlers.ts`), so the
 * durable and in-memory paths cannot drift (`verification-notifications-slice.md` §5, §7, §8).
 */
export async function notifyVerificationDecision(
  actorId: string,
  application: ScholarVerification,
): Promise<void> {
  if (isOutboxEnabled()) {
    return;
  }

  await runOutboxHandlerBestEffort("verification.decided", {
    applicationId: application.id,
    actorId,
    reviewedAt: application.reviewedAt,
  });
}
