# Plan: Okkhor Database Security Foundation (Framework Phase P1)

**Source:** `docs/superpowers/specs/2026-12-03-database-production-readiness-design.md`
**Created:** 2026-12-03
**Status:** draft
**Scope:** Framework **Phase P1 only** (Security foundation). Phases P2–P5 receive their own plans.

---

## Objective

Establish least-privilege access and close the Supabase RLS exposure:

1. Introduce a dedicated application role (`okkhor_app`) with only the DML it needs.
2. Enable RLS on **all 35 public tables** (currently only 7).
3. Author policies so the application role keeps working while `anon`/`authenticated` are denied.
4. Revoke `anon`/`authenticated` grants on `public`.

Apply to **staging (okkhor-qa) first**; promote to production only after exit-gate verification.

## Acceptance (EARS)

- While the application runs as `okkhor_app`, it shall read and write every business table successfully.
- The system shall deny `anon` and `authenticated` any access to `public` tables.
- When a new table is added, it shall have RLS enabled before data is written.
- If RLS is disabled on any business table, the access-control test shall fail.

---

## Files

### Create
| Path | Purpose |
|---|---|
| `migrations/20261203140000_create_app_roles.cjs` | Create `okkhor_app` role + grants |
| `migrations/20261203150000_enable_rls_all_tables.cjs` | ENABLE RLS on all 35 tables |
| `migrations/20261203160000_app_role_policies.cjs` | App-role policies + revoke anon/authenticated |
| `tests/postgres/rls-access-control.test.ts` | Negative + positive access assertions |
| `docs/runbooks/database-roles-and-rls.md` | Role model + operational runbook |

### Modify
| Path | Change |
|---|---|
| `src/modules/platform/infrastructure/postgres-config.ts` | Add `getMigrationConnectionString()` |
| `docs/configuration.md` | Document `MIGRATION_DATABASE_URL` + role model |
| `infrastructure/required-secrets.txt` | Add `MIGRATION_DATABASE_URL` |
| `.env.example` | Add `MIGRATION_DATABASE_URL` |
| `package.json` | Point `db:migrate*` at the migration connection string |

---

## Task 1: Add migration connection-string support

**Owner:** backend-engineer · **Files:** `src/modules/platform/infrastructure/postgres-config.ts`, `tests/unit/postgres-config.test.ts`

### Step 1: Write the failing test

`tests/unit/postgres-config.test.ts` — add:

```ts
import { describe, expect, it } from "vitest";
import { getMigrationConnectionString } from "@/modules/platform/infrastructure/postgres-config";

describe("getMigrationConnectionString", () => {
  it("prefers MIGRATION_DATABASE_URL when set", () => {
    process.env.DATABASE_URL = "postgres://app@host/db";
    process.env.MIGRATION_DATABASE_URL = "postgres://owner@host/db";
    expect(getMigrationConnectionString()).toBe("postgres://owner@host/db");
  });

  it("falls back to DATABASE_URL when MIGRATION_DATABASE_URL is unset", () => {
    process.env.DATABASE_URL = "postgres://app@host/db";
    delete process.env.MIGRATION_DATABASE_URL;
    expect(getMigrationConnectionString()).toBe("postgres://app@host/db");
  });
});
```

### Step 2: Run the test to confirm it fails

```bash
npx vitest run tests/unit/postgres-config.test.ts
```

Expected: `Error: [vitest] No "getMigrationConnectionString" export is defined on the module` — proves the function is missing.

### Step 3: Implement the minimal code

Modify `src/modules/platform/infrastructure/postgres-config.ts` — add after `getPostgresConnectionString`:

```ts
/**
 * Connection string used by node-pg-migrate and other DDL paths. Falls back to
 * DATABASE_URL so local development without role separation keeps working.
 */
export function getMigrationConnectionString() {
  const migrationUrl = process.env.MIGRATION_DATABASE_URL;
  if (migrationUrl) {
    return migrationUrl;
  }
  return getPostgresConnectionString();
}
```

### Step 4: Run the test to verify it passes

```bash
npx vitest run tests/unit/postgres-config.test.ts
```

Expected: `Test Files  1 passed (1)` with both `getMigrationConnectionString` cases listed as passing.

### Step 5: Commit

```bash
git add src/modules/platform/infrastructure/postgres-config.ts tests/unit/postgres-config.test.ts
git commit -m "feat(platform): add migration connection string helper"
```

---

## Task 2: Create the application role and grants

**Owner:** backend-engineer · **Files:** `migrations/20261203140000_create_app_roles.cjs`

### Step 1: Write the failing test

`tests/postgres/rls-access-control.test.ts` (new file):

