# Transactional Outbox — Design

**Date:** 2026-12-07
**Status:** Proposed (design) — pending review
**Origin:** brainstorming on the distributed-systems gap analysis (Zachary Huang, "Give Me 40 Minutes, I'll Make Distributed Systems Click Forever", video `twJbNWJLEMg`); the "idempotency & delivery guarantees" chapter against the Okkhor codebase
**Related:** ADR-004 (PostgreSQL adopted), ADR-005 (Redis is cache/ephemeral only), ADR-008 (scheduling seam), [notifications-slice.md](../../architecture/notifications-slice.md) (the persist-first/best-effort producer model this replaces)

## 1. Context

Every member-facing notification today is produced by a **dual write**: a domain write commits in its
repository, and a composition-root helper then calls `createNotification` in a **separate** operation.

```
route → repo.write()  ── COMMIT ──►  producer.notify()  ──►  notifications row  ──►  email/SMS/redis
                       (its own op)   (a second op, best-effort, failure swallowed)
```

The gap is the window between the two. If the process dies, the request is cancelled, or the
`at-least-once` retry of the outer operation never happens, **the domain write is durable but its
notification intent is gone** — silently. The notification row is also fire-and-forget for delivery:
[notification-service.ts](../../../src/modules/notifications/application/notification-service.ts)
logs and swallows a failed send, with no retry.

Okkhor already has the pieces that make this cheap to fix:

- **Idempotent writes** — `(recipient_id, dedupe_key)` unique index + `ON CONFLICT DO NOTHING`, and
  delivery only when the row was newly created.
- **Repository-owned transactions** — e.g. `postgres-media-repository.createBatch` runs
  `BEGIN … COMMIT` (the pattern this design reuses).
- **A claim pattern** — the transcode runner already claims work with `FOR UPDATE SKIP LOCKED`.
- **An in-process scheduler seam** — `instrumentation.ts` `register()` boots background work.

What is missing is the textbook **transactional outbox**: record the *intent* to act in the same
transaction as the domain write, then act on it later, reliably.

## 2. Decisions

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | The outbox stores **domain events** (facts), not notification intents. | Generic (§3): a future webhook/analytics/cache consumer plugs in as a new `type` + handler with no schema change. An intent outbox would be notification-specific. |
| D2 | The **producing repository** appends the event inside its own transaction, via `withTransaction` + `appendOutboxEvent`. | Matches the repo-owned-transaction pattern already in `postgres-media-repository`; no `client` is threaded through use cases (avoids a ~24-repository refactor). |
| D3 | Delivery is **at-least-once**; handlers are idempotent through the existing `(recipient_id, dedupe_key)` index. | Proven in production today; no new idempotency mechanism needed. |
| D4 | The **deciding instant is carried in the event** (e.g. `reviewedAt`, `changedAt`). A handler never calls `new Date()` to build a dedupe key. | Otherwise a retry mints a new key and duplicates. Today `security.password_changed` derives its key from `new Date()`. |
| D5 | The relay claims rows with **`FOR UPDATE SKIP LOCKED`**; it is **multi-instance-safe without a distributed lock**. | Unlike the scheduler, two relays never claim the same row. Ordering is not guaranteed — acceptable, dedupe keys are per-item. |
| D6 | **Scheduler-generated** notifications (`membership_expiring`, `weekly_roundup`) are **unchanged**. | There is no domain row to be atomic with; they are already idempotent by dedupe key and re-run on their cadence. |
| D7 | `failed` is a **retained dead-letter terminal state**; `published` rows are pruned after 30 days. | An operator inspects/replays failures; published rows are write-once and only counted. |
| D8 | The relay runs as a **dedicated in-process loop**, not a second deployable. | Single-instance VPS today; the lowest-latency, lowest-ops option. Scaling out is already safe (D5). |

## 3. Goals / Non-goals

**Goals**

- A domain write and its outbox row commit or roll back **together**.
- The relay delivers at-least-once with retry/backoff and a dead-letter terminal state.
- Notification *behavior* is preserved exactly — same copy, dedupe keys, preference gating, endpoints.
- The seam is generic and reusable.

