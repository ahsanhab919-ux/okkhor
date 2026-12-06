# Supabase migration roll-forward: Postgres → Supabase (QA + Prod)

**Status:** EXECUTED on 2026-12-05 — QA and Prod both rolled forward to 49/49, and the required `development` → `main` promotion shipped to Prod (see §8).
**Date:** 2026-12-05
**Branch:** `development`
**Supersedes (stale parts):** [`2026-12-03-okkhor-supabase-migration.md`](./2026-12-03-okkhor-supabase-migration.md).

---

## 1. Where we actually are

The "Postgres → Supabase" migration **already ran on 2026-12-03** and completed successfully: both `okkhor-qa` and `okkhor-prod` received the full 35-table schema plus 100% of the business rows (md5-parity verified). See [`2026-12-03-okkhor-supabase-migration-report.md`](../reports/2026-12-03-okkhor-supabase-migration-report.md).

What changed since is **schema drift**: local development kept moving (identity hardening 2a–2d, RLS lockdown), while QA/Prod sat still. This plan is therefore **not** a fresh migration — it is a **roll-forward** that brings both projects up to the current 49-migration local model.

### Drift snapshot (queried live via Supabase MCP on 2026-12-05)

| Environment | Migrations applied | Tables | RLS enabled | Policies | `okkhor_app` role |
| --- | --- | --- | --- | --- | --- |
| **Local** (reference) | **49** | — | — | — | ✓ |
| **`okkhor-qa`** | **47** | 37 | 36 | 35 | ✓ |
| **`okkhor-prod`** | **45** | 36 | 35 | 34 | ✓ |

- QA's latest applied migration: `20261204130000_identity_devices_and_session_families`.
- Prod's latest applied migration: `20261203230000_ensure_app_role_grants`.

### The gap (exactly which migrations are missing)

| Migration | QA | Prod |
| --- | :--: | :--: |
| `20261204120000_identity_email_first` | ✅ | ❌ |
| `20261204130000_identity_devices_and_session_families` | ✅ | ❌ |
| `20261204140000_enforce_app_role_rls_on_new_tables` | ❌ | ❌ |
| `20261204150000_lock_down_public_default_privileges` | ❌ | ❌ |

- **QA needs 2:** `20261204140000`, `20261204150000`.
- **Prod needs 4:** the two above **plus** `20261204120000`, `20261204130000`.

All four are additive / corrective — no destructive table drops beyond one retired table (`auth_password_resets`, superseded by `auth_verification_codes`).

---

## 2. What each missing migration does (and its reversal)

### `20261204120000_identity_email_first` *(Prod only)*
- Adds `auth_users.email_verified_at`, `auth_users.phone_verified_at` (text).
- Backfills `email` for legacy rows (`legacy+<id>@migrated.okkhor.local`), then makes `email` **NOT NULL + UNIQUE** (`auth_users_email_key`).
- Makes `phone_number` **optional** (drop NOT NULL, replace the unique constraint with a **partial** unique index where not null).
- Grandfathers existing accounts: `email_verified_at = created_at` where null.
- Creates `auth_verification_codes` (+ 2 indexes) and **drops `auth_password_resets`**.
- **Reversal (down):** recreates `auth_password_resets`, drops `auth_verification_codes`, restores `phone_number` NOT NULL + unique, drops `email` NOT NULL/unique and the two `*_verified_at` columns.
- **Data note:** Prod has real accounts. The backfill is deterministic and idempotent, but this is the one Prod-only step that rewrites rows — see §6 risk.

### `20261204130000_identity_devices_and_session_families` *(Prod only)*
- Adds `auth_sessions`: `family_id`, `parent_session_id`, `rotated_at`, `last_seen_at`, `revoke_reason`, `device_id`.
- Backfills `family_id = id` and `last_seen_at = created_at`, then sets both NOT NULL; creates `auth_sessions_family_id_idx`.
- Creates `auth_devices` (FK → `auth_users`, unique `(user_id, device_hash)`); enables RLS and creates `auth_devices_app_all`.
- **Known defect:** the policy here is created **without a role clause** (`FOR ALL USING (true)` → applies `TO public`) — this is precisely what `20261204140000` fixes. Expected and harmless as long as the two run back-to-back.
- **Reversal (down):** drops the policy, the table, the index, and the six `auth_sessions` columns.

