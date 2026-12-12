# Okkhor — Database Migration & System Remediation Report

**Date:** 2026-12-11
**Repository:** `c:\Users\USER\New folder` (branch `development`)
**Target database:** local Supabase-shaped PostgreSQL 17.12 at `127.0.0.1:64322/postgres`
**Migration tool:** Supabase CLI (`supabase db push`) via `scripts/db-migrate.mjs`
**Status:** ✅ **Complete — 3 migrations applied, validated, and verified; all quality gates green.**

---

## Executive summary

The system was moved from a **5-migration baseline** to a **fully-migrated 8-migration state** using a
structured, reversible process: analysis → plan → backup → dry-run → apply → verify → rollback drill →
re-apply → validate.

Three schema migrations were authored and applied to close the persistence-layer gaps behind four of the
seven security fixes delivered in the preceding remediation (episode ownership, Stripe webhook replay,
admin refund concurrency, and the password-reset one-active-code invariant):

| # | Migration | Purpose | Security item closed |
|---|-----------|---------|----------------------|
| 1 | `20261211120000_episodes_author_ownership.sql` | `episodes.author_id` + backfill + index | Episode draft authorization |
| 2 | `20261211121000_membership_payment_hardening.sql` | `membership_webhook_events` dedupe table + `membership_payments.refund_idempotency_key` | Stripe payment + admin refund concurrency |
| 3 | `20261211130000_auth_verification_code_invariant.sql` | one-time dedupe + unique partial index on active verification codes | Password-reset invariant |

**Post-migration validation — all gates passed:**

| Gate | Command | Result |
|------|---------|--------|
| Schema/ledger verify | `tmp/verify.mjs` | ✅ ledger = 8 versions; all new objects present; `okkhor_app` RW on the new table |
| Typecheck | `npm run typecheck` | ✅ exit 0 |
| Lint | `npm run lint` | ✅ exit 0 |
| Functional suite | `npm test` | ✅ **275 files / 1860 tests passed**, 10 files skipped |
| Live-DB integration suite | `npm run test:postgres` | ✅ **10 files / 71 tests passed** |
| Production build | `npm run build` | ✅ exit 0 |
| Performance benchmark | `tmp/bench.mjs` | ✅ new indexes used; all invariants hold; zero residue |
| Rollback drill | `tmp/rollback.mjs` + re-apply | ✅ all 5 compensating drops OK; re-apply in 3.31 s |
| Migration sync | `npm run db:migrate:list` | ✅ all 8 versions in sync (local ↔ remote) |

---

## Phase 0 — Current system state analysis

### 0.1 Runtime topology

- **Okkhor** runs on Next.js 15 (App Router, TypeScript). Supabase is used **only** as managed Postgres
  plus the migration CLI; storage is Cloudflare R2; auth/API/business logic live in the app's own Next.js
  server layer (ADR-011).
- Persistence is a `pg` (node-postgres) repository pattern with an in-memory twin selected per module by
  `*_STORAGE_DRIVER` (`auto|memory|postgres`).
- **Roles:** `okkhor_app` (runtime; non-superuser, non-`BYPASSRLS`), `postgres` (schema owner,
  `BYPASSRLS`), `supabase_admin` (superuser, `BYPASSRLS`), `service_role` (`BYPASSRLS`), `anon` /
  `authenticated` (no `BYPASSRLS`).
- **Connections:** `MIGRATION_DATABASE_URL` (schema owner — preferred for DDL) falls back to
  `DATABASE_URL` (the `okkhor_app` runtime role).

### 0.2 Migration system

Schema is authored once under `supabase/migrations` and applied with `supabase db push --remote=<url>`
through `scripts/db-migrate.mjs` (which spawns the local CLI via `process.execPath` to avoid the Windows
`.cmd` shim). The CLI records applied versions in `supabase_migrations.schema_migrations`. Modes:
`push` (default, forward-only) · `list` · `repair --status applied|reverted <version>` (baseline/repair the
ledger). The legacy `node-pg-migrate` ledger was retired by `20261207110000_drop_legacy_node_pg_migrate_ledger.sql`.

### 0.3 Baseline inventory

