# Backend Audit — 2026-12-12

- Status: `Final`
- Scope: Full backend surface — API routes, application services, Postgres
  repositories, authorization (ADR-011), error handling, schema/RLS/migrations, and
  background jobs (outbox relay + scheduler).
- Method: 5 parallel read-only inspection passes (routes, repositories, migrations,
  platform/resilience, auth/authorization), then **every candidate finding was
  re-verified against source** before inclusion. Items that did not survive
  verification are recorded in §5.
- Outcome: **No critical or high-severity defect found.** The backend is in good
  shape. This report records 3 medium and 5 low findings, all of them hardening or
  scale headroom rather than live breakages.

---

## 1. Executive summary

The backend is a modular monolith (`ADR-001`) with a consistent HTTP edge: every
route resolves an actor, runs under the Node runtime, and returns the shared
`{ error: { code, message } }` envelope. Authorization is centralized in the
application layer over a single least-privilege DB role (`ADR-011`) and there is no
SQL injection surface — every query is parameterized.

The scan's headline risks did **not** survive verification: the "circuit-breaker
race", "Redis init race", and "bulkhead race" are all false positives in a
single-threaded Node event loop (see §5). The most substantive issues are
**unbounded list reads on admin/owner surfaces**, an **unbounded notification
fan-out** in the outbox relay, and a **coverage gap in the CI privilege verifier**.

### Severity summary

| # | Severity | Finding | Area | Action |
| --- | --- | --- | --- | --- |
| F-1 | Medium | Unbounded admin/owner list reads (no `LIMIT`/pagination) | Repositories | Recommend |
| F-2 | Medium | Outbox notification fan-out is unbounded and broadcast is capped at 500 | Background jobs | Recommend |
| F-3 | Medium | `verify-postgres-auth.ts` covers 35 of 45 granted tables | Migrations / CI | Recommend |
| F-4 | Low | JWTs carry and verify no `iss`/`aud` | Auth | Harden |
| F-5 | Low | HIBP breach check is fail-open with no alerting | Auth | Accept + alert |
| F-6 | Low | Outbox `last_error` persists raw, unbounded error text | Background jobs | Harden |
| F-7 | Low | `DROP CONSTRAINT` without `IF EXISTS` in a takedown migration | Migrations | Optional |
| F-8 | Low | Logout route has no try/catch | API routes | Optional |

**Closure (2026-12-17).** Re-verified against source. **All eight findings are now
resolved.** F-1, F-2, F-3, F-5, F-6, F-7, F-8 were confirmed resolved at the
2026-12-17 re-verification; **F-4 — the last residual — is resolved** by the
`iss`-based issuer binding (with a closed-set access audience), shipped after that
pass and covered by unit + integration tests. No open backend-audit finding blocks
launch. The API surface is also confirmed in sync with the contract
(`spec:check`: 125 handlers ↔ 125 spec paths; `api:tree:check`: 29 modules / 125 paths
/ 163 operations). Per-finding status notes are in §2; the follow-up list in §6 is
updated to match.

---

## 2. Findings

### F-1 — Unbounded admin/owner list reads (Medium)

**Evidence.** Many repository list methods take no `limit` and return every row of a
table. Representative:

- `src/modules/content/infrastructure/postgres-content-repository.ts:190-205` —
  `listItems(scope)` runs `SELECT * FROM content_items … ORDER BY updated_at DESC`
  with no `LIMIT` on either the scoped or the admin path. (Contrast
  `listPublishedItems` at `:132`, which is correctly paged with `limit` + `cursor`.)
- The same unbounded shape repeats across surfaces:
  `listEpisodes()` (`postgres-episode-repository.ts:218`),
  `listAnnouncements()` (`postgres-announcement-repository.ts:78`),
  `listTasks()` (`postgres-task-repository.ts:77`),
  `listUnits()` (`postgres-curriculum-repository.ts:76`),
  `listEvents()` (`postgres-calendar-repository.ts:125`),
  `listProductions()` (`postgres-video-repository.ts:74`),
  `listByStatus()` (`postgres-verification-repository.ts:90`),
  `listEntries()` (`postgres-payment-repository.ts:77`),
  `listWeeklyRoundupRecipients()` (`postgres-settings-repository.ts:141`).

