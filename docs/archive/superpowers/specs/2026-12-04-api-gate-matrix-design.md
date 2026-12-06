# API Route Gate Matrix — Design

**Date:** 2026-12-04
**Status:** Approved (design) — revised 2026-12-05 (DB target = local Supabase CLI stack) — pending implementation plan
**Companion audit:** [docs/reports/2026-12-04-route-role-audit.md](../../reports/2026-12-04-route-role-audit.md)
**Guiding skill:** `trae-remote-official:build-web-data-visualization:testing-data-visualizations`

## 1. Context

The route-by-role audit (`2026-12-04-route-role-audit.md` §2) produced a hand-run matrix of API
gate outcomes across four principals (anonymous / free / paid / admin). That matrix proved the gate
is correct **today**, but nothing in the suite pins it. The gaps it found:

- No table-driven per-role API gate test exists.
- `/api/verification/applications` (admin-only) and `/api/episodes/workspace` (scholar|admin) have
  no handler test.
- The existing playback-gate tests cover the membership direction but not the broader role matrix.

The authz **decision** lives in application code (`resolveViewerAccess`, `resolvePlaybackAccess`,
`hasActiveAccess`, role predicates), not in SQL. This suite therefore exists to pin the *decision*
outcome per route per tier — and, because it runs against the real repositories, to additionally
exercise the storage layer (row mappers, JSONB roles, `timestamptz`, FK constraints).

## 2. Decisions

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | **Integration handler tests**, not unit-only | Exercises the real route → service → repository path for each gate. |
| D2 | **Curated gate-bearing set**, not all ~78 routes | Every route that makes an auth/role/membership *decision*, plus small smoke groups for public/method-gated routes. Readable, low-maintenance. |
| D3 | **In-process handler invocation** (`NextRequest` + `ACCESS_TOKEN_COOKIE`), not live HTTP | Deterministic, matches the existing integration-test pattern, no server process. |
| D4 | **DB-backed against the local Supabase CLI stack** | Same PG 17 engine as production Supabase, and it exercises the Supabase-only migration branches (`anon`/`authenticated` lock-down, `pg_cron`) that CI's vanilla Postgres skips. Plus storage-layer fidelity (mappers / JSONB / constraints). The suite stays `DATABASE_URL`-agnostic, so it also runs unchanged against plain Docker Postgres. |
| D5 | Same tier shape as the audit: `anon` / `free` / `paid` / `admin` | Continuity with the audit table. |
| D6 | Assert `response.status` (+ `error.code` on 401/403); no body-shape beyond the membership payload assertion | Keep the contract to the gate, not incidental payloads (testing skill: avoid brittle over-assertion). |

## 3. Scope — the route table

| Class | Expected | Routes |
|---|---|---|
| Public | 200 every tier | `/api/health`, `/api/health/ready`, `/api/episodes`, `/api/content/items`, `/api/archive/search?q=` |
| Auth-required | anon 401 → others 200 | `/api/auth/session`, `/api/membership`, `/api/library`, `/api/sessions`, `/api/community/threads`, `/api/notifications`, `/api/notifications/unread-count`, `/api/settings`, `/api/auth/sessions` |
| Scholar-or-admin | anon 401 → free 403 → paid/admin 200 | `/api/episodes/workspace` |
| Admin-only | anon 401 → free/paid 403 → admin 200 | `/api/admin/tasks`, `/api/community/moderation/threads`, `/api/community/moderation/reports`, `/api/verification/applications`, `/api/content/reviews` |
| Publisher-or-admin | anon 401 → free/paid 403 → admin 200 | `/api/episodes/reviews` |
| Method-gated | GET not exported (framework 405, all tiers) | `/api/curriculum`, `/api/feedback`, `/api/communications`, `/api/video`, `/api/payments` |
| POST auth | anon 401 (only the anon case is asserted) | `/api/feedback`, `/api/communications`, `/api/video`, `/api/payments`, `/api/payments/checkout`, `/api/curriculum`, `/api/sessions`, `/api/admin/users/{uuid}/roles` |

**Failure codes asserted on 401/403** (D6): 401 → `AUTH_UNAUTHORIZED`; 403 →
`EPISODE_FORBIDDEN` (workspace, episodes/reviews), `CONTENT_FORBIDDEN` (content/reviews),
`COMMUNITY_FORBIDDEN` (moderation), `VERIFICATION_FORBIDDEN`, `TASK_FORBIDDEN` (admin/tasks).

**Two corrections to the audit's grouping (verified against the handlers):** `/api/episodes/reviews`
and `/api/content/reviews` export **`GET`** (see `app/api/episodes/reviews/route.ts`,
`app/api/content/reviews/route.ts`), so they are **role-gated, not method-gated**. `episodes/reviews`
gates on `canApproveEpisodes` = `canPublish || admin`; `content/reviews` gates on
`canReviewContent` = `admin`. The curated `paid` tier (`["learner","scholar"]`, no publisher grant)
therefore gets 403 on both — the same shape as the admin-only rows.

