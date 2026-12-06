# Okkhor — PostgreSQL → Supabase Migration Report

- **Date:** 2026-12-03
- **Status:** Complete — staging and production both migrated and verified
- **Plan:** [2026-12-03-okkhor-supabase-migration.md](../plans/2026-12-03-okkhor-supabase-migration.md)
- **Result:** 100% of business data migrated, byte-identical checksums, zero loss or corruption

---

## 1. Executive summary

The standalone PostgreSQL database (`okkhor`) was migrated to two Supabase projects —
**okkhor-qa** (staging) and **okkhor-prod** (production). Both targets carry the same
35-table schema, the same security posture (RLS on 7 tables), and the complete business
dataset, verified at the **content level** (per-table md5 over canonically-ordered rows).

| Target | Project ref | Region | Migrations | Business rows | Verification |
|---|---|---|---|---|---|
| okkhor-qa (staging) | `qkvbgrtfjaeaulkaupck` | ap-south-1 | 35/35 | 84/84 | ✅ parity + checksums + tests + load |
| okkhor-prod (production) | `djpvihxvjbcyxyomfvmi` | ap-south-1 | 35/35 | 84/84 | ✅ parity + checksums + full-link + load |

No application code changes were required: the app reads a single `DATABASE_URL` through a
plain `pg` pool, so the swap is configuration-only, and Doppler was already wired.

---

## 2. Topology

| Layer | Source | Staging | Production |
|---|---|---|---|
| Engine | PostgreSQL 17.12 (`postgres:17-alpine` Docker) | Supabase PG 17.12 | Supabase PG 17.12 |
| Host | `localhost:5432` (`okkhor-postgres`) | `aws-0-ap-south-1.pooler.supabase.com:5432` | `aws-1-ap-south-1.pooler.supabase.com:5432` |
| Database | `okkhor` | `postgres` | `postgres` |
| Secrets | `.env.local` | Doppler project `okkhor`, config `stg` | Doppler project `okkhor`, config `prd` |

Source backups taken immediately before the production migration:
`okkhor_preprod.dump` (108,253 B), `okkhor_phase_one_preprod.dump` (50,232 B),
`okkhor_schema_preprod.sql` (45,616 B).

---

## 3. What was migrated

### 3.1 Schema objects

| Object group | Count | Notes |
|---|---|---|
| Tables | 35 | 33 business + `analytics_events` + `auth_sessions` |
| Indexes | 91 | B-tree + partial + GIN (JSONB roles) |
| Foreign keys | 15 | Enforced during insert — insert success proves zero orphans |
| Sequences | 1 | `schema_migrations_id_seq` |
| Functions / procedures / triggers / views | 0 / 0 / 0 / 0 | Source has none |
| Enums / extensions | 0 / `plpgsql` | `plpgsql` present on both |

The schema was already materialised on both Supabase projects (33/35 migrations). This
migration applied the **two pending migrations** to each:

- `20261203120000_membership_payment_gateway_ids` — adds `membership_payments.gateway_payment_id`,
  `gateway_trx_id`, `refunded_at`, `refund_reference`; check constraint
  `membership_payments_refunded_check`; indexes `membership_payments_gateway_payment_id_idx`
  and `membership_payments_status_created_idx`.
- `20261203130000_add_member_auto_reconcile` — adds
  `member_preferences.auto_reconcile_payments boolean NOT NULL DEFAULT false`.

Both were applied and registered in `public.schema_migrations` (now 35 rows).

### 3.2 Data

84 rows across 9 non-empty tables, copied in FK-safe parent-before-child order:

| Table | Rows |
|---|---|
| `auth_users` | 14 |
| `content_items` | 41 |
| `episodes` | 2 |
| `episode_caption_tracks` | 3 |
| `episode_publishers` | 1 |
| `memberships` | 4 |
| `membership_payments` | 16 |
| `watch_progress` | 1 |
| `member_preferences` | 2 |

**Deliberately excluded** (per migration decision — environment-local telemetry):

- `analytics_events` — 295 rows
- `auth_sessions` — 61 rows

The targets were **truncated before import** so the migrated state equals the source
exactly (no Supabase seed rows retained).

### 3.3 Security

| Check | Source | Target |
|---|---|---|
| Tables with RLS enabled | 7 | 7 |
| RLS policies | 0 | 0 |
| Table privileges (`postgres` role) | full | full |

RLS posture is **identical to source** (7 tables enabled, no policies → default-deny for
the PostgREST `anon`/`authenticated` roles). Okkhor's app never uses those roles; it
connects as the `postgres` owner role via `DATABASE_URL`, so behaviour is unchanged.

---

## 4. Configuration changes

No source code changes. Only connection/secret and network configuration apply.

| Config | `DATABASE_URL` | `DB_SSL` | `DB_SSL_REJECT_UNAUTHORIZED` | `DB_POOL_MAX` |
|---|---|---|---|---|
| Doppler `dev` | `postgres://postgres:postgres@localhost:5432/okkhor` | `false` | `true` | — |
| Doppler `stg` | okkhor-qa pooler (`aws-0-ap-south-1`) | `require` | `false` | 10 |
| Doppler `prd` | okkhor-prod pooler (`aws-1-ap-south-1`) | `require` | `false` | 10 |

**Network:** both Supabase projects require the client egress IP in *Network Restrictions*.
The egress IP rotates within `103.136.201.0/24`, so that CIDR (not a single address) must be
allow-listed on **both** projects.

---

## 5. Verification evidence

### 5.1 Row-count parity (source vs target)

33 tables compared — **0 mismatches**; 2 intentionally-skipped tables reported separately.
Identical result on staging and production.