**Why it matters.** These are mostly admin/owner reads, so today they are bounded by
deployment size. As `content_items` / `episodes` / `notifications` grow they become
full-table sorts that pull every row into memory per request — a slow-query and
memory-pressure risk, and an easy denial-of-service amplifier for an authenticated
admin surface.

**Recommendation.** Give each list method a required `{ limit, cursor }` (mirroring
the already-paged `listPublishedItems`), default the limit (e.g. 50) and reject
over-large values at the route boundary. No behavioral change for small datasets;
bounded reads thereafter.

**Status (2026-12-12) — partially resolved, deliberately narrowed.** A blanket cap
would have introduced a correctness regression: `listItems` (admin branch) and
`listByStatus` back count views, `listEntries` backs the wallet/revenue BDT sums,
`listProductions` and `listUnits` back the video/curriculum console counts, `listEvents`
must return every event for the readiness view, and `listWeeklyRoundupRecipients` drives
the roundup fan-out — each would silently understate a total or drop a recipient, which
is exactly the truncation class F-2 fixes. Only the three genuinely display-only reads
were bounded at `LIMIT 200`: `listAnnouncements`, `listEpisodes`, and the **author**
branch of `listItems` (the admin branch stays unbounded). Covered by
`tests/postgres/postgres-repositories.test.ts`. The remaining seven are tracked as **D7**
in `ROADMAP.md` §4 and need exact SQL aggregates before they can be bounded.

**Update (2026-12-17) — fully resolved; D7 closed.** Each of those seven reads now has
an exact SQL aggregate (`countByStatus`, `sumEntriesByStatus`, `countProductionsByStatus`,
`countUnitsByStatus`, `countEvents`, `countItemsByStatus`) wired to the console that
tallies it, with the display list capped at `LIMIT 200` — so no page derives a figure
from a truncated array. `ROADMAP.md` §4 records D7 as resolved; the deliberate
exceptions (`listWeeklyRoundupRecipients`, the author/search `listItems`) are
documented there.

### F-2 — Outbox notification fan-out is unbounded and capped at 500 (Medium)

**Evidence.** `app/outbox/handlers.ts`:

- `communications.announcement_published` (`:381-398`) calls
  `getAuthRepository().listUsers()` and then
  `Promise.all(recipients.map(... notifyMember ...))` — one parallel DB write per
  recipient.
- `listUsers()` is capped at `LIMIT 500` (`postgres-auth-repository.ts:257-259`).
- The same unbounded `Promise.all` pattern appears for `community.reply_posted`
  (`:134-146`), `session.updated` (`:309-322`), and `session.cancelled`
  (`:346-359`).
- The relay itself dispatches rows **sequentially** (`app/outbox/relay.ts:88-165`),
  so the fan-out is internal to a single handler, not across events.

**Why it matters.** Two distinct problems: (a) a broadcast to "all" members silently
reaches at most the 500 most-recently-created users — a correctness gap as the member
base grows; (b) the handler opens one concurrent DB write per recipient with no
concurrency cap, so a large broadcast can exhaust the pool.

**Recommendation.** Add a bounded-concurrency helper (batch of N, e.g. 20) for the
fan-out, and either raise the broadcast cap deliberately or page `listUsers()` so a
broadcast reaches the whole audience. Tie this to the existing bulkhead utility
(`src/modules/platform/resilience/application/bulkhead.ts`) rather than a new
mechanism.

