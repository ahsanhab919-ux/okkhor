# Spec: Enterprise Database Production-Readiness Framework — Okkhor

**Date:** 2026-12-03
**Status:** Draft for review
**Author:** Tech Lead Orchestrator
**Scope owner:** Okkhor platform
**Related:** [Supabase migration plan](../plans/2026-12-03-okkhor-supabase-migration.md), [migration report](../reports/2026-12-03-okkhor-supabase-migration-report.md), [backup-restore runbook](../../runbooks/backup-restore.md)

---

## 1. Purpose

Define a systematic, phased framework that turns the okkhor PostgreSQL database
(currently a small, early-stage Supabase footprint) into an enterprise-grade,
production system. The framework covers performance, security, high availability,
disaster recovery, scalability, monitoring, and maintenance — with explicit phases,
technical specifications, testing criteria, and success metrics.

The database has just completed a PostgreSQL → Supabase migration; this framework is the
**next step**: hardening that migrated state for production.

---

## 2. Current-state assessment (live audit, 2026-12-03)

Audited against **okkhor-qa** (`qkvbgrtfjaeaulkaupck`, ap-south-1). Production
(`okkhor-prod`, `djpvihxvjbcyxyomfvmi`) is schema-identical after the migration.

| Dimension | Finding |
|---|---|
| Engine | PostgreSQL 17.12 (Supabase managed) |
| Database size | 13 MB |
| Tables | 35, all with primary keys |
| Business rows | 84 (9 non-empty tables) |
| Extensions | `plpgsql`, `pgcrypto`, `uuid-ossp`, `pg_stat_statements`, `supabase_vault` |
| Sequences | 1 (`schema_migrations_id_seq`) |
| Functions / triggers / views | 0 |
| RLS enabled | 7 tables (no policies) |
| RLS **disabled** | **28 tables** — incl. `auth_users`, `auth_sessions`, `auth_password_resets`, `membership_payments` |
| App role | `postgres` (owner) — **bypasses RLS** |
| FK without supporting index | 1 (`auth_password_resets_user_id_fkey`) |
| Timestamp typing | **Inconsistent** — 21 of 23 `created_at` columns are `text`; only `episodes` and `membership_payments` use `timestamptz` |
| Stored text timestamp format | ISO-8601 (e.g. `2026-12-02T18:22:54.598Z`) — safe to cast |

### 2.1 Risk summary

| # | Risk | Severity | Evidence |
|---|---|---|---|
| R1 | RLS disabled on 28 tables incl. auth + payments; `anon`/`authenticated` roles unconstrained | Critical | Live audit + Supabase advisor |
| R2 | App connects as owner role → RLS cannot constrain the app path | High | `DATABASE_URL` uses `postgres` |
| R3 | Inconsistent timestamp typing (`text` vs `timestamptz`) breaks range queries, sorting, tz correctness | High | 21 of 23 `created_at` are `text` |
| R4 | No verified DR: PITR/Multi-AZ status unconfirmed; backups exist but restore is un-rehearsed | High | Runbook exists, no drill evidence |
| R5 | Missing FK index (`auth_password_resets_user_id_fkey`) | Medium | Live audit |
| R6 | No alerting/monitoring beyond Supabase defaults | Medium | No dashboard/alert config found |
| R7 | No least-privilege separation (single owner role for app + migrations) | Medium | Doppler `DATABASE_URL` role |

---

## 3. Target-state architecture

```
App (Next.js) ──TLS──> Supabase pooler (pgBouncer)
                            │
                  ┌─────────┴──────────┐
                  │  Primary (RW)      │  okkhor-prod, ap-south-1
                  │  PostgreSQL 17     │  + Multi-AZ standby
                  └─────────┬──────────┘
                            │ streaming / logical
                  ┌─────────┴──────────┐
                  │  Read replica(s)   │  reporting / analytics / heavy reads
                  └────────────────────┘

  PITR ──> continuous WAL archive (RPO ≤ 5m)
  Daily logical dump ──> off-site object storage (independent of Supabase)
```

**Role model**

| Role | Purpose | Privileges |
|---|---|---|
| `okkhor_owner` | Schema owner; migrations/DDL only | Full DDL on `public` |
| `okkhor_app` | Application runtime | `SELECT/INSERT/UPDATE/DELETE` on business tables; `USAGE` on sequence; **no DDL**, no `BYPASSRLS` |
| `postgres` | Break-glass / Supabase admin | Full (incident use only) |
| `anon` / `authenticated` | Supabase API roles | **No grants on `public`** |

---

## 4. Confirmed design decisions

| Decision | Choice |
|---|---|
| Framework intent | Full enterprise framework |
| Substrate | Supabase managed, **Pro/Team tier** |
| Recovery targets | **Tier-1: RPO ≤ 5 min, RTO ≤ 1 h** |
| Security model | Least-privilege app role + RLS on all tables |
| Timestamp handling | **Include** `text` → `timestamptz` normalisation |
| Scale target | Mid: ~10k DAU, ~1–10M rows, ~100–500 QPS sustained |
| Observability | Supabase-native + light external (Sentry + uptime monitor) |
| Framework structure | Phased rollout (A) |