**Non-goals (this slice)**

- Distributed scheduler lock; read-replica routing; a generic `Idempotency-Key` HTTP header; UUID v7
  / explicit `version` columns; any webhook/analytics *consumer*; cross-event ordering guarantees;
  exactly-once semantics.

## 4. The `outbox_events` table

Follows the runbook's "add a new table" checklist, mirroring
[20261206000000_institutional_inquiries.cjs](../../../migrations/20261206000000_institutional_inquiries.cjs):
RLS enabled, a permissive `okkhor_app` policy, grants scoped to the runtime role, `anon`/`authenticated`
revoked. Timestamps are `timestamptz` (the normalized convention).

```sql
CREATE TABLE outbox_events (
  id           text PRIMARY KEY,                 -- app-generated UUID (as every other table)
  type         text NOT NULL,                    -- e.g. "community.thread_hidden"
  payload      jsonb NOT NULL,
  dedupe_key   text,                             -- nullable; unique when set → idempotent enqueue
  status       text NOT NULL DEFAULT 'pending',  -- pending | processing | published | failed
  attempts     integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  locked_at    timestamptz,                      -- set on claim; drives stuck-row reclaim
  last_error   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT outbox_events_status_check
    CHECK (status IN ('pending','processing','published','failed'))
);
CREATE UNIQUE INDEX outbox_events_dedupe_uidx
  ON outbox_events (dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX outbox_events_claim_idx
  ON outbox_events (available_at) WHERE status = 'pending';
```

## 5. The append seam

One new platform module, `src/modules/platform/infrastructure/outbox.ts`:

```ts
export type OutboxEventInput = { type: string; payload: unknown; dedupeKey?: string };

/** Appends one event on the caller's client — joins the caller's transaction. */
export async function appendOutboxEvent(client: PoolClient, event: OutboxEventInput): Promise<void>;

/** BEGIN / COMMIT / ROLLBACK / release — the seam for repositories that don't own one yet. */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T>;
```

`appendOutboxEvent` inserts with `ON CONFLICT DO NOTHING` (the partial unique index on `dedupe_key`
makes a repeated enqueue a no-op). A producing repository wraps its write and the append:

```ts
async hideThread(id, actorId) {
  return withTransaction(async (client) => {
    const { rowCount } = await client.query(
      "UPDATE community_threads SET hidden_at = now(), moderated_at = now() " +
      "WHERE id = $1 AND moderated_at IS NULL", [id]);
    if (rowCount === 0) return;                        // no-op write → emit nothing
    await appendOutboxEvent(client, {
      type: "community.thread_hidden",
      payload: { threadId: id, actorId },
      dedupeKey: `community.thread_hidden:${id}`,
    });
  });
}
```

Two invariants: **(a)** append only when the write changed state (`rowCount > 0`), so a replayed
no-op does not emit; **(b)** the event carries only the domain fact (ids + the deciding instant) —
recipient derivation and preference gating live in the handler.

## 6. Event model & handler registry

A single registry at the composition root maps `type → handler`, decoupled from the HTTP route:

```ts
// app/outbox/handlers.ts
export type OutboxHandler = (payload: unknown) => Promise<void>;

export const outboxHandlers: Record<string, OutboxHandler> = {
  "community.thread_hidden": async (p) => {
    const { threadId, actorId } = ThreadHidden.parse(p);   // zod-validated
    const { thread } = await getThread(threadId);
    await notifyMember({ actorId, recipientId: thread.authorId, type: "content_hidden", /* same copy */ });
  },
  // …
};
```

`notifyMember` is the existing producer body (destination lookup → `resolveNotificationDelivery` →
`createNotification`) lifted out of the routes into one shared helper. **Payloads are zod-validated**
at the boundary; a schema miss or an unknown `type` is classified `invalid` → straight to `failed`,
so a code/schema skew is visible rather than silently retried.

## 7. The relay loop

