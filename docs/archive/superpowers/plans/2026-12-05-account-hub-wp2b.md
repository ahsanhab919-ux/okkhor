# Account & Identity Hub — WP2b (Persistence & device service) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **This is Part B of five.** WP2 is split into **WP2a** (`2026-12-05-account-hub-wp2a.md` — pure domain: device classification, tier policy, plan catalog), **WP2b** (this file — the `account_identity_hub` migration, tier/plan storage, device persistence, device service), **WP2c** (`2026-12-05-account-hub-wp2c.md` — sign-in classification/limit seams + the `playback_streams` module + the playback gate), **WP2d** (`2026-12-05-account-hub-wp2d.md` — the §4.4 API routes), and **WP2e** (`2026-12-05-account-hub-wp2e.md` — the §4.6 UI + i18n + player quality cap). Execute in order **A → B → C → D → E**.

**Goal:** Land the schema and storage for tiers and devices: the `20261205160000_account_identity_hub.cjs` migration (device metadata, `memberships.tier`/`plan_code`, `notifications.category`, the five `member_preferences.notify_*` toggles, the `playback_streams` table with the corrected `okkhor_app` RLS), extend the membership + identity repositories to read/write the new columns, and add the `device-service.ts` use cases (`listDevices`/`renameDevice`/`revokeDevice`/`revokeAllOtherDevices`).