```ts
import { afterAll, expect, it } from "vitest";
import pg from "pg";

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  ssl: process.env.DB_SSL === "require" ? { rejectUnauthorized: false } : undefined,
});

afterAll(async () => {
  await pool.end();
});

it("okkhor_app role exists with SELECT on auth_users", async () => {
  const { rows } = await pool.query(
    `select has_table_privilege('okkhor_app', 'public.auth_users', 'SELECT') as ok`,
  );
  expect(rows[0].ok).toBe(true);
});
```

### Step 2: Run the test to confirm it fails

```bash
npm run test:postgres
```

Expected: `AssertionError: expected false to be true` for `okkhor_app role exists with SELECT on auth_users` — the role does not exist yet.

### Step 3: Implement the minimal code

Create `migrations/20261203140000_create_app_roles.cjs`:

```js
/* eslint-disable camelcase */

exports.shorthands = undefined;

const BUSINESS_TABLES = [
  "admin_tasks", "analytics_events", "announcements", "auth_password_resets",
  "auth_sessions", "auth_users", "community_replies", "community_reports",
  "community_thread_saves", "community_thread_votes", "community_threads",
  "content_items", "curriculum_units", "episode_caption_tracks",
  "episode_publishers", "episodes", "feedback_submissions",
  "journal_club_sessions", "media_assets", "media_batches",
  "media_transcode_jobs", "member_preferences", "membership_payments",
  "memberships", "notifications", "operational_calendar_actions",
  "operational_calendar_events", "revenue_entries", "saved_items",
  "scholar_verifications", "scholar_waitlist", "session_rsvps",
  "video_productions", "watch_progress",
];

exports.up = (pgm) => {
  pgm.sql(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'okkhor_app') THEN
        CREATE ROLE okkhor_app LOGIN NOBYPASSRLS;
      END IF;
    END $$;
  `);

  pgm.sql(`GRANT USAGE ON SCHEMA public TO okkhor_app;`);

  for (const table of BUSINESS_TABLES) {
    pgm.sql(`GRANT SELECT, INSERT, UPDATE, DELETE ON public."${table}" TO okkhor_app;`);
  }

  pgm.sql(`GRANT SELECT ON public.schema_migrations TO okkhor_app;`);
  pgm.sql(`GRANT USAGE ON SEQUENCE public.schema_migrations_id_seq TO okkhor_app;`);
};

exports.down = (pgm) => {
  pgm.sql(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM okkhor_app;`);
  pgm.sql(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM okkhor_app;`);
  pgm.sql(`REVOKE USAGE ON SCHEMA public FROM okkhor_app;`);
  pgm.sql(`DROP ROLE IF EXISTS okkhor_app;`);
};
```

### Step 4: Run the test to verify it passes

```bash
npm run db:migrate
npm run test:postgres
```

Expected: `Test Files  1 passed (1)` — `okkhor_app role exists with SELECT on auth_users` passes.

### Step 5: Commit

```bash
git add migrations/20261203140000_create_app_roles.cjs tests/postgres/rls-access-control.test.ts
git commit -m "feat(db): create okkhor_app application role with least-privilege grants"
```

---

## Task 3: Enable RLS on all tables

**Owner:** backend-engineer · **Files:** `migrations/20261203150000_enable_rls_all_tables.cjs`, `tests/postgres/rls-access-control.test.ts`

### Step 1: Write the failing test

Append to `tests/postgres/rls-access-control.test.ts`:

```ts
it("every public business table has RLS enabled", async () => {
  const { rows } = await pool.query(`
    select count(*)::int as n
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and c.relname <> 'schema_migrations'
      and not c.relrowsecurity`);
  expect(rows[0].n).toBe(0);
});
```

### Step 2: Run the test to confirm it fails

```bash
npm run test:postgres
```

Expected: `AssertionError: expected 27 to be 0` (27 tables currently lack RLS).

### Step 3: Implement the minimal code

Create `migrations/20261203150000_enable_rls_all_tables.cjs`:

```js
/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(`
    DO $$
    DECLARE r record;
    BEGIN
      FOR r IN
        SELECT c.relname
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r'
          AND c.relname <> 'schema_migrations'
      LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', r.relname);
      END LOOP;
    END $$;
  `);
};