Started in [instrumentation.ts](../../../instrumentation.ts) beside the scheduler, behind the same
guard shape (`NEXT_RUNTIME === "nodejs"`, not `phase-production-build`, `OUTBOX_RELAY_ENABLED !== "false"`).
Own `setInterval` (default 2 s), `unref()`ed, single-in-flight re-entrancy guard.

**Claim** (disjoint batches; crash-safe reclaim folded in):

```sql
WITH claimed AS (
  SELECT id FROM outbox_events
  WHERE (status = 'pending'    AND available_at <= now())
     OR (status = 'processing' AND locked_at  <  now() - ($2 || ' ms')::interval)
  ORDER BY available_at, created_at
  LIMIT $1
  FOR UPDATE SKIP LOCKED
)
UPDATE outbox_events o
SET status = 'processing', locked_at = now(), attempts = o.attempts + 1, updated_at = now()
FROM claimed WHERE o.id = claimed.id
RETURNING o.id, o.type, o.payload, o.attempts, o.locked_at::text AS "claimToken";
```

**Dispatch** each row to `outboxHandlers[type]`:

- **success** → `status='published'`.
- **throw** → `invalid` (zod / unknown type) → `status='failed'` immediately; any other → `status='pending'`,
  `available_at = now() + backoff(attempts)`, `last_error = …`. Backoff = `min(5s · 2^(attempts-1), 15min)`
  + jitter; at `attempts >= OUTBOX_MAX_ATTEMPTS` → `status='failed'`.

Every terminal write is guarded by the **claim token**: the `locked_at` set on claim is returned as
`claimToken` and required back (`WHERE id = $1 AND locked_at = $2::timestamptz`). A worker whose lease
expired — and whose row was therefore reclaimed by another relay — matches zero rows and writes
nothing, so its stale outcome cannot overwrite the newer worker's result (`P1`).

A row stuck in `processing` (crash after claim) is reclaimed once its lease (`locked_at` older than
`OUTBOX_LEASE_MS`, default 60 s) expires — no reaper process.

## 8. Producer → event migration map

Copy, dedupe keys, and preference gating are preserved verbatim inside each handler. The route's
direct `createNotification` call is **deleted** as part of each migration.

| Domain write | Event `type` | Payload (ids + instant) | Notification dedupe key |
|---|---|---|---|
| community: hide thread | `community.thread_hidden` | `{threadId, actorId}` | `content_hidden:<threadId>` |
| community: hide reply | `community.reply_hidden` | `{replyId, actorId}` | `content_hidden:<replyId>` |
| community: report resolve | `community.report_resolved` | `{reportId, actorId}` | `report_resolved:<reportId>` |
| community: report dismiss | `community.report_dismissed` | `{reportId, actorId}` | `report_dismissed:<reportId>` |
| community: create reply | `community.reply_posted` | `{threadId, replyId, actorId}` | `reply_posted:<replyId>` |
| verification: decide | `verification.decided` | `{applicationId, actorId, reviewedAt}` | `verification_<status>:<applicationId>:<reviewedAt>` |
| content: review | `content.review_decided` | `{itemId, actorId, reviewedAt}` | `content_<outcome>:<itemId>:<reviewedAt>` |
| sessions: RSVP going | `session.confirmed` | `{sessionId, memberId}` | `session_confirmed:<sessionId>` |
| sessions: reschedule | `session.updated` | `{sessionId, actorId, scheduledAt}` | `session_updated:<sessionId>:<scheduledAt>` |
| sessions: cancel | `session.cancelled` | `{sessionId, actorId}` | `session_cancelled:<sessionId>` |
| communications: publish | `communications.announcement_published` | `{announcementId, actorId}` | `announcement:<announcementId>` |
| security: new device | `security.new_device` | `{userId, deviceId, deviceName}` | `security_new_device:<deviceId>` |
| security: password changed | `security.password_changed` | `{userId, changedAt}` | `security_password_changed:<userId>:<changedAt>` |
| security: reset requested | `security.reset_requested` | `{userId, requestedAt}` | `security_reset_requested:<userId>:<requestedAt>` |
| membership: activated | `membership.activated` | `{userId, planLabel, accessEndsAt?, planCode?}` | `membership_activated:<userId>:<accessEndsAt‖planCode‖"active">` |