- **47 public tables**; only **18 non-empty** before migration (e.g. `notifications` 124, `outbox_events`
  144, `auth_admin_audit` 38). The security-relevant tables were effectively empty of production data:
  `episodes` 0, `content_items` 0.
- **Ledger at 5 versions:** `20261207100122`, `20261207110000`, `20261209120000`, `20261209130000`,
  `20261211000000`.
- **RLS** enabled on all app tables (owner `postgres`); `okkhor_app` holds explicit
  DELETE/INSERT/SELECT/UPDATE grants; `anon`/`authenticated` revoked; `service_role` retains broad grants.

### 0.4 Pending-migration preconditions (verified before drafting)

| Migration | Precondition | Finding |
|-----------|--------------|---------|
| `episodes_author_ownership` | backfill source `content_items.author_id` exists | ✅ present (`text`, nullable) |
| `episodes_author_ownership` | `episodes.author_id` absent | ✅ absent before migration |
| `membership_payment_hardening` | `membership_webhook_events` absent | ✅ absent |
| `membership_payment_hardening` | `membership_payments.refund_idempotency_key` absent | ✅ absent |
| `auth_verification_code_invariant` | no duplicate *active* codes (else the unique index would fail) | ✅ **none** — 3 active `email_verify` codes, all distinct users |

### 0.5 Issues & technical-debt register

| ID | Severity | Area | Issue | Status after migration |
|----|----------|------|-------|------------------------|
| P0-A | Critical | Payments | Stripe webhook replays moved a payment twice (no dedupe) | **Resolved** — `membership_webhook_events` |
| P0-B | Critical | Payments | Concurrent admin refunds could double-refund (no idempotency key / lock) | **Resolved** — `refund_idempotency_key` |
| P0-C | Critical | Episodes | Draft authoring checked roles only; any scholar could edit another's draft | **Resolved** — `episodes.author_id` |
| P0-D | High | Identity | Multiple active verification codes per (user, purpose) allowed | **Resolved** — unique partial index |
| P2-A | Medium | DB ACLs | `supabase_admin` default ACLs grant wide privileges to `anon`/`authenticated`/`service_role` on new tables | **Open (non-blocking)** |
| P2-B | Medium | Web | CSP runs in `report-only` | **Open (non-blocking)** |

### 0.6 Compatibility gaps assessed

- **Forward-compat:** all three migrations are additive (new nullable column, new table, new index). No
  column is dropped or retyped; no constraint is narrowed over existing rows except the code-invariant
  index, which is preceded by a one-time dedupe.
- **Role/RLS compat:** the new table re-issues the baseline `okkhor_app` ALL policy + grants and revokes
  `anon`/`authenticated`, so it behaves identically to every other module table.
- **Portability:** the baseline already guards role creation and `pg_cron` for vanilla `postgres:17-alpine`
  (CI / self-hosted compose). The additive migrations introduce no new role or extension dependency.

---

## Phase 1 — Migration plan

### 1.1 Pre-migration preparation
1. Confirm the ledger state (`db:migrate:list`) — establish exactly which versions are pending.
2. Capture a **backup** of every affected table's schema + rows and the ledger (`tmp/backup.mjs` →
   `tmp/pre-migration-backup.json`).
3. Confirm runtime role (`okkhor_app`) has the privileges the post-migration code needs.
4. Freeze writes (local environment) and confirm no in-flight transactions.

### 1.2 Data integrity checks
- **Duplicate active codes:** `SELECT user_id, purpose, count(*) … WHERE used_at IS NULL GROUP BY … HAVING count(*) > 1` → **none** (safe to create the unique index).
- **Backfill source:** `content_items.author_id` present and populated for any linked item → backfill is
  deterministic.
- **Constraint domains** confirmed against the baseline before any synthetic data was written
  (`episodes.access_level ∈ {free, members_only}`, `membership_payments` confirmed ⇒ non-empty
  `provider_reference` + `confirmed_at`, etc.).

### 1.3 Incremental migration steps (order is significant)
```
1  20261211120000_episodes_author_ownership.sql        -- add column, backfill, index
2  20261211121000_membership_payment_hardening.sql     -- create dedupe table + add refund key
3  20261211130000_auth_verification_code_invariant.sql -- dedupe active codes, then unique index
```
Applied in a single `db push` (forward-only, transactional per migration file).

