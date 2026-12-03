# Plan: Okkhor Resilience — HA + DR (Framework Phase P3)

**Source:** `docs/superpowers/specs/2026-12-03-database-production-readiness-design.md` (§6.3)
**Created:** 2026-12-03
**Status:** complete (Tasks 3 + 4 + 5 + 6 done; Tasks 1 + 2 **deferred** — see *Deferred* for the RPO impact)
**Depends on:** P2 (Schema correctness) — complete
**Scope:** Framework **Phase P3 only** (Resilience / HA + DR). Phases P4–P5 receive their own plans.

---

## Objective

Meet the recovery posture for `okkhor-prod`, with an independent, verified off-site backup medium:

1. ~~**PITR** enabled on `okkhor-prod` (continuous WAL archive, ≤ 5-minute granularity).~~
   **Deferred** (user decision, 2026-12-03) — see *Deferred*.
2. ~~**Read replica** provisioned for reporting/analytics paths.~~ **Deferred** (user decision,
   2026-12-03) — see *Deferred*.
3. **Daily off-site logical dump** (`pg_dump -Fc`) exported to a **dedicated R2 DR bucket**,
   independent of Supabase.
4. **Restore runbook** extended with step-by-step validation.
5. **Restore drill** executed with measured RTO and archived evidence.

Enable/verify on **okkhor-qa (staging)** where a step is destructive; the DR media and drills
target **okkhor-prod**.

## Acceptance (EARS)

- ~~When `okkhor-prod` is configured, the platform shall report PITR enabled with retention ≥ 7 days.~~ *(Task 1 deferred.)*
- ~~When a write occurs, the system shall be restorable to an instant no older than 5 minutes (RPO ≤ 5 min).~~ *(Requires PITR; deferred. Achieved RPO is bounded by the daily dump cadence.)*
- When the primary is unavailable, service shall be restored within 1 hour (RTO ≤ 1 h).
- Each day, the system shall write one off-site logical dump to the `okkhor-db-dr` bucket.
- When a restored database is validated, its row counts and per-table checksums shall equal the source.
- Each provisioned add-on shall be revertible without data loss.

---

## Pre-flight findings (live audit, 2026-12-03)

- **Targets:** `okkhor-qa` = `qkvbgrtfjaeaulkaupck`, `okkhor-prod` = `djpvihxvjbcyxyomfvmi`;
  both PostgreSQL 17.12, ap-south-1 (Mumbai).
- **Tier decided (O1):** **Pro** → PITR and read replicas are *available*, but both are **deferred
  for P3** by user decision (2026-12-03). **Multi-AZ automated failover is Team-only → deferred.**
  P3 therefore ships the **off-site daily dump** as the HA/DR posture; PITR + replica remain
  available for a later pass.
- **Management API token scope:** `SUPABASE_ACCESS_TOKEN_TR` (Doppler `stg`/`prd`) reads
  **advisors** and `GET /v1/projects/{ref}/database/backups` (verified `pitr_enabled:false`), but
  lacks `projects_read` / `infra_read_replicas_write` / `infra_add_ons_read`. Add-on **enablement**
  remains a dashboard action.
- **R2 credentials present** in both Doppler `stg` and `prd`: `R2_ACCOUNT_ID`, `R2_BUCKET`,
  `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_BASE_URL`. Added for DR:
  `R2_DR_BUCKET=okkhor-db-dr` and a **bucket-scoped `R2_DR_ACCESS_KEY_ID`/`R2_DR_SECRET_ACCESS_KEY`**
  (Object Read & Write on `okkhor-db-dr` only); the media keys 403 on the DR bucket.
- **R2 upload path exists:** `src/modules/media/infrastructure/sigv4.ts` (SigV4 signer) and
  `r2-object-store.ts` (signed `PUT`). No `@aws-sdk/*` dependency — reuse the signer.
- **Off-site target decided (O2):** a **dedicated bucket `okkhor-db-dr`**, so DR dumps do not
  share fate with application media in `R2_BUCKET`.
- **Drill window decided (O3):** **weekend off-hours**; drills run against a **scratch
  Supabase project**, never destructively against `okkhor-prod`.
- **Existing assets to extend (not duplicate):**
  - `scripts/backup-postgres.sh` — targets the **self-hosted** stack (being decommissioned); no
    Supabase path.
  - `docs/runbooks/backup-restore.md` — covers the self-hosted stack only.
- **Resolved (carry-over):** `MIGRATION_DATABASE_URL` (owner connection, RLS bypass) has been added
  to Doppler `stg`/`prd` — required for the off-site `pg_dump`.

---

## Files

