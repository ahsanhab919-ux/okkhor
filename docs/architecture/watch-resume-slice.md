# Watch Resume and Telemetry Slice

- Status: `Implemented` (thirty-fifth product slice; decisions recorded in §13)
- Related ADRs: `ADR-001` (Modular Monolith), `ADR-002` (Server-First Rendering), `ADR-004` (Persistence Driver Selection), `ADR-010` (Tailwind 4 scoped shells)
- Related slice notes: `episodes-slice.md` (the free episode + player this slice extends), `scholar-os-analytics-slice.md` (the workspace screen this slice feeds), `data-models.md`, `api-contracts.md`, `server-vs-client-components.md`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessor: [episodes-slice.md](episodes-slice.md)

## 1. Purpose

`episodes-slice.md` shipped a free, paper-backed episode that a visitor can play, but it ended
deliberately short of the resume tables: `watch_progress` existed in the phase-one schema and the
player started every title at zero. `scholar-os-analytics-slice.md` shipped the Analytics workspace
with **prototype mock figures** for its KPIs, engagement series, and retention cohorts, flagged as
"wiring them to real telemetry is a separate, later slice" (§4.1).

This slice closes that loop in one vertical path: **the player writes watch telemetry to the
account, resume follows the member across devices, and the Analytics workspace renders live
rollups of that telemetry.**

- **A `watch-progress` module** owns the account-backed resume state and the analytics rollups: a
  domain (`WatchProgressRecord`, `WatchRangeSummary`, `WatchRetentionCohort`), an application service,
  a memory + PostgreSQL repository pair behind a driver selector (`ADR-004`), and the HTTP helpers.
- **One write endpoint** — `POST /api/watch/progress` — records the acting member's progress on a
  **published** episode.
- **The player island** is handed the published `episodeId` and the account's resume position, keeps
  its device-local writes, and now also pushes throttled progress to the account (plus an unmount
  flush), so a member who starts on one device resumes on another.
- **The Analytics composition root** rolls the telemetry up per range preset and fetches weekly
  cohorts, and the island renders those live values, falling back to the prototype figures only when
  there is no telemetry.

Everything in this document is `Implemented` as of the merge that carries it.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | A signed-in member's watch position follows their account, and the staff Analytics workspace shows real watch-time, completion, active-engagement, and retention figures (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | The `episodes` module (the published-episode check the write route uses), the identity session join (`ACCESS_TOKEN_COOKIE` at the route, `getSettingsViewer()` at the page), the existing `watch_progress` table, and the ported player + Analytics islands |
| Risk level understood | **Low** — additive read/write over a member-scoped table; the write path is status-gated to published episodes and the read path is self-scoped |
| Design/architecture note | This document |

## 3. Business Outcome and Acceptance Criteria

**Outcome.** A signed-in member plays a free episode; the player records their position to their
account (throttled, plus a flush when they leave). On another device they open the same title and it
resumes from where they stopped — unless this device already has a more recent local position, which
wins. A staff member opening the Analytics workspace then sees watch-time, completion rate, active
engagement, the engagement chart, and the retention cohort table populated from that telemetry.

Acceptance criteria:

- [ ] `POST /api/watch/progress` requires a session; an unauthenticated request is `401`
      (`AUTH_UNAUTHORIZED`).
- [ ] The write is an **idempotent upsert** on `(userId, episodeId)`: position and `updatedAt` always
      advance, and **completion is sticky** — once `completedAt` is set, a later partial write never
      clears it.
- [ ] Only a **published** episode accepts telemetry: a draft or unknown `episodeId` is `404`
      (`WATCH_PROGRESS_EPISODE_NOT_FOUND`).
- [ ] An invalid payload (empty `episodeId`, a position below zero or beyond 24h) is `400`
      (`WATCH_PROGRESS_VALIDATION_FAILED`).
- [ ] The player island restores from the account position when this device has no local position,
      and the **device-local position still wins** when it also has one.
- [ ] The player only writes to the account when it is handed a published `episodeId`; the write is
      throttled (≈15s) during playback and flushed once more on unmount.
- [ ] `/scholar-os/analytics` renders watch-time, completion rate, active engagement, the engagement
      series, and the retention cohorts from real telemetry for each range preset (`7d`, `30d`,
      `quarter`), falling back to the prototype figures only when telemetry is absent.
- [ ] The churn KPI, the completion funnel, and the platform-vitality block stay **reference
      benchmarks** (no event source feeds them), and the screen says so.