**Method-gated in-process note:** a route that does not export `GET` cannot be *invoked* as a handler
in-process. The suite therefore asserts the equivalent fact — that the module does not export `GET`
(which is what makes the Next.js router answer 405) — rather than a synthesized `Response`.

**Membership differential** (same status, different payload): `/api/membership` → anon 401; free
`state.status === "none"`; paid `state.status === "active"`.

**Not covered here (deliberately):** the playback lock/unlock differential remains in
`tests/integration/hls-playlist-route.test.ts` and `tests/integration/episode-detail-gating.test.ts`;
the page/middleware gate remains in `tests/integration/auth-middleware.test.ts`.

## 4. Harness

Mirror the existing DB-backed test convention (`tests/postgres/*.test.ts`).

- Import each route handler directly, e.g.
  `import { GET as workspace } from "@/app/api/episodes/workspace/route";`
- Build a request: `new NextRequest("http://localhost/api/…")`, then
  `req.cookies.set(ACCESS_TOKEN_COOKIE, token)` from
  `@/src/modules/identity/domain/auth-config`.
- Mint a session with `provisionUser({ email, phoneNumber, displayName, password, locale, roles })`
  from `@/src/modules/identity/application/auth-service`; the access token is
  `session.tokens.accessToken`.
- Paid tier: `getMembershipRepository().upsertMembership({ userId, accessStartsAt, accessEndsAt,
  updatedAt })` from `@/src/modules/membership/infrastructure/membership-repository`.
- The matrix is a `const ROUTES` array consumed with `it.each`, one row per (route, tier, expected
  status).

## 5. Tier provisioning

Provisioned once per suite into Postgres, using `randomUUID()`-suffixed emails/phones so the suite
never collides with seeded or prior-run rows:

| Tier | Roles | Membership |
|---|---|---|
| `anon` | — (no cookie) | — |
| `free` | `["learner"]` | none |
| `paid` | `["learner","scholar"]` | active (`upsertMembership`, `accessEndsAt` far future) |
| `admin` | `["learner","scholar","admin"]` | — |

## 6. Isolation & cleanup

- **Scoped cleanup.** `afterAll` deletes **only the ids this suite created** (its users +
  memberships), never a blanket `DELETE FROM auth_users`. The existing
  `tests/postgres/postgres-repositories.test.ts` wipes the whole `auth_users`/`episodes`/… set in its
  `afterAll`; serial execution keeps that safe, and scoped cleanup avoids us amplifying the coupling.
- `--no-file-parallelism` (already in `test:postgres`) keeps files serial against the shared DB.
- `closeSharedPostgresPool()` in `afterAll` (matches `membership-repository.test.ts`).

## 7. Prerequisites

**Local Supabase stack (new in this revision)**

- Supabase CLI via **`npx supabase`**, pinned as a `devDependency` (no global install).
- `npx supabase init` once → creates `supabase/config.toml` with `project_id = "okkhor"`.
- **Remapped ports** in `supabase/config.toml`, because the defaults are already bound by the running
  `shothik-web-mirror-v2` Supabase stack: `api 64321`, `db 64322`, `db.shadow_port 64320`,
  `studio 64323`, `inbucket 64324`, `analytics 64327`. Set `db.major_version = 17` to match prod.
- `npx supabase start` → local stack up. `npx supabase stop` to tear down.
- Do **not** use `supabase db reset` for schema: okkhor's migrations live in `migrations/`
  (node-pg-migrate), not `supabase/migrations/`. Apply them with `npm run db:migrate`.

**Why the Supabase stack (not plain Postgres) — a concrete fidelity gain**

- okkhor's migrations are written to be Supabase-aware and **skip their Supabase-only branches on
  vanilla Postgres**. `20261203160000_app_role_policies.cjs` guards the `anon`/`authenticated`
  lock-down on those roles existing (Supabase: they do; CI `postgres:17-alpine`: they do not), and
  `20261203220000_schedule_pg_cron_maintenance.cjs` installs `pg_cron` only where
  `pg_available_extensions` shows it (Supabase: yes; vanilla: no).
- Running the matrix against the Supabase-local stack therefore **exercises those two branches** that
  both CI and plain-Docker local runs never touch — the strongest justification for D4.

**Pointing the app at the local stack**

- The app only reads one connection string, so the local Supabase DB is wired through `DATABASE_URL`
  in `.env.local`: `postgres://postgres:postgres@127.0.0.1:64322/postgres` (Supabase-local's database
  is `postgres`). `MIGRATION_DATABASE_URL` is **optional** — `node-pg-migrate.config.cjs` falls back to
  `DATABASE_URL`.
