# Weekly Roundups Slice

- Status: `Implemented` (producer delivered; the ADR-008 scheduler now calls its hook; §4.1, §14)
- Related ADRs: `ADR-001` (Modular Monolith), `ADR-004` (Persistence Driver Selection), `ADR-008` (Calendar-Aware Predictive Operations — the scheduler this slice was **gated on**)
- Related slice notes: `settings-slice.md` (the persisted `weeklyRoundups` flag), `notifications-slice.md` (the inbox and delivery fan-out this slice reuses), `broadcast-center-slice.md` (the fan-out precedent), `operational-calendar.md` + `docs/runbooks/regional-readiness.md` (the ADR-008 scheduler model), `unread-badge-slice.md`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessor: [community-ranking-slice.md](community-ranking-slice.md) (the twenty-eighth product slice)

## 1. Purpose

The settings slice shipped a persisted **`weeklyRoundups`** preference — one column in
`member_preferences`, exposed on `/settings` and round-tripped through `PATCH /api/settings`
([settings-slice.md](settings-slice.md) §5, §6, §9). Its default is **off**
(`DEFAULT_WEEKLY_ROUNDUPS = false` in
`src/modules/settings/domain/settings-config.ts`), so a member **opts in**.

The preference has no producer. Nothing reads it, and no weekly digest is ever composed or sent.
The settings slice says so explicitly:

> "**preference-driven notification suppression** — the notification toggles persist a member's
> intent, but the `notifications` producers **do not yet** read them (muting a type is a follow-up
> that must join `notifications`, deferred per [notifications-slice.md](notifications-slice.md)
> §4)." (settings-slice.md §4)

and the notifications slice deferred the digest itself:

> "**email digests, batching, or scheduled summaries** — each event sends immediately; batching
> needs a scheduler (`ADR-008`) and is deferred." (notifications-slice.md §4)

This document is the design/architecture note and Definition of Ready for **workstream W1.1 — the
weekly roundups digest producer** — which finally gives the `weeklyRoundups` preference real
backing:

- a **per-member weekly digest** — a single in-app notification row (and, when the member has not
  muted email, an outbound email) summarising the week's activity;
- the digest is **opt-in only** (default off) and **honours `emailDispatch`** — a member who muted
  email receives the **in-app row only**;
- it is a **widening of the existing `notifications` module** — no new module, no new table, and
  **no new HTTP endpoint**;
- it is composed at the composition root from reads that already exist (`content`, `community`,
  `sessions`) and delivered through the existing `createNotification` path.