exports.down = (pgm) => {
  pgm.sql(`
    DO $$
    DECLARE r record;
    BEGIN
      FOR r IN
        SELECT c.relname
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r'
          AND c.relname IN (
            'episodes','memberships','membership_payments','watch_progress',
            'episode_caption_tracks','episode_publishers','scholar_waitlist'
          )
      LOOP
        EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY;', r.relname);
      END LOOP;
    END $$;
  `);
};
```

### Step 4: Run the test to verify it passes

```bash
npm run db:migrate
npm run test:postgres
```

Expected: `Test Files  1 passed (1)` — `every public business table has RLS enabled` passes.

### Step 5: Commit

```bash
git add migrations/20261203150000_enable_rls_all_tables.cjs tests/postgres/rls-access-control.test.ts
git commit -m "feat(db): enable row level security on all public tables"
```

---

## Task 4: App-role policies and API-role lockdown

**Owner:** backend-engineer · **Files:** `migrations/20261203160000_app_role_policies.cjs`, `tests/postgres/rls-access-control.test.ts`

### Step 1: Write the failing test

Append to `tests/postgres/rls-access-control.test.ts`:

```ts
it("denies anon SELECT on auth_users", async () => {
  const { rows } = await pool.query(
    `select has_table_privilege('anon', 'public.auth_users', 'SELECT') as ok`,
  );
  expect(rows[0].ok).toBe(false);
});

it("grants okkhor_app SELECT on a protected table through a policy", async () => {
  const { rows } = await pool.query(`
    select count(*)::int as n
    from pg_policies
    where schemaname = 'public' and tablename = 'auth_users'
      and 'okkhor_app' = any(roles)`);
  expect(rows[0].n).toBeGreaterThan(0);
});
```

### Step 2: Run the test to confirm it fails

```bash
npm run test:postgres
```

Expected: `AssertionError: expected true to be false` for `denies anon SELECT on auth_users` — `anon` still holds grants.

### Step 3: Implement the minimal code

Create `migrations/20261203160000_app_role_policies.cjs`:

```js
/* eslint-disable camelcase */

exports.shorthands = undefined;

const POLICIES = [
  { table: "admin_tasks", select: true, write: true },
  { table: "analytics_events", select: true, write: true },
  { table: "announcements", select: true, write: true },
  { table: "auth_password_resets", select: true, write: true },
  { table: "auth_sessions", select: true, write: true },
  { table: "auth_users", select: true, write: true },
  { table: "community_replies", select: true, write: true },
  { table: "community_reports", select: true, write: true },
  { table: "community_thread_saves", select: true, write: true },
  { table: "community_thread_votes", select: true, write: true },
  { table: "community_threads", select: true, write: true },
  { table: "content_items", select: true, write: true },
  { table: "curriculum_units", select: true, write: true },
  { table: "episode_caption_tracks", select: true, write: true },
  { table: "episode_publishers", select: true, write: true },
  { table: "episodes", select: true, write: true },
  { table: "feedback_submissions", select: true, write: true },
  { table: "journal_club_sessions", select: true, write: true },
  { table: "media_assets", select: true, write: true },
  { table: "media_batches", select: true, write: true },
  { table: "media_transcode_jobs", select: true, write: true },
  { table: "member_preferences", select: true, write: true },
  { table: "membership_payments", select: true, write: true },
  { table: "memberships", select: true, write: true },
  { table: "notifications", select: true, write: true },
  { table: "operational_calendar_actions", select: true, write: true },
  { table: "operational_calendar_events", select: true, write: true },
  { table: "revenue_entries", select: true, write: true },
  { table: "saved_items", select: true, write: true },
  { table: "scholar_verifications", select: true, write: true },
  { table: "scholar_waitlist", select: true, write: true },
  { table: "session_rsvps", select: true, write: true },
  { table: "video_productions", select: true, write: true },
  { table: "watch_progress", select: true, write: true },
];

exports.up = (pgm) => {
  for (const { table, select, write } of POLICIES) {
    if (select) {
      pgm.sql(`CREATE POLICY "${table}_app_read" ON public."${table}"
        FOR SELECT TO okkhor_app USING (true);`);
    }
    if (write) {
      pgm.sql(`CREATE POLICY "${table}_app_write" ON public."${table}"
        FOR ALL TO okkhor_app USING (true) WITH CHECK (true);`);
    }
  }

  // Lock down the Supabase API roles entirely.
  pgm.sql(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;`);
  pgm.sql(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;`);
  pgm.sql(`REVOKE ALL ON SCHEMA public FROM anon, authenticated;`);
};

exports.down = (pgm) => {
  for (const { table } of POLICIES) {
    pgm.sql(`DROP POLICY IF EXISTS "${table}_app_read" ON public."${table}";`);
    pgm.sql(`DROP POLICY IF EXISTS "${table}_app_write" ON public."${table}";`);
  }
};
```

### Step 4: Run the test to verify it passes

```bash
npm run db:migrate
npm run test:postgres
```

Expected: `Test Files  1 passed (1)` — all access-control assertions pass.

### Step 5: Commit

```bash
git add migrations/20261203160000_app_role_policies.cjs tests/postgres/rls-access-control.test.ts
git commit -m "feat(db): add app-role RLS policies and revoke API role grants"
```

---

## Task 5: Wire the migration connection string into the migrate scripts

**Owner:** backend-engineer · **Files:** `package.json`, `node-pg-migrate.config.cjs`

### Step 1: Write the failing test

`tests/unit/postgres-config.test.ts` — add:

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";

it("db:migrate uses the migration connection string", () => {
  const config = readFileSync(
    join(process.cwd(), "node-pg-migrate.config.cjs"),
    "utf8",
  );
  expect(config).toContain("MIGRATION_DATABASE_URL");
});
```

