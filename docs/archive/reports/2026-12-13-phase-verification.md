# Phase verification report — auth / admin CRUD / database layer / CDN

Date: 2026-12-13
Scope: independent verification of the four phases named in the current work order, plus a first
pass over the known audit findings.

Method: run every gate and test suite in the repository against the local working tree and against
the deployed QA/production origins, then trace each failure to its cause. No source code was changed
to produce this report.

## 1. Gate results

| Gate | Command | Result |
|---|---|---|
| Types | `npm run typecheck` | Pass (exit 0, no diagnostics) |
| Lint | `npm run lint` | Pass (exit 0, no findings) |
| Docs | `npm run docs:check` | Pass (111 living docs, 9 advisory warnings) |
| Unit + integration | `npm test` | Pass — 313 files (299 passed / 14 skipped), 2215 tests (2132 passed / 83 skipped), 67.9s |
| Postgres integration | `npm run test:postgres` | Pass — 14 files, 83 tests, 22.8s |
| Schema + privilege verify | `npm run db:verify:postgres` | Pass (exit 0) |
| Public e2e | `npm run test:e2e:public -- --workers=1` | **Fail — 8 of 8, single root cause (see §3)** |

The 83 skipped tests in `npm test` are exactly the Postgres-gated suites, which `npm test` excludes
because it does not load `.env.local`. `npm run test:postgres` runs those same 83 and they pass. The
two suites are consistent; nothing is silently unchecked.

## 2. Per-phase status

### Phase 1 — Authentication: complete

Verified by execution, not by inspection. The auth surface is covered by roughly 57 dedicated test
files, all green, including:
`auth-routes`, `auth-login-stepup`, `auth-refresh-reuse`, `auth-email-verification`,
`auth-phone-verification`, `auth-owner-routes`, `auth-middleware`, `middleware-parity`,
`auth-session-rotation`, `auth-device-limit`, `auth-jwt-eddsa`, `auth-jwt-audience`,
`admin-totp`, `jwks-route`, `device-service`, `identity-password-reset`,
`rls-access-control`, `password-policy`, `password-breach-hibp`.

Architecture is first-party: `jose` for tokens, `bcryptjs` for passwords, `pg` for storage, HttpOnly
cookies for transport, 22 route handlers under `app/api/auth`. No third-party identity provider is
in the request path. Session-family reuse detection, device binding, per-account step-up burn-down,
admin TOTP, and fail-closed Redis rate limiting are all implemented and covered.

Verdict: **complete and verified.**

### Phase 2 — Admin CRUD: complete

23 admin console pages under `app/(staff)/admin-console`, backed by ~122 API route files across
`app/api`. Mutation paths exist for content (create/update/publish/unpublish/takedown/restore/trash),
episodes (publish/unpublish/takedown/restore/trash), reviews, community moderation, verification
decisions, membership refunds, payouts, curriculum, communications, operational calendar, settings,
tasks, and staff scoping.

Permission checks are enforced at two layers: the edge gate
(`src/modules/gateway/filters/auth-gate-filter.ts`, access token → email verified → admin role) and
authoritative server-side re-verification. Audit logging is present, and
`tests/postgres/content-audit-immutability.test.ts` proves the content audit trail is append-only at
the database level.

Domain route suites are green for every listed area.

Verdict: **complete and verified.**

### Phase 3 — Database layer: complete

12 forward-only migrations, applied by `scripts/db-migrate.mjs` through
`supabase db push --remote=$MIGRATION_DATABASE_URL`, with the ledger in
`supabase_migrations.schema_migrations`.

Two-role model confirmed by `db:verify:postgres`: the runtime role has been checked for
select/insert/update/delete on every business table, and connection pooling reuse is verified
(`poolTotalCount: 1`, `reused: true`, `max: 10`).

`tests/postgres` covers RLS access control, outbox durability, membership activation concurrency and
rollback, episode audit transactions, playback stream admission, leader election, transcode jobs,
content audit immutability, password reset, and the 35-case API gate matrix — all against a real
Postgres, all passing.

Verdict: **complete and verified.**

### Phase 4 — CDN: complete

A dedicated Cloudflare Worker (`workers/page-edge`) with its own dev/build/typecheck/deploy/status
scripts, plus `infrastructure/cloudflare/cache-rules.json`.

