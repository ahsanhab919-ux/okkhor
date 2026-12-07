# Database Roles and Row Level Security

Operational runbook for the two-role database model and row level security (RLS) on
Supabase Postgres. Introduced by the P1 database-security-foundation plan.

> **Status (2026-12-05).** The model below is **fully applied**: the `okkhor_app` role
> (`20261203140000_*`), the per-table policies (`20261203160000_*`, consolidated by
> `20261203170000_*`), the `anon`/`authenticated` lock-down, the connection- and role-level timeouts
> (`20261203210000_*`) and the `pg_cron` maintenance jobs (`20261203220000_*`) are all migrated, and
> `tests/postgres/rls-access-control.test.ts` passes green against the local stack. Two corrective
> migrations close gaps found while writing that test: `20261204140000_*` re-scopes the `auth_devices`
> policy and revokes the API-role grants on `auth_devices`/`auth_verification_codes`, and
> `20261204150000_*` removes `anon`/`authenticated` from the owner's `public` default privileges so
> future tables cannot silently re-expose themselves.
>
> As of 2026-12-05 the runtime `DATABASE_URL` on both `stg` (okkhor-qa) and `prd` (okkhor-prod)
> authenticates as `okkhor_app`, not the owner — see *Connection role* below. Local dev adopted the
> same two-URL split on 2026-12-07, so RLS now runs on a developer machine too (`npm run db:role:local`).

## Role model

| Role | Used by | Purpose | Privileges |
|---|---|---|---|
| `postgres` | `node-pg-migrate` (DDL) | Schema owner; runs all migrations | Owns every table; bypasses RLS |
| `okkhor_app` | Application runtime | Least-privilege DML role the app connects with | `USAGE` on `public`; `SELECT, INSERT, UPDATE, DELETE` on business tables; `SELECT` + sequence on `schema_migrations` — **`NOBYPASSRLS`** |
| `anon` | Supabase PostgREST / client SDK | Public/unauthenticated API access | **Revoked** on all `public` tables, sequences and schema |
| `authenticated` | Supabase PostgREST / client SDK | Logged-in API access | **Revoked** on all `public` tables, sequences and schema |

The application never connects as `postgres`. The two connection strings are supplied by
environment:

- `DATABASE_URL` — runtime, must be the `okkhor_app` role.
- `MIGRATION_DATABASE_URL` — DDL only, the owner (`postgres`) role. Falls back to
  `DATABASE_URL` when unset, so local development keeps working.
- `DB_SSL=require` and `DB_SSL_REJECT_UNAUTHORIZED=false` are required for Supabase poolers.

The application reads `DATABASE_URL` through `getPostgresConnectionString()`; migrations connect as
the owner by resolving `MIGRATION_DATABASE_URL || DATABASE_URL`. Because `node-pg-migrate` reads
`DATABASE_URL` by default, the `db:migrate*` scripts pass `--database-url-var MIGRATION_DATABASE_URL`
and `node-pg-migrate.config.cjs` supplies the `DATABASE_URL` fallback (used by CI/local dev, which
only set `DATABASE_URL`); the production compose runs its one-shot `migrate` service with
`DATABASE_URL=${MIGRATION_DATABASE_URL:-…}`.

## How access is enforced

Every business table has RLS **enabled** and one consolidated policy:

- `"<table>_app_all"` — `FOR ALL TO okkhor_app USING (true) WITH CHECK (true)`.

The original design split this into `"<table>_app_read"` (`FOR SELECT`) and `"<table>_app_write"`
(`FOR ALL`); `20261203170000_consolidate_app_policies.cjs` folded the read policy into the single
`FOR ALL` policy (which already covers reads) and renamed the survivor to `_app_all`.

Because `okkhor_app` is `NOBYPASSRLS`, it can only touch a table if a policy grants it. `anon`
and `authenticated` hold no grants, so every request through the Supabase API surface is denied.
RLS is intentionally **not** enabled on `schema_migrations` (the migration ledger is owner-only
plus a read grant for the app).

Enforcement is verified continuously by
[`tests/postgres/rls-access-control.test.ts`](../../tests/postgres/rls-access-control.test.ts):