### `20261204140000_enforce_app_role_rls_on_new_tables` *(QA + Prod)*
- Re-creates `auth_devices_app_all` scoped **`TO okkhor_app`** (guarded `DROP POLICY IF EXISTS` first).
- Revokes `anon`/`authenticated` on `auth_devices` and `auth_verification_codes` (role-guarded loop — no-op on vanilla `postgres:17-alpine` in CI).
- **Reversal (down):** only reverts the policy scoping (public), matching the `20261203160000` convention — grant rollback is deliberately manual.

### `20261204150000_lock_down_public_default_privileges` *(QA + Prod)*
- Removes `anon`/`authenticated` from the owner's `public` **DEFAULT PRIVILEGES** (tables/sequences/functions), closing the trap that re-exposed tables added after the original lockdown. `service_role` left intact.
- **Reversal (down):** restores Supabase's stock defaults (GRANT ALL to `anon`/`authenticated`).

---

## 3. Apply mechanism

Migrations run through **node-pg-migrate**, never `supabase migration` / `supabase db reset`. Config lives in [`node-pg-migrate.config.cjs`](../../node-pg-migrate.config.cjs) with `single-transaction: true`, `check-order: true`, `advisory-lock-mode: fail`, ledger table `schema_migrations`.

The two-role model (ADR-011) matters here:
- **DDL must run as the schema owner** via `MIGRATION_DATABASE_URL` (the `postgres` role), **not** the runtime `okkhor_app` role in `DATABASE_URL`.
- The scripts `db:migrate` / `db:migrate:down` already pass `--database-url-var MIGRATION_DATABASE_URL`; `db:migrate:doppler` wraps them with `doppler run`.

Targeted apply (per environment, from the Doppler config that holds the owner URL). The Supabase
pooler requires TLS, and `node-pg-migrate` does not enable it from the URL alone, so the invocation
must add `--reject-unauthorized=false` (which sets `ssl: { rejectUnauthorized: false }`):

```powershell
# QA  (Doppler config stg)
doppler run --config stg -- node ./node_modules/node-pg-migrate/bin/node-pg-migrate.js up `
  --config-file node-pg-migrate.config.cjs --database-url-var MIGRATION_DATABASE_URL --reject-unauthorized=false
# Prod (Doppler config prd)
doppler run --config prd -- node ./node_modules/node-pg-migrate/bin/node-pg-migrate.js up `
  --config-file node-pg-migrate.config.cjs --database-url-var MIGRATION_DATABASE_URL --reject-unauthorized=false
```

(Without the flag the pooler rejects the connection with `ESSLREQUIRED`.)

`check-order: true` guarantees the ledger stays contiguous; `advisory-lock-mode: fail` aborts rather than blocking if another migration holds the lock; `single-transaction: true` means each migration is all-or-nothing.

---

## 4. Execution channel (how it reaches each environment)

Two legitimate paths — pick one per environment:

**A. Deploy-time (the normal release path)** — per [`release-process.md`](../runbooks/release-process.md):
- `development` → QA (`qa.okkhor.io`, Doppler `stg`); `main` → Prod (`okkhor.io`, Doppler `prd`).
- The VPS runs migrations during deploy (release-process step 7) and then health-checks `/api/health/ready`.

**B. Manual, targeted roll-forward (recommended for this task)** — run §3 directly against each project's owner URL, so QA and Prod are brought level **before** the next code deploy. This keeps the schema change isolated from an application release and is easier to verify.

Path B was used for the roll-forward itself (schema brought level before any code deploy). The original
assumption here — that "the application code does not change (config-only)" — turned out to be **false**:
`main`'s deployed code predated the schema (it inserted into the dropped `auth_password_resets` table,
omitted the now-`NOT NULL` `auth_sessions.family_id`, and could write `auth_users.email` as `NULL`).
A code deploy was therefore **required**, not optional — see §8 (promotion).

---

## 5. Verification (after applying, per environment)

1. **Ledger:** `SELECT count(*), max(name) FROM schema_migrations;` → QA **49**, Prod **49**.
2. **RLS coverage:** every business table has RLS enabled; `auth_devices` + `auth_verification_codes` present with an `okkhor_app`-scoped policy.
3. **Grants:** no `anon`/`authenticated` grants on `auth_devices` / `auth_verification_codes`; `public` default privileges show no `anon`/`authenticated` entries.
4. **Role present:** `okkhor_app` exists and holds per-table DML grants; runtime still connects as `okkhor_app` (NOBYPASSRLS).
5. **Data parity:** re-run the existing helpers in `scripts/` (`_verify-parity.mjs`, `_verify-checksum.mjs`) against QA/Prod to confirm business-row parity with local (excluding `analytics_events`, `auth_sessions`).
6. **Identity spot-check (Prod):** `auth_users.email` non-null/unique; every row has `email_verified_at`; `auth_verification_codes` exists and `auth_password_resets` is gone.
7. **App smoke:** hit `/api/health/ready`; log in on QA; confirm no PostgREST error surface returns browser-role data.

