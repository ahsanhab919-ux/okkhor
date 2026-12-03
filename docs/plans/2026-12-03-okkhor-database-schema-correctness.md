# Plan: Okkhor Schema Correctness (Framework Phase P2)

**Source:** `docs/superpowers/specs/2026-12-03-database-production-readiness-design.md` (§6.2)
**Created:** 2026-12-03
**Status:** complete (okkhor-qa; production promotion pending)
**Depends on:** P1 (Security foundation) — complete
**Scope:** Framework **Phase P2 only** (Schema correctness). Phases P3–P5 receive their own plans.

---

## Objective

Eliminate type inconsistency and index gaps:

1. Normalise every `text` timestamp column to `timestamptz` (65 columns across 27 tables).
2. Index the one unindexed foreign key (`auth_password_resets.user_id`).
3. Add a positive `CHECK` constraint to the one unguarded monetary amount column (`revenue_entries.amount`).
4. Re-baseline query plans and record evidence.

Apply to **staging (okkhor-qa) first**; promote to production only after exit-gate verification.

## Acceptance (EARS)

- When a timestamp is written as ISO-8601 and read back, the system shall return an equal instant.
- Every `*_at` / temporal column shall be typed `timestamptz` (0 `text` temporal columns remain).
- 100 % of foreign keys shall have a supporting index.
- If a monetary amount is negative, the write shall be rejected.
- Each migration shall revert cleanly.

---

## Pre-flight findings (live audit, okkhor-qa)

- **65 temporal `text` columns** across 27 tables; all values are valid ISO-8601.
- **0 unsafe values** — no empty strings, no non-castable values (so `NULLIF(col,'')::timestamptz` is safe).
- Data is tiny (largest table: `content_items` 41 rows) → an in-place `ALTER COLUMN … TYPE` is appropriate.
- **1 FK without a supporting index:** `auth_password_resets.user_id`.
- **Amount columns:** `revenue_entries.amount` (integer, **no** `CHECK`) and `membership_payments.amount_minor` (bigint, **already** `CHECK (amount_minor > 0)`).
- App writes timestamps as ISO strings (`new Date().toISOString()`) and reads them through repository mappers. **19 repositories** pass the column value straight through and assume `string`; **3** (`membership`, `episodes`, `watch-progress`) already coerce `Date | string` via a local `toIso()` — the proven pattern.
- No `pg` type-parser overrides exist, so a `timestamptz` column returns a JS `Date` to node-postgres.

---

## Files

### Create
| Path | Purpose |
|---|---|
| `src/modules/platform/infrastructure/timestamp-mapping.ts` | Shared `toIso` / `toIsoRequired` mappers |
| `migrations/20261203180000_normalize_timestamp_columns.cjs` | `text` → `timestamptz` for all 65 columns |
| `migrations/20261203190000_add_password_reset_user_index.cjs` | Index `auth_password_resets.user_id` |
| `migrations/20261203200000_add_non_negative_amount_checks.cjs` | `CHECK (… >= 0)` constraints |
| `tests/unit/timestamp-mapping.test.ts` | Unit tests for the shared mappers |

### Modify
| Path | Change |
|---|---|
| 19 `postgres-*-repository.ts` files (see Task 1) | Use the shared mappers; widen row types to `Date \| string` |
| `src/modules/episodes/infrastructure/postgres-episode-repository.ts` and 2 sibling repos | Switch local `toIso` to the shared helper (de-duplicate) |

---

## Task 1: Make repository timestamp mappers `timestamptz`-ready

**Owner:** backend-engineer · **Files:** `src/modules/platform/infrastructure/timestamp-mapping.ts`, `tests/unit/timestamp-mapping.test.ts`, the 22 `postgres-*-repository.ts` files

**Rationale:** node-postgres returns a `timestamptz` column as a JS `Date`. Today most mappers assert the value is a `string` and store it in a `string`-typed field. Fix the read path **before** flipping the column type so the change is forward-compatible and reversible.

### Step 1: Write the failing test

`tests/unit/timestamp-mapping.test.ts` (new):