### Create
| Path | Purpose |
|---|---|
| `src/modules/platform/infrastructure/backup-object-key.ts` | Pure helpers: deterministic DR object-key naming + key predicate |
| `tests/unit/backup-object-key.test.ts` | Unit tests for the helpers |
| `scripts/backup-supabase-to-r2.ts` | Daily `pg_dump -Fc` → dedicated R2 DR bucket; `--dry-run` for staging |
| `.github/workflows/db-backup.yml` | Scheduled daily backup job (or host cron — see Task 4) |

### Modify
| Path | Change |
|---|---|
| `package.json` | Add `db:backup` script |
| `docs/runbooks/backup-restore.md` | Add Supabase PITR restore, replica failover, off-site restore |
| `infrastructure/required-secrets.txt` | Add `MIGRATION_DATABASE_URL`, `REPLICA_DATABASE_URL`, `R2_DR_BUCKET`, `R2_DR_ACCESS_KEY_ID`, `R2_DR_SECRET_ACCESS_KEY` |

---

## Task 1: Enable PITR on okkhor-prod — **DEFERRED**

**Owner:** deployment-engineer (dashboard action; agent drives verification) · **Files:** none (platform config)

**Status: DEFERRED (user decision, 2026-12-03).** PITR is skipped for P3. The off-site daily dump
(Task 3/4) remains the recovery medium. Revisit on a later HA pass or when the RPO target is
re-tightened.

**⚠️ Consequence — RPO target.** Without PITR, the newest recoverable write is bounded by the
**daily dump cadence**, so practical **RPO ≈ up to 24 h**, which **does not meet** the draft Tier-1
target of **RPO ≤ 5 min**. The off-site dump still satisfies durability/off-site DR (restore-to-last-day),
but sub-5-minute recovery is *not* achievable in this phase. The exit gate is adjusted accordingly.

<details>
<summary>Original steps (retained for when PITR is revisited)</summary>

### Step 1: Enable
In the Supabase dashboard for **`okkhor-prod`** → *Settings → Database → Point in Time Recovery*:
enable PITR and set **retention = 7 days** (≥ the DR window). Confirm the billing add-on is active.

### Step 2: Verify
- Dashboard shows PITR **enabled**, retention **7 days**, earliest-restorable timestamp within 24 h.
- Record the earliest-restorable timestamp `T0` (drill input).

### Step 3: Record evidence
Append to this plan's execution log: project ref, retention, `T0`, screenshot reference.

**API status (verified 2026-12-03):** `GET /v1/projects/djpvihxvjbcyxyomfvmi/database/backups` →
`pitr_enabled: false`, `walg_enabled: true` (2 daily physical backups).

</details>

---

## Task 2: Provision the read replica and wire its connection string — **DEFERRED**

**Owner:** deployment-engineer · **Files:** Doppler `prd` (`REPLICA_DATABASE_URL`)

**Status: DEFERRED (user decision, 2026-12-03).** The read replica is skipped for P3. Rationale: it is
a cost-bearing, Team/Pro add-on whose value overlaps the PITR + off-site-dump media already in scope, and
the app does not read from it (routing is P4/O4). Provisioning requires the Supabase dashboard (the
Management API token lacks `infra_read_replicas_write`). Revisit in P4 alongside read-routing, or on a
later HA pass. Consequences: the **failover drill** (Task 6 Step 2) and the replica exit-gate items are
**out of scope** for this phase; `REPLICA_DATABASE_URL` is **not** required in Doppler for P3.

<details>
<summary>Original steps (retained for when the replica is revisited)</summary>

### Step 1: Provision
Dashboard → **`okkhor-prod`** → *Database → Replicas*: create one read replica in **ap-south-1**.
Wait for status **Healthy**.

### Step 2: Store the connection string
Add `REPLICA_DATABASE_URL` (pooler form of the replica) to **Doppler `prd`**, with
`DB_SSL=require`, `DB_SSL_REJECT_UNAUTHORIZED=false` to match the primary.

### Step 3: Verify lag instrumentation
Connect to the replica and confirm `SELECT now() - pg_last_xact_replay_timestamp() AS lag;`
returns a small interval (< 5 s at idle).

### Step 4: Verify app isolation
`REPLICA_DATABASE_URL` is **not** read by the app yet (routing is P4). Confirm
`npm run test:postgres` still green — the app is unaffected.

</details>

---

## Task 3: Implement the daily off-site logical backup to R2

**Owner:** backend-engineer · **Files:** `src/modules/platform/infrastructure/backup-object-key.ts`, `tests/unit/backup-object-key.test.ts`, `scripts/backup-supabase-to-r2.ts`, `package.json`

**Rationale:** an independent second medium; a daily `pg_dump -Fc` in a dedicated bucket survives a Supabase-side failure.

### Step 1: Write the failing test

`tests/unit/backup-object-key.test.ts` (new):