- `okkhor_app` exists as a least-privilege `NOBYPASSRLS` login role.
- No public business table is missing RLS.
- Every business table has an `okkhor_app` policy and `SELECT`.
- `anon` and `authenticated` hold no grants on any business table.
- The owner's `public` default privileges exclude `anon`/`authenticated`.
- `okkhor_app` can read through its policy while `anon` is denied at the grant layer. Locally the
  runtime `DATABASE_URL` already authenticates as `okkhor_app`, so the live session uses it directly;
  against a single-owner database (CI) the test mints a throwaway password for the session and
  clears it afterwards.

## Connection pooling and timeouts

The application connects through the Supabase Supavisor pooler on port `5432` (session mode) with
one shared `pg` pool ([`postgres-config.ts`](../../src/modules/platform/infrastructure/postgres-config.ts)).

### Pool sizing (P4 Task 5)

- `DB_POOL_MAX` is **10** in both the `stg` and `prd` Doppler configs.
- The app runs a **single replica** (the ADR-008 scheduler is in-process), so the budget is
  `DB_POOL_MAX × replicas = 10 × 1 = 10` connections.
- The okkhor-prod instance reports `max_connections = 60`; the remaining headroom covers the owner
  role (migrations, `pg_dump`), `pg_cron` jobs and ad-hoc sessions.
- If the app is ever scaled to two nodes, drop `DB_POOL_MAX` to `5` so the total stays ≤ 10.
- Rule of thumb: `DB_POOL_MAX × app replicas + reserved (≈10) ≤ max_connections`.

### Statement and idle-in-transaction timeouts (P4 Task 6)

Enforced at two layers:

1. **Connection level** — `getPostgresPoolConfig()` sends `statement_timeout` and
   `idle_in_transaction_session_timeout` (both default `15000` ms) on every connection it opens, via
   `DB_STATEMENT_TIMEOUT_MS` / `DB_IDLE_IN_TRANSACTION_TIMEOUT_MS`.
2. **Role level** — migration `20261203210000_set_app_role_timeouts` sets the same GUCs on
   `okkhor_app`, so any session authenticating as that role inherits them regardless of the pooler
   mode. The owner role keeps its defaults, so migrations, `pg_dump` and `pg_cron` jobs may run long.

Verify (as the app role — expect `15s` / `15s`, and an abort):

```sql
SHOW statement_timeout;                       -- 15s
SHOW idle_in_transaction_session_timeout;     -- 15s
SELECT pg_sleep(20);                          -- ERROR: canceling statement due to statement timeout
```

### Connection role (verified 2026-12-05; local parity added 2026-12-07)

The gap first recorded on 2026-12-03 — `stg`/`prd` authenticating the runtime `DATABASE_URL` as the
owner role `postgres.<ref>` — is **closed**. Both Doppler configs point the runtime at the
least-privilege role while keeping DDL on the owner, and local dev now mirrors that split so RLS runs
on a developer machine too:

| Config | `DATABASE_URL` (runtime) | `MIGRATION_DATABASE_URL` (DDL) |
|---|---|---|
| `stg` (okkhor-qa) | `okkhor_app.qkvbgrtfjaeaulkaupck` | `postgres.qkvbgrtfjaeaulkaupck` |
| `prd` (okkhor-prod) | `okkhor_app.djpvihxvjbcyxyomfvmi` | `postgres.djpvihxvjbcyxyomfvmi` |
| local (Supabase CLI stack) | `okkhor_app` @ `127.0.0.1:64322` | `postgres` @ `127.0.0.1:64322` |
| CI (plain Postgres service) | single owner `DATABASE_URL` | falls back to `DATABASE_URL` |

Because the runtime authenticates as `okkhor_app`, both the `NOBYPASSRLS` guarantee and the
role-level GUCs (P4 Task 6) apply to it; the connection-level timeouts apply regardless of role.
Verified live against both projects: `okkhor_app` is a `LOGIN`, non-superuser, `NOBYPASSRLS` role
with a password; every `public` business table has RLS enabled (only the owner-only
`schema_migrations` ledger is exempt) and an `okkhor_app` grant; and `anon`/`authenticated` hold
zero table privileges. CI runs a plain Postgres service with no separate runtime, so it keeps the
single owner `DATABASE_URL`.