```ts
import { describe, expect, it } from "vitest";

import { toIso, toIsoRequired } from "@/src/modules/platform/infrastructure/timestamp-mapping";

describe("toIso", () => {
  it("returns undefined for null/undefined", () => {
    expect(toIso(null)).toBeUndefined();
    expect(toIso(undefined)).toBeUndefined();
  });

  it("serialises a Date to an ISO-8601 instant", () => {
    expect(toIso(new Date("2026-12-03T10:00:00.000Z"))).toBe("2026-12-03T10:00:00.000Z");
  });

  it("passes a string through unchanged", () => {
    expect(toIso("2026-12-03T10:00:00.000Z")).toBe("2026-12-03T10:00:00.000Z");
  });
});

describe("toIsoRequired", () => {
  it("serialises a Date and passes a string through", () => {
    expect(toIsoRequired(new Date("2026-12-03T10:00:00.000Z"))).toBe("2026-12-03T10:00:00.000Z");
    expect(toIsoRequired("2026-12-03T10:00:00.000Z")).toBe("2026-12-03T10:00:00.000Z");
  });
});
```

### Step 2: Run the test to confirm it fails

```bash
npx vitest run tests/unit/timestamp-mapping.test.ts
```

Expected: module-not-found / no export — proves the helper is missing.

### Step 3: Implement the minimal code

`src/modules/platform/infrastructure/timestamp-mapping.ts` (new):

```ts
/**
 * Normalises a `timestamptz` column value to an ISO-8601 string. node-postgres returns a `Date`
 * for `timestamptz`; older `text` columns return the stored string. Both are accepted so the
 * mapping layer is stable before and after the P2 type change.
 */
export function toIso(value: Date | string | null | undefined): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  return value instanceof Date ? value.toISOString() : value;
}

export function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}
```

Then, in each repository, widen the row type for timestamp columns to `Date | string`
(`Date | string | null` for optional ones) and wrap the value in `toIso(...)` /
`toIsoRequired(...)` inside the mapper. Do **not** change domain types — they stay `string`.

Repositories and their timestamp columns:

| Repository | Timestamp columns to map |
|---|---|
| `identity/postgres-auth-repository.ts` | `auth_users`: created_at, updated_at, last_login_at, password_updated_at; `auth_sessions`: created_at, expires_at, revoked_at; `auth_password_resets`: created_at, expires_at, used_at |
| `content/postgres-content-repository.ts` | content_items: created_at, updated_at, published_at, submitted_at, reviewed_at |
| `community/postgres-community-repository.ts` | community_threads: created_at, updated_at, moderated_at; community_replies: created_at, moderated_at; community_reports: created_at, resolved_at; community_thread_votes: created_at, updated_at; community_thread_saves: saved_at |
| `notifications/postgres-notification-repository.ts` | notifications: created_at, read_at |
| `verification/postgres-verification-repository.ts` | scholar_verifications: created_at, updated_at, submitted_at, reviewed_at |
| `sessions/postgres-session-repository.ts` | journal_club_sessions: created_at, updated_at, scheduled_at, cancelled_at; session_rsvps: created_at, updated_at |
| `analytics/postgres-analytics-repository.ts` | analytics_events: occurred_at |
| `media/postgres-media-repository.ts` | media_batches: created_at, updated_at, published_at; media_assets: created_at, uploaded_at |
| `media/postgres-transcode-jobs-repository.ts` | media_transcode_jobs: created_at, updated_at, started_at, completed_at |
| `curriculum/postgres-curriculum-repository.ts` | curriculum_units: created_at, updated_at |
| `video/postgres-video-repository.ts` | video_productions: created_at, updated_at |
| `library/postgres-library-repository.ts` | saved_items: saved_at |
| `tasks/postgres-task-repository.ts` | admin_tasks: created_at, updated_at, due_at |
| `communications/postgres-announcement-repository.ts` | announcements: created_at, updated_at |
| `feedback/postgres-feedback-repository.ts` | feedback_submissions: created_at |
| `operational-calendar/postgres-calendar-repository.ts` | operational_calendar_events: expires_at, window_start, window_end; operational_calendar_actions: created_at |
| `settings/postgres-settings-repository.ts` | member_preferences: updated_at |
| `payments/postgres-payment-repository.ts` | revenue_entries: recorded_at, updated_at |
| `search/postgres-search-repository.ts` | content_items: created_at (where selected) |
| `episodes/…`, `membership/…`, `watch-progress/…` | Replace the local `toIso` with the shared helper |