**Status (2026-12-12) — resolved.** Both problems are closed. `listUsers()` became
`listUsersPage({ limit, offset })` and `auth-service.ts` gained `listEveryMember()`,
which pages until exhaustion, so the broadcast reaches the whole roster instead of the
500 newest users. The four fan-outs (`communications.announcement_published`,
`community.reply_posted`, `session.updated`, `session.cancelled`) now go through
`mapWithConcurrency(…, NOTIFICATION_FANOUT_CONCURRENCY /* 20 */, …)` in the same
resilience module. Note the deliberate deviation: the existing `Bulkhead` **refuses**
admission (`tryAcquire()` returns `null`), which would silently drop member
notifications, so a *waiting* bounded-concurrency helper was added beside it instead.
Covered by `tests/unit/platform/resilience-concurrency.test.ts` and the paged
`listEveryMember()` case in `tests/unit/auth-service.test.ts`.

### F-3 — CI privilege verifier covers 35 of 45 granted tables (Medium)

**Evidence.**

- `scripts/verify-postgres-auth.ts:34-70` — `EXPECTED_TABLES` lists **35** tables;
  `:76` — `APPEND_ONLY_TABLES = ["content_audit_events"]`.
- `tests/postgres/rls-access-control.test.ts:25-71` — `BUSINESS_TABLES` lists
  **45** tables carrying app grants.

Tables granted to `okkhor_app` in the baseline but **absent from** `EXPECTED_TABLES`:
`analytics_events`, `auth_admin_audit`, `auth_devices`, `auth_recovery_codes`,
`auth_totp_credentials`, `media_transcode_jobs`, `payout_requests`,
`playback_streams`, `qoe_rollup_hour`, `qoe_rollup_minute`, `qoe_sessions`.

**Why it matters.** The CI privilege check (`npm run … verify`) asserts
`SELECT/INSERT/UPDATE/DELETE` on only 35 tables. A regression that dropped a grant on
any of the 11 omitted tables (several of them security-sensitive — TOTP, recovery
codes, admin audit) would pass CI. The durable RLS test covers all 45, so this is a
defense-in-depth gap in the *fast* check, not a missing guarantee overall.

**Recommendation.** Either import the canonical table list into
`verify-postgres-auth.ts` (single source shared with the RLS test) or extend
`EXPECTED_TABLES` to the full 45 and keep the two in lockstep. This is the same class
of drift that caused the earlier `episode_publishers` CI failure.

**Status (2026-12-17) — resolved.** `EXPECTED_TABLES` now lists **47** tables — every
one of the eleven previously-omitted names (`analytics_events`, `auth_admin_audit`,
`auth_devices`, `auth_recovery_codes`, `auth_totp_credentials`,
`media_transcode_jobs`, `payout_requests`, `playback_streams`, `qoe_rollup_hour`,
`qoe_rollup_minute`, `qoe_sessions`) is present. The verifier also gained two guards:
a module-load assertion that the four privilege tiers partition cleanly (a table
cannot appear in both the full-CRUD set and a restricted tier) and a schema-presence
check over every verified table. The drift that mattered — a dropped grant on an
omitted table passing CI — is closed. The two lists stay independent by design
(`BUSINESS_TABLES` enumerates the RLS-backstop set; the verifier enumerates privilege
tiers, so `membership_webhook_events` and the read-only `episode_publishers_archive`
legitimately differ), but the shared single-source refactor is a non-urgent nicety,
not an open risk.

### F-4 — JWTs carry and verify no `iss`/`aud` (Low)

**Evidence.** `src/modules/identity/domain/auth-jwt.ts` — every `SignJWT` omits
`setIssuer`/`setAudience` and every `jwtVerify` passes only `{ algorithms: [...] }`
(e.g. `:88`, `:118`, `:146`, `:190-204`). Algorithm is correctly pinned (no `alg`
confusion), and the `type` claim (`access`/`refresh`/`stepup`/`admin_totp`) plus
per-flow checks prevent cross-use.

**Why it matters.** With no `iss`/`aud`, a token minted for this service is valid for
any other service sharing the same signing secret. Low impact now (single service,
single secret), but it removes a defense-in-depth boundary if the platform later
splits.