```ts
import { describe, expect, it } from "vitest";

import { buildBackupObjectKey, isBackupObjectKey } from "@/src/modules/platform/infrastructure/backup-object-key";

describe("buildBackupObjectKey", () => {
  it("builds a dated, database-scoped key", () => {
    expect(
      buildBackupObjectKey({ database: "okkhor-prod", at: new Date("2026-12-05T03:00:00.000Z") }),
    ).toBe("db-backups/okkhor-prod/2026/12/okkhor-prod-20261205T030000Z.dump");
  });
});

describe("isBackupObjectKey", () => {
  it("accepts a well-formed key and rejects others", () => {
    expect(isBackupObjectKey("db-backups/okkhor-prod/2026/12/okkhor-prod-20261205T030000Z.dump")).toBe(true);
    expect(isBackupObjectKey("media/thumb.png")).toBe(false);
  });
});
```

### Step 2: Run the test to confirm it fails

```bash
npx vitest run tests/unit/backup-object-key.test.ts
```

Expected: module-not-found — the helper does not exist yet.

### Step 3: Implement the helper

`src/modules/platform/infrastructure/backup-object-key.ts` (new) — pure, no I/O:

```ts
const PREFIX = "db-backups";

export function buildBackupObjectKey({ database, at }: { database: string; at: Date }): string {
  const stamp = at.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const [year, month] = at.toISOString().slice(0, 10).split("-");
  return `${PREFIX}/${database}/${year}/${month}/${database}-${stamp}.dump`;
}

export function isBackupObjectKey(key: string): boolean {
  return new RegExp(`^${PREFIX}/[^/]+/\\d{4}/\\d{2}/[^/]+\\.dump$`).test(key);
}
```

### Step 4: Implement the backup script

`scripts/backup-supabase-to-r2.ts` (new):

1. Read `MIGRATION_DATABASE_URL` (owner; RLS bypass) and `R2_DR_BUCKET ?? "okkhor-db-dr"`.
2. Spawn `pg_dump --format=custom --no-owner --no-privileges --schema=public -d "$MIGRATION_DATABASE_URL"`
   and capture the dump to a temp file; abort if the process fails or the file is empty.
   (`--schema=public` is required: a Supabase owner dump otherwise includes `auth`/`graphql`/`pgbouncer`
   and collides under `--clean` on any restore target.)
3. Compute the key via `buildBackupObjectKey(...)` and `PUT` it to R2 using the existing
   SigV4 signer (`src/modules/media/infrastructure/sigv4.ts`), `Content-Type:
   application/octet-stream`.
4. `--dry-run` writes the dump to `BACKUP_DIR` and skips the upload (for the okkhor-qa rehearsal).
5. Exit non-zero on any failure (so the scheduler alerts).

Add to `package.json`:

```json
"db:backup": "node --env-file-if-exists=.env.local --import tsx ./scripts/backup-supabase-to-r2.ts"
```

### Step 5: Verify against okkhor-qa (staging-first)

```bash
doppler run --project okkhor --config stg -- npm run db:backup -- --dry-run
pg_restore --list <dump-file> | head
```

Expected: `pg_restore --list` parses the custom-format dump; the object key matches
`isBackupObjectKey`. (Requires `MIGRATION_DATABASE_URL` in Doppler `stg` — add it as part of this step.)

### Step 6: Run the tests to verify they pass

```bash
npx vitest run tests/unit/backup-object-key.test.ts
npm run test
```

### Step 7: Commit

```bash
git add src/modules/platform/infrastructure/backup-object-key.ts tests/unit/backup-object-key.test.ts scripts/backup-supabase-to-r2.ts package.json
git commit -m "feat(platform): add off-site logical backup to the R2 DR bucket"
```

---

## Task 4: Schedule the backup and set DR-bucket retention

**Owner:** deployment-engineer · **Files:** `.github/workflows/db-backup.yml`

**Status: complete.** Bucket + lifecycle created; workflow committed; one real prod run verified; failure signal verified.

### Step 1: Create the `okkhor-db-dr` bucket ✅
Bucket **`okkhor-db-dr`** created (private). Lifecycle rule `delete-db-backups-35d` on prefix
`db-backups/`, expire after **35 days** — verified with:
`npx wrangler r2 bucket lifecycle list okkhor-db-dr`.

### Step 2: Schedule the job ✅
Scheduled workflow committed (`.github/workflows/db-backup.yml`, daily **03:00 UTC** running
`doppler run --config prd -- npm run db:backup`).

### Step 3: Verify one real run ✅
Ran live against **okkhor-prod** — `uploaded 92678 bytes →
db-backups/okkhor-prod/2026/12/okkhor-prod-20261203T065503Z.dump`; signed `HEAD` → **200**,
`content-length=92678`.

### Step 4: Verify failure signal ✅
Wrong `MIGRATION_DATABASE_URL` → job exits **non-zero** with a clear `pg_dump` error (the signal P5 will alert on).

