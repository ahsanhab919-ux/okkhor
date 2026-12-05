# Spec: Database Performance & Operations — Framework Phases P4 + P5

**Date:** 2026-12-03
**Status:** Draft for review
**Author:** Tech Lead Orchestrator
**Source:** `docs/superpowers/specs/2026-12-03-database-production-readiness-design.md` (§6.4, §6.5)
**Depends on:** P1 (Security), P2 (Schema correctness), P3 (Resilience) — P1/P2 complete; P3 complete except PITR + read replica (deferred)
**Machine-readable tasks:** `../.taskmaster/tasks/tasks.json`

> Scope: framework **Phase P4 (Performance & scale)** and **Phase P5 (Operations & maintenance)**.
> P4 and P5 are sequential; within each phase, tasks are parallelised where the dependency matrix allows.

---

## 1. Purpose

Meet the mid-scale latency budget with headroom, then make the system operable with proactive
alerting and automated maintenance:

- **P4** — target ~10k DAU, ~1–10M rows, ~100–500 QPS sustained, on `okkhor-prod` (PostgreSQL 17.12, Supabase-managed, ap-south-1).
- **P5** — sustained operability: observability, critical alerts, scheduled maintenance, governance.

Both phases operate on the live Supabase footprint. Destructive verification runs on **okkhor-qa**
(staging) first; read-only measurement runs against `okkhor-prod`.

---

## 1a. Scope decision (2026-12-03) — deferred in favour of launch

The user chose to prioritise the **Phase-One paid-launch (P0)** work and do only the **cheap,
isolated DB wins** here. Rationale: the live database holds **84 rows**; P4/P5 optimise ~10k-DAU
scale that does not exist yet. Deferred ≠ deleted — the rest resumes after launch.

| Status | Tasks |
|---|---|
| **Active (cheap, isolated)** | **5** pool sizing · **6** timeouts · **13** `pg_cron` maintenance |
| **Deferred (expensive / scale-dependent)** | 1 replica · 2 baseline · 3 add indexes · 4 drop indexes · 7 replica routing · 8 Redis cache · 9 capacity model · 10 load test · 11 observability · 12 alerts · 14 alert verify · 15 governance |

P4/P5 remain otherwise unchanged; tasks marked *deferred* above are the ones to re-open post-launch.

---

## 2. Requirements (EARS)

### US-P4-1: Query performance baseline

**As an** engineer **I want** a reproducible performance baseline **so that** index changes can be
proven safe or beneficial.

1. WHEN the baseline job runs, THE SYSTEM SHALL capture `pg_stat_statements` top-N queries by
   total time and by mean time.
2. WHEN a top query is captured, THE SYSTEM SHALL record its `EXPLAIN (ANALYZE, BUFFERS)` plan.
3. WHEN the baseline is stored, THE SYSTEM SHALL be re-runnable to diff pre/post a change.

### US-P4-2: Index strategy

**As a** platform engineer **I want** indexes matched to real access patterns **so that** large-table
scans are eliminated without redundant write overhead.

1. WHEN a table shows a high sequential-scan count against a large row count, THE SYSTEM SHALL
   provide a supporting index.
2. WHEN two indexes share a leading column set such that one is a prefix of the other, THE SYSTEM
   SHALL remove the redundant index.
3. WHEN an index is added, THE SYSTEM SHALL demonstrate a plan improvement on the target query.

### US-P4-3: Connection pooling & timeouts

**As an** operator **I want** pooling and timeouts tuned to the connection budget **so that** the app
cannot exhaust the pooler or leave idle transactions open.

1. WHEN the pool mode is chosen, THE SYSTEM SHALL document session vs transaction pooler per workload.
2. WHEN `DB_POOL_MAX` × app replicas is computed, THE SYSTEM SHALL stay within the Supabase connection limit.
3. WHEN a statement exceeds `statement_timeout`, THE SYSTEM SHALL abort the statement.
4. WHEN a transaction is idle longer than `idle_in_transaction_session_timeout`, THE SYSTEM SHALL terminate it.

### US-P4-4: Read-replica routing

**As an** engineer **I want** read-only traffic routed to the replica **so that** primary load is reduced.

1. WHEN a query is read-only, THE SYSTEM SHALL route it to the replica connection.
2. WHEN replica lag exceeds the threshold, THE SYSTEM SHALL report unhealthy and fall back or alert.
3. WHEN the replica is unavailable, THE SYSTEM SHALL keep write paths unaffected.