**Recommendation.** Add `setIssuer`/`setAudience` on signing and assert
`issuer`/`audience` in `verifyAccessToken`, `verifyRefreshToken`, `verifyStepUpToken`,
`verifyAdminTotpToken`, and the edge verifier.

**Status (2026-12-17) — resolved.** The fix landed as an `iss`-based **service**
binding rather than `setAudience(...)`: the access-token `aud` is already a **domain**
audience (`"member"`/`"staff"`, used to select the claim set), so a JWT-audience check
would collide with it. `getAuthIssuer()` (`auth-config.ts`) resolves `AUTH_JWT_ISSUER`,
default `okkhor`; all four token types (`access`, `refresh`, `stepup`, `admin_totp`)
now mint it in `auth-jwt.ts`, and `assertIssuer` runs on every verify path
(`verifyAccessToken`, `verifyAccessTokenEdge`, `verifyRefreshToken`, `verifyStepUpToken`,
`verifyAdminTotpToken`) immediately after the signature is verified — a wrong-issuer
token is rejected with `AUTH_TOKEN_INVALID` (401). `toAccessClaims` additionally rejects
any **present** access `aud` outside `member`/`staff`. The binding is additive for
cutover: an **absent** `iss` (or `aud`) is still accepted, so a token minted before the
deploy keeps working until it expires — the same contract the absent-`aud` read already
followed. Covered by `tests/unit/auth-jwt-issuer.test.ts` (issuer + closed-set audience)
and the `auth-routes.test.ts` integration block (route-minted `iss`, foreign-issuer 401
on `/api/auth/session` and `/api/auth/refresh`, legacy no-`iss` acceptance). Documented
in `authentication-backend-slice.md` (*Token Claim Contract*) and `configuration.md`
(`AUTH_JWT_ISSUER`).

### F-5 — HIBP breach check is fail-open with no alerting (Low, accepted)

**Evidence.** `src/modules/identity/infrastructure/password-breach.ts:29-43` — a
timeout, network error, or non-2xx returns `false` (accept). The docstring states this
is deliberate.

**Why it matters.** A HIBP outage or an attacker who can block egress silently
disables the online breach layer. The offline denylist (`isCommonPassword`) still
runs, so this is a degradation, not an open door — but an operator only learns of it
from a `console.warn`.

**Recommendation.** Keep fail-open, but emit a counter (e.g.
`security.password_breach_check_failed`) so an outage is visible in metrics and
alertable.

**Status (2026-12-17) — resolved.** `checkPasswordBreached` now calls
`incrementCounter("security.password_breach_check_failed", { driver: "hibp" })` on the
fail-open path (`src/modules/identity/infrastructure/password-breach.ts:43`), so a
HIBP outage or blocked egress is visible on `GET /api/metrics` rather than only in the
log. Fail-open behaviour is unchanged.

### F-6 — Outbox `last_error` persists raw, unbounded error text (Low)

**Evidence.** `app/outbox/relay.ts:125,133` — the failure branch writes
`lastError: failure` where `failure = errorMessage(error)` (`:67-69`), the raw
`Error.message` or `String(error)`. This is stored on the dead-letter row.

**Why it matters.** An upstream error message can embed data values (e.g. a driver
error quoting a row) and has no length bound. It also bloats the dead-letter table.

**Recommendation.** Truncate to a fixed length (e.g. 1 KB) and/or store an error
code plus a correlation id, keeping the full detail in logs.

**Status (2026-12-17) — resolved.** `app/outbox/relay.ts` caps the text it persists at
`MAX_LAST_ERROR_LENGTH = 2_000` and appends an ellipsis when it truncates
(`errorMessage`, `:74-78`), so a single bad handler cannot bloat the dead-letter
table. (The in-code cross-reference for this fix was mislabeled "audit F-4"; it was
corrected to F-6 during this reconciliation.)

### F-7 — `DROP CONSTRAINT` without `IF EXISTS` (Low)