### 1.4 Rollback procedure
Each migration has a compensating "down" step, applied in **reverse** order (`tmp/rollback.mjs`):
```
drop index if exists auth_verification_codes_user_purpose_active_idx;
alter table membership_payments drop column if exists refund_idempotency_key;
drop table if exists membership_webhook_events;
drop index if exists episodes_author_id_idx;
alter table episodes drop column if exists author_id;
```
For the CLI ledger, `db:migrate -- repair --status reverted <versions>` baselines the history so the
forward migrations can be re-applied cleanly.

---

## Phase 2 — Execution

| Step | Command | Result |
|------|---------|--------|
| Pre-migration backup | `tmp/backup.mjs` | ✅ `tmp/pre-migration-backup.json` written |
| Dry-run | `npm run db:migrate:dry` | ✅ exactly **3** pending migrations reported |
| Apply | `npm run db:migrate` | ✅ 3 migrations applied |
| Post-apply verify | `tmp/verify.mjs` | ✅ ledger at 8; all objects present |
| Rollback drill | `tmp/rollback.mjs` | ✅ all 5 compensating drops OK; objects removed |
| Ledger repair | `npm run db:migrate -- repair --status reverted 20261211120000 20261211121000 20261211130000` | ✅ history baselined to reverted |
| Re-apply | `npm run db:migrate` | ✅ re-applied in **3.31 s** |
| Sync confirm | `npm run db:migrate:list` | ✅ all 8 versions in sync |

---

## Phase 3 — Validation

### 3.1 Functional testing

- **Full suite** — `npm test`: **275 files passed / 10 skipped (285)**, **1860 tests passed / 71 skipped
  (1931)**. The 71 skips are the Postgres integration tests (skipped without `DATABASE_URL`), run
  separately below.
- **Live-DB integration suite** — `npm run test:postgres` against the migrated database: **10 files / 71
  tests passed**, including `postgres-repositories`, `rls-access-control`, `identity-password-reset`,
  `membership-activation-concurrency`, `playback-stream-admission`, `leader-lock`, and `outbox`.
- **Typecheck** — `npm run typecheck`: exit 0.
- **Lint** — `npm run lint`: exit 0.
- **Production build** — `npm run build`: exit 0 (standalone output produced; middleware bundle 45.4 kB).

### 3.2 Performance benchmarking (`tmp/bench.mjs`)

Two phases, run against the live migrated schema; synthetic rows inserted inside a `begin`/`rollback` so
that **zero residue** is left behind.

**Phase A — index effectiveness** (20 000 synthetic episodes; 20 000 synthetic verification codes; `ANALYZE` then `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`):

| Query | With index | Plan | Without index | Plan | Speed-up |
|-------|-----------|------|---------------|------|----------|
| Active-code lookup (user + purpose) | **0.025 ms** | `Index Scan` on `auth_verification_codes_user_purpose_active_idx` | 1.533 ms | `Seq Scan` | **≈61×** |
| Episodes by author | **0.211 ms** | `Bitmap Index Scan` on `episodes_author_id_idx` | 2.111 ms | `Seq Scan` | **≈10×** |

**Phase B — concurrency invariants:**

| Invariant | Load | Result |
|-----------|------|--------|
| Webhook replay dedupe | 500 deliveries / 50 distinct events | **50 claims won, 50 rows persisted** (~385/sec) — replays ignored |
| One active code per (user, purpose) | 30 concurrent inserts | **1 success, 1 row persisted** — index holds |
| Refund claim | 20 concurrent refunds of one payment | **1 claim won** — advisory lock serializes |
| Cleanup | — | **0 residue** (webhook, bench payments, bench user all 0) |

### 3.3 Compatibility verification

- **Ledger ↔ filesystem:** `db:migrate:list` shows all 8 local = remote.
- **Schema objects:** `tmp/verify.mjs` confirms `episodes.author_id` (text, nullable),
  `episodes_author_id_idx` (btree), `membership_webhook_events` (RLS true, owner `postgres`, PK
  `(provider, event_id)`), `refund_idempotency_key` (text, nullable), and
  `auth_verification_codes_user_purpose_active_idx` (unique partial `WHERE used_at IS NULL`).