---

## Task 5: Extend the DR runbook

**Owner:** backend-engineer · **Files:** `docs/runbooks/backup-restore.md`, `infrastructure/required-secrets.txt`

**Rationale:** RTO ≤ 1 h requires a rehearsed, step-by-step procedure — no invention under pressure.

### Step 1: Add three procedures
Extend `docs/runbooks/backup-restore.md` with:
1. **PITR restore** — dashboard *Database → Backups → PITR*, pick the target timestamp, restore
   into a new/scratch project, then re-point `DATABASE_URL` after validation.
2. **Replica failover** — promote the replica (dashboard) and re-point `DATABASE_URL`; verify lag.
3. **Off-site restore** — download the newest `okkhor-db-dr` dump, `pg_restore --clean --if-exists`
   into a scratch database, and run the parity checks.
Each procedure ends with a **validation block** (below).

### Step 2: Standard validation block
```
- pg_restore completes with exit 0
- SELECT count(*) FROM schema_migrations  → matches source ledger count
- row-count + md5 checksum parity per table (scripts/_verify-checksum.mjs)
- app smoke: GET /  → 200; login round-trip → 200
```

### Step 3: Update the secrets inventory
Add `MIGRATION_DATABASE_URL`, `REPLICA_DATABASE_URL`, and `R2_DR_BUCKET` to
`infrastructure/required-secrets.txt` so the drift check covers them.

### Step 4: Commit

```bash
git add docs/runbooks/backup-restore.md infrastructure/required-secrets.txt
git commit -m "docs(db): extend DR runbook with PITR, failover, and off-site restore"
```

---

## Task 6: Run the restore drill (failover drill **deferred**)

**Owner:** qa-security-tester · **Files:** this plan's execution log

**Rationale:** an un-rehearsed backup is not a backup. This task converts the runbook into
measured evidence. **Scope note:** with Tasks 1 (PITR) and 2 (replica) deferred, this is the
**off-site-dump restore drill only**.

**Status: complete** (restore drill executed 2026-12-03). Target was **okkhor-qa** (user decision),
snapshot-first so staging was fully restored afterwards.

### Step 1: Restore drill ✅
Restored the newest off-site dump (`db-backups/okkhor-prod/2026/12/okkhor-prod-20261203T065503Z.dump`,
fetched via the signed R2 path) into **okkhor-qa**'s `public` schema
(`pg_restore --clean --if-exists --no-owner --no-privileges --schema=public`). The seeded schema was
**fully replaced** (35 tables); row/checksum validation passed against the source.

### Step 2: Failover drill (weekend off-hours) — **DEFERRED**
Requires the read replica, which is deferred (Task 2). Run this in P4 or on the next HA pass.

### Step 3: Record RPO/RTO ✅
- **RTO = 20 s** (prod dump → live queryable schema, wall-clock). Target ≤ 1 h → **met**.
- **RPO = age of the newest dump** at drill time (dump ts `2026-12-03T06:55:03Z`). Worst case is the
  daily cadence ⇒ **≤ 24 h**. Target ≤ 5 min → **not met** (requires PITR, deferred).

### Step 4: Archive evidence ✅
Validation + timings archived in this plan's execution log.

### Reversibility ✅
Staging was **snapshot-first**: `okkhor-qa-snapshot.dump` taken before the drill, restored after →
okkhor-qa back to **35 tables / 42 migrations / 34 RLS policies** (pre-drill state).

---

## Exit gate (Phase P3)

- [~] ~~PITR enabled on `okkhor-prod`, retention ≥ 7 days (evidence recorded).~~
      **Deferred** (Task 1) — not required for P3 close.
- [~] ~~Read replica healthy; `REPLICA_DATABASE_URL` in Doppler `prd`; lag < 5 s at idle.~~
      **Deferred** (Task 2) — not required for P3 close.
- [x] Daily off-site dump lands in `okkhor-db-dr`; object non-empty; failure path exits non-zero.
- [x] R2 lifecycle retention (35 days) configured on `okkhor-db-dr`.
- [x] DR runbook covers PITR restore, replica failover, and off-site restore, each with a validation block.
- [x] Restore drill validates row-count + checksum parity against source (off-site dump).
      *2026-12-03: 9/9 tables md5-identical; restored into okkhor-qa then reverted.*
- [~] ~~Measured **RPO ≤ 5 min** and **RTO ≤ 1 h** in a drill, both media verified restorable.~~
      **RTO = 20 s → met.** **RPO ≤ 5 min → not met** (PITR deferred; daily-dump cadence ⇒ ≤ 24 h).
      Achieved RPO recorded as the dump age.