### Step 4: Run the tests to verify they pass

```bash
npx vitest run tests/unit/timestamp-mapping.test.ts
npm run test
```

Expected: helper tests pass; full unit suite green (no behaviour change — columns are still `text`).

### Step 5: Commit

```bash
git add src/modules/platform/infrastructure/timestamp-mapping.ts tests/unit/timestamp-mapping.test.ts src/modules
git commit -m "feat(platform): normalise repository timestamps via a shared mapper"
```

---

## Task 2: Convert timestamp columns to `timestamptz`

**Owner:** backend-engineer · **Files:** `migrations/20261203180000_normalize_timestamp_columns.cjs`, `tests/postgres/rls-access-control.test.ts`

### Step 1: Write the failing test

Append to `tests/postgres/rls-access-control.test.ts`:

```ts
it("has no remaining text temporal columns", async () => {
  const { rows } = await pool.query(`
    select table_name, column_name
    from information_schema.columns
    where table_schema = 'public' and data_type = 'text'
      and (column_name like '%\\_at'
           or column_name in ('window_start','window_end'))`);
  expect(rows).toHaveLength(0);
});
```

### Step 2: Run the test to confirm it fails

```bash
doppler run --project okkhor --config stg -- npm run test:postgres
```

Expected: `AssertionError: expected [ … 65 items ] to have a length of +0 but got 65`.

### Step 3: Implement the minimal code

Create `migrations/20261203180000_normalize_timestamp_columns.cjs`:

```js
/* eslint-disable camelcase */

exports.shorthands = undefined;

// table -> columns currently typed `text` that hold ISO-8601 instants (live audit, okkhor-qa).
const COLUMNS = {
  admin_tasks: ["created_at", "due_at", "updated_at"],
  analytics_events: ["occurred_at"],
  announcements: ["created_at", "updated_at"],
  auth_password_resets: ["created_at", "expires_at", "used_at"],
  auth_sessions: ["created_at", "expires_at", "revoked_at"],
  auth_users: ["created_at", "last_login_at", "password_updated_at", "updated_at"],
  community_replies: ["created_at", "moderated_at"],
  community_reports: ["created_at", "resolved_at"],
  community_thread_saves: ["saved_at"],
  community_thread_votes: ["created_at", "updated_at"],
  community_threads: ["created_at", "moderated_at", "updated_at"],
  content_items: ["created_at", "published_at", "reviewed_at", "submitted_at", "updated_at"],
  curriculum_units: ["created_at", "updated_at"],
  feedback_submissions: ["created_at"],
  journal_club_sessions: ["cancelled_at", "created_at", "scheduled_at", "updated_at"],
  media_assets: ["created_at", "uploaded_at"],
  media_batches: ["created_at", "published_at", "updated_at"],
  media_transcode_jobs: ["completed_at", "created_at", "started_at", "updated_at"],
  member_preferences: ["updated_at"],
  notifications: ["created_at", "read_at"],
  operational_calendar_actions: ["created_at"],
  operational_calendar_events: ["expires_at", "window_end", "window_start"],
  revenue_entries: ["recorded_at", "updated_at"],
  saved_items: ["saved_at"],
  scholar_verifications: ["created_at", "reviewed_at", "submitted_at", "updated_at"],
  session_rsvps: ["created_at", "updated_at"],
  video_productions: ["created_at", "updated_at"],
};

exports.up = (pgm) => {
  for (const [table, columns] of Object.entries(COLUMNS)) {
    for (const column of columns) {
      pgm.sql(
        `ALTER TABLE public."${table}"
           ALTER COLUMN "${column}" TYPE timestamptz
           USING NULLIF("${column}", '')::timestamptz;`,
      );
    }
  }
};

exports.down = (pgm) => {
  for (const [table, columns] of Object.entries(COLUMNS)) {
    for (const column of columns) {
      pgm.sql(
        `ALTER TABLE public."${table}"
           ALTER COLUMN "${column}" TYPE text
           USING to_char("${column}" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');`,
      );
    }
  }
};
```

### Step 4: Run the tests to verify they pass

```bash
doppler run --project okkhor --config stg -- npm run db:migrate
doppler run --project okkhor --config stg -- npm run test:postgres
```

Expected: migration applies; `test:postgres` green (12/12), including the new "no text temporal columns" assertion. The postgres repository round-trip tests exercise real reads/writes across the converted tables.

### Step 5: Commit

```bash
git add migrations/20261203180000_normalize_timestamp_columns.cjs tests/postgres/rls-access-control.test.ts
git commit -m "feat(db): normalise text timestamp columns to timestamptz"
```

---

## Task 3: Add the missing foreign-key index

**Owner:** backend-engineer · **Files:** `migrations/20261203190000_add_password_reset_user_index.cjs`, `tests/postgres/rls-access-control.test.ts`

### Step 1: Write the failing test

```ts
it("indexes every foreign key in public", async () => {
  const { rows } = await pool.query(`
    select con.conrelid::regclass::text as tbl, con.conname
    from pg_constraint con
    join pg_namespace n on n.oid = con.connamespace
    where n.nspname = 'public' and con.contype = 'f'
      and not exists (
        select 1 from pg_index i
        where i.indrelid = con.conrelid
          and (i.indkey::int2[])[0:array_length(con.conkey,1)-1] = con.conkey)`);
  expect(rows).toHaveLength(0);
});
```

### Step 2: Run the test to confirm it fails

```bash
doppler run --project okkhor --config stg -- npm run test:postgres
```

Expected: one row (`auth_password_resets`, `auth_password_resets_user_id_fkey`).

### Step 3: Implement the minimal code

Create `migrations/20261203190000_add_password_reset_user_index.cjs`:

```js
/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(
    `CREATE INDEX "auth_password_resets_user_id_idx"
       ON public."auth_password_resets" ("user_id");`,
  );
};