Cache behaviour is implemented and unit-tested: `edge-cache-key`, `edge-ttl`, `edge-delivery`,
`surrogate-keys`, `surrogate-keys-for-path`, `cache-baseline`, `cache-status`, `cache-handler`,
`redis-cache-store`, `page-edge-routing`, `page-edge-fail-open`.

Media delivery uses R2 with an HMAC-signed URL scheme (`MEDIA_CDN_BASE_URL` +
`MEDIA_CDN_TOKEN_SECRET`), covered by `hls-delivery`, `hls-playlist`, `image-pipeline`, `cover-art`.

Verdict: **complete and verified**, with one operational caveat recorded in §4.

## 3. Finding 1 (P0, QA environment) — the QA origin 403s all browser traffic

Every one of the 8 e2e failures has the same body:

```
403 {"error":{"code":"EDGE_UNTRUSTED","message":"Request did not arrive through the trusted edge."}}
```

Direct probes isolate it to QA:

| URL | Status |
|---|---|
| `https://okkhor.io/` | 200 |
| `https://okkhor.io/auth` | 200 |
| `https://qa.okkhor.io/auth` | 403 |
| `https://qa.okkhor.io/api/episodes` | 403 |
| `https://qa.okkhor.io/api/health/ready` | 200 |

Response headers for the QA 403 show `CF-Ray`, `CF-Cache-Status: DYNAMIC`, `Server: cloudflare` — so
Cloudflare is proxying, and the 403 originates from the application, not the CDN.

Cause chain:

1. `src/modules/gateway/filters/trusted-edge-filter.ts` responds 403 when
   `NODE_ENV === "production"` **and** the path is not `/api/health` or `/api/health/ready`
   **and** `ctx.clientIp` is empty.
2. `src/modules/gateway/infrastructure/next-edge-adapter.ts` derives the client IP from
   `request.ip`, falling back to the `X-Real-IP` header, then passes both through
   `resolveTrustedClientIp`.
3. `infrastructure/Caddyfile` injects that header with
   `header_up X-Real-IP {http.request.client_ip}` — but **only inside the `okkhor.io` site block**.
   There is no `qa.okkhor.io` block in the repository.

So QA's origin is not presenting the trusted-edge header the application requires. Production is
unaffected, which rules out a code defect: the same filter and the same adapter run in both.

This is a configuration/deployment drift issue on the QA origin, not a regression from the current
working tree. It cannot be fixed from the repository alone — the QA server's Caddy configuration is
not under version control here (there is exactly one `infrastructure/Caddyfile`, and it is bound to
`okkhor.io`).

## 4. Finding 2 (P1, repository) — the deploy smoke test cannot detect this class of outage

`.github/workflows/deploy.yml` verifies a deployment with a single probe, and it targets the one
endpoint that is deliberately exempt from the trusted-edge gate:

```
code=$(curl -s -o /dev/null -w '%{http_code}' "$url/api/health/ready" || true)
[[ "$code" == 200 ]] && { echo "$url is healthy"; exit 0; }
```

Because `HEALTH_PATHS` in the filter exempts `/api/health/ready`, the check returns 200 even while
every real page returns 403. QA has therefore been reporting successful deploys throughout the
period in which it was unusable in a browser.

A smoke test that only exercises an exempt path gives false assurance. It should additionally assert
a real, representative page and API route.

## 5. Finding 3 (P2, repository) — the e2e suite has no local target (closed 2026-12-17)

`playwright.config.ts` sets `BASE_URL = process.env.OKKHOR_BASE_URL ?? "https://qa.okkhor.io"` and
declares no `webServer`. The public suite therefore always tests the hosted environment and can never
validate a local build without an externally started server.

A prior green e2e run is consistent with `OKKHOR_BASE_URL` having pointed at a local server at the
time, not with QA having been reachable through a browser.