**Hard constraint (now satisfied) — this slice was gated on the W2 operational-calendar scheduler.**
A weekly digest needs a recurring job. When this slice was written there was **no scheduler in the
repository**: no `cron` dependency, no route-level schedule, and model `ADR-008` deliberately *did
not* build a scheduler yet ([operational-calendar.md](operational-calendar.md) §7: "no scheduler,
recurrence materializer, or notification channel"). The W2 scheduler has since landed
(`app/scheduler/recurring-job-runner.ts` + `app/scheduler/scheduled-jobs.ts`, started from
`instrumentation.ts`), and the `weekly-roundups` job calls the producer's idempotent hook once per
ISO week. The gate is therefore closed (§4.1, §13).

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

### 1.1 Implementation record (W1.1 producer + scheduler)

The producer has been implemented and delivered, and the W2 `ADR-008` scheduler now calls its hook
on a weekly cadence (§4.1, §14). Delivered:

- `isoWeekKey(instant)` in `src/modules/notifications/domain/notification-weeks.ts` (the ISO-8601
  week key).
- `"weekly_roundup"` on the `NotificationType` union plus the `WeeklyDigestSection`,
  `WeeklyDigestActivity`, `WeeklyDigest`, and `ComposeWeeklyDigestInput` types in
  `src/modules/notifications/domain/notification-types.ts`.
- `composeWeeklyDigest` (pure) and `createWeeklyDigestNotification` in
  `src/modules/notifications/application/notification-service.ts`; `createNotification` is reused
  unchanged.
- `listWeeklyRoundupRecipients` across the `settings` module (application service, in-memory store,
  and the parameter-free PostgreSQL enumeration) — the only new persistence read, with **no** schema
  change.
- The composition-root producer and single idempotent hook `deliverWeeklyRoundups(now)` in
  `app/api/notifications/roundup-producers.ts`, joining `settings`, `content`, `community`,
  `sessions`, `identity`, and `notifications` with no new module edge.
- A `weekly_roundup` label in every exhaustive `Record<NotificationType, …>` map
  (`app/admin/communications/page.tsx`, `src/modules/notifications/ui/notification-list.tsx`).
- Unit and integration tests covering the week key, compose, opt-in filter, idempotency, the
  `emailDispatch` mute, and per-member isolation.

**Scheduler (W2) — delivered.** The remaining gap named above is closed:

- `app/scheduler/recurring-job-runner.ts` — the minimal in-repo recurring-job runner. It owns
  **cadence only**: a fixed tick, a per-job minimum-interval guard, no overlap of the same job, and
  per-job failure isolation (a failing job is logged and swallowed, never aborting the tick). Its
  last-attempt map is **process-local and resets on restart** — it is never a correctness guarantee.
- `app/scheduler/scheduled-jobs.ts` — the composition-root schedule: a single `weekly-roundups` job
  on a one-ISO-week interval (`ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000`) that calls the producer's
  hook `deliverWeeklyRoundups(now)`.
- `instrumentation.ts` — the composition root that starts the runner once per server boot. The whole
  start sits behind one positive guard whose first term is `process.env.NEXT_RUNTIME === "nodejs"`
  (so the edge compilation folds it to `false` and never pulls the Node-only producer graph), and is
  skipped during the production build phase and when `OPERATIONAL_SCHEDULER_ENABLED === "false"`.
- Unit tests for the runner (interval guard, no-overlap, failure isolation, `stop()`, manual `tick()`,
  no timer when there are no jobs) and an integration test driving the schedule against the real
  producer.

**Correctness stays in the producer, not the cadence.** The runner makes no guarantee about *how
often* a job runs; "one digest per member per ISO week" remains structural through the producer's
`weekly_roundup:<weekKey>` dedupe key (§9.1), so a restart, a doubled tick, or a missed tick can
never produce a second digest.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | A member who opted in to `weeklyRoundups` receives one digest per ISO week of the week's published items, community activity, and sessions — in-app, and by email unless they muted email (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | The `notifications` module and its `createNotification` persistence + delivery fan-out (already built — `src/modules/notifications/application/notification-service.ts`); the persisted `weeklyRoundups` / `emailDispatch` preferences and their repository (already built — `src/modules/settings/**`); the existing reads the digest composes (`listPublishedItems` in `content`, `listThreads`/`listRecentReplies` in `community`, `listSessions` in `sessions`); the recipient destination resolver (`getNotificationDestinationById`) and the member-recipient reader (`listMemberRecipients`) in `identity`; **the W2 operational-calendar scheduler — delivered (`app/scheduler/**` + `instrumentation.ts`, `ADR-008`, §4)** |
| Risk level understood | **Low–Medium** — the slice adds no table and reuses the proven fan-out, but a digest must be idempotent per member per ISO week, must never email a member who muted email, and must never fail its scheduling run (§11, §12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted. The W2 scheduler this slice was gated
on **has landed**, so the gate is satisfied (§4, §13).

## 3. Business Outcome and Acceptance Criteria

**Outcome.** A member flips **Weekly roundups** on in `/settings`. Once per week the platform
composes one digest for them — the week's newly published items, the week's community activity, and
the sessions falling in the week — and records it in their `/notifications` inbox as a single
`weekly_roundup` row linking to the relevant surfaces. If the member has left **email dispatch** on,
the same digest is also emailed; if they have muted email, they receive the **in-app row only**.
The member never receives two digests for the same week, and a member who never opted in receives
nothing.

Acceptance criteria:

- [x] A member whose `weeklyRoundups` is **off (the default)** receives **no** digest; the producer
      skips them entirely.
- [x] A member whose `weeklyRoundups` is **on** receives **exactly one** `weekly_roundup`
      notification per ISO week, regardless of how many times the producer runs that week.
- [x] The digest is **idempotent per member per ISO week**: a second run in the same ISO week
      creates no second row and sends no second email (the `dedupeKey` in §9).
- [x] The digest row is composed from the week's activity — the newly published research items, the
      week's community threads/replies, and the week's sessions — each with a working link; the
      counts are real, never invented.
- [x] Delivery **honours `emailDispatch`**: when it is `true` the digest is (best-effort) emailed;
      when it is `false` **no outbound email is sent** and the in-app row still stands.
- [x] The digest **never fails the run**: a compose error, a scope error for one member, or a
      delivery failure for one member is logged and swallowed, and every other member's digest is
      still attempted.
- [x] The digest is delivered through the **existing** `createNotification` persistence + channel
      fan-out; **no** new channel, transport, or channel configuration is added.
- [x] The new `weekly_roundup` value is accepted by the `NotificationType` union, and the
      compile-time `Record<NotificationType, …>` maps (`app/admin/communications/page.tsx`) compile
      with a label for it.
- [x] **No migration** is added and **no new table** is created — the digest is a `notifications`
      row (§9).
- [x] Unit tests cover the opt-in filter, the ISO-week dedupe key, the `emailDispatch` mute, the
      compose-from-existing-reads step, and the per-member failure isolation; integration tests
      cover the producer run against the notification store.
- [x] `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` all pass.

## 4. Scope

**In scope:**

- a digest use case in the existing `notifications` module — the composition of one member's weekly
  digest and its creation through `createNotification`;
- a `weekly_roundup` member on `NotificationType`;
- a **composition-root producer** (e.g. `app/api/notifications/roundup-producers.ts`, mirroring
  `app/api/communications/broadcast-producers.ts`) that resolves the opt-in members, composes each
  digest from existing reads, and creates one notification per member per ISO week;
- a **scheduling hook** — a single documented, idempotent entry point the W2 scheduler calls once a
  week; the producer is callable standalone, and the W2 scheduler (`app/scheduler/**`) now calls it;
- one new **settings** read to enumerate the opt-in members (`weeklyRoundups = true`) with their
  `emailDispatch`, so the composition root can decide per member whether to deliver email (the
  settings repository today reads one member by id only — §5, §9).

**Explicitly out of scope (honest omissions, `ADR-001`):**

- **the scheduler itself** — this slice builds **no** cron, scheduler, recurrence materializer, or
  job runner. Those are `ADR-008` Steps 3–6 and are delivered separately by W2
  ([operational-calendar.md](operational-calendar.md) §7, §10). The digest is **gated on the W2
  scheduler** (§4.1, §13), which has now landed and calls the producer's hook.
- **a per-member personalised feed** — a digest scoped to "threads *you* replied to" or "items *you*
  saved" needs a per-member activity read that does not exist. The honest digest is a
  **platform-weekly** summary (the same week's activity for every opted-in member); personalisation
  is deferred (§13).
- **a new endpoint or a member trigger** — there is no `POST` for a member to "send me my digest
  now", and none is added (§6).
- **batch/queue fan-out tooling** — the producer iterates members in-process; a queue or a worker
  pool is deferred. The fan-out is bounded by the opt-in population.
- **open / click / delivery analytics** — the notifications module tracks none, and this slice adds
  none.
- **a per-type opt-out beyond `emailDispatch`** — only the existing `emailDispatch` mute is
  honoured; a general per-type preference model remains deferred
  ([notifications-slice.md](notifications-slice.md) §4).
- **changing the settings screen** — `weeklyRoundups` is already exposed on `/settings`
  ([settings-slice.md](settings-slice.md) §3); this slice adds no UI there.

### 4.1 Composition and sequencing (the gating constraint — now satisfied)

This slice had one ordering dependency, and it was explicit; it is now met:

1. **W2 (the `ADR-008` operational-calendar scheduler) landed first.** The digest is a **scheduled**
   behaviour; the scheduler is the thing that decides *when* a weekly job runs. The producer was
   written and tested **standalone** (a function taking a reference instant), so it was ready the
   moment the scheduler existed — and the `weekly-roundups` job now calls its hook (§14).
2. **The scheduler composes *after* the producer is available.** The W2 integration is a single
   call from the scheduler's weekly schedule into the producer's hook — the composition order is
   producer → hook → scheduler, never the reverse. The producer does not know the scheduler exists;
   the scheduler knows only the hook's signature.
3. **Within a run, composition precedes delivery.** One run resolves the opt-in members, composes
   each digest, and then creates the notification (persist-then-deliver, exactly as
   `createNotification` already does); the `emailDispatch` decision is made **per member** before the
   create call (§9).

## 5. Core Entities and Domain Changes

The slice **extends** the existing `notifications` module; it reuses `Notification`,
`CreateNotificationInput`, and `createNotification` unchanged in shape.

New and widened vocabulary in `src/modules/notifications/domain/notification-types.ts`:

| Type | Fields |
| --- | --- |
| `NotificationType` | gains one member: `"weekly_roundup"` (the union today ends at `"announcement"` — `notification-types.ts`) |
| `WeeklyDigestSection` | `{ heading: string; count: number; href: string }` — one composed block of the digest (e.g. "N newly published items", "M community replies", "K sessions this week") |
| `WeeklyDigest` | `{ weekKey: string; sections: WeeklyDigestSection[]; title: string; body: string }` — the composed digest and its resulting copy |
| `ComposeWeeklyDigestInput` | `{ userId: string; now: Date }` — the reference instant the digest is composed for |

Proposed application use case (in `src/modules/notifications/application/notification-service.ts`,
alongside `createNotification`):

| Function | Contract |
| --- | --- |
| `composeWeeklyDigest(input)` | Compose one member's digest from the supplied week's activity (the reads are injected by the composition root as plain data — §8) and return a `WeeklyDigest`; a pure function of its inputs, so it is unit-testable without a database |
| `createWeeklyDigestNotification(input)` | Persist the digest through `createNotification` with `type: "weekly_roundup"` and `dedupeKey` `weekly_roundup:<weekKey>` (§9); delivery happens only when a `destination` is passed |

A proposed **new `settings` read** (`src/modules/settings/application/settings-service.ts`), so the
composition root can enumerate the opted-in members and their email choice:

| Function | Contract |
| --- | --- |
| `listWeeklyRoundupRecipients()` | The member ids whose stored `weeklyRoundups` is `true`, each with their `emailDispatch` boolean — the fan-out's recipient set. (The settings repository currently exposes only `getPreferences(userId)` / `upsertPreferences`; this read is new — §9.) |

Notes:

- **The digest is a `Notification`, not a new entity.** It reuses the existing `notifications` row
  (title, body, `href`, `dedupeKey`, `readAt`), so the inbox, the unread badge, and mark-read all
  work for it with **no change** ([notifications-slice.md](notifications-slice.md) §5, §9).
- **`weekKey` is the ISO-8601 week** (`<ISO-year>-W<ISO-week>`, e.g. `2026-W48`); the
  `(recipient_id, dedupe_key)` unique index then makes "one digest per member per week" structural
  (§9). A helper `isoWeekKey(instant)` is proposed in the notifications domain; it is new code.
- **`destination` is delivery-only and transient**, exactly as today — it is passed in by the
  composition root and never persisted, so contact points never enter the notifications store
  ([notifications-slice.md](notifications-slice.md) §5).
- **`emailDispatch` is the mute.** When it is `false` the composition root passes **no**
  `destination`; `createNotification` then persists the in-app row and **skips delivery entirely**
  (`notification-service.ts`: "Delivery is skipped entirely when no `destination` could be
  resolved"), which is exactly "in-app row only".

## 6. API Contracts

**No new HTTP endpoint.** The digest producer is a **server-side callable** invoked by the scheduler
(§8), not a route, and no member-facing or admin route is added. The existing notifications surface
is unchanged:

| Method | Path | Change |
| --- | --- | --- |
| `GET` | `/api/notifications` | **unchanged** — a `weekly_roundup` row renders like any other |
| `POST` | `/api/notifications/[id]/read`, `/api/notifications/read-all` | **unchanged** |
| `GET` | `/api/notifications/unread-count` | **unchanged** — a digest counts as unread until read |

The only contract-level fallout is **internal and compile-time**: the `NotificationType` union
gains `weekly_roundup`, so every exhaustive `Record<NotificationType, …>` map must add a label for
it (the known one is `app/admin/communications/page.tsx`, whose `OUTCOMES` record the broadcast
slice already extended for `announcement`).

### 6.1 Error codes

**No new codes.** The producer reuses the existing `NOTIFICATION_*` envelope codes and the
notifications error shapes; a compose or delivery failure is **logged and swallowed** (§7, §9), so
no error ever surfaces to a caller. There is no caller to surface it to — the only caller is the
scheduler.

## 7. Authorization Model

- **No member-facing write path is added.** The digest is created by the system on a schedule, not
  by a member; there is no request to authorize and no request body to spoof. The producer runs
  server-side and is not reachable over HTTP (§6).
- **The inbox stays owner-only.** A digest is a normal `notifications` row, so the existing
  owner-scoped reads and mark-read rules apply unchanged — a member can read and mark-read **only
  their own** digest ([notifications-slice.md](notifications-slice.md) §7).
- **The producer reads only what each member is entitled to see.** The digest is composed from
  **public** reads (published items, visible threads/replies, listed sessions); it must not read
  hidden threads/replies or unpublished items, so a digest never leaks content the member could not
  otherwise open ([community-ranking-slice.md](community-ranking-slice.md) §4, §11).
- **Delivery is server-side only.** The channel credentials and gateway configuration are
  server-only; the digest copy is composed server-side. A member learns only their own digest, never
  a channel or a credential.
- **Composition root.** The producer resolves recipients (through `settings`) and destinations
  (through `identity`) in `app/**` and passes plain data into the module, mirroring
  `app/api/communications/broadcast-producers.ts`. The `notifications` module imports no other domain
  module ([notifications-slice.md](notifications-slice.md) §8).

## 8. Module Placement and Dependencies

```
src/modules/notifications/
  domain/         notification-types.ts        (change: + "weekly_roundup", + WeeklyDigest types)
                  notification-weeks.ts        (new: isoWeekKey(instant) — the ISO-8601 week key)
  application/    notification-service.ts       (change: + composeWeeklyDigest +
                                                 createWeeklyDigestNotification; createNotification
                                                 reused unchanged)
src/modules/settings/
  application/    settings-service.ts           (change: + listWeeklyRoundupRecipients)
  infrastructure/ settings-repository.ts         (change: + the opt-in enumeration read)
                  postgres-settings-repository.ts (change: + the SQL for the enumeration)
                  settings-store.ts               (change: + the in-memory enumeration)
app/
  api/notifications/roundup-producers.ts        (new: the composition-root digest producer + hook)
  scheduler/recurring-job-runner.ts             (new: the minimal in-repo recurring-job runner —
                                                 cadence only: tick, interval guard, no overlap,
                                                 failure isolation; owned by W2/`ADR-008`)
  scheduler/scheduled-jobs.ts                   (new: the `weekly-roundups` job on a one-ISO-week
                                                 interval calling the producer's hook)
instrumentation.ts                              (new: starts the runner once per server boot,
                                                 Node-runtime + non-build + enabled guarded)
app/admin/communications/page.tsx              (change: + a `weekly_roundup` label in the
                                                exhaustive OUTCOMES Record<NotificationType, …>)
```

- **No new module and no new edge.** The digest lives in the existing `notifications` module; the
  module still imports no other domain module (its only edge remains `platform`, for the shared
  Postgres pool config and the notification-channel port — §5, §8 of
  [notifications-slice.md](notifications-slice.md)). `settings`, `content`, `community`, `sessions`,
  and `identity` are joined **only** in `app/api/notifications/roundup-producers.ts`, exactly as the
  broadcast slice joins `communications` + `identity` + `notifications`
  ([broadcast-center-slice.md](broadcast-center-slice.md) §8;
  [module-boundaries.md](module-boundaries.md) §6 rule 4).
- **One new composition-root helper.** `roundup-producers.ts` owns the ordering "resolve opt-in
  recipients → compose each digest from existing reads → create one notification per member"; it
  imports the reader functions by **public function**, as the existing producers do.
- **No client code, no page change, no middleware change.** The digest is seen in the existing
  `/notifications` inbox; no island, page, or matcher is added
  ([server-vs-client-components.md](server-vs-client-components.md) §5).
- **The scheduling hook is the seam.** The producer exports one idempotent entry point (a function
  taking the reference instant) that the W2 scheduler calls. The scheduler lives in `app/**` (the
  composition root, `app/scheduler/**`) and imports the producer's hook by public function — the
  producer never imports the scheduler. This keeps the `ADR-008` boundary intact: the scheduler owns
  scheduling, the producer owns composition (§4.1, §10).

## 9. Persistence and Migration

**No migration and no new table.** The digest is an ordinary `notifications` row, so the existing
schema, indexes, driver, and repository all serve it unchanged.

### 9.1 Reuse of `notifications`

| Concern | Reused as-is |
| --- | --- |
| Table | `notifications` ([notifications-slice.md](notifications-slice.md) §9.1; [data-models.md](data-models.md) §3.10) |
| Idempotency | the unique index `notifications_recipient_dedupe_uidx` on `(recipient_id, dedupe_key)` |
| Inbox read | `notifications_recipient_created_at_idx` and `listNotifications` |
| Driver | `NOTIFICATIONS_STORAGE_DRIVER = auto \| memory \| postgres` — unchanged |

The **dedupe key** is the week identity: `weekly_roundup:<weekKey>` where `weekKey` is the ISO-8601
week (`2026-W48`). Because the unique key is `(recipient_id, dedupe_key)`, one member receives at
most **one** `weekly_roundup` row per ISO week no matter how often the producer runs, and a re-run —
or the scheduler firing twice — is a **no-op** for the row and for the email (delivery happens only
on first insert, `notification-service.ts`).

### 9.2 The new settings read (the only new query)

The producer must enumerate the opted-in members. The settings repository today exposes only
`getPreferences(userId)` and `upsertPreferences` (`settings-types.ts`), so this slice adds one read:

```sql
-- listWeeklyRoundupRecipients
select user_id, email_dispatch
from member_preferences
where weekly_roundups = true
```

No index is added — `member_preferences` is a small, one-row-per-member table and the predicate is
`weekly_roundups = true` over it; if the opt-in population ever justifies it, a partial index is a
follow-up. The in-memory store mirrors the read by filtering its `preferences` map. **This is the
only new persistence code in the slice.**

### 9.3 Delivery semantics

`createWeeklyDigestNotification` reuses `createNotification` exactly:

- **persist first** — the in-app row is always written, so the inbox has the digest even when no
  email is configured;
- **deliver best-effort** through the resolved channels, **only when the row was newly created**
  (so a re-run re-sends nothing);
- **skip delivery entirely when no `destination` is passed** — the composition root passes a
  destination only when the member's `emailDispatch` is `true` (§5, §7), so a member who muted email
  gets the in-app row only;
- a per-member failure (compose, scope, or send) is **logged and swallowed** so it can never stop
  the other members' digests.

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no media; the digest is text and links.
- **`ADR-005` (Redis)** — no new caching or rate limiting; the digest is a durable PostgreSQL row
  (and an in-memory map in tests).
- **`ADR-006` (Qdrant)** — the digest is a recency summary, not semantic search.
- **`ADR-007` (offline)** — the inbox is online-only.
- **`ADR-008`** — this slice **builds no scheduler of its own**: it is *gated on* the W2 `ADR-008`
  scheduler but adds no calendar model, no recurrence materializer, and no job runner of its own
  (those live in W2, [operational-calendar.md](operational-calendar.md) §7). It only exposes the hook
  the scheduler calls.

Uses only `ADR-004` (no new table — the existing `notifications` row) and the already-built
`platform`, `notifications`, and `settings` surfaces.

## 11. Testing Plan (`§7.3`)

- **Unit (compose):** `composeWeeklyDigest` builds the expected sections from a supplied week's
  activity and produces real counts and working links; an empty week yields a valid digest (not an
  error); it is a pure function of its inputs.
- **Unit (week key):** `isoWeekKey` returns the correct `YYYY-Www` for known instants, including the
  year-boundary case (a late-December date that belongs to week 1 of the next ISO year) so two runs
  either side of the boundary never share or split a week.
- **Unit (opt-in filter):** the producer creates **no** digest for a member whose `weeklyRoundups` is
  `false`; it creates one for an opted-in member.
- **Unit (idempotency):** two producer runs within the same ISO week create **one** row and send
  **one** email; a run in the **next** ISO week creates a second, distinct row.
- **Unit (mute):** with `emailDispatch` `false` no `destination` is passed and **no** delivery is
  attempted, yet the in-app row is stored; with it `true` the delivery path is exercised (through
  the `log`-channel test double).
- **Unit (isolation):** a compose or channel failure for one member is swallowed and the other
  members' digests are still created.
- **Integration:** a producer run against the notification store creates the expected
  `weekly_roundup` rows; the recipient set is exactly the opted-in members; a second run is a no-op;
  a member who muted email has a row and no delivered message.
- **Unit (scheduler runner):** `startRecurringJobs` runs a job on the first tick, skips it until its
  interval elapses, and re-runs it after; a failing job is logged and swallowed and is not retried
  until its next interval; other jobs keep running when one fails; the same job never overlaps
  itself; `stop()` clears the timer; a manual `tick()` runs due jobs; and no timer is created when
  there are no jobs. (Injectable `now` clock + fake timers.)
- **Integration (scheduler → producer):** the `scheduledJobs` schedule registers a `weekly-roundups`
  job with `intervalMs === ONE_WEEK_MS`, and driving `startRecurringJobs(...).tick()` against the real
  producer creates one digest per opted-in member (none for opted-out, the email dispatched when
  `emailDispatch` is on), with a second tick idempotent.
- **Manual:** with `SETTINGS_STORAGE_DRIVER=memory`, `NOTIFICATIONS_STORAGE_DRIVER=memory`, and
  `NOTIFICATION_CHANNEL_DRIVER=log`, opt a member in, invoke the hook for a fixed week, and confirm
  the inbox row, the logged email when `emailDispatch` is on, its absence when off, and the no-op on
  a second invocation.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| The slice is **shipped as "done" with no scheduler**, so no digest ever sends | **High** | §4.1 and §14 make the gating explicit, and the gate is now **closed**: the W2 scheduler (`app/scheduler/**` + `instrumentation.ts`) calls `deliverWeeklyRoundups` on a weekly cadence, and an integration test drives the schedule end to end |
| The **scheduler** becomes a second source of correctness (a doubled or missed tick) | Medium | The runner owns **cadence only**; "one digest per member per week" stays structural in the producer's `weekly_roundup:<weekKey>` dedupe key, so cadence can never cause a duplicate (§9.1) |
| A member is **emailed after muting email** | **High** | The composition root passes a `destination` only when `emailDispatch` is `true`; with no destination `createNotification` skips delivery entirely; a test asserts the muted path sends nothing (§5, §9.3, §11) |
| A member receives **two digests for one week** (a re-run or a doubled schedule) | Medium | The `(recipient_id, dedupe_key)` unique index with `weekly_roundup:<weekKey>` makes it structural; delivery happens only on first insert (§9.1) |
| The digest **leaks hidden/unpublished** content | Medium | It is composed only from public reads (published items, visible threads/replies, listed sessions); a test asserts hidden rows are excluded (§7, §11) |
| A **compose or delivery failure** aborts the whole run | Medium | Per-member isolation: each member's compose and send is wrapped so one failure never stops the others (§9.3, §11) |
| The weekly run **scans and fans out** to every member | Low | The recipient set is only the opt-in members (`weekly_roundups = true`); the run is weekly and bounded, and idempotent per member (§9.2) |
| Adding `weekly_roundup` **breaks an exhaustive `Record<NotificationType, …>`** | Low | The known map (`app/admin/communications/page.tsx`) gains a label; `npm run typecheck` catches any other exhaustive map in CI (§5, §6) |
| A member expects a **personalised** digest | Low | The scope is explicit (§4): the digest is a platform-weekly summary; personalisation needs a per-member activity read that does not exist and is deferred (§13) |

## 13. Resolved Decisions

> The product decisions below are the confirmed shape of the Definition of Ready; the open questions
> that remain are listed after them so nothing is asserted beyond what the code supports.

1. **Opt-in only, default off.** The producer touches **only** members whose stored `weeklyRoundups`
   is `true`; the default is `false` (`settings-config.ts`), so a member who never opted in receives
   nothing (§3, §5, §9.2, §11).
2. **Respects `emailDispatch`.** The composition root passes a delivery `destination` only when the
   member's `emailDispatch` is `true`; otherwise no destination is passed and
   `createNotification` still persists the in-app row but delivers nothing — so a muted member gets
   the **in-app row only** (§5, §9.3).
3. **Gated on the W2 scheduler — the gate is now closed.** The digest is a scheduled behaviour; the
   W2 scheduler (`app/scheduler/**` + `instrumentation.ts`) has landed and its `weekly-roundups` job
   calls the producer's hook once per ISO week, so the slice is `Implemented` (§4.1, §10, §14).
4. **No new module, no new table.** The digest is a widening of `notifications`; it is an ordinary
   `notifications` row, composed at the composition root from reads that already exist
   (`content`/`community`/`sessions`) and created through `createNotification` — no schema change,
   no migration (§5, §8, §9).
5. **Dedupe per member per ISO week via the existing `dedupeKey` mechanism.** The key
   `weekly_roundup:<weekKey>` on the existing `(recipient_id, dedupe_key)` unique index makes one
   digest per member per ISO week structural, and a re-run a no-op (§5, §9.1).

**Open questions (flagged, not asserted):**

- **O1 — the email-only path — RESOLVED: reuse the generic fan-out.** `createNotification` fans out
  to **every** configured channel (SMS and email) when a destination is present
  (`notification-service.ts`). The confirmed decision is to **reuse that generic fan-out** and add
  **no new delivery code**: the digest may therefore also reach SMS where SMS is configured, which is
  accepted as intended behaviour rather than building an email-only variant.
- **O2 — the `emailDispatch` mute's owner.** The settings slice deferred preference-driven
  suppression ([settings-slice.md](settings-slice.md) §4), and no "notification-preferences" slice
  exists in the repository today. This slice reads `emailDispatch` **itself** (via
  `listWeeklyRoundupRecipients`), so it does not depend on a separate notification-preferences
  workstream; whether that workstream later centralises muting is **undecided**.
- **O3 — personalisation.** Whether the digest stays a platform-weekly summary or becomes
  member-scoped (only threads a member participated in, items they saved) is **undecided**; the
  scoped reads do not exist today (§4).
- **O4 — the trigger surface — RESOLVED: an in-repo recurring-job runner.** The hook is invoked by
  the W2 in-repo scheduler (`app/scheduler/recurring-job-runner.ts`, driven by `instrumentation.ts`
  once per server boot), not a cron dependency or a queue consumer. No manual/test trigger route is
  exposed — the producer remains a server-side callable, tested through the runner's `tick()` (§4.1,
  §8).

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; code is merged via PR; the
unit and integration tests are added; [api-contracts.md](api-contracts.md) (a note that the
notifications surface is unchanged and gains the `weekly_roundup` type in the `NotificationType`
enumeration), [data-models.md](data-models.md) (the `NotificationType` widening, the new digest
types, and the `listWeeklyRoundupRecipients` settings read), [module-boundaries.md](module-boundaries.md)
(the `notifications` module's widened application surface, the new settings read, and the
composition-root producer with no new edge), [system-overview.md](system-overview.md) (the digest
surface bullet), and the [index](README.md) entry are updated; **and the W2 `ADR-008` scheduler
calls the producer's hook** — this call now exists (`app/scheduler/scheduled-jobs.ts` →
`deliverWeeklyRoundups`), so the slice is `Implemented` (§4.1, §13).

## 15. Recommended Implementation Order

The order that was followed — **after the W2 scheduler landed (§4.1)** — is: the notifications
domain (`"weekly_roundup"` on `NotificationType`, the `WeeklyDigest` types, and `isoWeekKey`) → the
application (`composeWeeklyDigest` as a pure function, then `createWeeklyDigestNotification`
reusing `createNotification`) → the settings read (`listWeeklyRoundupRecipients` in memory, then the
driver selector and the PostgreSQL enumeration) → the composition-root producer
(`app/api/notifications/roundup-producers.ts`: resolve recipients → compose → create per member,
with the `emailDispatch` destination gate and per-member isolation) → the exhaustive
`Record<NotificationType, …>` label (`app/admin/communications/page.tsx`) → the single idempotent
**scheduling hook** the W2 scheduler calls → the W2 scheduler wiring (`app/scheduler/**` +
`instrumentation.ts`) → tests → docs update. Follow the order used by the
broadcast and notifications slices ([broadcast-center-slice.md](broadcast-center-slice.md) §15,
[notifications-slice.md](notifications-slice.md) §15).