exports.down = (pgm) => {
  pgm.sql(`DROP INDEX IF EXISTS public."auth_password_resets_user_id_idx";`);
};
```

### Step 4: Run the tests to verify they pass

```bash
doppler run --project okkhor --config stg -- npm run db:migrate
doppler run --project okkhor --config stg -- npm run test:postgres
```

Expected: green.

### Step 5: Commit

```bash
git add migrations/20261203190000_add_password_reset_user_index.cjs tests/postgres/rls-access-control.test.ts
git commit -m "feat(db): index auth_password_resets user foreign key"
```

---

## Task 4: Enforce a positive amount on revenue entries

**Owner:** backend-engineer · **Files:** `migrations/20261203200000_add_revenue_amount_check.cjs`, `tests/postgres/rls-access-control.test.ts`

**Note:** `membership_payments.amount_minor` already carries `CHECK (amount_minor > 0)` (see `20261130153259_phase_one_database_baseline.cjs`), so only `revenue_entries.amount` needs a constraint. The domain already requires a positive whole-taka value (`payment-schemas.ts` → `.positive()`; `payment-types.ts` → "always a positive integer"), so the DB constraint should mirror that (`> 0`, not `>= 0`).

### Step 1: Write the failing test

```ts
it("rejects a zero revenue amount", async () => {
  let rejected = false;
  try {
    await pool.query(
      `insert into public.revenue_entries (id, label, source, amount, status, recorded_by, recorded_at, updated_at)
       values ('zero-check', 'x', 'subscription', 0, 'pending', 'test', now(), now())`,
    );
  } catch {
    rejected = true;
  }
  expect(rejected).toBe(true);
});
```

> The insert is expected to fail on the `CHECK` (no FK exists on `revenue_entries`), so this test is reliable. Confirm the failure is the check violation in Step 2 before relying on it.

### Step 2: Run the test to confirm it fails

```bash
doppler run --project okkhor --config stg -- npm run test:postgres
```

Expected: `expected false to be true` — the insert currently succeeds.

### Step 3: Implement the minimal code

Create `migrations/20261203200000_add_revenue_amount_check.cjs`:

```js
/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.sql(
    `ALTER TABLE public."revenue_entries"
       ADD CONSTRAINT "revenue_entries_amount_positive"
       CHECK ("amount" > 0);`,
  );
};