- [ ] Unit and integration tests cover the domain rules, the service, the memory repository, the
      route, the player's account sync, and the live Analytics figures.
- [ ] `npm run typecheck`, `npm run lint`, and `npm test` all pass.

## 4. Scope

**In scope:**

- the new `watch-progress` module: domain (`types`, `schemas`, `errors`), application
  (`watch-progress-service`), infrastructure (memory store, driver selector, PostgreSQL repository),
  and the HTTP helpers
- the one write endpoint, `POST /api/watch/progress`, and its composition-root actor helper
- the player instrumentation: `initialResumeSeconds` + `episodeId` props on `WatchPlayer`, the
  throttled account writes, the unmount flush, and the completion write on `ended`; the pass-through
  on `WatchTitleScreen`; and the server page's `getWatchProgress` resolve
- the Analytics composition root rollups (`summarizeWatchRange` per preset, `listWatchRetentionCohorts`)
  and the island's live rendering with benchmark fallback
- the live Analytics types in `scholar-os/types.ts` (`ScholarOsAnalyticsRangeMetrics`,
  `ScholarOsAnalyticsCohort`, and the `ranges`/`cohorts` fields on `ScholarOsAnalyticsLiveMetrics`)

**Shipped since this slice (the follow-up the rail was reserved for):**

- **a continue-watching rail.** `listResumable` and `listResumableWatchProgress` are now rendered on
  the signed-in learner desk (`app/(site)/[locale]/home`): each unfinished episode is hydrated to its
  linked research item and shown as a card that deep-links to `/archive/{researchItemId}`, where the
  title page's account resume is the shipped playback surface.

**Explicitly out of scope (honest omissions, `ADR-001`):**

- **paid membership / entitlements.** `memberships` and `membership_payments` exist; no checkout or
  entitlement is wired (`episodes-slice.md` §13 decision 5 still holds for that half).
- **distinct-event funnel and vitality sources.** The completion funnel and the platform-vitality
  block have no event feed, so they remain benchmark; only watch-time, completion, active engagement,
  the engagement series, and retention are live.
- **anonymous telemetry.** Progress is written only for a signed-in member; a signed-out visitor keeps
  device-local resume only.

## 5. Core Entities and Domain Changes

The module is `src/modules/watch-progress/`, mirroring the other modules' layering.

| Type | Fields |
| --- | --- |
| `WatchProgressRecord` | `userId`, `episodeId`, `positionSeconds`, `completedAt?`, `updatedAt` — identity is the `(userId, episodeId)` pair, so there is no surrogate id |
| `WatchProgressActor` | `{ id, roles }` — resolved at the composition root; the module treats it as opaque |
| `RecordWatchProgressInput` | `episodeId`, `positionSeconds`, `completed?` |
| `WatchBucketUnit` | `"day" \| "week" \| "month"` — the series granularity |
| `WatchEngagementPoint` | `bucket` (ISO-8601), `records`, `completions` |
| `WatchRangeSummary` | `watchSeconds`, `totalRecords`, `completedRecords`, `activeUsers`, `series` |
| `WatchRetentionCohort` | `weekStart`, `users`, `retention: [number, number, number, number]` (whole-percent weeks 1–4) |

The `WatchProgressRepository` port is `getProgress`, `saveProgress`, `listResumable`,
`summarizeRange`, and `listRetentionCohorts`. Completion is sticky in both implementations: the
memory store keeps the earlier `completedAt` on a later partial write, and the PostgreSQL upsert uses
`COALESCE(EXCLUDED.completed_at, watch_progress.completed_at)`.

## 6. API Contracts

Endpoints follow [api-contracts.md](api-contracts.md): Node runtime, JSON, the standard error
envelope `{ "error": { "code", "message" } }`.

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `POST` | `/api/watch/progress` | Record the acting member's progress on a published episode | member |

The body carries `episodeId` and `positionSeconds` (a non-negative number bounded at 24h), plus an
optional `completed` flag. The response is `{ "progress": { userId, episodeId, positionSeconds,
completedAt?, updatedAt } }`.

The **published check is a composition-root concern**: the route calls the episodes module's
`getPublishedEpisode(input.episodeId)` before writing, so a draft or unknown id never reaches the
repository and is surfaced as `WATCH_PROGRESS_EPISODE_NOT_FOUND` (`404`).

### 6.1 Error codes