- The connection role is Supabase-local's `postgres` (owner). Like today's `.env.local`, that
  **bypasses RLS**; production's `okkhor_app` role is `NOBYPASSRLS`
  ([database-roles-and-rls.md](../../runbooks/database-roles-and-rls.md)). The matrix tests the
  app-layer gate, so this matches the existing postgres tests — noted, not a regression.
- Because `.env.local` is local-only, the spec documents the values to set rather than committing them.

**Runner**

- Migrations applied: `npm run db:migrate`.
- Redis is unchanged: `okkhor-redis` on `6380` (plain Docker), not part of Supabase.
- The runner must load `.env.local` so `DATABASE_URL` **and** every `*_STORAGE_DRIVER=postgres` are
  set (otherwise `auto` falls back to memory under `NODE_ENV=test` and the DB is never touched).
- The suite sets a valid (≥32-char) `AUTH_JWT_SECRET` at the top of the file, because `.env.local`'s
  dev secret is 31 chars and `vitest.setup.ts` uses `??=` (so it will not override a loaded value).

## 8. Files

| File | Change |
|---|---|
| `tests/postgres/api-gate-matrix.test.ts` | **new** — `describe.skipIf(!process.env.DATABASE_URL)`, the matrix |
| `supabase/config.toml` | **new** — `project_id = "okkhor"`, ports remapped to 64320–64327 |
| `package.json` | **edit** — `"test:postgres"`: `node --env-file-if-exists=.env.local ./node_modules/vitest/vitest.mjs run tests/postgres --no-file-parallelism`; add `supabase` to `devDependencies`; add `supabase:start` / `supabase:stop` scripts wrapping `npx supabase` |
| `.gitignore` | **edit** — ignore `supabase/.temp/` |

No change to `vitest.config.ts`. Default `npm test` / CI stays **DB-free** — the postgres directory
simply skips without `DATABASE_URL` (so CI needs neither Supabase nor Docker Postgres).

## 9. Non-goals

- No in-memory-store matrix (D4 supersedes it).
- No DOM/pixel snapshots.
- No live-HTTP / dev-server E2E (that is the audit's manual layer).
- No POST mutation-*success* paths — the matrix asserts the auth gate only.
- No unrelated payload-shape assertions.
- No production-change to seed data (audit F1 — a `members_only` seed fixture — stays deferred).
- **No Cloudflare R2, no `wrangler`/Workers, no QStash.** None exist in this runtime; R2's endpoint is
  hardcoded to Cloudflare and there is no local emulator. Redis stays the plain Docker `okkhor-redis`.

## 10. Verification

1. `npm run supabase:start` — local Supabase stack up on the remapped ports.
2. `.env.local` sets `DATABASE_URL` to `127.0.0.1:64322/postgres` (migrations fall back to it).
3. `npm run db:migrate` — apply migrations to the local Supabase database.
4. `npm run test:postgres` — the matrix runs against the local Supabase DB and passes.
5. `npm test` — unchanged, DB-free, green (postgres dir skips).

## 11. Risks

- **Slower / serial** and requires the local Supabase stack to be up and migrated (unlike an in-memory
  run).
- **Port conflict** with the `shothik-web-mirror-v2` Supabase stack — mitigated by the 643xx remap.
- **Role/schema differences vs CI:** the Supabase-only migration branches (the `anon`/`authenticated`
  lock-down, the `pg_cron` install) **will now execute** — which is the point. Validate early that they
  apply cleanly as Supabase-local's `postgres`; if a migration assumes the vanilla-Postgres layout,
  fall back to `okkhor-postgres` — the suite is `DATABASE_URL`-agnostic, so no test change is needed.
- **RLS not exercised here:** connecting as `postgres` (owner) bypasses RLS; production's `okkhor_app`
  is `NOBYPASSRLS`. The matrix tests app-layer authz, so RLS fidelity is out of scope for this spec
  (note: the runbook cites a `tests/postgres/rls-access-control.test.ts` that does not exist — a
  separate, pre-existing gap this spec does not close).
- **Extra stack surface:** `supabase start` also launches auth/storage/rest/realtime services okkhor
  does not use — harmless, but it is more Docker load than `okkhor-postgres` alone.
- **Shared DB coupling** with `postgres-repositories.test.ts`'s blanket deletes — mitigated by serial
  execution and scoped cleanup.
- **Fixture-sensitive routes:** if a route needs a dependency row (e.g. a content item) it must be
  seeded or excluded, so a missing fixture does not surface as a spurious 500 and muddy the gate
  assertion.
- The added value over an in-memory run is **storage-layer fidelity** — and, against plain Docker
  Postgres, the Supabase-only migration branches — not new gate coverage; the gate signal is the same.