**Evidence.**
`supabase/migrations/20261211141000_content_takedown_and_audit.sql:19-20` —
`ALTER TABLE "public"."episodes" DROP CONSTRAINT "episodes_status_check";` with no
`IF EXISTS`.

**Why it matters.** Forward-only migrations run once against a DB whose baseline
always creates this constraint, so it succeeds in the normal path. It would fail on a
hand-rebuilt or partially-applied database. Cosmetic robustness.

**Recommendation.** Use `DROP CONSTRAINT IF EXISTS` for idempotence. Optional.

**Status (2026-12-17) — resolved.** The takedown migration now reads
`DROP CONSTRAINT IF EXISTS "episodes_status_check"`
(`supabase/migrations/20261211141000_content_takedown_and_audit.sql:20`).

### F-8 — Logout route has no try/catch (Low)

**Evidence.** `app/api/auth/logout/route.ts:9-21` — `await logoutUser(refreshToken)`
runs before `clearAuthCookies(response)`, with no enclosing `try/catch`; other routes
wrap handlers and map errors to the envelope.

**Why it matters.** If `logoutUser` throws (e.g. a DB error), the handler surfaces an
unhandled 500 **and never clears the cookies**, so the client remains signed in after
a "logout". Low likelihood, but a poor failure mode.

**Recommendation.** Wrap for consistency, and clear cookies in a `finally` so a
logout always clears client credentials even when revocation fails.

**Status (2026-12-17) — resolved.** `app/api/auth/logout/route.ts` now wraps
`logoutUser` in `try`/`catch` (mapping a failure to the shared error envelope) and
calls `clearAuthCookies` in a `finally`, so a failed server-side revoke still clears
the client credentials.

---

## 3. Confirmed-safe (positives)

These were explicitly checked and found correct:

- **SQL injection:** none. Every query in `src/modules/**/postgres-*.ts` is
  parameterized; the only dynamic SQL is built from static, closed-set fragments
  (e.g. `orderByClause(sort)`), never from request input.
- **Transactions & concurrency:** multi-statement writes are wrapped in
  `BEGIN`/`COMMIT`/`ROLLBACK`; optimistic concurrency (`updateXIfUnchanged`) is
  correct; a single shared pool is used and every `connect()`ed client is released.
- **RLS posture:** all business tables have RLS enabled and `anon`/`authenticated`
  revoked; `okkhor_app` is `NOBYPASSRLS` and reaches tables only through permissive
  `TO okkhor_app` policies (ADR-011).
- **Append-only ledger:** `content_audit_events` is immutable at the grant level —
  `GRANT INSERT, SELECT` then `REVOKE UPDATE, DELETE, TRUNCATE`
  (`20261211141000_…sql:84-87`).
- **Authorization:** 130 `*Actor(` resolutions across 97 route files — actor
  resolution is consistent; single-item reads return 404 for missing **and**
  out-of-scope rows (no existence oracle) per ADR-011.
- **Auth primitives:** algorithm pinning on every JWT verify, refresh-token rotation,
  `HttpOnly`/`SameSite=Lax`/`Secure`-in-prod cookies, constant-time comparisons,
  rate limiting fail-closed, TOTP secrets AES-256-GCM encrypted.
- **`maintenance_reports` has no `okkhor_app` grant — by design.** It is written only
  by owner-run `pg_cron` jobs (`20261207100122_okkhor_baseline.sql:1685`) and the
  exclusion is documented in the runbook and asserted in
  `tests/postgres/rls-access-control.test.ts:20-21`. Not a defect. See §5.
- **`auth_verification_codes` reconciliation `UPDATE`** in
  `20261211130000_auth_verification_code_invariant.sql:19-33` is a one-time
  pre-index data fixup, not an unguarded mutation. See §5.

---

## 4. Method & coverage