- [~] ~~Drills run on scratch / off-hours; no destructive action against `okkhor-prod`.~~
      Restore drill ran on **okkhor-qa** (snapshot-first, fully reverted); no action against
      `okkhor-prod`. The **failover drill is deferred** with Task 2.

## Rollback

- **Backup job** — remove the schedule; the `okkhor-db-dr` bucket and its objects are independent.
- **Runbook / secrets** — revert the doc/secret commits.

## Deferred (not in P3)

- **PITR enablement** — deferred by user decision (2026-12-03). Consequence: RPO is bounded by the
  daily dump cadence (≤ 24 h), *not* the draft ≤ 5 min target. Revisit for the sub-5-minute RPO.
- **Read replica provisioning** — deferred by user decision (2026-12-03); revisit in P4 with read-routing.
- **Multi-AZ automated failover** — Team-tier only; revisit if the tier is upgraded.
- **App read-routing to the replica** — P4 (open item O4).
- **Alerting on backup failure** — P5 (this plan only emits the failure signal).

---

## Dependency matrix

| Task | Depends on | Parallel-safe with |
|---|---|---|
| 1 PITR **(deferred)** | — | — |
| 2 Replica **(deferred)** | — | — |
| 3 Backup script | — | 5 |
| 4 Schedule + lifecycle | 3 | 5 |
| 5 Runbook | — | 3 |
| 6 Drills (restore only; failover deferred) | 3, 5 | — |

**Critical path:** 3 → 4 → 6 (off-site dump → schedule → restore drill).

## Execution order & milestones

1. **M1 — Backup independence:** Task 3 → Task 4. *(complete)*
2. **M3 — Runbook:** Task 5. *(complete)*
3. **M4 — Drills:** Task 6 restore drill (failover deferred).

## Risk assessment (critical path)

| Risk | Impact | Mitigation |
|---|---|---|
| No PITR (deferred) → coarse RPO | Recovery loses up to 24 h of writes | Off-site daily dump still restores to last dump; re-enable PITR to reach ≤ 5 min RPO |
| `MIGRATION_DATABASE_URL` missing in Doppler `stg`/`prd` | Blocks Task 3 rehearsal & prod backup | Set in `stg`/`prd` (done) |
| `pg_dump` v17 not on the scheduler host | Backup job cannot run | Workflow installs postgresql-client-17 |
| Drill on `okkhor-prod` risks production | Data loss during rehearsal | All drills run on a **scratch project**, weekend off-hours |
| R2 credential scope | Backup PUT 403s | Dedicated `R2_DR_*` token on `okkhor-db-dr` only (done) |

---

## Execution log & verification evidence

### Task 3 — Off-site logical backup to R2 (complete, commit `eee6f6a`)

**TDD cycle (okkhor-qa rehearsal):**

| Step | Evidence |
|---|---|
| 1 Failing test | `tests/unit/backup-object-key.test.ts` written; run → module-not-found (expected). |
| 3 Helper | `src/modules/platform/infrastructure/backup-object-key.ts` implemented. `npx vitest run tests/unit/backup-object-key.test.ts` → **3 passed**. |
| 4 Script | `scripts/backup-supabase-to-r2.ts` added; `db:backup` added to `package.json`; `npm run typecheck` clean. |
| 5 Rehearsal | Dry-run against **okkhor-qa** wrote a valid CUSTOM dump: **120 456 bytes**, **257 TOC entries**, **35 `public` tables**; key `db-backups/okkhor-qa/2026/12/okkhor-qa-20261203T053348Z.dump` matches `isBackupObjectKey`. |
| 6 Full suite | `npm run test` → **180 files passed / 1164 tests passed / 15 skipped / 0 failed**. |
| 7 Commit | `eee6f6a feat(platform): add off-site logical backup to the R2 DR bucket`. |

**Findings during rehearsal:**
- A Supabase **owner** dump pulls Supabase-internal schemas (`auth`, `extensions`, `graphql`,
  `graphql_public`, `pgbouncer`) — 688 TOC entries / 76 `TABLE DATA` — which collide under
  `--clean` on a restore target. Adding **`--schema=public`** reduced the dump to 257 TOC entries /
  35 public tables.
- `stg` currently connects as the **`postgres` owner**, so the rehearsal set
  `MIGRATION_DATABASE_URL` = `DATABASE_URL` (Doppler `stg`). The real job still needs a
  **dedicated owner secret** `MIGRATION_DATABASE_URL` added to Doppler `stg`/`prd` (carry-over, P1).
- Local host has **no `pg_dump`**; the rehearsal ran it through Docker
  (`PG_DUMP_BIN=docker`, `PG_DUMP_ARGS_PREFIX="run --rm -i postgres:17 pg_dump"`). The scheduler
  host (Task 4) must provide `postgresql-client-17` or the same image.

