# Database Roles and Row Level Security

Operational runbook for the two-role database model and row level security (RLS) on
Supabase Postgres. Introduced by the P1 database-security-foundation plan.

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

The application reads `DATABASE_URL` through `getPostgresConnectionString()` and migrations
resolve `MIGRATION_DATABASE_URL || DATABASE_URL` in `node-pg-migrate.config.cjs`.

## How access is enforced

Every business table has RLS **enabled** and its own policies:

- `"<table>_app_read"` — `FOR SELECT TO okkhor_app USING (true)`.
- `"<table>_app_write"` — `FOR ALL TO okkhor_app USING (true) WITH CHECK (true)`.

Because `okkhor_app` is `NOBYPASSRLS`, it can only touch a table if a policy grants it. `anon`
and `authenticated` hold no grants, so every request through the Supabase API surface is denied.
RLS is intentionally **not** enabled on `schema_migrations` (the migration ledger is owner-only
plus a read grant for the app).

Enforcement is verified continuously by
[`tests/postgres/rls-access-control.test.ts`](../../tests/postgres/rls-access-control.test.ts):

- `okkhor_app` exists and has `SELECT` on a business table.
- No public business table is missing RLS.
- `anon` is denied `SELECT`.
- At least one `okkhor_app` policy exists on each protected table.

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
5. Add the app policies:
   ```sql
   CREATE POLICY "<table>_app_read" ON public."<table>"
     FOR SELECT TO okkhor_app USING (true);
   CREATE POLICY "<table>_app_write" ON public."<table>"
     FOR ALL TO okkhor_app USING (true) WITH CHECK (true);
   ```
6. Never grant anything to `anon` or `authenticated`.

Existing migrations loop over a table list
(`20261203140000_create_app_roles.cjs`, `20261203160000_app_role_policies.cjs`). Extend those
lists when adding a table during P1, or include the statements above directly in the new
migration. `npm run test:postgres` fails if a table is added without RLS.

## Rollback

Roll back one migration at a time with `npm run db:migrate:down`, newest first:

1. `..._app_role_policies` — drops the `okkhor_app` policies. (`anon`/`authenticated` grants are
   **not** restored by `down`; re-grant manually if a rollback of the access lockdown is truly
   required.)
2. `..._enable_rls_all_tables` — disables RLS on the original seven tables only.
3. `..._create_app_roles` — revokes grants and drops `okkhor_app`.

Full rollback of the P1 phase also means:

1. Re-point Doppler `stg`/`prd` `DATABASE_URL` back to the owner role.
2. Revert the `MIGRATION_DATABASE_URL` resolution in `node-pg-migrate.config.cjs` if the
   two-role split itself is being undone.

## Related

- [`docs/configuration.md`](../configuration.md) — environment variables and the role table.
- [`docs/plans/2026-12-03-okkhor-database-security-foundation.md`](../plans/2026-12-03-okkhor-database-security-foundation.md)
  — the plan that introduced this model.