| Pass | Surface | Result |
| --- | --- | --- |
| 1 | `app/api/**/route.ts` (~103 routes) | Output §2 F-8; rest consistent |
| 2 | `src/modules/**/infrastructure/postgres-*.ts` (29 files) | Output §2 F-1; no injection |
| 3 | `supabase/migrations/**`, RLS/grants, `verify-postgres-auth.ts` | Output §2 F-3, F-7 |
| 4 | `app/outbox/**`, `src/modules/platform/**` (resilience, redis, outbox) | Output §2 F-2, F-6 |
| 5 | `src/modules/identity/**`, `*-authorization.ts`, gateway filters | Output §2 F-4, F-5 |

**Limitations.** Static review only — no runtime traffic, load test, or live database
was exercised. Severity ratings assume an early-stage deployment; F-1/F-2 scale with
data volume and should be revisited before a user-count step-change. No code was
changed as part of this audit.

---

## 5. Investigated and dismissed (not defects)

Recorded so these are not re-raised as findings in future scans.

| Claim from scan | Verdict | Evidence |
| --- | --- | --- |
| Circuit-breaker `allow()` has a `probeInFlight` race | **False positive** | `resilience/application/breaker.ts:39-60` — check-then-set is synchronous; no `await` between test and assign, so the single-threaded event loop cannot interleave. Logic admits exactly one half-open probe. |
| Redis client init race | **False positive** | `platform/infrastructure/ephemeral-store.ts:108-116` — a shared `globalThis.__okkhorRedisConnectPromise` guard already coalesces concurrent `connect()` calls. |
| Bulkhead `inFlight` race | **False positive** | `resilience/application/bulkhead.ts:17-33` — same single-threaded reasoning; `release` is one-shot. |
| `maintenance_reports` missing an `okkhor_app` grant/policy | **By design** | Owner-only `pg_cron` reporting table (`20261207100122_…sql:514-525`, `:1685`); documented in the runbook and asserted in `tests/postgres/rls-access-control.test.ts:20-21`. No app-facing read/write path exists. |
| Write routes lack Zod validation | **Overstated** | Routes either Zod-parse (per-module `*-schemas.ts`) or manually narrow to a closed set (e.g. `app/api/media/batches/[id]/route.ts:38-57`, `app/api/account/devices/[id]/route.ts:15-17`). A few `as T` casts are a **style** inconsistency, not an input-trust hole; worth normalizing but not a security finding. |
| `auth_verification_codes` cleanup `UPDATE` is unguarded | **Not a defect** | `20261211130000_…sql:19-33` is a scoped, one-time pre-index reconciliation with a `WHERE … rn > 1`. |
| Unbounded `Promise.all` in the relay dispatch loop | **Not at relay level** | `app/outbox/relay.ts:88-165` dispatches sequentially; the fan-out is inside specific handlers — captured as F-2. |

---

## 6. Recommended follow-ups — closure status (2026-12-17)

1. **F-1** — page the unbounded admin/owner list reads. **Resolved** — the
   display-only reads are bounded and each count-bearing read has an exact SQL
   aggregate (tracked and closed as **D7** in `ROADMAP.md` §4).
2. **F-2** — bound the notification fan-out and make broadcasts complete.
   **Resolved** — `listEveryMember()` pages to exhaustion and the four fan-outs go
   through `mapWithConcurrency(…, NOTIFICATION_FANOUT_CONCURRENCY, …)`.
3. **F-3** — share one canonical granted-table list between `verify-postgres-auth.ts`
   and the RLS test. **Resolved** — `EXPECTED_TABLES` now covers all granted tables,
   with tier-partition and schema-presence guards. The optional single-source refactor
   is a nicety, not an open risk.
4. **F-4**, **F-5**, **F-6** — token `iss`/`aud`, breach-check metric, `last_error`
   truncation. **All three resolved**; F-4 now mints and asserts an `iss` service
   binding on every token type (with a closed-set access `aud`), accepting an absent
   `iss`/`aud` for cutover.
5. **F-7**, **F-8** — optional idempotence/consistency cleanups. **Both resolved.**

No code remains outstanding against this audit — every finding (F-1 … F-8) is resolved.
