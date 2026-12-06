/**
 * The domain-neutral shape a producing module appends to the outbox.
 *
 * It lives in `platform/domain` (not beside the Postgres adapter) so a module's **domain** types can
 * reference it without importing infrastructure — e.g. a repository method that appends the event
 * inside its own transaction. The Postgres adapter (`platform/infrastructure/outbox.ts`) re-exports
 * this type, so every caller has one import surface.
 */
export type OutboxEventInput = {
  /** A domain fact, e.g. `community.thread_hidden`. Selects the handler. */
  type: string;
  /** The payload the handler consumes — ids and the deciding instant, never a derived recipient. */
  payload: unknown;
  /** A stable key; a repeated enqueue with the same key is a no-op (idempotent enqueue). */
  dedupeKey?: string;
};