- **Privileges:** `membership_webhook_events` grants = `okkhor_app` D/I/S/U, `postgres` all,
  `service_role` all, **no `anon`/`authenticated`**; `has_table_privilege('okkhor_app', …) = true`.
- **No regressions:** the full functional + integration suites and the production build all pass on the
  migrated schema.

### 3.4 Rollback verification

The rollback drill removed every introduced object, and re-applying restored the exact same schema;
`tmp/verify.mjs` re-confirmed all objects and grants after re-apply. **The migration is fully reversible.**

---

## Phase 4 — Changes made, issues resolved, post-migration results

### 4.1 Changes made

**`20261211120000_episodes_author_ownership.sql`**
- `ALTER TABLE public.episodes ADD COLUMN author_id text;` (nullable — pre-existing rows have no
  attribution and remain admin-only editable, mirroring content-item scope resolution).
- **Backfill:** `UPDATE episodes e SET author_id = c.author_id FROM content_items c WHERE
  e.research_item_id = c.id AND e.author_id IS NULL;`
- `CREATE INDEX episodes_author_id_idx ON public.episodes USING btree (author_id);`
- Inherits the table's existing RLS posture and grants (no new policy, GRANT, or REVOKE).

**`20261211121000_membership_payment_hardening.sql`**
- `CREATE TABLE public.membership_webhook_events (provider text, event_id text, received_at
  timestamptz, PRIMARY KEY (provider, event_id));` with RLS enabled, `anon`/`authenticated` revoked,
  `okkhor_app` ALL policy + D/I/S/U grants, and broad grants to `postgres`/`service_role`. The composite
  PK is the replay guard: `INSERT … ON CONFLICT DO NOTHING` reports whether a delivery claimed the event.
- `ALTER TABLE public.membership_payments ADD COLUMN refund_idempotency_key text;` — written under a
  per-payment advisory lock and read back by the settle step so two concurrent refunds serialize to one.

**`20261211130000_auth_verification_code_invariant.sql`**
- One-time dedupe: a `ranked` CTE (`row_number()` over `(user_id, purpose)` ordered by `created_at DESC,
  id DESC`) marks all but the newest active code as used (`used_at = now()`).
- `CREATE UNIQUE INDEX IF NOT EXISTS auth_verification_codes_user_purpose_active_idx ON
  public.auth_verification_codes USING btree (user_id, purpose) WHERE used_at IS NULL;`
- Index-only change (inherits table privileges; no re-issued RLS/GRANT).

### 4.2 Issues resolved

| Migration | Issue closed |
|-----------|--------------|
| `episodes_author_ownership` | Episode draft authorization — an `author_id` now records draft ownership so the application can restrict mutation to the owner or an admin (research-item ownership logic mirrored). |
| `membership_payment_hardening` | Stripe webhook replay / double-processing — dedupe table guarantees a replayed event moves a payment at most once; payments are still marked paid only on explicit success webhooks. |
| `membership_payment_hardening` | Admin refund concurrency — `refund_idempotency_key` + per-payment advisory lock guarantee exactly one refund reaches the gateway and a second attempt is rejected as already-refunded. |
| `auth_verification_code_invariant` | Password-reset invariant — at most one active code per (user, purpose), enforced at the database level. |

The remaining three security fixes (device-limit enforcement, IP-spoofing / trusted-edge validation, and
password-reset timing uniformity) are application-layer changes requiring **no** schema migration; they are
covered by the existing suites (all passing) and documented in `SECURITY_REMEDIATION_REPORT.md`.

### 4.3 Post-migration validation summary

| Dimension | Evidence | Result |
|-----------|----------|--------|
| Functional | `npm test` + `npm run test:postgres` | 275 files / 1860 tests + 10 files / 71 tests passed |
| Performance | `tmp/bench.mjs` | new indexes used (0.025 ms / 0.211 ms); 61× / 10× vs seq scan; invariants hold under load |
| Compatibility | `db:migrate:list` + `tmp/verify.mjs` | 8/8 migrations in sync; objects, RLS, and grants correct |
| Buildability | `npm run build` | exit 0 |
| Static checks | `npm run typecheck` / `npm run lint` | exit 0 / exit 0 |
| Reversibility | `tmp/rollback.mjs` + re-apply | full rollback + re-apply in 3.31 s |
| Ledger | `supabase_migrations.schema_migrations` | 5 → **8** versions |