### 5.2 Content checksums (integrity)

Per-table `md5(string_agg(row_to_json(t)::text ... order by ...))` under `SET TIME ZONE 'UTC'`:

```
auth_users               n=14  cf8f7b42781a = cf8f7b42781a
content_items            n=41  f2f7dd43eb50 = f2f7dd43eb50
episodes                 n=2   c800bab7ea60 = c800bab7ea60
episode_caption_tracks   n=3   7e5760e8b319 = 7e5760e8b319
episode_publishers       n=1   a569182b18d0 = a569182b18d0
memberships              n=4   64b8c0246348 = 64b8c0246348
membership_payments      n=16  13856eed3592 = 13856eed3592
watch_progress           n=1   0cb54de5f90c = 0cb54de5f90c
member_preferences       n=2   f4e0a171e660 = f4e0a171e660
→ ALL CHECKSUMS MATCH — no data loss or corruption
```

### 5.3 Functional testing

- **Staging:** `npm run test:postgres` → **3 suites / 7 tests passed** against the Supabase
  URL (content/episode/auth/search/task repositories, membership round-trips, and a
  membership activation concurrency check).
- **Production:** `npm run db:verify:postgres` → **passed** (connectivity, schema presence,
  table privileges, connection reuse, CRUD + transactional rollback; self-cleaning).

### 5.4 Query performance

Representative `EXPLAIN ANALYZE` server-side execution times (all plans index-driven):

| Query | Staging | Production |
|---|---|---|
| GIN JSONB `roles @> '["scholar"]'` | 0.070 ms | 0.696 ms |
| `content_items` title scan | 0.105 ms | 0.138 ms |
| episode FK join | 0.102 ms | 0.066 ms |
| `membership_payments` status filter | 0.038 ms | 0.043 ms |

### 5.5 Load testing (read-only)

| Metric | Staging | Production |
|---|---|---|
| Clients / duration | 10 / 8 s | 10 / 8 s |
| Total queries | 2,028 | 1,996 |
| Throughput | 252.6 QPS | 248.5 QPS |
| Errors | 0 | 0 |
| p50 / p95 / p99 | 38.1 / 40.6 / 44.3 ms | 38.7 / 42.2 / 46.8 ms |

Latency is dominated by the round-trip to the Mumbai region, not server execution.

---

## 6. Rollback procedures

The source database was **not modified** — only read. Rollback is therefore a
configuration action, not a data restore.

### 6.1 Immediate rollback (application)

Repoint the application at the source PostgreSQL:

- Doppler `stg` → set `DATABASE_URL` to the source/previous URL, `DB_SSL=false`.
- Doppler `prd` → set `DATABASE_URL` to the source/previous URL, `DB_SSL=false`.

Then redeploy/restart so the new `DATABASE_URL` is picked up. No code changes needed.

### 6.2 Supabase-side rollback (if the target must be reverted)

The two new migrations are reversible and have `down` definitions:

```bash
# against the target DATABASE_URL
npx node-pg-migrate down        # reverts the most recent migration
npx node-pg-migrate down        # reverts the second
```

Or apply the inverse SQL directly:

```sql
-- 20261203130000 down
ALTER TABLE public.member_preferences DROP COLUMN IF EXISTS auto_reconcile_payments;

-- 20261203120000 down
DROP INDEX IF EXISTS public.membership_payments_status_created_idx;
DROP INDEX IF EXISTS public.membership_payments_gateway_payment_id_idx;
ALTER TABLE public.membership_payments
  DROP CONSTRAINT IF EXISTS membership_payments_refunded_check;
ALTER TABLE public.membership_payments
  DROP COLUMN IF EXISTS gateway_payment_id,
  DROP COLUMN IF EXISTS gateway_trx_id,
  DROP COLUMN IF EXISTS refunded_at,
  DROP COLUMN IF EXISTS refund_reference;
```

### 6.3 Source restore (worst case)

Restore the pre-migration dump into a fresh database:

```bash
docker exec -i okkhor-postgres pg_restore -U postgres -d okkhor \
  --clean --if-exists < okkhor_preprod.dump
```

(`okkhor_preprod.dump`, `okkhor_phase_one_preprod.dump`, `okkhor_schema_preprod.sql`.)

---

## 7. Reproducible tooling

Helper scripts used for the migration and verification (in `scripts/`):

| Script | Purpose |
|---|---|
| `_supabase-data-migrate.mjs` | Truncate target + FK-ordered JSON copy + row-count verify. `SRC_URL` / `DST_URL`. |
| `_verify-parity.mjs` | All-table row-count comparison. `SRC` / `DST`. |
| `_verify-checksum.mjs` | Per-table content md5 equality (integrity proof). |
| `_verify-objects.mjs` | Index / FK / sequence / RLS / function object parity. |
| `_verify-perf.mjs` | EXPLAIN ANALYZE + concurrent read load test. `DST_URL`. |
| `_prod-apply-migrations.mjs` | Applies the two pending migrations + registers them. |

---

## 8. Known deltas and follow-ups (out of scope)

These are pre-existing conditions, carried over verbatim for parity — not migration defects:

1. **RLS disabled on 28 tables** (Supabase CRITICAL advisory). Latent only while the app
   never uses the `anon`/`authenticated` roles. Hardening = enable RLS + author policies.
2. **Timestamps stored as `text`** in several tables (source convention). Converting to
   `timestamptz` is a schema-hardening task with its own migration.
3. **`analytics_events` / `auth_sessions` not migrated** — environment-local telemetry;
   the targets start these empty.
4. Full-text-pooler network allow-listing: `103.136.201.0/24` remains required on both
   projects; removing it re-blocks application connections from CI/build runners.