### Local dev (Supabase CLI stack)

`.env.local` supplies the same two-URL split as `stg`/`prd`: `DATABASE_URL` is the `okkhor_app` role
(`NOBYPASSRLS`, so RLS is enforced exactly as deployed) and `MIGRATION_DATABASE_URL` is the owner.
After `npm run db:migrate` (which creates the role), run **`npm run db:role:local`** once to set the
local role password. The script is loopback-only (it refuses any non-`127.0.0.1`/`localhost` host),
idempotent, and reads an optional `LOCAL_APP_DB_PASSWORD` (defaulting to a throwaway local value);
the password lives only in git-ignored `.env.local`. Privileged `tests/postgres` fixtures and
`pg_dump` still use the owner connection, and the app never runs DDL.

## Rotate the `okkhor_app` password

Run against the target project (use the owner connection from `MIGRATION_DATABASE_URL`):

```sql
ALTER ROLE okkhor_app WITH PASSWORD '<new-strong-password>';
```

Then update the secret in Doppler (`okkhor` project, `stg` and `prd` configs) so
`DATABASE_URL` embeds the new password, and restart the app so the pool reconnects. Verify with:

```bash
npm run test:postgres
```

Do not reuse the owner password. The app role password is not a migration concern and is never
committed.

## Add a new table (required checklist)

A new table is a security regression until it has RLS **and** a policy. When a migration adds a
table:

1. Create the table as the owner (`postgres`).
2. `GRANT USAGE ON SCHEMA public TO okkhor_app;` (already granted once).
3. `GRANT SELECT, INSERT, UPDATE, DELETE ON public.<table> TO okkhor_app;`
4. `ALTER TABLE public.<table> ENABLE ROW LEVEL SECURITY;`
5. Add the consolidated app policy:
   ```sql
   CREATE POLICY "<table>_app_all" ON public."<table>"
     FOR ALL TO okkhor_app USING (true) WITH CHECK (true);
   ```
   Scope it `TO okkhor_app` — a policy left `TO public` applies to migration-created API roles too.
6. Never grant anything to `anon` or `authenticated`. The owner's `public` default privileges no
   longer include them (`20261204150000_*`), so a new `public` table created by the owner is not
   exposed by default; confirm with `npm run test:postgres` rather than trusting that.

Existing migrations loop over a table list
(`20261203140000_create_app_roles.cjs`, `20261203160000_app_role_policies.cjs`). Extend those
lists when adding a table during P1, or include the statements above directly in the new
migration. `npm run test:postgres` fails if a table is added without RLS, a policy or a grant, or
if the API roles regain access.

## Rollback

Roll back one migration at a time with `npm run db:migrate:down`, newest first:

1. `..._lock_down_public_default_privileges` — restores the API-role default grants on new `public`
   objects (re-introducing the trap `20261204150000_*` removed).
2. `..._enforce_app_role_rls_on_new_tables` — reverts the `auth_devices` policy back to `TO public`.
3. `..._consolidate_app_policies` — restores the split `_app_read`/`_app_write` policies.
4. `..._app_role_policies` — drops the `okkhor_app` policies. (`anon`/`authenticated` grants are
   **not** restored by `down`; re-grant manually if a rollback of the access lockdown is truly
   required.)
5. `..._enable_rls_all_tables` — disables RLS on the original seven tables only.
6. `..._create_app_roles` — revokes grants and drops `okkhor_app`.

Full rollback of the P1 phase also means:

1. Re-point Doppler `stg`/`prd` `DATABASE_URL` back to the owner role.
2. Revert the `MIGRATION_DATABASE_URL` resolution in `node-pg-migrate.config.cjs` if the
   two-role split itself is being undone.

## Related

- [`docs/configuration.md`](../configuration.md) — environment variables and the role table.
- [`migrations/20261203140000_create_app_roles.cjs`](../../migrations/20261203140000_create_app_roles.cjs)
  — the migration that introduced the `okkhor_app` role and its least-privilege grants.