**Conclusion:** the migrated system operates correctly and meets its functional and performance
requirements. Every identified P0/P1 issue was resolved during the transition, and the one issue
discovered during validation (below) is documented with a bounded, non-blocking impact.

---

## Issues discovered during migration

**`tests/postgres/postgres-repositories.test.ts` performs an unscoped `DELETE FROM` cleanup.**
Its `afterAll` hook (lines 36–44) deletes **all rows** from `episode_publishers`, `episodes`,
`content_items`, `membership_payments`, `memberships`, `auth_verification_codes`, `auth_devices`,
`auth_sessions`, and `auth_users` — not just the rows the test created. Every sibling Postgres suite
scopes its cleanup by the ids it created (e.g. `… WHERE user_id = ANY($1)`), so this one is the outlier.

- **Impact observed:** running `npm run test:postgres` against the local database wiped the residual rows
  in those tables. **Investigating the wiped rows showed they were prior test artifacts, not real data** —
  e.g. `auth_verification_codes.destination` values `concurrency-…@example.com`,
  `rollback-…@example.com`, `renewal-…@example.com`, and `membership_payments.provider_reference` values
  `concurrency-…`, `rollback-…`, `renew-a-…`, `test-…` — leftovers from earlier concurrency/rollback runs.
  `episodes` and `content_items` were already empty. **No production or demo data was lost.**
- **Risk:** on CI with a dedicated ephemeral database this is harmless, but against any shared or seeded
  environment (QA/staging pointed at by `.env.local`) it destroys unrelated data.
- **✅ Resolved:** the `afterAll` cleanup is now scoped to the rows the suite creates —
  `episode_publishers`, `membership_payments`, `memberships`, `auth_verification_codes`, `auth_devices`,
  and `auth_sessions` filter by `user_id = ANY($1::text[])` for the suite's own user ids
  (`scholarId`, `adminId`, `pg-user-1`); `episodes` filters by its `id`; `content_items` by its `id`; and
  `auth_users` by `id = ANY($1::text[])`. Ordering is unchanged so the non-`ON DELETE` foreign keys still
  resolve. **Verified:** with a planted sentinel `auth_users` row, `npm run test:postgres` passes
  (10 files / 71 tests) and leaves `sentinelSurvived: true, suiteLeftovers: 0`.

---

## Residual backlog (non-blocking, carried forward)

| Priority | Item |
|----------|------|
| P1 | Cloudflare WAF managed ruleset |
| P1 | Authenticated Origin Pulls |
| P2 | Revoke `supabase_admin` default ACLs; narrow `service_role` grants |
| P2 | Add missing foreign keys |
| P2 | Move CSP from `report-only` to enforcing |
| P3 | CAA records + HTTP/3 |
| P3 | Per-IP rate limiting |

---

## Appendix — artifacts & reproduction commands

**Scratch helpers (git-ignored, under `tmp/`):**

| File | Purpose |
|------|---------|
| `tmp/db-probe.mjs` | Row counts, duplicate-code check, ledger snapshot |
| `tmp/schema-probe.mjs` | Column dumps for the four affected tables |
| `tmp/analysis-probe.mjs` | RLS posture, grants, default ACLs, role inventory |
| `tmp/backup.mjs` | Pre-migration backup → `tmp/pre-migration-backup.json` |
| `tmp/verify.mjs` | Post-migration schema/ledger/grant verification |
| `tmp/bench.mjs` | Index micro-benchmark + concurrency invariants |
| `tmp/rollback.mjs` | Compensating "down" SQL in reverse order |
| `tmp/inventory.mjs` | Row-count inventory across all 47 public tables |

**Reproduction:**

```bash
npm run db:migrate:dry        # show pending migrations
npm run db:migrate            # apply
node --env-file-if-exists=.env.local ./tmp/verify.mjs
npm run typecheck && npm run lint && npm test && npm run test:postgres && npm run build
npm run db:migrate:list       # confirm sync
```