`WATCH_PROGRESS_VALIDATION_FAILED` (`400`), `WATCH_PROGRESS_EPISODE_NOT_FOUND` (`404`), and the
`WATCH_PROGRESS_UNKNOWN` (`500`) fallback. An unauthenticated request returns the identity module's
`AUTH_UNAUTHORIZED` (`401`).

## 7. Authorization Model

- **The write is member-scoped.** `resolveWatchProgressActor` reads the `ACCESS_TOKEN_COOKIE` and
  resolves the session through the identity module's public surface; without a token it throws
  `AuthError` (`401`). The record is keyed to the resolved `actor.id`, so a member can only write
  their own progress.
- **The read is self-scoped at the composition root.** The Analytics rollups and cohorts are
  staff-facing aggregates; the title page resolves only the viewer's **own** progress
  (`getWatchProgress({ id: viewer.user.id, roles: viewer.user.roles }, episode.id)`), and only when a
  viewer and a published episode both exist.
- **The module imports identity types only**, keeping the `ADR-001` boundary; the session join stays
  at the app layer (`watch-progress-actor.ts` at the route, `getSettingsViewer()` at the page).

## 8. Module Placement and Dependencies

```
src/modules/watch-progress/
  domain/          watch-progress-types.ts     (records, summaries, cohorts, the repository port)
                   watch-progress-schemas.ts   (zod: the telemetry payload)
                   watch-progress-errors.ts    (WatchProgressError + the closed code set)
  application/     watch-progress-service.ts   (record / get / listResumable / summarize / cohorts)
  infrastructure/  watch-progress-store.ts     (in-memory repository on globalThis)
                   watch-progress-repository.ts (driver selector: auto | memory | postgres)
                   postgres-watch-progress-repository.ts
  api/             watch-progress-http.ts      (the JSON + error envelope helpers)
app/
  api/watch/progress/route.ts                  (the write endpoint)
  api/watch/watch-progress-actor.ts            (the composition-root session join)
  (site)/[locale]/archive/[id]/page.tsx                (resolves the viewer's resume position)
  (staff)/scholar-os/analytics/page.tsx        (the range + cohort rollups)
src/modules/experience/ui/consumer/
  watch-player.tsx                             (account sync on top of the device writes)
  watch-title-screen.tsx                       (pass-through of episodeId + initialResumeSeconds)
src/modules/experience/ui/scholar-os/
  analytics-screen.tsx                         (live figures with benchmark fallback)
  types.ts                                     (the live Analytics types)
```

- **One module, no new edge.** `watch-progress` depends only on `platform` (the shared Postgres pool)
  and on identity types; the published-episode check and the session join are composition-root
  concerns (`ADR-001`).
- **Server-first (`ADR-002`).** The pages resolve data and hand plain props to the client islands; the
  catalog and the message catalog never cross the boundary.

## 9. Persistence and Migration

**No new migration.** The slice reuses the `watch_progress` table created by
`20261130153259_phase_one_database_baseline.cjs` (`(user_id, episode_id)` primary key,
`position_seconds`, `completed_at`, `updated_at`).

Driver selection: `WATCH_PROGRESS_STORAGE_DRIVER=auto|memory|postgres`. In `auto`, tests read the
in-memory store and a configured `DATABASE_URL` reads PostgreSQL; outside a test with neither, the
selector throws a storage-misconfiguration error rather than silently degrading.

## 10. What This Does Not Trigger

- **`ADR-005` (Redis)** — resume and rollups read PostgreSQL; no new ephemeral state.
- **`ADR-006` (Qdrant)** — the rollups are SQL aggregates, not semantic search.
- **`ADR-007` (offline)** — the device-local store remains the offline resume path; the account write
  is best-effort and never blocks playback.
- **`ADR-008` (calendar)** — no schedule.

It uses `ADR-001`, `ADR-002`, `ADR-004` (the reused table), and `ADR-010` (the ported player and
Analytics shells).

## 11. Testing Plan (`§7.3`)

- **Unit** (`tests/unit/watch-progress.test.ts`, 10 tests): the telemetry schema and its `400`
  mapping; the service's rounding and idempotent upsert; sticky completion; per-member scoping; the
  resumable list ordering and default/max caps; `summarizeRange` totals, buckets, and distinct
  members (excluding out-of-window rows); and `listRetentionCohorts` (the `[100, 50, 0, 0]` cohort).
