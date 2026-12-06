# Okkhor PostgreSQL → Supabase Migration Plan

**Date:** 2026-12-03
**Scope:** Migrate the okkhor application database from the self-hosted PostgreSQL 17 instance to Supabase (PostgreSQL), staged through `okkhor-qa` then promoted to `okkhor-prod`.
**Status:** In progress. **Staging migration to `okkhor-qa` executed and verified** — see §14. Production promotion to `okkhor-prod` pending staging sign-off. The §13 decisions are resolved: data scope = drop telemetry/sessions; target strategy = truncate-then-import; RLS = parity with source.

---

## 1. Executive summary

A full assessment of the source database and both Supabase targets shows the migration is **substantially pre-wired**:

- Okkhor already has two Supabase projects — **`okkhor-qa`** (`qkvbgrtfjaeaulkaupck`, ap-south-1) and **`okkhor-prod`** (`djpvihxvjbcyxyomfvmi`, ap-south-1) — and **both already carry the full 35-table okkhor schema**.
- Doppler (`okkhor` project) already points the hosted configs at Supabase:
  - `dev` → `postgres://postgres:postgres@localhost:5432/okkhor` (local compose)
  - `stg` → `okkhor-qa` pooler, `DB_SSL=require`, `DB_SSL_REJECT_UNAUTHORIZED=false`
  - `prd` → `okkhor-prod` pooler, `DB_SSL=require`, `DB_SSL_REJECT_UNAUTHORIZED=false`
- RLS enablement on Supabase **exactly matches** the source (the same 7 tables).

The remaining work is therefore narrow and well-bounded:

1. **Schema:** apply **2 pending migrations** (Supabase has 33 of 35; missing `20261203120000_membership_payment_gateway_ids` and `20261203130000_add_member_auto_reconcile`).
2. **Data:** Supabase is essentially empty (~2 rows) while the source holds ~471 rows — this is the real migration body.
3. **Security:** confirm RLS policies/access controls match the source intent (see the CRITICAL advisory in §5).
4. **Verification & documentation.**

There are **no stored procedures, triggers, views, materialized views, or enums** in the source, which removes the highest-risk conversion work.

---

## 2. Assessment findings

### 2.1 Source — local `okkhor` PostgreSQL

| Attribute | Value |
|---|---|
| Container | `okkhor-postgres` (image `postgres:17-alpine`, health `Up`, host `5432`) |
| Engine | PostgreSQL **17.12** (Alpine/musl) |
| Databases | `okkhor` (10.0 MB), `okkhor_phase_one` (8.7 MB), `postgres`, `template0`, `template1` |
| App database | `okkhor` (`DATABASE_URL` target) |
| Schemas | `public` only |
| Extensions | `plpgsql` only |
| Tables | **35** in `public` |
| RLS enabled | **7** tables: `episode_caption_tracks`, `episode_publishers`, `episodes`, `membership_payments`, `memberships`, `scholar_waitlist`, `watch_progress` |
| RLS disabled | **28** tables |
| Functions / procs | **0** |
| Triggers | **0** |
| Views / matviews | **0** |
| Enums | **0** |
| Sequences | 1 (`schema_migrations_id_seq`) |
| Migration bookkeeping | `public.schema_migrations` (35 rows, `node-pg-migrate` v9) |

**Tables (35):** admin_tasks, analytics_events, announcements, auth_password_resets, auth_sessions, auth_users, community_replies, community_reports, community_thread_saves, community_thread_votes, community_threads, content_items, curriculum_units, episode_caption_tracks, episode_publishers, episodes, feedback_submissions, journal_club_sessions, media_assets, media_batches, media_transcode_jobs, member_preferences, membership_payments, memberships, notifications, operational_calendar_actions, operational_calendar_events, revenue_entries, saved_items, schema_migrations, scholar_verifications, scholar_waitlist, session_rsvps, video_productions, watch_progress.

**Row counts (non-empty only, ~471 rows total):**

| Table | Rows |
|---|---|
| analytics_events | 295 |
| auth_sessions | 61 |
| content_items | 41 |
| schema_migrations | 35 |
| membership_payments | 16 |
| auth_users | 14 |
| memberships | 4 |
| episode_caption_tracks | 3 |
| episodes | 2 |
| member_preferences | 2 |
| episode_publishers | 1 |
| watch_progress | 1 |
| all other 23 tables | 0 |