---

## 5. Phase model

Five sequential phases. Each is independently shippable, reversible, and has entry/exit
gates. No phase invalidates an earlier one.

```
P1 Security ──> P2 Schema ──> P3 Resilience ──> P4 Performance ──> P5 Operations
 foundation      correctness    (HA + DR)         & scale            & maintenance
```

### 5.1 Dependency map

| Phase | Depends on | Blocks |
|---|---|---|
| P1 Security foundation | — | P2 (roles must exist before data rewrites) |
| P2 Schema correctness | P1 | P3 (stable schema before verified backups) |
| P3 Resilience | P2 | P4 (replica needs stable schema) |
| P4 Performance & scale | P3 | P5 |
| P5 Operations | P4 | — |

---

## 6. Phase specifications

### 6.1 P1 — Security foundation

**Objective:** establish least-privilege access and close the RLS exposure.

**Technical specification**

1. Create roles `okkhor_owner` and `okkhor_app`; transfer table ownership to `okkhor_owner`.
2. Grant `okkhor_app`: `USAGE` on `public`, `SELECT/INSERT/UPDATE/DELETE` on the 34
   business tables, `SELECT` on `schema_migrations`, `USAGE` on the 1 sequence. No DDL.
3. Enable RLS and author policies on **all 35 tables**:
   - `auth_users`, `auth_sessions`, `auth_password_resets` — **service-only** (no
     `anon`/`authenticated` policy at all).
   - `membership_payments`, `memberships` — owner-scoped policies. Two viable
     implementations, to be settled in the implementation plan:
     - **(a) Per-request GUC:** the app issues `SET LOCAL app.user_id = $1` at the start of
       each transaction; policy uses `user_id = current_setting('app.user_id', true)`.
       Enforces row-level access even for the app role.
     - **(b) Service-only:** no row-level policy; access control stays in application code
       (current behaviour). Simpler, but RLS does not constrain these rows.
     **Note:** the app currently connects as one pooled role and never sets a session
     variable, so option (a) requires an application change and is not drop-in.
   - Content/catalog tables — `authenticated` read policy; writes service-only.
   - `schema_migrations` — service-only.
4. `REVOKE ALL` on `public` from `anon` and `authenticated`.
5. Update Doppler `stg`/`prd` `DATABASE_URL` to the `okkhor_app` role; keep a separate
   owner connection string (e.g. `MIGRATION_DATABASE_URL`) for `node-pg-migrate`.
6. Secret hygiene: confirm `DATABASE_URL` present in `infrastructure/required-secrets.txt`
   drift check; document rotation procedure.

**Testing criteria**

- As `okkhor_app`: `SELECT`/`UPDATE` on a protected table with no session claim → denied;
  with correct claim → allowed.
- `anon`/`authenticated` REST call → denied on every table in `public`.
- Migrations still run end-to-end as `okkhor_owner`.
- `npm run test:postgres` green under `okkhor_app`.

**Success metrics** — 0 Supabase advisories of severity ≥ high; 0 `anon`/`authenticated`
grants on `public`; app fully functional as `okkhor_app`.

**Rollback** — re-point `DATABASE_URL` to the previous role; `DROP ROLE okkhor_app`;
`DISABLE ROW LEVEL SECURITY` per table.

---

### 6.2 P2 — Schema correctness

**Objective:** eliminate type inconsistency and index gaps.

**Technical specification**

1. **Timestamp normalisation** (`text` → `timestamptz`) for the affected columns
   (audit: 69 text columns match date/timestamp naming patterns across 27 tables; after
   removing 6 mis-named matches such as `description`, `location`, `reason`, `region`,
   `updated_by`, ~63 genuine `*_at` columns remain). Stored values are ISO-8601, so the
   cast is `col::timestamptz`.
   Use the **expand–migrate–contract** pattern per column group:
   - add `*_ts timestamptz` → backfill `col::timestamptz` → dual-write in app → verify →
     drop old column, rename.
   - Each table is its own reversible migration.
2. Add missing index `auth_password_resets_user_id_idx`.
3. Constraint audit: confirm every FK has a supporting index; add implied `CHECK`
   constraints (e.g. non-negative monetary amounts).
4. Re-baseline query plans after type changes.

**Testing criteria**

- Row-count + checksum parity pre/post per converted table.
- App round-trips a timestamp (write ISO-8601, read back equal).
- Date-range query returns the correct rows.
- Each migration reverts cleanly.

**Success metrics** — 0 text-typed `*_at`/expiry columns; 100 % of FKs indexed; no query
plan regression vs the P2 baseline.

**Rollback** — per-migration `down` (restores the `text` column from the retained copy).

---

### 6.3 P3 — Resilience (HA + DR)

**Objective:** meet Tier-1 RPO ≤ 5 min / RTO ≤ 1 h.

**Technical specification**