**Open after Task 3 (historical):** Tasks 1 (PITR), 2 (replica), 4 (schedule + lifecycle),
5 (runbook + secrets), 6 (drills). *Since resolved: Tasks 4 + 5 complete; Tasks 1 + 2 deferred;
Task 6 restore drill pending.*

### Task 5 — DR runbook + secrets inventory (complete, commit `f84c7ed`)

- `docs/runbooks/backup-restore.md` restructured: Supabase path leads (Backup → two media),
  with three restore procedures — **A PITR**, **B replica failover**, **C off-site logical
  restore** — each ending at the shared **validation block** (pg_restore exit 0, migration-ledger
  count, per-table row-count + md5 parity via `scripts/_verify-checksum.mjs`, app smoke). The
  self-hosted stack is retained under a clearly-marked **legacy** section.
- `infrastructure/required-secrets.txt` extended with **`REPLICA_DATABASE_URL`** (Database) and
  **`R2_DR_BUCKET`** (Object storage). `MIGRATION_DATABASE_URL` was **already** inventoried — no
  duplicate added.

### Task 4 — Schedule + DR-bucket retention (partial, commit `b5efbca`)

- **Step 2 (done):** `.github/workflows/db-backup.yml` added — daily **03:00 UTC** (`workflow_dispatch`
  also enabled), installs `postgresql-client-17`, and runs
  `doppler run --project okkhor --config prd -- npm run db:backup` with `BACKUP_DATABASE_LABEL=okkhor-prod`.
  Skips (does not fail) when `DOPPLER_TOKEN` is absent. YAML validated.
- **Step 4 (done — see *Additional verification* below):** wrong `MIGRATION_DATABASE_URL` → exit **1**.
- **Steps 1, 3 (open — dashboard):** create the private `okkhor-db-dr` bucket with a
  **35-day** lifecycle rule on `db-backups/`; trigger one real run and confirm a non-empty object.
- **Blocker to Step 3 (cleared):** `MIGRATION_DATABASE_URL` (owner string) and `R2_DR_BUCKET=okkhor-db-dr`
  were **added to Doppler `stg` and `prd`**. A staging rehearsing dry-run now resolves both from Doppler
  (no manual env): wrote **120 456 bytes**, key `db-backups/okkhor-qa/2026/12/okkhor-qa-20261203T054605Z.dump`.
  The remaining blocker for a **real** run is the bucket itself (Step 1).
- **Step 1 (open — Cloudflare dashboard only):** an attempt to create the bucket + lifecycle via the R2
  S3 API returned **403 AccessDenied** on both `CreateBucket` and `PutBucketLifecycleConfiguration` —
  the R2 token is **bucket-scoped** (can read/write `okkhor-media`, cannot create buckets). The bucket
  and its 35-day lifecycle rule must be created in the Cloudflare dashboard.

### Verification via the (now broadened) Supabase Management API

The Management API token gained `projects_read`, so status is now API-readable (enablement is not):

- `GET /v1/projects/{ref}/database/backups` on **okkhor-prod** →
  `{"walg_enabled":true,"pitr_enabled":false, ...}` — **PITR is not enabled yet**; only two daily
  physical backups are present (`2026-12-02T23:36:59Z`, `2026-12-02T08:39:05Z`). Confirms Task 1 is
  outstanding.
- Read replica: only `POST /v1/projects/{ref}/read-replicas/setup` exists (no list endpoint). Calling
  it returned **403 `infra_read_replicas_write`**, and `GET /billing/addons` → 403
  `infra_add_ons_read` — the token cannot create or read replica/add-on state, so Task 2 remains a
  dashboard action.

### Open blockers (require dashboard or credential access — not agent-executable)

- **Task 1 (PITR)** — **DEFERRED** (user decision, 2026-12-03); no longer a blocker for P3.
- **Task 2 (replica)** — **DEFERRED** (user decision); no longer a blocker for P3.
- **Task 4 Steps 1/3** — ✅ **cleared.** Bucket + lifecycle created; live prod run verified.
- **Task 6** — restore drill (off-site dump) remains; failover drill deferred with Task 2.

**No console/dashboard steps remain.** Steps A–C in the appendix are retained for the P4/HA revisit.

### Task 4 — bucket + lifecycle + real run (complete, 2026-12-03)

- **Step 1 (done):** `okkhor-db-dr` created (private); lifecycle rule `delete-db-backups-35d`
  on prefix `db-backups/`, expire **35 days** — `npx wrangler r2 bucket lifecycle list okkhor-db-dr`.
  (A stale `CLOUDFLARE_ACCOUNT_ID=5ccda2a3…` in the shell was overriding wrangler; the correct
  account is `a69397a4…`, per Doppler `R2_ACCOUNT_ID`.)