### Step 2: Run the test to confirm it fails

```bash
npx vitest run tests/unit/postgres-config.test.ts
```

Expected: `AssertionError: expected <config text> to contain 'MIGRATION_DATABASE_URL'`.

### Step 3: Implement the minimal code

Modify `node-pg-migrate.config.cjs` — resolve the connection string with the migration URL first:

```js
module.exports = {
  migrationsTable: "schema_migrations",
  migrationsDir: "migrations",
  schema: "public",
  checkOrder: true,
  singleTransaction: true,
  databaseUrl:
    process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL,
};
```

In `package.json`, leave the `db:migrate*` scripts unchanged (they inherit the env from the shell / Doppler); only the config resolution changes.

### Step 4: Run the test to verify it passes

```bash
npx vitest run tests/unit/postgres-config.test.ts
```

Expected: `Test Files  1 passed (1)`.

### Step 5: Commit

```bash
git add node-pg-migrate.config.cjs package.json tests/unit/postgres-config.test.ts
git commit -m "chore(db): resolve migrations through MIGRATION_DATABASE_URL"
```

---

## Task 6: Document the role model, secrets, and cutover runbook

**Owner:** backend-engineer · **Files:** `.env.example`, `infrastructure/required-secrets.txt`, `docs/configuration.md`, `docs/runbooks/database-roles-and-rls.md`

### Step 1: Write the failing test

`tests/unit/postgres-config.test.ts` — add:

```ts
it("documents MIGRATION_DATABASE_URL in the env example", () => {
  const example = readFileSync(join(process.cwd(), ".env.example"), "utf8");
  expect(example).toContain("MIGRATION_DATABASE_URL=");
});
```

### Step 2: Run the test to confirm it fails

```bash
npx vitest run tests/unit/postgres-config.test.ts
```

Expected: `AssertionError: expected <env example text> to contain 'MIGRATION_DATABASE_URL='`.

### Step 3: Implement the minimal code

- `.env.example` — add under the Postgres block:

```bash
# Owner connection string used by node-pg-migrate (falls back to DATABASE_URL)
MIGRATION_DATABASE_URL=postgres://postgres:postgres@localhost:5432/okkhor
```

- `infrastructure/required-secrets.txt` — add `MIGRATION_DATABASE_URL`.
- `docs/configuration.md` — document the two-role model (`okkhor_owner`/`postgres` for DDL, `okkhor_app` for runtime) and the Doppler `stg`/`prd` values.
- `docs/runbooks/database-roles-and-rls.md` — create with: role descriptions, how to rotate the `okkhor_app` password, how to add a table (must `ENABLE ROW LEVEL SECURITY` + add a policy), and rollback steps.

### Step 4: Run the test to verify it passes

```bash
npx vitest run tests/unit/postgres-config.test.ts
```

Expected: `Test Files  1 passed (1)`.

### Step 5: Commit

```bash
git add .env.example infrastructure/required-secrets.txt docs/configuration.md docs/runbooks/database-roles-and-rls.md tests/unit/postgres-config.test.ts
git commit -m "docs(db): document role separation and RLS operational runbook"
```

---

## Exit gate (Phase P1)

- [ ] `npm run lint && npm run typecheck && npm run test` green.
- [ ] `npm run test:postgres` green against **okkhor-qa**.
- [ ] `anon` / `authenticated` have zero privileges on `public`.
- [ ] All 34 business tables have RLS enabled and an `okkhor_app` policy.
- [ ] Supabase advisors show 0 issues of severity ≥ high.
- [ ] App smoke test passes with `DATABASE_URL` pointing at the `okkhor_app` role on `stg`.

## Rollback

1. Re-point Doppler `stg`/`prd` `DATABASE_URL` back to the owner role.
2. `npm run db:migrate:down` three times (reverts policies → RLS → roles), or apply the inverse SQL in each migration's `down`.
3. Restore `MIGRATION_DATABASE_URL` fallback behaviour by reverting Task 5's config change.

## Deferred (not in P1)

- Owner-scoped RLS policies (`SET LOCAL app.user_id`) for `memberships` / `membership_payments` — gated on design open item **O5**; tracked for a follow-up plan.