1. Enable **PITR** on okkhor-prod (RPO ≤ 5 min); confirm retention ≥ DR window.
2. Enable **Multi-AZ / HA add-on** (automated failover).
3. Configure **daily logical backup** (`pg_dump -Fc`) exported off-site to Cloudflare R2
   (existing creds) — independent of Supabase.
4. Provision a **read replica** for reporting/analytics paths.
5. Author failover + restore runbook (extends `docs/runbooks/backup-restore.md`) with
   step-by-step failover, restore, and validation.

**Testing criteria**

- **Restore drill (quarterly):** restore PITR + latest off-site dump into a scratch
  project; validate row-count + checksum parity and `schema_migrations`; measure actual
  RPO/RTO.
- **Failover drill** in a maintenance window; record observed downtime.

**Success metrics** — measured RPO ≤ 5 min and RTO ≤ 1 h in a drill; two independent
backup media verified restorable; drill evidence archived.

**Rollback** — disabling PITR/Multi-AZ is reversible; drills run on scratch projects.

---

### 6.4 P4 — Performance & scale

**Objective:** meet the mid-scale latency budget with headroom.

**Technical specification**

1. Index strategy driven by `pg_stat_statements` (already installed): add indexes for top
   sequential scans; drop redundant/overlapping indexes (audit shows up to 5 indexes on
   hot tables — verify no overlap).
2. Pooling: choose session vs transaction pooler per workload; tune `DB_POOL_MAX` against
   Supabase connection limits; route read-only queries to the replica.
3. Set `statement_timeout` and `idle_in_transaction_session_timeout`.
4. Cache where warranted (Redis already in stack).
5. Capacity model: document scale triggers (row counts, QPS thresholds) for scaling beyond
   mid-tier.

**Testing criteria**

- `EXPLAIN (ANALYZE, BUFFERS)` before/after on the top 10 queries.
- Load test (existing harness) at target QPS meets the latency budget.
- Replica lag monitored and under threshold.

**Success metrics** — p95 latency budget met at target QPS; 0 unnecessary seq scans on
large tables; documented capacity headroom.

**Rollback** — drop added indexes; revert pool settings.

---

### 6.5 P5 — Operations (monitoring & maintenance)

**Objective:** sustained operability with proactive alerting and maintenance.

**Technical specification**

1. Observability: Supabase native (logs, metrics, Query Performance, advisors) + Sentry
   (already integrated) + external uptime/synthetic monitor.
2. Alerts: connection saturation, replica lag, PITR/backup failure, slow queries,
   RLS-denial spikes, disk usage.
3. Maintenance via `pg_cron`: `VACUUM`/`ANALYZE` cadence, index-bloat checks, stats
   refresh.
4. Governance: migration review policy, role/secret rotation schedule, incident postmortem
   template (exists), change log.

**Testing criteria**

- Inject a synthetic failure (e.g. stop app writes) → alert fires within the target window.
- Verify a `pg_cron` job ran on schedule.
- Confirm log/metric retention windows.

**Success metrics** — all critical alerts fire on synthetic failure; maintenance jobs green
for a full cycle; runbooks cover every failure mode in the risk register.

**Rollback** — alerts and cron jobs are individually disable-able.

---

## 7. Cross-cutting testing strategy

| Layer | Applies to | Method |
|---|---|---|
| Unit/integration | all phases | `npm run test:postgres` |
| Data integrity | P1, P2 | row-count + md5 checksum parity (`scripts/_verify-checksum.mjs`) |
| Security | P1 | negative-access tests (deny/allow matrix) |
| Performance | P2, P4 | `EXPLAIN (ANALYZE, BUFFERS)` diff + load test (`scripts/_verify-perf.mjs`) |
| DR | P3 | restore + failover drills with measured RPO/RTO |
| Observability | P5 | synthetic failure → alert verification |

---

## 8. Overall success criteria

1. All five phase exit gates green with recorded evidence.
2. Zero Supabase advisories of severity ≥ high on both projects.
3. RPO ≤ 5 min and RTO ≤ 1 h demonstrated in a drill.
4. App fully functional under the least-privilege role.
5. 0 text-typed timestamp columns; 100 % of FKs indexed.
6. p95 latency budget met at target QPS.
7. All critical alerts verified; maintenance jobs stable for one cycle.

---

## 9. Out of scope

- Migrating to Supabase Auth (`auth.users`) — custom phone-based `auth_users` retained.
- Multi-region active-active / global distribution.
- Application feature work unrelated to database readiness.
- Decommissioning the self-hosted PostgreSQL (handled by the migration plan).

---

## 10. Open items

| # | Item | Needed by |
|---|---|---|
| O1 | Confirm exact Supabase tier purchase (Pro vs Team) and add-on availability | P3 |
| O2 | Confirm off-site DR storage target (R2 bucket vs alternative) | P3 |
| O3 | Confirm maintenance-window policy for drills | P3 |
| O4 | Confirm whether read-replica routing requires app changes | P4 |
| O5 | Decide RLS enforcement model for `memberships`/`membership_payments`: (a) per-request GUC + app change, or (b) service-only + app-level checks | P1 |
