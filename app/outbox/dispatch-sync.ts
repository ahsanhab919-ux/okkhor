import { createLogger } from "@/src/modules/platform/infrastructure/logger";

import { outboxHandlers } from "./handlers";

/**
 * The producer routes' **memory-mode fallback**: run the shared outbox handler for `type`
 * synchronously, swallowing any throw (best-effort).
 *
 * When the durable outbox is the delivery path (`isOutboxEnabled()`), the producing repository has
 * already appended the event inside its domain transaction, so the producer route calls this only
 * to no-op — the relay delivers. It matters in memory-mode development and tests, where there is no
 * transaction to join: the handler runs in-process, so the historical synchronous behaviour is
 * preserved. The handler bodies and copy live in exactly one place (`app/outbox/handlers.ts`), so
 * the durable and in-memory paths cannot drift (`transactional-outbox-design.md` §5, §8).
 */

const log = createLogger("notifications.producer");

export async function runOutboxHandlerBestEffort(type: string, payload: unknown): Promise<void> {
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