### US-P4-5: Capacity model

**As a** lead **I want** documented scale triggers **so that** we scale before degradation.

1. WHEN row counts or QPS cross a documented threshold, THE SYSTEM SHALL name the next scaling action.

### US-P5-1: Observability

**As an** operator **I want** logs, metrics, and traces in one place **so that** incidents are diagnosable.

1. WHEN a request fails, THE SYSTEM SHALL surface it in Sentry with correlation ids.
2. WHEN the database is stressed, THE SYSTEM SHALL expose metrics (connections, lag, disk, slow queries).

### US-P5-2: Alerting

**As an** on-call engineer **I want** alerts on the failure modes in the register **so that** we react proactively.

1. WHEN connection saturation, replica lag, backup failure, slow-query spikes, RLS-denial spikes, or
   disk pressure occurs, THE SYSTEM SHALL fire an alert within the target window.
2. WHEN an alert fires, THE SYSTEM SHALL include a runbook link.

### US-P5-3: Maintenance automation

**As an** operator **I want** scheduled maintenance **so that** bloat and stale stats do not accumulate.

1. WHEN the maintenance window arrives, THE SYSTEM SHALL run the `VACUUM`/`ANALYZE` cadence.
2. WHEN index bloat exceeds the threshold, THE SYSTEM SHALL report it.

### US-P5-4: Governance

**As a** lead **I want** policies for change control and secret rotation **so that** the system stays auditable.

1. WHEN a schema change is proposed, THE SYSTEM SHALL require a reviewed migration + rollback.
2. WHEN the rotation interval elapses, THE SYSTEM SHALL rotate roles/secrets.

---

## 3. Design

### 3.1 Component map

```
                       ┌──────────────────────────────────────────┐
 Next.js app ──TLS──▶  │  Supabase pooler (pgBouncer)             │
   │  (writes)          │   txn mode · DB_POOL_MAX tuned           │
   │                    └───────────────┬──────────────────────────┘
   │                                    │
   │  (reads, US-P4-4)                  ▼
   └──────────────▶  ┌────────────────────────┐     ┌───────────────────────┐
                     │  Primary (RW)          │────▶│  Read replica (RO)     │
                     │  okkhor-prod           │     │  ap-south-1            │
                     └───────────┬────────────┘     └───────────────────────┘
                                 │
        ┌────────────────────────┼─────────────────────────────┐
        ▼                        ▼                             ▼
 pg_stat_statements      pg_cron (VACUUM/ANALYZE,        Supabase logs/metrics
 (index strategy)         bloat report)                   + Sentry + uptime
```

### 3.2 Workstreams

| WS | Phase | Goal | Key artifacts |
|---|---|---|---|
| WS-A | P4 | Baseline + index strategy | baseline report, migrations (add/drop index) |
| WS-B | P4 | Pooling + timeouts | pool config, timeout GUCs |
| WS-C | P4 | Replica + read routing | replica, `REPLICA_DATABASE_URL`, routing module, lag monitor |
| WS-D | P4 | Cache + capacity | Redis decision, capacity model doc |
| WS-E | P5 | Observability + alerts | dashboards, alert rules, runbook links |
| WS-F | P5 | Maintenance + governance | `pg_cron` jobs, policy docs, change log |

### 3.3 Data flow — a read request (after P4)

1. App marks the query `readOnly`.
2. Repository picks the replica pool if the replica is healthy; else the primary pool.
3. Lag monitor (periodic) updates replica health; breach → alert (P5) + fallback.
4. Write paths always use the primary pool.

### 3.4 Ownership & interfaces

| Component | Owner agent | Interface |
|---|---|---|
| Index migrations | backend-engineer | `node-pg-migrate` CJS with reversible `down` |
| Pool config | backend-engineer | `src/modules/platform/infrastructure/postgres-config.ts` |
| Replica routing | integration-engineer | new `read-replica` resolver + health probe |
| Observability/alerts | deployment-engineer | Supabase + Sentry + uptime config |
| Maintenance jobs | backend-engineer | `pg_cron` schedule (SQL migration) |
| Load test | qa-security-tester | `scripts/_verify-perf.mjs` harness |

### 3.5 Security & performance considerations