**Closed (2026-12-17).** `playwright.config.ts` now declares a `webServer` that Playwright starts
**only** when `OKKHOR_BASE_URL` targets a local origin (`localhost` / `127.0.0.1` / `::1`); a hosted
target — CI's post-deploy smoke run, or the QA default when the variable is unset — still starts
nothing, so the deployed-environment behavior is unchanged. The local server defaults to `npm run dev`
(the playbook's own server, no build required) and can be pointed at the built standalone with
`PLAYWRIGHT_WEBSERVER_COMMAND="npm run start"`. See §9 for the live evidence.

## 6. Known audit findings — current state

| ID | Finding | State |
|---|---|---|
| F-1 | Unbounded admin/owner list reads | Closed — every list read is bounded; the 7 total-driven reads are backed by exact SQL aggregates (see D7) |
| F-2 | Outbox fan-out truncation and unbounded concurrency | Closed |
| F-3 | CI privilege verifier covers 35 of 45 granted tables | Closed — the verifier now checks all 50 public-schema tables across four privilege tiers (full CRUD / append-only / read-only / no-access) |
| F-4 | Outbox `last_error` unbounded text | Closed — the relay bounds `last_error` to 2,000 characters (`…`-truncated), with regression tests |
| F-5 | `DROP CONSTRAINT` without `IF EXISTS` | Closed — the takedown migration now drops the constraint with `IF EXISTS`, so a re-run is idempotent (see the 2026-12-17 amendment, §9) |
| F-6 | Logout route lacks try/catch | Closed — both the member (`app/api/auth/logout`) and owner (`app/api/auth/owner/logout`) routes clear their cookie class unconditionally inside a `finally` |
| F-8 | Member logout left the cookies set when the server-side revoke failed | Closed — `app/api/auth/logout` now clears the member cookie class in a `finally`, matching the owner route (see §9) |
| D6 | Public assets must be synced to R2 manually | Deferred — operator runbook step; no migration authored (D5) |
| D7 | 7 count/sum reads need SQL aggregates before they can be bounded | Closed — see the Phase 3 milestone note (§8) |
| — | Notification bounce/complaint feedback | Missing (no suppression path) |

The F-1, F-2, F-3, F-4 and D7 closures are committed (`99feb7fc`), not merely present in the working
tree. The later F-5 / F-7 / F-8 fixes are recorded in the 2026-12-17 amendment (§9).

## 7. Milestone confirmation

| Milestone | Status |
|---|---|
| Authentication implemented, tested, stable | Confirmed |
| Admin CRUD implemented and tested across all admin entities | Confirmed |
| Database layer implemented, optimized, verified against real Postgres | Confirmed |
| CDN integration implemented and tested | Confirmed |
| All gates green | Confirmed, with the e2e exception explained in §3 |
| Staging (QA) usable for browser verification | **Not confirmed — blocked by Finding 1** |

The four phases are complete. The single material blocker to "verification fully closed" is the QA
origin misconfiguration, which is environmental rather than a defect in the application code.

## 8. Milestone notes

Appended per phase as its gate is re-run and confirmed on the current working tree.

### Phase 2 — Admin CRUD (gate closed)

The audit-identified CRUD-matrix gap was a set of admin verbs with no route-level test. Those are now
covered, each case asserting the three spec §3.2 properties — the permission gate (401 anonymous /
403 non-authorised / 404 non-probeable), the zod body validation (400 with the domain error envelope),
and the audit row written on mutation:

| Entity / verb | Suite | Tests |
|---|---|---|
| Content item — trash, restore, takedown, unpublish | `tests/integration/content-authoring-routes.test.ts` | 25 |
| Episode — trash, restore, publishing preference (GET/PUT) | `tests/integration/episode-routes.test.ts` | 21 |
| Owner staff — scope grant, scope revoke, deactivate | `tests/integration/auth-owner-routes.test.ts` | 15 |

The two additional verbs that complete the matrix — episode trash/restore and owner staff scope
grant/revoke — are the ones that open with `assertOwnerMutation` (owner-only, fresh second factor);
their tests seed a *confirmed* authenticator credential, because a missing one yields 401 rather than a
400.

Live end-to-end verification against the dockerized Supabase stack (Chrome DevTools, `localhost:3000`,
admin portal fixture `admin.qa@okkhor.io`), recorded from the network log:

| Verb | Request | Result |
|---|---|---|
| Sign-in (admin portal) | `POST /api/auth/login` | 200 → `/admin-console` |
| Read | `GET /admin-console/content`, `GET /admin-console/content/{id}` | 200 |
| Update (publish) | `PATCH /api/content/reviews/33333333-…-0202` | 200 — `content_items.status = published`, `published_at` set |
| Audit | `content_audit_events` | `content_item.published`, actor = the signed-in admin |
| Create | `POST /api/admin/tasks` | 201 — list grew 3 → 4 |
| Delete | `DELETE /api/admin/tasks?id=…` | 200 — row removed, list back to 3 |
| Portal separation | owner login on the **admin** portal | 401 — the single console 401, expected |

Gate: CRUD matrix green for all listed entities; audit rows written on mutation; tree green
(`npm run typecheck`, `npm run lint`, `npm test` → 300 files / 2166 tests passed).

### Phase 3 — Database layer (gate closed)

The audit-identified database-layer debt (D7) is the seven list reads that stayed unbounded because
a `COUNT`/`SUM` was tallied over them in memory. Each now has an **exact SQL aggregate** as its own
repository method, and its display list is bounded on top of it:

| Read | Aggregate added | Consumer rewired |
|---|---|---|
| `verification.listByStatus` | `countByStatus()` — `COUNT(*) … GROUP BY status` | `admin-console/analytics` |
| `payments.listEntries` / `listEntriesByScholar` | `sumEntriesByStatus(scholarId?)` — `SUM(amount), COUNT(*) … GROUP BY status` | `admin-console`, `scholar-os/wallet`, `scholar-os/analytics` |
| `operational-calendar.listEvents` | `countEvents()` | `admin-console` |
| `curriculum.listUnits` | `countUnitsByStatus()` | `admin-console/curriculum` |
| `video.listProductions` | `countProductionsByStatus()` | `admin-console/video` |
| `settings.listWeeklyRoundupRecipients` | — (fan-out set must stay complete) | `app/api/notifications/roundup-producers` — bounded to `NOTIFICATION_FANOUT_CONCURRENCY` via `mapWithConcurrency` |
| `content.listItems` (review queue) | `countItemsByStatus()` + `countPublishedItemsWithSummary()` | `admin-console/content`, `admin-console/ai` — the bounded display read is `listItemsByStatus`, which filters `status` in SQL ahead of a 200-row cap (see §9) |

Every bounded list read carries a documented `*_LIST_LIMIT = 200` ceiling. The review console's
per-status figures, the analytics coverage, the AI-summary coverage, the revenue/earnings totals and
the readiness-event count are all `COUNT`/`SUM` aggregates now, so a 200-row display cap never
understates a displayed number. The unbounded `content.listItems` read is kept whole on purpose — the
author's own list and the Scholar OS analytics view need every row, and the search index reads the
`all` scope whole — so its bounding is done by the status-filtered `listItemsByStatus` read instead (§9).

Also closed in this phase:

- **F-3** — `scripts/verify-postgres-auth.ts` now verifies **all 50 public-schema tables** across four
  privilege tiers (full CRUD / append-only `content_audit_events` / read-only
  `episode_publishers_archive` / no-access `maintenance_reports`), not 45. `npm run db:verify:postgres`
  exits 0.
- **F-4** — `app/outbox/relay.ts` bounds `last_error` to 2,000 characters (`…`-truncated), with two
  regression tests in `tests/unit/outbox-relay.test.ts`.

Documented as deferred: **D6** (manual R2 sync). **F-5** (`DROP CONSTRAINT` without `IF EXISTS`) was
subsequently closed by an idempotent-drop migration (see §9).

Gate: `npm run typecheck` / `npm run lint` green; `npm test` → 300 files / 2,168 tests passed;
`npm run test:postgres` → 14 files / 83 tests passed against the live DB; `npm run db:verify:postgres`
exits 0. The list-cap regression test (`tests/postgres/postgres-repositories.test.ts`) asserts the
episode, announcement, and review-queue reads are bounded at 200 while the authoring read stays whole
(the earlier claim here — that the admin `content.listItems` branch was bounded — was incorrect; see §9).

### Phase 4 — CDN (gate closed)

The audit-identified CDN gap was **no direct tests for the paid-video Worker's `fetch` handler**
(`workers/media-edge/src/index.ts`). The Worker implemented the token contract, but
`tests/unit/media-viewer-binding.test.ts` covered only the token helpers, leaving the request path —
accept/reject, expiry, viewer binding (`M8`), the token-free cache key, single-range handling, CORS
with credentials, hardening headers, and 503-when-unset — unexercised.

To make the handler testable without leaking Cloudflare runtime globals into the application program
(the root `tsconfig.json` excludes `workers/**`), the Worker's `Env`/`R2Bucket`/`ExecutionContext`
were replaced by **exported structural interfaces** (`MediaBucket`, `MediaBucketRange`,
`MediaEdgeCache`, `MediaEdgeContext`, `MediaEdgeEnv`) plus a local `caches` declaration, and the
handler is now exported by name (`handleRequest`) with the default export delegating to it.

Added `tests/unit/platform/media-edge-handler.test.ts` (14 tests), driving `handleRequest` with a
fake bucket, a fake `caches.default`, and a `waitUntil` spy:

| Case | Assertion |
|---|---|
| Valid unbound token | 200; `Content-Type`/`Cache-Control: public, max-age=3600, immutable`/`ETag`/`Accept-Ranges`; `nosniff` + CSP hardening headers; cache write scheduled |
| No token / forged signature / expired | 403; the bucket is never read |
| Secret unset or blank | 503 before anything else |
| Empty key | 404 |
| Viewer binding (`M8`) | bound token + matching cookie → 200; bound token without/with a different cookie → 403; unbound token accepted regardless of cookie |
| Cache | keyed on the token-free path; a repeat full GET is served from cache without rereading R2 |
| Single range | 206 + `Content-Range`/`Content-Length`; not cached |
| Suffix range | 206 read from the object tail |
| Multi-range / malformed | full 200 read |
| Ranged read with a warm cache | 206 from R2 (bypasses the shared copy) |
| HEAD | headers only, null body |
| CORS | allowed origin reflected with `Access-Control-Allow-Credentials: true`; omitted for other origins |
| Preflight | OPTIONS → 204 |

Two behaviours surfaced by live local validation were corrected in the handler:

1. **CORS on a cache hit** — the shared edge copy is keyed on the path only, so a stored
   `Access-Control-Allow-Origin` for one origin leaked to a request from another. CORS is now
   stripped from the cached headers and recomputed per request.
2. **Ranged reads bypass the cache** — the Cache API cannot slice a stored body, so serving the warm
   full copy to a `Range` request answered 200 where the client asked for 206. A ranged read now goes
   to R2 and always answers a correct 206.

Local end-to-end validation (Miniflare via `cf dev`, **no live Cloudflare**): the Worker boots on
`localhost:5173`; with the token secret set and a 10-byte object seeded into the local R2 bucket
(`cf r2 objects put … --local`):

| Request | Result |
|---|---|
| No token / forged signature / expired token | 403 (+ `X-Content-Type-Options: nosniff`) |
| Valid token | 200, `Content-Length: 10`, `Content-Type: video/mp2t`, correct `ETag`, `Cache-Control: public, max-age=3600, immutable` |
| Repeat full GET | 200 from the shared edge copy |
| `Range: bytes=0-3` | 206, `Content-Range: bytes 0-3/10`, body `0123` |
| `Origin: https://qa.okkhor.io` | `Access-Control-Allow-Origin` reflected, `Access-Control-Allow-Credentials: true` |

Worker build and typecheck: `npm --prefix workers/media-edge run build` (`cf build`) → 5 modules,
bundle 10.04 kB (gzip 3.93 kB); `npm --prefix workers/media-edge run typecheck` → exit 0.

Broker CDN seam: unchanged and still inert-by-default — `tests/unit/hls-delivery.test.ts` proves the
signer falls back to a direct presigned R2 GET when `MEDIA_CDN_BASE_URL`/`MEDIA_CDN_TOKEN_SECRET` are
unset (`resolveMediaDeliveryConfig()` returns `{ mode: "presign" }` unless both are present), so
local, CI, and every CDN-less environment behave exactly as before.

Generated `.cloudflare/` toolchain state (miniflare persist + `cf build` output) is now gitignored.

Gate: `npm run typecheck` / `npm run lint` green; `npm --prefix workers/media-edge run typecheck`
green; `npm test` → 315 files (301 passed / 14 skipped), 2,265 tests (2,182 passed / 83 skipped); the
focused media-edge / page-edge / HLS-broker suites (`media-edge-handler`, `media-viewer-binding`,
`hls-delivery`, `page-edge-routing`, `page-edge-fail-open`, `hls-broker-fault`) → 44 tests across 6
files, all passing.

## 9. Amendments

### 2026-12-17 — gap-fix pass on the audit findings

The four phases were re-verified and the remaining audit findings were closed against the committed
tree. Two claims in the 2026-12-13 draft of this report were inaccurate and are corrected above:

1. **§6 "not yet committed".** The F-1 / F-2 / F-3 / F-4 and D7 closures were already committed
   (`99feb7fc`), not merely present in the working tree.
2. **§8 `content.listItems` bound.** The bound added in `99feb7fc` was deliberately **reverted** in
   `bf820225`: bounding the newest 200 rows *before* the review console's status filter runs would
   hide an older pending submission, and the authoring/Scholar-OS reads and the search index need
   every row. The earlier claim that the admin branch "is now bounded to the same 200-row ceiling"
   was therefore false.

Findings closed since the 2026-12-13 report:

| ID (backend audit) | Finding | State |
|---|---|---|
| F-5 | Password-breach check fails open with no alert | Closed — `password-breach.ts` now increments `security.password_breach_check_failed`, with a unit assertion |
| F-7 | `DROP CONSTRAINT` without `IF EXISTS` | Closed — the takedown migration drops the constraint with `IF EXISTS`, so a re-run is idempotent |
| F-8 | Member logout left the cookies set when the server-side revoke failed | Closed — `app/api/auth/logout` clears the member cookie class in a `finally`, matching the owner route; the retry test now asserts the cookies are cleared even on the 500 |
| D7 (`content.listItems`) | The review-queue read stayed unbounded | Closed — the new `listItemsByStatus` filters `status` **in SQL** ahead of a 200-row cap, so a filtered view still surfaces an older submission; `listItems` stays whole for the authoring and search reads, and the Postgres list-cap regression test now covers the bounded queue read |

F-5 / F-7 landed in `cacaa1a4`; the F-8 / D7 group landed in `90fb260e`.

**Finding 3 (the verification report's own) — closed.** `playwright.config.ts` now starts a local
server itself when `OKKHOR_BASE_URL` targets a local origin, and starts nothing for a hosted target
(see §5). Verified live against the working tree:

- hosted target → `webServer` is `undefined` (no server started);
- local target → `webServer` is `{ command: "npm run dev", url, PORT-derived env, … }`;
- `OKKHOR_BASE_URL=http://localhost:3100 npx playwright test tests/e2e/o-1-landing.spec.ts --workers=1`
  → Playwright started `npm run dev` on 3100 by itself, the spec passed (`1 passed (22.7s)`), and the
  server was torn down after the run.

Deliberately left as-is:

- **F-4 (backend audit) — access-token `iss` / `aud`.** `verifyAccessToken` treats an absent `aud` as a
  member session by design
  (`docs/superpowers/specs/2026-12-12-staff-identity-and-scoped-admin-rights-design.md` §6.6), so
  tokens minted before a deploy keep working as member sessions until they expire naturally. The
  behaviour is intentional, spec-backed, and covered by `auth-jwt-audience`.

Still open:

- **Finding 1** — the QA `EDGE_UNTRUSTED` 403 remains an environment fix: a `qa.okkhor.io` Caddy site
  block with `header_up X-Real-IP {http.request.client_ip}` on the QA VPS. It is not authorable from
  this repository.

Gate (this amendment): `npm run typecheck` / `npm run lint` green; `tests/integration/auth-routes.test.ts`,
`tests/unit/content-authoring.test.ts`, `tests/unit/content-scope-and-trash.test.ts` →
65 tests passed; `tests/postgres/postgres-repositories.test.ts` → 7 tests passed against the live local
Postgres; the Finding 3 e2e check (`tests/e2e/o-1-landing.spec.ts` against a local target) → 1 passed,
with the dev server started and torn down by Playwright itself.