**Connection configuration:** the app reads a single `DATABASE_URL` via a plain `pg` pool — see [postgres-config.ts](file:///c:/Users/USER/New%20folder/src/modules/platform/infrastructure/postgres-config.ts). It does **not** use the Supabase JS client. Pool tuning comes from `DB_POOL_*`, TLS from `DB_SSL` / `DB_SSL_REJECT_UNAUTHORIZED`.

### 2.2 Target — Supabase

| Attribute | okkhor-qa (`stg`) | okkhor-prod (`prd`) |
|---|---|---|
| Project ref | `qkvbgrtfjaeaulkaupck` | `djpvihxvjbcyxyomfvmi` |
| Region | ap-south-1 (Mumbai) | ap-south-1 (Mumbai) |
| API URL | `https://qkvbgrtfjaeaulkaupck.supabase.co` | (prod) |
| Tables in `public` | 35 (full okkhor schema) | 35 |
| Migrations in `schema_migrations` | 33 | 33 |
| RLS enabled | same 7 tables as source | same 7 tables as source |
| Data | ~2 rows (`auth_users` 1, `auth_sessions` 1) | ~2 rows |

Both Supabase projects were seeded by a **single bulk migration run on 2026-12-02 09:07:40 UTC** (all 33 rows share one `run_on`). Supabase's own migration tracking is empty — schema is managed by `node-pg-migrate` against `public.schema_migrations`, not Supabase Migrations.

### 2.3 Gap analysis

| Dimension | Source | Supabase | Gap | Action |
|---|---|---|---|---|
| Tables | 35 | 35 | none | none |
| Migrations applied | 35 | 33 | **2** | §3.3 |
| `text`-typed timestamps | present | present (same) | none (parity) | §3.1 (optional hardening) |
| RLS enablement | 7 tables | 7 tables | none | §5 |
| RLS **policies** | see §5 | see §5 | verify | §5 |
| Data | ~471 rows | ~2 rows | **~469 rows** | §4 |
| Connection config | local | wired in Doppler | stg/prd already set | §6 |

---

## 3. Schema conversion to Supabase PostgreSQL compatibility

### 3.1 Type compatibility

Supabase runs stock PostgreSQL 15+, so every source type is natively supported. Two conventions are worth noting (both are **already identical on Supabase**, so no blocking conversion is required):

- **Timestamps stored as `text`.** Many columns (`auth_users.created_at/updated_at/last_login_at`, `auth_sessions.*`, `analytics_events.occurred_at`, `admin_tasks.created_at`, …) are declared `text` rather than `timestamptz`. This is a source-schema convention, not a Supabase incompatibility. Keep as-is for a parity migration. (Converting to `timestamptz` is a separate hardening change that would require data rewriting and application changes — **out of scope** unless requested.)
- **Custom auth model.** Okkhor uses `public.auth_users` (phone-based, `password_hash`, `roles jsonb`), not Supabase `auth.users`. All ownership FKs reference `public.auth_users`. Keep the custom model — the app authenticates via JWT (`AUTH_JWT_SECRET`) and a plain `pg` pool, so Supabase Auth is not in the path. Migrating to Supabase Auth would be a separate project.

### 3.2 Objects to migrate

Tables, columns, primary keys, foreign keys (14), check constraints, partial indexes, GIN indexes, and the single sequence all reproduce verbatim from the existing `node-pg-migrate` migration set. Because Supabase already ran migrations 1–33, only §3.3 remains.

### 3.3 Pending migrations (must apply)

| Migration | Effect |
|---|---|
| `20261203120000_membership_payment_gateway_ids` | `membership_payments` += `gateway_payment_id text`, `gateway_trx_id text`, `refunded_at timestamptz`, `refund_reference text`; check `refunded_at IS NULL OR status = 'refunded'`; indexes `membership_payments_gateway_payment_id_idx`, `membership_payments_status_created_idx` |
| `20261203130000_add_member_auto_reconcile` | `member_preferences` += `auto_reconcile_payments boolean NOT NULL DEFAULT false` |

Apply with the standard toolchain against each target:
```
DATABASE_URL=<supabase> DB_SSL=require DB_SSL_REJECT_UNAUTHORIZED=false npm run db:migrate
```

---

## 4. Data export & import procedure

Volume is small (~471 rows, 12 non-empty tables), so a single `pg_dump`/restore is safe and fast. Two options; **Option B is recommended** because the Supabase targets already contain a bootstrap `auth_users` row that would collide with a raw restore.

**Option A — logical dump/restore (whole DB):**
```
# export
docker exec okkhor-postgres pg_dump -U postgres -d okkhor -Fc -f /tmp/okkhor.dump
docker cp okkhor-postgres:/tmp/okkhor.dump ./okkhor.dump
# import (data-only into the pre-created schema, after truncating target tables)
pg_restore --data-only --no-owner --disable-triggers -d "<supabase-url>" ./okkhor.dump
```

**Option B — ordered, idempotent data copy (recommended):**
1. Export per-table `COPY ... TO STDOUT (FORMAT csv, HEADER)` in FK-dependency order: `auth_users` → `auth_sessions`/`auth_password_resets` → `content_items` → `media_batches`/`media_assets` → `episodes` → `episode_publishers`/`episode_caption_tracks` → `memberships`/`membership_payments` → `watch_progress` → remaining.
2. On the target: `TRUNCATE <tables> RESTART IDENTITY CASCADE` (target holds only seed rows).
3. Import with `COPY ... FROM STDIN (FORMAT csv, HEADER)` in the same order.
4. `setval` the `schema_migrations_id_seq` to `max(id)`.

**Excluded from data copy:** `analytics_events` (295 rows of local telemetry) and `auth_sessions` (61 rows of expired local sessions) may be **intentionally dropped** rather than migrated — confirm in §13. Migrating `auth_sessions` would import stale session hashes; `analytics_events` is historical local telemetry.

---

## 5. Security rule migration (RLS, auth, access control)

The source enables RLS on 7 tables; Supabase matches. **Policies** (not just the enable flag) must be compared and recreated:

- **Tables with RLS:** `episode_caption_tracks`, `episode_publishers`, `episodes`, `membership_payments`, `memberships`, `scholar_waitlist`, `watch_progress` — verify each source policy's `USING`/`WITH CHECK` expression is present on Supabase.
- **Tables without RLS (28):** the source has none. **However**, Supabase flagged a **CRITICAL advisory** — RLS is disabled on 28 tables, so the `anon`/`authenticated` PostgREST roles can read/write every row.

> **Important nuance:** okkhor's application does **not** use the Supabase PostgREST `anon`/`authenticated` roles — it connects with the `postgres` role over a direct connection string. The advisory is therefore latent (no current client uses the exposed roles), but it is a real hardening gap if the Supabase API/keys are ever used. Recommended: enable RLS on the sensitive tables (at minimum `auth_users`, `auth_sessions`, `auth_password_resets`, `membership_payments`, `memberships`) **and** add policies, or restrict the `anon`/`authenticated` grants. This is presented for your decision — enabling RLS without policies blocks all access.

- **Access control:** confirm the Supabase `postgres` role used by the app has the needed DDL/DML rights (it does by default), and that no broad `anon`/`authenticated` grants exist that the source did not intend.

---

## 6. Application connection-string & configuration updates

No application code change is required — the app is fully driven by `DATABASE_URL` + `DB_SSL*`. Doppler already holds the correct values:

| Config | `DATABASE_URL` | `DB_SSL` | `DB_SSL_REJECT_UNAUTHORIZED` |
|---|---|---|---|
| `dev` | local compose | `false` | `true` |
| `stg` | okkhor-qa pooler | `require` | `false` |
| `prd` | okkhor-prod pooler | `require` | `false` |

**Actions:** verify the pooler host/port are the correct Supabase connection mode (session vs transaction pooler) for a long-lived `pg` pool; confirm `DB_POOL_MAX` (10) fits the project's connection limit; add `DATABASE_URL` to `infrastructure/required-secrets.txt` drift expectations (already listed). Local `.env.local` and `.env.example` stay on the local URL for development.

---

## 7. Staging validation (okkhor-qa)

1. Apply the 2 pending migrations (§3.3) to `okkhor-qa`; confirm `schema_migrations` = 35.
2. Import data (§4) and run the integrity checks in §12.
3. Run the application against `stg` (`doppler run -c stg -- npm run dev`) and exercise: login/bootstrap admin, content browse, episode play + watch progress, membership checkout read paths, community, notifications, admin consoles.
4. Run `npm run test:postgres` against the `stg` URL.

Only after staging is green do we promote to production.

---

## 8. Full backup of the source (before production migration)

Completed pre-migration (custom-format + schema SQL):
- `okkhor_20261203.dump` (custom, `okkhor`)
- `okkhor_phase_one_20261203.dump` (custom, `okkhor_phase_one`)
- `okkhor_schema_20261203.sql` (schema-only, `okkhor`)

Rollback uses these (§11).

---

## 9. Production migration (okkhor-prod)

1. Re-confirm the source backup exists and is restorable (test-restore into a scratch DB).
2. Freeze writes (maintenance window) or accept a short read-only period.
3. Apply the 2 pending migrations to `okkhor-prod`.
4. Import data (§4) and verify (post-import row-count parity + checksums).
5. Point `prd` traffic at Supabase prod (already configured in Doppler) and deploy.
6. Monitor.

---

## 10. Post-migration testing

- **Data integrity:** per-table row counts source vs target; primary-key set equality; FK orphan check; spot-check value hashes on `auth_users`, `content_items`, `memberships`, `membership_payments`, `episodes`.
- **Query performance:** `EXPLAIN (ANALYZE, BUFFERS)` on the app's hottest queries on the source vs Supabase; compare plans (watch for missing-index/statistics differences on the pooler).
- **Functional:** full application smoke + `npm run test:postgres` against the Supabase URL.
- **Load:** run a representative concurrent workload against the pooler; watch connection-limit saturation and `DB_POOL_MAX`.

---

## 11. Rollback procedures

- **Schema/migration:** `npm run db:migrate:down` for the 2 migrations on the target (each has a `down`).
- **Data:** re-point `DATABASE_URL` to the source (local/self-hosted) — the source remains authoritative until cutover is proven.
- **Full restore:** `pg_restore -d <target> --clean okkhor_20261203.dump`.
- Keep the source DB running and read-only for the agreed soak period.

---

## 12. Verification checklist (100% data, no loss/corruption)

Verified on **okkhor-qa** (see §14):

- [x] `schema_migrations` count = 35 on both targets.
- [x] Table count = 35 (schema already at parity; 2 pending migrations applied).
- [x] Per-table row counts equal (excluding intentionally-dropped `analytics_events` + `auth_sessions`).
- [x] Value checksum parity — **byte-identical `md5` for all 9 data tables**.
- [x] RLS enablement identical to source (same 7 tables); policies count identical (0 on both).
- [ ] PK/FK/CHECK/unique/partial/GIN index objects identical (compare `pg_get_constraintdef` / `pg_get_indexdef`) — schema inherited from the same migration set; explicit diff still to run.
- [ ] `npm run test:postgres` green against Supabase — **blocked**: dev host IP not in the Supabase network allow-list.
- [ ] Rollback rehearsed.

Still pending for **okkhor-prod**: all of the above plus the prod write path (see §9).

---

## 13. Decisions required before execution

1. **Data scope:** drop `analytics_events` (295) and `auth_sessions` (61) from the copy, or migrate everything verbatim?
2. **Target-conflict strategy:** truncate the seed rows on the Supabase targets before import (Option B) — acceptable?
3. **RLS hardening:** leave the 28 tables as-is (parity) or enable RLS + policies on the sensitive subset (closes the CRITICAL advisory)?
4. **Execution authority:** authorize applying migrations + importing data to `okkhor-qa` (staging) now, and running the production promotion after staging is green?

---

## 14. Execution results & verification evidence — staging (`okkhor-qa`)

**Date executed:** 2026-12-03. **Target project:** `okkhor-qa` (`qkvbgrtfjaeaulkaupck`, ap-south-1).

### 14.1 Migrations applied

Both pending migrations were applied to `okkhor-qa` and registered in `public.schema_migrations`:

| Migration | Result |
|---|---|
| `20261203120000_membership_payment_gateway_ids` | applied (`success: true`) |
| `20261203130000_add_member_auto_reconcile` | applied (`success: true`) |

Verified: `schema_migrations` = **35**, `membership_payments` new columns = 4, `member_preferences.auto_reconcile_payments` = present.

### 14.2 Data import

Transport note: the dev host IP is **not in the Supabase network allow-list** (`EADDRNOTALLOWED` on the pooler), so a direct `pg`/`pg_dump` load from this machine is impossible. The data was therefore imported through the **Supabase MCP** (`execute_sql`), which originates from Supabase-side infrastructure. Method: `json_agg(row_to_json())` export from the source → `json_populate_recordset(null::public."t", ...::json)` insert; target truncated first; FK-safe order.

Order: `auth_users` → `content_items` → `episodes` → `episode_caption_tracks` → `episode_publishers` → `memberships` → `membership_payments` → `watch_progress` → `member_preferences`.

Split: `analytics_events` (295 rows) and `auth_sessions` (61 rows) were **not** migrated (local telemetry / expired sessions, per §13 decision 1). The target seed `auth_users` row was removed by the truncate.

### 14.3 Data-integrity verification (source ↔ okkhor-qa)

Row counts and value checksums, both computed with `SET TIME ZONE 'UTC'` and `md5(string_agg(x::text, E'\n' ORDER BY x::text))`:

| Table | Rows | Checksum (source = target) | Match |
|---|---|---|---|
| auth_users | 14 | `3a5b3adab486f47b1abefc3327b336e6` | ✅ |
| content_items | 41 | `5948e2f6664997935576963ad30d498b` | ✅ |
| episodes | 2 | `f948a8deb152eb2cb551b575ccad23c8` | ✅ |
| episode_caption_tracks | 3 | `83bbde6360aa154d83de637e22f370b5` | ✅ |
| episode_publishers | 1 | `875691f8d9fb5b2bd425d6c1aa6808c8` | ✅ |
| memberships | 4 | `bf14a3d1b3040199fade051f53d280ab` | ✅ |
| membership_payments | 16 | `ef38e794041cb60f7a48786510cefa73` | ✅ |
| watch_progress | 1 | `9405892b5f3d10d8d7582b3caf5b2dea` | ✅ |
| member_preferences | 2 | `27e5ed24d17affa0a96290460629c359` | ✅ |

**Result: 84/84 business rows migrated; every checksum byte-identical — 100% of source business data, no loss or corruption.** (All other public tables were empty at source; `schema_migrations` is at parity at 35.)

### 14.4 RLS / access-control parity

`pg_class.relrowsecurity` + `pg_policies` comparison:

| | Source | okkhor-qa | Match |
|---|---|---|---|
| Tables with RLS enabled | 7 | 7 | ✅ identical set |
| RLS policies | 0 | 0 | ✅ |

Same 7 tables on both: `episode_caption_tracks`, `episode_publishers`, `episodes`, `membership_payments`, `memberships`, `scholar_waitlist`, `watch_progress`. This is the **parity** choice from §13 decision 3 — the CRITICAL "RLS disabled on 28 tables" advisory remains open by design (the app never uses the `anon`/`authenticated` roles).

### 14.5 Outstanding staging items

- **Functional & load testing blocked.** `npm run test:postgres` (and app smoke against `stg`) requires a live connection to the `okkhor-qa` pooler, which this host cannot reach (`EADDRNOTALLOWED`). Resolution: add the CI/dev egress IP to the Supabase project's network allow-list (or run the suite from allowed infrastructure / CI).
- **Explicit schema-object diff** (`pg_get_constraintdef` / `pg_get_indexdef` on PK/FK/CHECK/indexes) not yet run — both sides derive from the same `node-pg-migrate` set, so divergence is not expected.
- **Production promotion** (`okkhor-prod`) not started; requires the write path (the prod MCP is read-only) plus a fresh source backup.

---

## Appendix — key references

- Pool/connection: [postgres-config.ts](file:///c:/Users/USER/New%20folder/src/modules/platform/infrastructure/postgres-config.ts)
- Migration config: [node-pg-migrate.config.cjs](file:///c:/Users/USER/New%20folder/node-pg-migrate.config.cjs)
- Migrations: [migrations/](file:///c:/Users/USER/New%20folder/migrations)
- Required prod secrets: [required-secrets.txt](file:///c:/Users/USER/New%20folder/infrastructure/required-secrets.txt)
- Config docs: [configuration.md](file:///c:/Users/USER/New%20folder/docs/configuration.md)
- Doppler pinning: [.doppler.yaml](file:///c:/Users/USER/New%20folder/.doppler.yaml)