- Replica credentials are **read-only** and stored as `REPLICA_DATABASE_URL` (not the owner string).
- Alerts must not leak PII; correlation ids only.
- Index additions are measured against write cost; every add is paired with a `down`.
- Timeouts are set per-role to avoid surprising long-running maintenance jobs.

---

## 4. Task index (see `tasks.json` for full detail)

| ID | Title | Phase | Pri | Deps |
|---|---|---|---|---|
| 1 | Provision read replica on `okkhor-prod` | P4 | high | — |
| 2 | Establish performance baseline | P4 | high | — |
| 3 | Add indexes for top sequential scans | P4 | high | 2 |
| 4 | Drop redundant/overlapping indexes | P4 | medium | 2 |
| 5 | Tune connection pooling & `DB_POOL_MAX` | P4 | high | — |
| 6 | Set statement & idle-in-transaction timeouts | P4 | medium | — |
| 7 | Route read-only queries to the replica + lag monitor | P4 | high | 1 |
| 8 | Introduce Redis caching for hot reads | P4 | low | 2 |
| 9 | Author capacity model & scale triggers | P4 | medium | 2 |
| 10 | Load test at target QPS (p95 budget) | P4 | high | 3,5,6,7 |
| 11 | Wire observability (Supabase + Sentry + uptime) | P5 | high | — |
| 12 | Configure critical alerts | P5 | high | 11,7 |
| 13 | Schedule `pg_cron` maintenance jobs | P5 | medium | — |
| 14 | Verify alerts via synthetic failure | P5 | high | 12 |
| 15 | Governance: review policy, rotation, postmortem | P5 | low | — |

**Critical path (P4):** 2 → 3 → 10  ·  **with replica track:** 1 → 7 → 10
**Critical path (P5):** 11 → 12 → 14

---

## 5. Dependency matrix (parallelisation)

| Task | Depends on | Parallel-safe with |
|---|---|---|
| 1 Replica | — | 2, 5, 6 |
| 2 Baseline | — | 1, 5, 6 |
| 3 Add indexes | 2 | 4, 9 |
| 4 Drop indexes | 2 | 3, 9 |
| 5 Pooling | — | 1, 2, 6 |
| 6 Timeouts | — | 1, 2, 5 |
| 7 Replica routing | 1 | 6, 8, 9 |
| 8 Cache | 2 | 7, 9 |
| 9 Capacity model | 2 | 3, 4, 7, 8 |
| 10 Load test | 3, 5, 6, 7 | — |
| 11 Observability | — | 13, 15 |
| 12 Alerts | 11, 7 | 13, 15 |
| 13 `pg_cron` | — | 11, 12, 15 |
| 14 Alert verify | 12 | 15 |
| 15 Governance | — | 11, 12, 13 |

---

## 6. Testing criteria

| Layer | Method |
|---|---|
| Index changes | `EXPLAIN (ANALYZE, BUFFERS)` before/after on the target query; parity on write paths |
| Pooling/timeouts | force a long statement → aborted; idle txn → terminated |
| Replica routing | read goes to replica; kill replica → writes unaffected, alert fires |
| Load | `scripts/_verify-perf.mjs` at target QPS; p95 within budget |
| Alerts | synthetic failure → alert within window |
| Maintenance | confirm a `pg_cron` job ran on schedule (job log) |

---

## 7. Success metrics

1. p95 latency budget met at target QPS (100–500 QPS).
2. 0 unnecessary sequential scans on large tables.
3. `DB_POOL_MAX` × replicas within the Supabase connection limit.
4. Replica lag under threshold; read routing active.
5. All critical alerts verified via synthetic failure.
6. Maintenance jobs green for one full cycle.
7. Documented capacity headroom + scale triggers.

---

## 8. Out of scope

- Migrating to Supabase Auth.
- Multi-region active-active.
- PITR enablement and Multi-AZ (deferred in P3; independent of P4/P5).
- Application feature work unrelated to database readiness.

---

## 9. Open items (carried + new)

| # | Item | Needed by |
|---|---|---|
| O4 | Confirm whether read-replica routing requires app changes (this spec assumes a `readOnly` flag per query) | Task 7 |
| O5 | RLS enforcement model for `memberships`/`membership_payments` (GUC vs service-only) — affects denial-spike alerting | Task 12 |
| O6 | Confirm alert delivery channel (email/Slack/PagerDuty) | Task 12 |
| O7 | Confirm external uptime-monitor vendor (Supabase-native vs third-party) | Task 11 |