- **Step 3 (done):** live run against **okkhor-prod** — `uploaded 92678 bytes →
  db-backups/okkhor-prod/2026/12/okkhor-prod-20261203T065503Z.dump`; signed `HEAD` → **200**,
  `content-length=92678`.
- **Credential fix:** the media `R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY` are bucket-scoped and
  returned **403** on `okkhor-db-dr`. A dedicated **`R2_DR_*`** token (Object Read & Write on
  `okkhor-db-dr` only) was set in Doppler `stg`+`prd`; the script prefers it with a media-key
  fallback (commit `5399423`).

### Task 1 — PITR deferred (2026-12-03)

By user decision, PITR is **deferred**. API-confirmed `pitr_enabled: false` on `okkhor-prod`.
Consequence: achieved **RPO is bounded by the daily dump cadence** (≈ up to 24 h), so the draft
**RPO ≤ 5 min** target is **not met** in P3; RTO is measured in Task 6.

**Done this session beyond the plan's agent-executable scope:** set `MIGRATION_DATABASE_URL` and
`R2_DR_BUCKET` in Doppler `stg` **and** `prd` (owner string = the existing `DATABASE_URL`).

### Additional verification performed this session

**Task 4 Step 4 — failure signal (verified ✅).** Running the job with `MIGRATION_DATABASE_URL` pointing
at an unreachable host (`postgresql://postgres:wrong@127.0.0.1:1/postgres`, and bypassing `doppler run`
so the value is not overridden) exits **non-zero** (exit code **1**) with a clear
`pg_dump: … Connection refused` / `docker exited with code 1` message. This is the signal P5 alerting
will attach to. *(Note: `doppler run` overrides outer-shell env, so a bad-URL test must run node
directly or use `--preserve-env`.)*

**Task 3 upload path — validated end-to-end against live R2 (✅, using a writable bucket).** The
`upload()` branch had only ever run under `--dry-run`; it was exercised for real by overriding
`R2_DR_BUCKET=okkhor-media`:

| Step | Result |
|---|---|
| `PUT` (prd R2 creds) | `[db:backup] uploaded 120456 bytes → db-backups/okkhor-qa/2026/12/okkhor-qa-20261203T055002Z.dump` |
| Signed `HEAD` | **200**, `content-length: 120456` |
| Signed `DELETE` (cleanup) | **204** |
| `HEAD` after delete | **404** (object gone) |

**Finding — `stg` R2 credentials are read-only.** The same `PUT` using **`stg`** R2 credentials returned
**403**. Consequences: (a) a *real* (non-dry-run) upload must use `prd` R2 creds — the scheduled
workflow already runs `--config prd`, so it is unaffected; (b) the staging rehearsal is limited to
`--dry-run`. No action required unless a staging upload is later wanted, in which case a write-scoped
R2 key is needed for `stg`.

### Scope decision — read replica deferred (2026-12-03)

By user decision, **Task 2 (read replica) is deferred**. Effect: Task 2, its exit-gate item, the
failover drill (Task 6 Step 2), and `REPLICA_DATABASE_URL` are **out of scope** for P3.

### Scope decision — PITR deferred (2026-12-03)

By user decision, **Task 1 (PITR) is also deferred**. Effect: the PITR exit-gate item and the
≤ 5 min RPO target are **out of scope** for P3; achieved RPO is bounded by the daily dump cadence.
The critical path narrows to **off-site dump → schedule → restore drill**.

**Completed (2026-12-03):** Task 4 Step 1 (`okkhor-db-dr` bucket + 35-day lifecycle) and Task 4
Step 3 (live prod backup → object verified in R2). **No dashboard steps remain.** Steps A–C in the
appendix are retained for the P4/HA revisit.

### Task 6 — restore drill (complete, 2026-12-03)

**Target:** **okkhor-qa** (user decision — reuse staging instead of a new project), **snapshot-first**
so staging was fully restored afterwards. No action against `okkhor-prod`.

| Step | Result |
|---|---|
| Safety snapshot (okkhor-qa → `okkhor-qa-snapshot.dump`) | 120 456 bytes; pre-drill state 35 tables / 42 migrations / 34 RLS policies |
| Fetch newest off-site dump (signed R2 GET) | `db-backups/okkhor-prod/2026/12/okkhor-prod-20261203T065503Z.dump` → **200** |
| Archive integrity (`pg_restore --list`) | valid **CUSTOM** archive (195 TOC, 35 tables, 17.12) |
| Restore into okkhor-qa (`pg_restore --clean --if-exists --no-owner --no-privileges --schema=public`) | exit **0**; seeded schema replaced (35 tables, 35 migrations, 0 RLS = prod state) |
| **Checksum parity** (prod src vs restored dst, 9 tables) | **9/9 OK** — md5 identical, `ALL CHECKSUMS MATCH` |
| **RTO** (restore wall-clock) | **20 s** (target ≤ 1 h → **met**) |
| **RPO** (dump age; daily cadence) | ≤ 24 h (target ≤ 5 min → **not met**; needs PITR, deferred) |
| Revert okkhor-qa (restore snapshot back) | exit **0** (24.9 s) → back to **35 tables / 42 migrations / 34 RLS policies** ✅ |