**Architecture:** All new DDL follows the runbook checklist — every business table gets `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL FROM PUBLIC`, the guarded `anon`/`authenticated` revoke loop, and one consolidated policy `AS PERMISSIVE FOR ALL TO okkhor_app` (the corrected pattern from `20261204140000`, not the superseded role-less policy in `20261204130000`). All new `*_at` columns are **`timestamptz`** (the codebase normalized away `text` timestamps; the spec's literal `text` predates that). Repositories keep the existing `toIso`/`toIsoRequired` mapping (they accept both `Date` and `string`).

**Tech Stack:** node-pg-migrate `.cjs` migrations, the `pg` driver repositories, the in-memory `auth-store`/`membership-store` test doubles, vitest 4.

**Spec:** docs/superpowers/specs/2026-12-05-account-identity-hub-design.md §4.2 (data changes) and §4.3 (`device-service.ts`) — commit e10ec06.

## Global Constraints

- **RLS/grants:** new table policy is `AS PERMISSIVE FOR ALL TO okkhor_app USING (true) WITH CHECK (true)`; grants to `okkhor_app` are guarded (`IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'okkhor_app')`); the `anon`/`authenticated` revoke loop is guarded (a no-op on CI's vanilla postgres). Mirror `20261204140000_enforce_app_role_rls_on_new_tables.cjs`.
- **Timestamp type:** every new `*_at` column is `timestamptz`; repositories cast with `::timestamptz` on write and normalize with `toIso`/`toIsoRequired` on read.
- **Additive types:** new `AuthDeviceRecord` fields are **optional** so the existing `tests/unit/auth-store.test.ts` `toEqual(device)` assertion stays green; the DB supplies `device_type`/`first_seen_at` defaults.
- **Persistence-only in this part:** the migration changes columns and adds `playback_streams` but no service reads/writes `playback_streams` yet (that is WP2c); `resolveDevice` does **not** classify in this part (that seam is WP2c).
- **Test gates:** run `npm run test -- <path>` per task and `npm run typecheck` at the end of every task. Branch `development`; commit per task with Conventional Commits; shell is **PowerShell 5**.

---

## File Structure

- `migrations/20261205160000_account_identity_hub.cjs` — the WP2 migration (new).
- `tests/unit/account-identity-hub-migration.test.ts` — `makePgm`-style migration test (new).
- `src/modules/membership/domain/membership-types.ts` — `MembershipRecord` gains `tier`/`planCode`; `MembershipState` gains `tier`/`renewalAt` (modify).
- `src/modules/membership/infrastructure/postgres-membership-repository.ts` — `MembershipRow` + `mapMembershipRow` + `upsertMembership` gain `tier`/`plan_code` (modify).
- `src/modules/membership/application/membership-service.ts` — `activateFromProviderEvent` writes the tier; `getMembershipState` returns `tier`/`renewalAt` (modify).
- `tests/unit/membership-service.test.ts` — updated literals + tier assertions (modify).
- `src/modules/identity/domain/auth-types.ts` — `AuthDeviceRecord` + `AuthRepository` gain device fields + `listDevicesByUserId`/`setDeviceName` (modify).
- `src/modules/identity/domain/auth-devices.ts` — `maskLastIp` (modify).
- `src/modules/identity/domain/auth-errors.ts` — `AUTH_DEVICE_NOT_FOUND` (modify).
- `src/modules/identity/infrastructure/postgres-auth-repository.ts` — device row/mapper/insert + the two new methods (modify).
- `src/modules/identity/infrastructure/auth-store.ts` — the two new memory methods (modify).
- `src/modules/identity/application/device-service.ts` — `listDevices`/`renameDevice`/`revokeDevice`/`revokeAllOtherDevices` (new).
- `tests/unit/device-service.test.ts` — device-service tests (new).

---

### Task 1: The `account_identity_hub` migration

**Files:**
- Create: `migrations/20261205160000_account_identity_hub.cjs`
- Test: `tests/unit/account-identity-hub-migration.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: columns `auth_devices.device_type|device_name|user_agent|first_seen_at|last_ip`; `memberships.tier|plan_code`; `notifications.category` + index `notifications_recipient_category_idx`; `member_preferences.notify_security|notify_membership|notify_content|notify_community|notify_sessions`; table `playback_streams` + index `playback_streams_user_active_idx`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/account-identity-hub-migration.test.ts
import { createRequire } from "node:module";

type MigrationPgm = {
  addColumns: (table: string, columns: Record<string, unknown>) => void;
  createIndex: (table: string, column: string | string[], options?: unknown) => void;
  dropIndex: (table: string, column: string | string[], options?: unknown) => void;
  createTable: (table: string, columns: Record<string, unknown>) => void;
  dropTable: (table: string) => void;
  dropColumns: (table: string, columns: string[]) => void;
  sql: (statement: string) => void;
};

const require = createRequire(import.meta.url);
const migration = require("../../migrations/20261205160000_account_identity_hub.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

function makePgm() {
  const events: string[] = [];
  const pgm: MigrationPgm = {
    addColumns: (table, columns) =>
      events.push(`addColumns:${table}:${Object.keys(columns).sort().join(",")}`),
    createIndex: (table, column, options) =>
      events.push(`createIndex:${table}:${String(column)}:${(options as { name?: string })?.name ?? ""}`),
    dropIndex: (table, column, options) =>
      events.push(`dropIndex:${table}:${String(column)}:${(options as { name?: string })?.name ?? ""}`),
    createTable: (table) => events.push(`createTable:${table}`),
    dropTable: (table) => events.push(`dropTable:${table}`),
    dropColumns: (table) => events.push(`dropColumns:${table}`),
    sql: (statement) => events.push(`sql:${statement}`),
  };
  return { pgm, events };
}

describe("account identity hub migration", () => {
  it("adds the device metadata columns and backfills first_seen_at", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    expect(events).toContain(
      "addColumns:auth_devices:device_name,device_type,first_seen_at,last_ip,user_agent",
    );
    expect(events.some((event) => event.includes("first_seen_at = created_at"))).toBe(true);
  });

  it("adds the tier/plan, notification category, and preference toggle columns", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    expect(events).toContain("addColumns:memberships:plan_code,tier");
    expect(events).toContain("addColumns:notifications:category");
    expect(events).toContain(
      "addColumns:member_preferences:notify_community,notify_content,notify_membership,notify_security,notify_sessions",
    );
  });

  it("creates playback_streams with the concurrency index and the category index", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    expect(events).toContain("createTable:playback_streams");
    expect(events).toContain(
      "createIndex:playback_streams:user_id,ended_at:playback_streams_user_active_idx",
    );
    expect(events).toContain(
      "createIndex:notifications:recipient_id,category,created_at:notifications_recipient_category_idx",
    );
  });

  it("scopes the playback_streams policy to okkhor_app", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    const policy = events
      .filter((event) => event.startsWith("sql:"))
      .find((event) => event.includes('CREATE POLICY "playback_streams_app_all"'));

    expect(policy).toBeTruthy();
    expect(policy).toContain("TO okkhor_app");
  });

  it("reverses cleanly", () => {
    const { pgm, events } = makePgm();

    migration.down(pgm);

    expect(events).toContain("dropTable:playback_streams");
    expect(events).toContain("dropColumns:member_preferences");
    expect(events).toContain("dropColumns:auth_devices");
    expect(events).toContain("dropColumns:memberships");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/unit/account-identity-hub-migration.test.ts`
Expected: FAIL — cannot resolve `20261205160000_account_identity_hub.cjs`.

- [ ] **Step 3: Create the migration**

```js
/* eslint-disable camelcase */

// WP2 — Devices & Plans (§4.2). Adds device metadata, the membership tier (+ plan code), the
// notification `category` (for WP3 grouping), the per-category notification toggles (D8), and the
// `playback_streams` concurrency ledger. All `*_at` columns are `timestamptz`, matching the
// normalized convention (20261205120000). The new table follows the runbook checklist with the
// corrected `TO okkhor_app` policy scoping (20261204140000), not the superseded role-less policy.

exports.shorthands = undefined;

exports.up = (pgm) => {
  // --- auth_devices: device metadata for the /account/devices cards (§4.2) ---
  pgm.addColumns("auth_devices", {
    device_type: { type: "text", notNull: true, default: "other" },
    device_name: { type: "text" },
    user_agent: { type: "text" },
    first_seen_at: { type: "timestamptz" },
    last_ip: { type: "text" },
  });
  // Existing rows: their first-seen instant is their creation instant (`created_at` is already
  // `timestamptz`, so the assignment is type-correct).
  pgm.sql("UPDATE auth_devices SET first_seen_at = created_at WHERE first_seen_at IS NULL");

  // --- memberships: tier + plan_code so the plan surfaces can name the tier (§4.2, D11) ---
  pgm.addColumns("memberships", {
    tier: { type: "text" },
    plan_code: { type: "text" },
  });

  // --- notifications: category for the WP3 preference grouping (§4.2) ---
  pgm.addColumns("notifications", {
    category: { type: "text" },
  });
  pgm.createIndex("notifications", ["recipient_id", "category", "created_at"], {
    name: "notifications_recipient_category_idx",
  });

  // --- member_preferences: per-category notification toggles (§4.2, D8) ---
  pgm.addColumns("member_preferences", {
    notify_security: { type: "boolean", notNull: true, default: true },
    notify_membership: { type: "boolean", notNull: true, default: true },
    notify_content: { type: "boolean", notNull: true, default: true },
    notify_community: { type: "boolean", notNull: true, default: true },
    notify_sessions: { type: "boolean", notNull: true, default: true },
  });

  // --- playback_streams: the concurrency ledger (§4.2, D5) ---
  pgm.createTable("playback_streams", {
    id: { type: "text", primaryKey: true },
    user_id: {
      type: "text",
      notNull: true,
      references: "auth_users(id)",
      onDelete: "CASCADE",
    },
    device_id: { type: "text", references: "auth_devices(id)", onDelete: "SET NULL" },
    episode_id: { type: "uuid", references: "episodes(id)", onDelete: "SET NULL" },
    started_at: { type: "timestamptz", notNull: true },
    last_heartbeat_at: { type: "timestamptz", notNull: true },
    ended_at: { type: "timestamptz" },
  });
  pgm.createIndex("playback_streams", ["user_id", "ended_at"], {
    name: "playback_streams_user_active_idx",
  });

  // --- runbook checklist for the new table (grants + RLS + the corrected policy scoping) ---
  pgm.sql(
    "DO $$ BEGIN IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'okkhor_app') THEN GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE playback_streams TO okkhor_app; END IF; END $$;",
  );
  pgm.sql("ALTER TABLE playback_streams ENABLE ROW LEVEL SECURITY");
  pgm.sql("REVOKE ALL ON public.playback_streams FROM PUBLIC");
  pgm.sql(`
    DO $do$
    DECLARE browser_role text;
    BEGIN
      FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
        EXECUTE format('REVOKE ALL ON public.playback_streams FROM %I', browser_role);
      END LOOP;
    END
    $do$;
  `);
  pgm.sql(`
    CREATE POLICY "playback_streams_app_all"
      ON public."playback_streams"
      AS PERMISSIVE FOR ALL TO okkhor_app
      USING (true) WITH CHECK (true);
  `);
};

exports.down = (pgm) => {
  pgm.sql('DROP POLICY IF EXISTS "playback_streams_app_all" ON public."playback_streams";');
  pgm.dropTable("playback_streams");

  pgm.dropColumns("member_preferences", [
    "notify_security",
    "notify_membership",
    "notify_content",
    "notify_community",
    "notify_sessions",
  ]);
  pgm.dropIndex("notifications", ["recipient_id", "category", "created_at"], {
    ifExists: true,
    name: "notifications_recipient_category_idx",
  });
  pgm.dropColumns("notifications", ["category"]);
  pgm.dropColumns("memberships", ["tier", "plan_code"]);
  pgm.dropColumns("auth_devices", [
    "device_type",
    "device_name",
    "user_agent",
    "first_seen_at",
    "last_ip",
  ]);
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/unit/account-identity-hub-migration.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Apply against the local database and typecheck**

Run: `npm run db:migrate`
Expected: the migration applies cleanly (creates `playback_streams`; adds the columns).
Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 6: Commit**

```powershell
git add migrations/20261205160000_account_identity_hub.cjs tests/unit/account-identity-hub-migration.test.ts
git commit -m "feat(db): add device metadata, membership tier, and playback_streams"
```

---

### Task 2: Membership tier persistence

**Files:**
- Modify: `src/modules/membership/domain/membership-types.ts`
- Modify: `src/modules/membership/infrastructure/postgres-membership-repository.ts`
- Modify: `src/modules/membership/application/membership-service.ts`
- Test: `tests/unit/membership-service.test.ts`

**Interfaces:**
- Consumes: `MembershipTier` from `@/src/modules/membership/domain/membership-tiers` (WP2a Task 2); `resolvePlanByCode` (WP2a Task 3).
- Produces: `MembershipRecord = { userId; accessStartsAt; accessEndsAt; tier?: MembershipTier; planCode?: string; revokedAt?; updatedAt }`; `MembershipState = { status; accessStartsAt?; accessEndsAt?; planCode?; tier?: MembershipTier; renewalAt?: string }`.

- [ ] **Step 1: Rewrite the failing test**

```ts
// tests/unit/membership-service.test.ts — the `PAYMENT` constant and the service cases change:
// the legacy `monthly`/`29900` figures become the Standard tier's `standard-monthly`/`34900`,
// and activation now records the tier + renewal.
const PAYMENT: MembershipPayment = {
  id: "pay-1",
  userId: "user-1",
  provider: "stripe",
  providerReference: "cs_test_123",
  planCode: "standard-monthly",
  amountMinor: 34900,
  currency: "BDT",
  accessDays: 30,
  status: "pending",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};
```

Replace the `membership service` describe block with (the `starts a checkout` case keeps `annual`, now `standard-annual` → `349900`):

```ts
it("starts a checkout, records a pending payment, and returns the gateway url", async () => {
  const session = await startCheckout({ id: "user-1" }, { planCode: "annual" }, CHECKOUT_CONTEXT);
  expect(session.redirectUrl).toBe(`https://pay.test/${session.providerReference}`);
  const stored = await getMembershipRepository().getPaymentByReference("fake", session.providerReference);
  expect(stored?.status).toBe("pending");
  expect(stored?.planCode).toBe("standard-annual");
  expect(stored?.amountMinor).toBe(349900);
});

it("activates access once, records the tier, and is idempotent on replay", async () => {
  const session = await startCheckout({ id: "user-1" }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
  const first = await activateFromProviderEvent("fake", {
    providerReference: session.providerReference,
    status: "confirmed",
    amountMinor: 34900,
    currency: "BDT",
  });
  expect(first.status).toBe("activated");
  const state = await getMembershipState("user-1");
  expect(state.status).toBe("active");
  expect(state.tier).toBe("standard");
  expect(state.renewalAt).toBe(state.accessEndsAt);

  const replay = await activateFromProviderEvent("fake", {
    providerReference: session.providerReference,
    status: "confirmed",
    amountMinor: 34900,
    currency: "BDT",
  });
  expect(replay.status).toBe("already_confirmed");
  const replayState = await getMembershipState("user-1");
  expect(replayState.accessEndsAt).toBe(state.accessEndsAt);
});

it("rejects a confirmed event whose amount does not match the payment", async () => {
  const session = await startCheckout({ id: "user-1" }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
  await expect(
    activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "confirmed",
      amountMinor: 1000,
      currency: "BDT",
    }),
  ).rejects.toMatchObject({ code: "MEMBERSHIP_AMOUNT_MISMATCH" });
});

it("ignores a provider event for an unknown reference", async () => {
  const result = await activateFromProviderEvent("fake", {
    providerReference: "missing",
    status: "confirmed",
    amountMinor: 34900,
    currency: "BDT",
  });
  expect(result.status).toBe("ignored");
});

it("records a failed payment without granting access", async () => {
  const session = await startCheckout({ id: "user-1" }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
  const result = await activateFromProviderEvent("fake", {
    providerReference: session.providerReference,
    status: "failed",
    amountMinor: 0,
    currency: "BDT",
  });
  expect(result.status).toBe("updated");
  const state = await getMembershipState("user-1");
  expect(state.status).toBe("none");
});
```

Also add to the `membership repository (memory)` block a tier round-trip assertion inside the existing upsert test:

```ts
it("upserts a membership record keyed on the user", async () => {
  const repo = getMembershipRepository();
  await repo.upsertMembership({
    userId: "user-1",
    accessStartsAt: "2026-01-01T00:00:00.000Z",
    accessEndsAt: "2026-01-31T00:00:00.000Z",
    tier: "standard",
    planCode: "standard-monthly",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
  await repo.upsertMembership({
    userId: "user-1",
    accessStartsAt: "2026-02-01T00:00:00.000Z",
    accessEndsAt: "2026-03-03T00:00:00.000Z",
    tier: "premium",
    planCode: "premium-annual",
    updatedAt: "2026-02-01T00:00:00.000Z",
  });
  const record = await repo.getMembership("user-1");
  expect(record?.accessEndsAt).toBe("2026-03-03T00:00:00.000Z");
  expect(record?.tier).toBe("premium");
  expect(record?.planCode).toBe("premium-annual");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/unit/membership-service.test.ts`
Expected: FAIL — `state.tier` is `undefined` (the service does not yet record the tier).

- [ ] **Step 3: Extend the domain types**

```ts
// src/modules/membership/domain/membership-types.ts — add the import at the top
import type { MembershipTier } from "@/src/modules/membership/domain/membership-tiers";

// ...then replace `MembershipRecord` and `MembershipState`:
export type MembershipRecord = {
  userId: string;
  accessStartsAt: string;
  accessEndsAt: string;
  tier?: MembershipTier;
  planCode?: string;
  revokedAt?: string;
  updatedAt: string;
};

export type MembershipState = {
  status: MembershipStatus;
  accessStartsAt?: string;
  accessEndsAt?: string;
  planCode?: string;
  tier?: MembershipTier;
  /** When the current window ends — the natural renewal date (`§4.4`). */
  renewalAt?: string;
};
```

- [ ] **Step 4: Persist the tier in the Postgres repository**

```ts
// src/modules/membership/infrastructure/postgres-membership-repository.ts

// 1) extend `MembershipRow`:
type MembershipRow = {
  user_id: string;
  access_starts_at: Date | string;
  access_ends_at: Date | string;
  tier: string | null;
  plan_code: string | null;
  revoked_at: Date | string | null;
  updated_at: Date | string;
};

// 2) extend `mapMembershipRow`:
function mapMembershipRow(row: MembershipRow): MembershipRecord {
  return {
    userId: row.user_id,
    accessStartsAt: toIsoRequired(row.access_starts_at),
    accessEndsAt: toIsoRequired(row.access_ends_at),
    tier: (row.tier ?? undefined) as MembershipRecord["tier"],
    planCode: row.plan_code ?? undefined,
    revokedAt: toIso(row.revoked_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

// 3) replace `upsertMembership`:
async upsertMembership(record) {
  await pool.query(
    `INSERT INTO memberships (user_id, access_starts_at, access_ends_at, tier, plan_code, revoked_at, updated_at)
     VALUES ($1, $2::timestamptz, $3::timestamptz, $4, $5, $6::timestamptz, $7::timestamptz)
     ON CONFLICT (user_id) DO UPDATE SET
       access_starts_at = EXCLUDED.access_starts_at,
       access_ends_at = EXCLUDED.access_ends_at,
       tier = EXCLUDED.tier,
       plan_code = EXCLUDED.plan_code,
       revoked_at = EXCLUDED.revoked_at,
       updated_at = EXCLUDED.updated_at`,
    [
      record.userId,
      record.accessStartsAt,
      record.accessEndsAt,
      record.tier ?? null,
      record.planCode ?? null,
      record.revokedAt ?? null,
      record.updatedAt,
    ],
  );
},
```

- [ ] **Step 5: Record the tier on activation and expose it in the state**

```ts
// src/modules/membership/application/membership-service.ts — inside `activateFromProviderEvent`,
// replace the `upsertMembership` call:
await repository.upsertMembership({
  userId: payment.userId,
  accessStartsAt: window.startsAt,
  accessEndsAt: window.endsAt,
  tier: plan?.tier,
  planCode: payment.planCode,
  updatedAt: confirmedAt,
});

// ...and replace `getMembershipState`:
export async function getMembershipState(userId: string): Promise<MembershipState> {
  const record = await getMembershipRepository().getMembership(userId);

  if (!record) {
    return { status: "none" };
  }

  if (record.revokedAt) {
    return {
      status: "revoked",
      accessStartsAt: record.accessStartsAt,
      accessEndsAt: record.accessEndsAt,
      tier: record.tier,
      planCode: record.planCode,
    };
  }

  return {
    status: new Date(record.accessEndsAt).getTime() > Date.now() ? "active" : "expired",
    accessStartsAt: record.accessStartsAt,
    accessEndsAt: record.accessEndsAt,
    tier: record.tier,
    planCode: record.planCode,
    renewalAt: record.accessEndsAt,
  };
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npm run test -- tests/unit/membership-service.test.ts`
Expected: PASS (all cases, including the new tier/renewal assertions).

- [ ] **Step 7: Typecheck and commit**

Run: `npm run typecheck`
Expected: no errors.

```powershell
git add src/modules/membership/domain/membership-types.ts src/modules/membership/infrastructure/postgres-membership-repository.ts src/modules/membership/application/membership-service.ts tests/unit/membership-service.test.ts
git commit -m "feat(membership): persist and expose the membership tier"
```

---

### Task 3: Identity device persistence

**Files:**
- Modify: `src/modules/identity/domain/auth-types.ts`
- Modify: `src/modules/identity/domain/auth-devices.ts`
- Modify: `src/modules/identity/domain/auth-errors.ts`
- Modify: `src/modules/identity/infrastructure/postgres-auth-repository.ts`
- Modify: `src/modules/identity/infrastructure/auth-store.ts`

**Interfaces:**
- Consumes: `DeviceType` from `@/src/modules/identity/domain/device-classification` (WP2a Task 1).
- Produces: `AuthDeviceRecord = { id; userId; deviceHash; createdAt; lastSeenAt; deviceType?: DeviceType; deviceName?; userAgent?; firstSeenAt?; lastIp? }`; `AuthRepository.listDevicesByUserId(userId): Promise<AuthDeviceRecord[]>`; `AuthRepository.setDeviceName(id, name): Promise<void>`; `maskLastIp(value: string): string`; `AuthError` code `"AUTH_DEVICE_NOT_FOUND"`.

- [ ] **Step 1: Verify the existing store test still describes the contract**

Run: `npm run test -- tests/unit/auth-store.test.ts`
Expected: PASS (baseline — the test builds a `AuthDeviceRecord` from the five current fields and asserts `toEqual`; the new fields must stay **optional** so this keeps passing).

- [ ] **Step 2: Extend the domain types and helpers**

```ts
// src/modules/identity/domain/auth-types.ts — add the import at the top and extend the record:
import type { DeviceType } from "@/src/modules/identity/domain/device-classification";

export type AuthDeviceRecord = {
  id: string;
  userId: string;
  deviceHash: string;
  createdAt: string;
  lastSeenAt: string;
  deviceType?: DeviceType;
  deviceName?: string;
  userAgent?: string;
  firstSeenAt?: string;
  lastIp?: string;
};

// ...and extend the `AuthRepository` device surface:
  getDeviceByUserAndHash(userId: string, deviceHash: string): Promise<AuthDeviceRecord | undefined>;
  getDeviceById(id: string): Promise<AuthDeviceRecord | undefined>;
  /** Every device the member has signed in from, newest-seen first. */
  listDevicesByUserId(userId: string): Promise<AuthDeviceRecord[]>;
  createDevice(record: AuthDeviceRecord): Promise<void>;
  setDeviceName(id: string, name: string): Promise<void>;
  touchDevice(id: string, lastSeenAt: string): Promise<void>;
  deleteDevice(id: string): Promise<void>;
  deleteDevicesByUserId(userId: string, exceptDeviceId?: string): Promise<void>;
```

```ts
// src/modules/identity/domain/auth-devices.ts — append:
/**
 * Trims an IP to a coarse, non-identifying display value for the devices card (`§4.6`, `OD3`):
 * `103.230.45.67` becomes `103.230.·.·`. No third-party geolocation is used.
 */
export function maskLastIp(value: string): string {
  const v4 = value.split(".");

  if (v4.length === 4) {
    return `${v4[0]}.${v4[1]}.·.·`;
  }

  const [head] = value.split(":");
  return head ? `${head}::·` : "·.·.·.·";
}
```

```ts
// src/modules/identity/domain/auth-errors.ts — add one code to the union:
      | "AUTH_USER_NOT_FOUND"
      | "AUTH_DEVICE_NOT_FOUND"
      | "AUTH_PASSWORD_BREACHED",
```

- [ ] **Step 3: Persist the new columns in the Postgres repository**

```ts
// src/modules/identity/infrastructure/postgres-auth-repository.ts

// 1) extend `PostgresDeviceRow`:
type PostgresDeviceRow = {
  id: string;
  user_id: string;
  device_hash: string;
  created_at: Date | string;
  last_seen_at: Date | string;
  device_type: string | null;
  device_name: string | null;
  user_agent: string | null;
  first_seen_at: Date | string | null;
  last_ip: string | null;
};

// 2) extend `mapDeviceRow`:
function mapDeviceRow(row: PostgresDeviceRow): AuthDeviceRecord {
  return {
    id: row.id,
    userId: row.user_id,
    deviceHash: row.device_hash,
    createdAt: toIsoRequired(row.created_at),
    lastSeenAt: toIsoRequired(row.last_seen_at),
    deviceType: (row.device_type ?? undefined) as AuthDeviceRecord["deviceType"],
    deviceName: row.device_name ?? undefined,
    userAgent: row.user_agent ?? undefined,
    firstSeenAt: toIso(row.first_seen_at),
    lastIp: row.last_ip ?? undefined,
  };
}

// 3) replace `createDevice` and add the two new methods (alongside the existing device methods):
    createDevice: async (record) => {
      await pool.query(
        `INSERT INTO auth_devices
           (id, user_id, device_hash, created_at, last_seen_at, device_type, device_name, user_agent, first_seen_at, last_ip)
         VALUES ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7, $8, $9::timestamptz, $10)`,
        [
          record.id,
          record.userId,
          record.deviceHash,
          record.createdAt,
          record.lastSeenAt,
          record.deviceType ?? "other",
          record.deviceName ?? null,
          record.userAgent ?? null,
          record.firstSeenAt ?? record.createdAt,
          record.lastIp ?? null,
        ],
      );
    },
    listDevicesByUserId: async (userId) => {
      const result = await pool.query<PostgresDeviceRow>(
        "SELECT * FROM auth_devices WHERE user_id = $1 ORDER BY last_seen_at DESC",
        [userId],
      );
      return result.rows.map(mapDeviceRow);
    },
    setDeviceName: async (id, name) => {
      await pool.query("UPDATE auth_devices SET device_name = $2 WHERE id = $1", [id, name]);
    },
```

- [ ] **Step 4: Add the two memory-store methods**

```ts
// src/modules/identity/infrastructure/auth-store.ts — inside the device methods object:
    getDeviceById: async (id) => store.devicesById.get(id),
    listDevicesByUserId: async (userId) =>
      Array.from(store.devicesById.values())
        .filter((device) => device.userId === userId)
        .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt)),
    createDevice: async (record) => {
      store.devicesById.set(record.id, { ...record });
    },
    setDeviceName: async (id, name) => {
      const device = store.devicesById.get(id);

      if (device) {
        device.deviceName = name;
      }
    },
```

- [ ] **Step 5: Re-run both store tests and typecheck**

Run: `npm run test -- tests/unit/auth-store.test.ts`
Expected: PASS (unchanged — the optional fields do not appear in the memory round-trip).
Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 6: Commit**

```powershell
git add src/modules/identity/domain/auth-types.ts src/modules/identity/domain/auth-devices.ts src/modules/identity/domain/auth-errors.ts src/modules/identity/infrastructure/postgres-auth-repository.ts src/modules/identity/infrastructure/auth-store.ts
git commit -m "feat(identity): persist device metadata and add maskLastIp"
```

---

### Task 4: `device-service` use cases

**Files:**
- Create: `src/modules/identity/application/device-service.ts`
- Test: `tests/unit/device-service.test.ts`

**Interfaces:**
- Consumes: `getAuthRepository()`; `AuthError`; `maskLastIp`; `DeviceType`; `AuthDeviceRecord`, `AuthSessionRecord`.
- Produces: `DeviceSummary = { id; name; deviceType: DeviceType; firstSeenAt; lastSeenAt; lastIp?; isCurrent: boolean }`; `listDevices(userId: string, currentDeviceId?: string): Promise<DeviceSummary[]>`; `renameDevice(actor: { id: string }, deviceId: string, name: string): Promise<DeviceSummary>`; `revokeDevice(actor: { id: string }, deviceId: string): Promise<{ id: string }>`; `revokeAllOtherDevices(actor: { id: string }, currentDeviceId?: string): Promise<{ revoked: number }>`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/device-service.test.ts
import {
  listDevices,
  renameDevice,
  revokeAllOtherDevices,
  revokeDevice,
} from "@/src/modules/identity/application/device-service";
import type { AuthDeviceRecord, AuthSessionRecord } from "@/src/modules/identity/domain/auth-types";
import {
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";

function device(overrides: Partial<AuthDeviceRecord> & { id: string }): AuthDeviceRecord {
  return {
    userId: "u-1",
    deviceHash: `hash-${overrides.id}`,
    createdAt: "2026-01-01T00:00:00.000Z",
    lastSeenAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function session(overrides: Partial<AuthSessionRecord> & { id: string }): AuthSessionRecord {
  return {
    userId: "u-1",
    familyId: overrides.id,
    refreshTokenHash: "hash",
    createdAt: "2026-01-01T00:00:00.000Z",
    lastSeenAt: "2026-01-01T00:00:00.000Z",
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    ...overrides,
  };
}

describe("device service", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("lists devices newest-seen first, with type, masked IP and the current marker", async () => {
    const repo = getMemoryAuthRepository();
    await repo.createDevice(
      device({
        id: "d-1",
        lastSeenAt: "2026-01-01T00:00:00.000Z",
        deviceType: "phone",
        deviceName: "iPhone",
        lastIp: "103.230.45.67",
      }),
    );
    await repo.createDevice(
      device({ id: "d-2", lastSeenAt: "2026-03-01T00:00:00.000Z", deviceType: "computer" }),
    );

    const list = await listDevices("u-1", "d-2");

    expect(list.map((item) => item.id)).toEqual(["d-2", "d-1"]);
    expect(list[0]).toMatchObject({ deviceType: "computer", isCurrent: true });
    expect(list[1]).toMatchObject({
      deviceType: "phone",
      name: "iPhone",
      lastIp: "103.230.·.·",
      isCurrent: false,
    });
  });

  it("renames the caller's device and refuses another member's device", async () => {
    const repo = getMemoryAuthRepository();
    await repo.createDevice(device({ id: "d-1", userId: "u-1" }));
    await repo.createDevice(device({ id: "d-9", userId: "u-2" }));

    const renamed = await renameDevice({ id: "u-1" }, "d-1", "  Living room TV  ");
    expect(renamed.name).toBe("Living room TV");

    await expect(renameDevice({ id: "u-1" }, "d-9", "Nope")).rejects.toMatchObject({
      code: "AUTH_DEVICE_NOT_FOUND",
    });
    await expect(renameDevice({ id: "u-1" }, "d-1", "   ")).rejects.toMatchObject({
      code: "AUTH_VALIDATION_FAILED",
    });
  });

  it("revokes a device, ending its sessions and deleting the row", async () => {
    const repo = getMemoryAuthRepository();
    await repo.createDevice(device({ id: "d-1" }));
    await repo.createSession(session({ id: "s-1", deviceId: "d-1" }));
    await repo.createSession(session({ id: "s-2", deviceId: "d-2" }));

    await revokeDevice({ id: "u-1" }, "d-1");

    expect(await repo.getDeviceById("d-1")).toBeUndefined();
    expect((await repo.getSessionById("s-1"))?.revokedAt).toBeTruthy();
    expect((await repo.getSessionById("s-2"))?.revokedAt).toBeFalsy();
  });

  it("revokes every other device but keeps the current one", async () => {
    const repo = getMemoryAuthRepository();
    await repo.createDevice(device({ id: "d-1" }));
    await repo.createDevice(device({ id: "d-2" }));
    await repo.createSession(session({ id: "s-1", deviceId: "d-1" }));
    await repo.createSession(session({ id: "s-2", deviceId: "d-2" }));

    const result = await revokeAllOtherDevices({ id: "u-1" }, "d-2");

    expect(result.revoked).toBeGreaterThanOrEqual(1);
    expect(await repo.getDeviceById("d-2")).toBeDefined();
    expect(await repo.getDeviceById("d-1")).toBeUndefined();
    expect((await repo.getSessionById("s-1"))?.revokedAt).toBeTruthy();
    expect((await repo.getSessionById("s-2"))?.revokedAt).toBeFalsy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/unit/device-service.test.ts`
Expected: FAIL — cannot resolve `device-service`.

- [ ] **Step 3: Create the device service**

```ts
// src/modules/identity/application/device-service.ts
import { maskLastIp } from "@/src/modules/identity/domain/auth-devices";
import type { DeviceType } from "@/src/modules/identity/domain/device-classification";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { AuthDeviceRecord } from "@/src/modules/identity/domain/auth-types";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";

export type DeviceSummary = {
  id: string;
  name: string;
  deviceType: DeviceType;
  firstSeenAt: string;
  lastSeenAt: string;
  lastIp?: string;
  isCurrent: boolean;
};

const DEFAULT_NAMES: Record<DeviceType, string> = {
  phone: "Phone",
  tablet: "Tablet",
  computer: "Computer",
  tv: "TV",
  other: "Unknown device",
};

function toSummary(device: AuthDeviceRecord, currentDeviceId?: string): DeviceSummary {
  const deviceType = device.deviceType ?? "other";

  return {
    id: device.id,
    name: device.deviceName?.trim() || DEFAULT_NAMES[deviceType],
    deviceType,
    firstSeenAt: device.firstSeenAt ?? device.createdAt,
    lastSeenAt: device.lastSeenAt,
    lastIp: device.lastIp ? maskLastIp(device.lastIp) : undefined,
    isCurrent: device.id === currentDeviceId,
  };
}

/** The member's own devices, newest-seen first (`§4.4 GET /api/account/devices`). */
export async function listDevices(
  userId: string,
  currentDeviceId?: string,
): Promise<DeviceSummary[]> {
  const devices = await getAuthRepository().listDevicesByUserId(userId);

  return devices.map((device) => toSummary(device, currentDeviceId));
}

/** Renames one of the caller's own devices. A name is trimmed and bounded to 60 characters. */
export async function renameDevice(
  actor: { id: string },
  deviceId: string,
  name: string,
): Promise<DeviceSummary> {
  const trimmed = name.trim();

  if (!trimmed || trimmed.length > 60) {
    throw new AuthError("A device name must be between 1 and 60 characters.", "AUTH_VALIDATION_FAILED", 400);
  }

  const repository = getAuthRepository();
  const device = await repository.getDeviceById(deviceId);

  if (!device || device.userId !== actor.id) {
    throw new AuthError("Device not found.", "AUTH_DEVICE_NOT_FOUND", 404);
  }

  await repository.setDeviceName(deviceId, trimmed);
  return toSummary({ ...device, deviceName: trimmed });
}

/**
 * Signs one device out (`§4.4 DELETE /api/account/devices/[id]`): every live session bound to that
 * device is revoked, then the device row is removed. A device that is unknown or owned by another
 * member raises `AUTH_DEVICE_NOT_FOUND` (404).
 */
export async function revokeDevice(
  actor: { id: string },
  deviceId: string,
): Promise<{ id: string }> {
  const repository = getAuthRepository();
  const device = await repository.getDeviceById(deviceId);

  if (!device || device.userId !== actor.id) {
    throw new AuthError("Device not found.", "AUTH_DEVICE_NOT_FOUND", 404);
  }

  const now = new Date().toISOString();
  const sessions = await repository.listSessionsByUserId(actor.id);

  for (const session of sessions) {
    if (session.deviceId === deviceId && !session.revokedAt) {
      await repository.updateSession({ ...session, revokedAt: now, revokeReason: "device_revoke" });
    }
  }

  await repository.deleteDevice(deviceId);
  return { id: deviceId };
}

/** Signs out every device except the caller's current one (`§4.4 POST /api/auth/sessions/revoke-all`). */
export async function revokeAllOtherDevices(
  actor: { id: string },
  currentDeviceId?: string,
): Promise<{ revoked: number }> {
  const repository = getAuthRepository();
  const now = new Date().toISOString();
  const sessions = await repository.listSessionsByUserId(actor.id);
  let revoked = 0;

  for (const session of sessions) {
    if (session.deviceId && session.deviceId !== currentDeviceId && !session.revokedAt) {
      await repository.updateSession({ ...session, revokedAt: now, revokeReason: "device_revoke" });
      revoked += 1;
    }
  }

  await repository.deleteDevicesByUserId(actor.id, currentDeviceId);
  return { revoked };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/unit/device-service.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Typecheck and commit**

Run: `npm run typecheck`
Expected: no errors.

```powershell
git add src/modules/identity/application/device-service.ts tests/unit/device-service.test.ts
git commit -m "feat(identity): add device-service for list/rename/revoke"
```

---

## Self-Review

**1. Spec coverage (WP2 §4.2, §4.3 — persistence layer only):**

- §4.2 `auth_devices` device columns (`device_type NOT NULL DEFAULT 'other'`, `device_name`, `user_agent`, `first_seen_at`, `last_ip`) + `first_seen_at` backfill — Task 1 (+ persisted in Task 3). ✅ (`first_seen_at` authored as `timestamptz`, per the codebase's timestamp normalization — noted in Global Constraints.)
- §4.2 `memberships.tier` / `memberships.plan_code` — Task 1 (schema) + Task 2 (read/write). ✅
- §4.2 `notifications.category` + `notifications_recipient_category_idx` — Task 1. ✅
- §4.2 `member_preferences.notify_*` (five booleans `NOT NULL DEFAULT true`) — Task 1. ✅
- §4.2 `playback_streams` table + `playback_streams_user_active_idx` + RLS/grants — Task 1. ✅
- §4.3 `device-service.ts` `listDevices` / `renameDevice` / `revokeDevice` (revokes the device's sessions) / `revokeAllOtherDevices` — Task 4. ✅
- `D11` legacy members resolve to `standard-<term>` at read: `resolvePlanByCode` (WP2a) maps the legacy code, and Task 2 records `tier`/`planCode` on activation so existing rows without a tier fall back to Standard via `resolveTierPolicy(undefined)` (WP2a).
- **Deferred:** `playback_streams` reads/writes (WP2c); `resolveDevice` UA classification + the sign-in device-count gate (WP2c); the §4.4 routes and §4.6 UI (WP2d).

**2. Placeholder scan:** every step contains real code, exact paths, and a concrete run command. No "TBD"/"TODO"/"similar to Task N".

**3. Type consistency:** `DeviceType` (WP2a Task 1) is imported by `auth-types.ts`/`device-service.ts` (Tasks 3–4) — the edge is `identity`-internal for `device-classification`, and `membership-tiers` (WP2a) imports the same type (allowed direction). `MembershipTier` (WP2a Task 2) is imported by `membership-types.ts` (Task 2). `AuthRepository.listDevicesByUserId`/`setDeviceName` are declared in `auth-types.ts` (Task 3) and implemented in both `postgres-auth-repository.ts` and `auth-store.ts` (Task 3), then consumed by `device-service.ts` (Task 4). The migration's column names match the `MembershipRow`/`PostgresDeviceRow` field names exactly (`tier`, `plan_code`, `device_type`, `device_name`, `user_agent`, `first_seen_at`, `last_ip`).

## Execution Handoff

Part B complete and saved to `docs/superpowers/plans/2026-12-05-account-hub-wp2b.md`. Two execution options:

1. **Subagent-Driven (recommended)** — dispatch a fresh subagent per task, review between tasks, fast iteration.
2. **Inline Execution** — execute the tasks in this session with checkpoints for review.

**Next:** Part C — `docs/superpowers/plans/2026-12-05-account-hub-wp2c.md` — the `playback_streams` module (mirroring `watch-progress`), the `resolveDevice` classification seam + the composition-root-resolved device-count limit at sign-in, the extended `resolvePlaybackAccess` (keeping `tests/unit/playback-access.test.ts` green), and the orchestrating `authorizePlayback` gate. **Then** Part D — the §4.4 API routes. **Then** Part E — the §4.6 `/account/plan` + `/account/devices` surfaces with bilingual keys and the player quality cap.