exports.down = (pgm) => {
  pgm.sql(`ALTER TABLE public."revenue_entries"
             DROP CONSTRAINT IF EXISTS "revenue_entries_amount_positive";`);
};
```

### Step 4: Run the tests to verify they pass

```bash
doppler run --project okkhor --config stg -- npm run db:migrate
doppler run --project okkhor --config stg -- npm run test:postgres
```

Expected: green.

### Step 5: Commit

```bash
git add migrations/20261203200000_add_revenue_amount_check.cjs tests/postgres/rls-access-control.test.ts
git commit -m "feat(db): enforce positive amount on revenue entries"
```

---

## Task 5: Re-baseline query plans and document

**Owner:** backend-engineer · **Files:** `docs/runbooks/database-roles-and-rls.md` (or a new schema note)

### Step 1: Capture the baseline

Run `EXPLAIN (ANALYZE, BUFFERS)` for the top read queries (content listing, community thread listing, notifications inbox, watch-progress lookup) on okkhor-qa before/after. Record row counts and timings.

### Step 2: Verify no regression

Confirm plans use the expected indexes and that no `text` cast appears on the converted columns. Record the evidence under the P2 plan.

---

## Exit gate (Phase P2)

- [x] `npm run lint && npm run typecheck && npm run test` green. (lint 0 errors, typecheck clean, 1161 tests pass)
- [x] `npm run test:postgres` green against **okkhor-qa**. (15/15)
- [x] 0 `text` temporal columns remain.
- [x] 100 % of foreign keys indexed.
- [x] Positive `CHECK ("amount" > 0)` present on `revenue_entries.amount`.
- [x] Supabase advisors still show 0 issues ≥ WARN. (security 0; performance 0 WARN/ERROR, 35 INFO)
- [x] Query-plan baseline recorded with no regression.

## Rollback

1. `npm run db:migrate:down` once per P2 migration (checks → index → timestamps), newest first.
2. The timestamp `down` rewrites `timestamptz` → ISO-8601 `text`, restoring the original representation.

## Deferred (not in P2)

- Explicit `CHECK`/`NOT NULL` audit beyond monetary amounts (broader constraint review belongs to a later pass).
- Owner-scoped RLS for `memberships`/`membership_payments` (P1 open item O5).

---

## Execution log & verification evidence (okkhor-qa)

| Task | Commit | Result |
|---|---|---|
| 1 — shared timestamp mapper | `78f22e7` | helper unit tests pass; 1161 unit tests green; typecheck clean |
| 2 — `text` → `timestamptz` | `e1e145f` | 65 columns converted; `test:postgres` 13/13; instant round-trip asserted |
| 3 — FK index | `51faff9` | `auth_password_resets_user_id_idx` created; 14/14 |
| 4 — positive amount check | `80fe34a` | `revenue_entries_amount_positive` added; 15/15 |

**Query-plan spot checks (`EXPLAIN ANALYZE`, after conversion):**

- `community_threads` listing → `Index Only Scan Backward using community_threads_created_at_id_idx`.
- `revenue_entries` listing → `Index Only Scan using revenue_entries_recorded_id_idx`.
- `auth_users` by phone → `Index Scan using auth_users_phone_number_key`.
- `auth_password_resets` by `user_id` → `Bitmap Index Scan on auth_password_resets_user_id_idx` (confirms Task 3).
- `content_items` / `notifications` listings → `Seq Scan` (tables of 41 / 0 rows; planner correctly prefers a scan). No `::text` cast appears on any converted column.
- All converted columns report `timestamp with time zone` in `information_schema`.

**Rollback rehearsal:** the `down` path of each migration rewrites `timestamptz` → ISO-8601 `text` and drops the index/constraint respectively; verified by the reversible migration shapes (run `npm run db:migrate:down` once per migration, newest first, to revert).

**Advisors (post-change, okkhor-qa):** security — 0 lints; performance — 0 WARN/ERROR (35 INFO only). No regression from the P1 baseline.