---

## 6. Risks & rollback

| Risk | Mitigation |
| --- | --- |
| Prod `auth_users` row rewrite (email backfill + NOT NULL/UNIQUE) | Idempotent + deterministic; snapshot/PITR before applying; verify §5.6 immediately after. |
| `20261204130000` temporarily creates a `public`-scoped policy | Always apply `20261204130000` and `20261204140000` together (this plan does). |
| Order dependence | `check-order: true` enforces contiguous order; QA/Prod gaps are exactly the listed tails. |
| Partial failure | Each migration is single-transaction; a failure leaves the ledger unchanged — safe to re-run. |
| Rollback | `npm run db:migrate:down` (one step) per environment; or redeploy previous QA/Prod image. Supabase PITR (RPO ≤5m, RTO ≤1h) is the last resort. |

---

## 7. Checklist

- [x] Confirm current ledger counts (QA 47 / Prod 45) still hold.
- [x] Confirm DB connectivity from the operator machine (worked once TLS was forced, §3).
- [x] **QA:** apply `20261204140000`, `20261204150000` (config `stg`).
- [x] **QA:** run §5 verification → 49/49.
- [x] **Prod:** apply `20261204120000`, `20261204130000`, `20261204140000`, `20261204150000` (config `prd`).
- [x] **Prod:** run §5 verification → 49/49, identity spot-check green.
- [x] Deploy normally (`development` → QA, then `main` → Prod with reviewer gate) once schema is level — see §8 (promotion).

## 8. Execution result (2026-12-05)

Applied via `doppler run --config <stg|prd>` + `node-pg-migrate up` with `--reject-unauthorized=false`.

| Check | QA | Prod |
| --- | --- | --- |
| `schema_migrations` count / latest | **49** / `20261204150000` | **49** / `20261204150000` |
| `public` tables / RLS enabled | 37 / 36 | 37 / 36 |
| Policies | 35 | 35 |
| `auth_devices` + `auth_verification_codes` policy roles | `{okkhor_app}` | `{okkhor_app}` |
| `anon`/`authenticated` grants on those tables | none | none |
| `postgres` owner `public` default privileges | no `anon`/`authenticated` | no `anon`/`authenticated` |
| Identity spot-check | — | `null_email=0`, `unverified=0`, `auth_verification_codes` present, `auth_password_resets` dropped |

QA and Prod are structurally identical to the 49-migration local model. Prod's 14 pre-existing
accounts were backfilled (`legacy+<id>@migrated.okkhor.local`) with `email_verified_at = created_at`,
per the email-first change; `auth_password_resets` held 0 rows, so nothing was lost.

### Promotion (`development` → `main`) — required, not optional

The rolled-forward schema is **not** compatible with the code that was deployed on `main`. The
deployed revision (`b282874`) still inserted into the dropped `auth_password_resets`, omitted the
now-`NOT NULL` `auth_sessions.family_id`, and could write `auth_users.email` as `NULL`, so the runtime
had to move forward with the schema.

- Fixed the red `development` CI first (`972430a`, run `47452285300` green) → QA redeployed cleanly
  (`deploy-qa`, run `47452693132`).
- Opened and merged the promotion PR — [PR #217](https://github.com/ahsanhab919-ux/okkhor/pull/217)
  (`development` → `main`, merge commit `e485126`, conflict-free). CI on `main` green (run `47453628584`).
- Production deploy run `47454090847` (`deploy-production`), gated on the `production` environment
  reviewer, approved and completed green (VPS deploy + smoke test).

Post-deploy verification against the live 49-migration Prod schema:

| Probe | Result |
| --- | --- |
| `GET /api/health/ready` | `200` — `{"status":"ready","database":"connected"}` |
| `POST /api/auth/login` (unknown email) | `401 AUTH_INVALID_CREDENTIALS` — auth read path clean |
| `POST /api/auth/password-reset/request` | `200 {"accepted":true}` — uses `auth_verification_codes`, not the dropped table |
| `POST /api/auth/login` without `Origin` | `403 CSRF_FORBIDDEN` — provenance layer active |

`development` is now fully contained in `main` (0 commits ahead). Schema and application are aligned in
both QA and Prod.