- **Integration** (`tests/integration/watch-progress-routes.test.ts`, 5 tests): `401` unauthenticated;
  `400` on an invalid payload; `404` on an unknown and on a draft episode; and a success on a
  published episode with sticky completion.
- **Integration** (`tests/integration/watch-player.test.tsx`, account-sync block): device-vs-account
  resume precedence; no write without an `episodeId`; the throttled write; the completion write on
  `ended`; and the unmount flush.
- **Integration** (`tests/integration/scholar-os-analytics.test.tsx`): the live watch-time, completion
  rate, and "Live" pills render from seeded telemetry on `30d`, and the figures change on `7d`.
- **Manual:** sign in, play a free episode on one browser, sign in on another, and confirm the title
  resumes; then open `/scholar-os/analytics` and confirm the KPIs and chart move with real telemetry.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| A member writes progress for a draft/unpublished episode | Low | The route resolves `getPublishedEpisode` before the write, so only a published episode accepts telemetry (§6) |
| A partial write clears completion | Low | Completion is sticky in both repositories (the `COALESCE` upsert) and the service never sends `completedAt` without `completed` (§5) |
| Account telemetry clobbers a newer per-device position | Low | The device-local position is checked first on restore, so the account value is a cross-device fallback only (§3) |
| Account writes interrupt playback | Low | The write is best-effort (`fetch(...).catch(() => undefined)`), throttled, and `keepalive`-tagged for the unmount flush (§3) |
| The live figures drift from the prototype's geometry | Low | One aggregated `summarizeRange` per preset (day/week/month buckets) matches the prototype's chart; live values fall back to the prototype constants when telemetry is absent (§3) |

## 13. Decisions

1. **A new `watch-progress` module owns resume and rollups.** It mirrors the other modules' layering,
   reuses the existing `watch_progress` table, and adds no cross-module edge (`ADR-001`, §5, §9).
2. **The account write is additive to the device store, not a replacement.** The device-local position
   wins on restore, so a per-device position is never clobbered and offline resume keeps working
   (`ADR-007`, §3).
3. **`POST /api/watch/progress` is the only endpoint.** Reads are served server-side; the title page
   needs only the viewer's own record and the Analytics page needs aggregates, so no read endpoint
   ships (§6).
4. **The published-episode check lives at the composition root.** The watch-progress module never
   imports the episodes module; the route composes them, keeping the module boundary clean and the
   write status-gated (§6, §8).
5. **The Analytics figures are live where a source exists and benchmark where it does not.** Watch-time,
   completion, active engagement, the engagement series, and retention read real telemetry; churn, the
   completion funnel, and platform vitality stay reference benchmarks, and the screen's disclaimer and
   "Live" pills state which is which (§3).

## 14. Definition of Done (`§7.3`)

- [x] Code is merged (feature branch → `development` → `main`).
- [x] Tests are added (`tests/unit/watch-progress.test.ts`, `tests/integration/watch-progress-routes.test.ts`,
      the account-sync block in `tests/integration/watch-player.test.tsx`, and the live assertions in
      `tests/integration/scholar-os-analytics.test.tsx`); the full suite passes.
- [x] Required docs are updated (this note; `episodes-slice.md` §13 decision 5;
      `scholar-os-analytics-slice.md` §4.1; the architecture index).
- [x] Observability is adequate (the write is best-effort and the rollups are SQL aggregates over the
      operational table).
- [x] Rollout and rollback are understood (the endpoint and module are additive; reverting the branch
      restores device-only resume and the prototype figures).
- [x] No critical open review concerns remain.

## 15. Recommended Implementation Order

1. Add the domain types, schemas, and errors for `watch-progress`.
2. Add the in-memory repository, then the driver selector and the PostgreSQL repository.
3. Add the application service (record / get / listResumable / summarize / cohorts).
4. Add the HTTP helpers, the composition-root actor, and `POST /api/watch/progress`.
5. Instrument the player (`initialResumeSeconds` + `episodeId`, throttled writes, unmount flush, the
   completion write) and resolve the resume position on the title page.
6. Add the live Analytics types, the range + cohort rollups in the composition root, and the live
   rendering with benchmark fallback in the island.
7. Add the unit and integration tests.
8. Update this note, the two predecessor notes, and the architecture index; run the gate, then ship.

**Next:** the paid-membership slice that `episodes-slice.md` §13 decision 5 still leaves open. The
continue-watching rail over `listResumable` now ships on `/home`.