Unchanged (D6): `membership_expiring`, `weekly_roundup`.

## 9. Config, observability, health, retention

**Env vars** (documented in `docs/configuration.md`, added to `scripts/check-env-parity.mjs`):
`OUTBOX_RELAY_ENABLED`, `OUTBOX_RELAY_INTERVAL_MS` (2000), `OUTBOX_RELAY_BATCH_SIZE` (25),
`OUTBOX_MAX_ATTEMPTS` (8), `OUTBOX_LEASE_MS` (60000).

**Observability:** one structured log line per event outcome (`id`, `type`, `attempt`, `outcome`,
`durationMs`).

**Health:** `/api/health/ready` gains an **informational** `outbox: { pending, oldestPendingAgeMs, failed }`.
It never flips `status` — a backlog is not un-readiness — but it makes a stuck relay visible to the
deploy smoke test and operators.

**Retention:** a `pg_cron` job (extending
[20261203220000_schedule_pg_cron_maintenance.cjs](../../../migrations/20261203220000_schedule_pg_cron_maintenance.cjs))
deletes `status='published'` rows older than 30 days. `failed` rows are never auto-deleted.

## 10. Testing

- **Unit (no DB):** backoff curve; error classification (`invalid`→`failed`, else retry); handler
  registry dispatch; payload zod rejection.
- **Postgres integration (`npm run test:postgres`):** `appendOutboxEvent` dedupe; `withTransaction`
  rollback removes both the domain write and the event; two concurrent claims get disjoint batches;
  retry-then-DLQ at `OUTBOX_MAX_ATTEMPTS`; stale-lease reclaim; success flips to `published`.
- **Behavior-preservation integration:** a migrated write (hide thread) yields the identical
  notification (same copy/dedupe) after a relay tick; a second relay run creates no duplicate; a
  simulated crash between commit and relay leaves the event `pending` and the notification appears
  on the next tick.
- **Migration up/down** (existing `tests/unit/*migration.test.ts` pattern).
- **Regression:** migrated producers no longer call `createNotification` directly (guards against
  double-notify); existing notification tests stay green.
- **Gate:** `typecheck`, `lint`, `test`, `build`, plus `test:postgres`.

## 11. Risks & mitigations

| # | Risk | Mitigation |
|---|------|------------|
| R1 | A migrated route keeps its direct `createNotification` → double-notify. | Each migration deletes the old call; a test asserts the producer no longer notifies directly. |
| R2 | Delivery latency becomes ~one relay interval. | Configurable (`OUTBOX_RELAY_INTERVAL_MS`); 2 s default; documented. |
| R3 | Payload/schema skew lands events in `failed`. | Health signal + a short ops note on inspecting/replaying `failed`. |
| R4 | Unbounded growth. | Published-row prune after 30 days (D7). |
| R5 | A handler that re-reads state (`getThread`) sees a row changed/vanished since emit. | Handlers tolerate a missing/updated row and no-op gracefully. |
| R6 | The append lengthens sensitive transactions (auth/payment). | One indexed insert on the existing connection; measured in the Postgres integration test. |

## 12. Rollout sequence

1. Migration: `outbox_events` (+ RLS/policy/grants) and the `pg_cron` prune.
2. Platform `outbox.ts` (`appendOutboxEvent`, `withTransaction`) + unit tests.
3. Relay loop + `app/outbox/handlers.ts` scaffold + instrumentation wiring + health field.
4. Migrate producers **one module at a time** (repository append → delete the route call → handler →
   behavior-preservation test): community → membership activation → verification → content → sessions
   → communications → security.
5. Four gates + `test:postgres`; commit at each module boundary.

## 13. Follow-ups (out of scope)

Distributed scheduler advisory-lock leader; read-replica routing (debt D4); generic `Idempotency-Key`
HTTP header; UUID v7 / `version` columns; wiring a first non-notification consumer (webhooks/analytics)
onto the now-generic outbox.