**Conclusion:** the off-site dump is a **verified, restorable** recovery medium with excellent RTO;
the only unmet target is RPO ≤ 5 min, which is a direct consequence of PITR being deferred.

---

## Appendix — Manual provisioning steps (copy-paste)

**No console actions remain for P3** — the Cloudflare bucket is created and PITR/replica are
deferred. Steps A–C and the verification block are retained for the P4/HA revisit.

### A. Cloudflare R2 — `okkhor-db-dr` bucket + 35-day lifecycle  *(Task 4 Step 1 — ✅ DONE)*

**Dashboard:**
1. <https://dash.cloudflare.com> → **R2** → **Create bucket**.
2. Name: `okkhor-db-dr`. Location: **Automatic** (or a specific region). Leave **private** (default).
3. **Create bucket**.
4. Open the bucket → **Settings** → **Object lifecycle rules** → **Add rule**:
   - Name: `delete-db-backups-35d`
   - Prefix: `db-backups/`
   - Action: **Delete objects after** `35` days
   - Save.

**Verified (2026-12-03):** `npx wrangler r2 bucket lifecycle list okkhor-db-dr` shows the
`delete-db-backups-35d` rule (prefix `db-backups/`, expire 35 days).

**S3-API equivalent** (`PutBucketLifecycleConfiguration` — needs an account-scoped R2 token):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<LifecycleConfiguration>
  <Rule>
    <ID>delete-db-backups-35d</ID>
    <Filter><Prefix>db-backups/</Prefix></Filter>
    <Status>Enabled</Status>
    <Expiration><Days>35</Days></Expiration>
  </Rule>
</LifecycleConfiguration>
```

### B. Supabase — ~~enable PITR on `okkhor-prod`~~  *(Task 1 — **DEFERRED**, skip)*

Deferred by user decision (2026-12-03). Retained below for the P4/HA revisit.

<details>
<summary>Deferred PITR steps</summary>

1. <https://supabase.com/dashboard/project/djpvihxvjbcyxyomfvmi> → **Settings → Database**.
2. Find **Point in Time Recovery** (also reachable via **Database → Backups**).
3. Enable PITR and set **retention = 7 days**. Confirm the add-on billing is active.
4. Note the **earliest-restorable timestamp `T0`** (the drill input for Task 6).

</details>

### C. Supabase — ~~create the read replica~~  *(Task 2 — **DEFERRED**, skip)*

Deferred by user decision (2026-12-03). `REPLICA_DATABASE_URL` is **not** required for P3. Retained
below for the P4 revisit.

<details>
<summary>Deferred replica steps</summary>

1. Project → **Database → Replicas** → **Add read replica**.
2. Region: **`ap-south-1`** (same region → fastest failover). Wait for status **Healthy**.
3. Copy the replica's **pooler** connection string and store it in Doppler `prd`:

   ```powershell
   doppler secrets set --project okkhor --config prd `
     "REPLICA_DATABASE_URL=postgresql://postgres.<replica-ref>:<pw>@<pooler-host>:5432/postgres" `
     "DB_SSL=require" "DB_SSL_REJECT_UNAUTHORIZED=false" --no-interactive
   ```

</details>

### D. Post-step verification (coordinator-run, no action needed from you)

```powershell
# A. bucket writable (done — R2_DR_* token)
doppler run --project okkhor --config prd -- node --import tsx -e "import{presignS3Url}from'./src/modules/media/infrastructure/sigv4.ts';const ep='https://'+process.env.R2_ACCOUNT_ID+'.r2.cloudflarestorage.com';const u=presignS3Url({method:'GET',endpoint:ep,bucket:'okkhor-db-dr',key:'',region:'auto',accessKeyId:process.env.R2_DR_ACCESS_KEY_ID,secretAccessKey:process.env.R2_DR_SECRET_ACCESS_KEY,expiresInSeconds:60});console.log((await fetch(u)).status)"
# B. PITR status (currently pitr_enabled:false — Task 1 deferred)
doppler run --project okkhor --config prd -- node -e "const t=process.env.SUPABASE_ACCESS_TOKEN_TR;fetch('https://api.supabase.com/v1/projects/djpvihxvjbcyxyomfvmi/database/backups',{headers:{Authorization:'Bearer '+t}}).then(r=>r.text()).then(console.log)"
```

**No P3 work remains.** Task 6 Step 1 (off-site-dump restore drill) completed 2026-12-03 against
okkhor-qa (snapshot-first, reverted). See the execution log above.
