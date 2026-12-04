# Okkhor Identity Hardening (SP2 — sub-phase 2d) — Implementation Plan

- **Date:** 2026-12-04
- **Design spec:** `docs/superpowers/specs/2026-12-04-identity-hardening-2d-design.md`
  (commit `4ea42b6`)
- **Source report:** `docs/security/2026-12-04-security-audit-report.md` (finding **M4**)
- **Branch:** `development`
- **Scope (sub-phase 2d only):** new-device step-up (`login_stepup` redeemed before a session is
  minted), a signed **device registry** (`auth_devices`), refresh-token **families** with reuse
  detection, a keyed **session cap** with silent LRU eviction, a **cookie-attribute audit** with
  `SameSite=Strict` on all four auth cookies plus a same-site `/auth/bounce` route, and a **strict
  token endpoint** (`refresh` fail-closed, session-keyed).
- **Out of scope here:** idle-family expiry (`SESSION_IDLE_MAX_DAYS`), a `GET /api/auth/devices`
  surface, absolute family-lifetime caps, device fingerprinting / DPoP / mTLS, a SIEM pipeline,
  phone-as-sign-in, SMS password reset, **L12** (password policy), **SP3**, **SP4**.

> The SP2 spec (§11, decision D1) gives **each sub-phase its own plan**. This is the plan for **2d**.
> Predecessor: `docs/plans/2026-12-04-identity-hardening-2c.md` (shipped, commit `02d2536`). 2d is
> **code + one additive migration**: it consumes the `login_stepup` purpose and
> `auth_verification_codes` table that 2b shipped, and the `phone_verified_at` column that 2c shipped.

## Deviations & clarifications from the 2d spec (recorded)

- **A new `src/modules/identity/domain/auth-hash.ts` owns `hashOpaqueToken`.** The spec (§6.2) says
  `auth-devices.ts` must "reuse the existing sha256 helper". That helper currently lives in the
  **application** layer (`auth-service.ts`), which the domain layer must not import. 2d therefore moves
  the helper into the domain (`auth-hash.ts`) and both `auth-devices.ts` and `auth-service.ts` import it,
  keeping the hash single-sourced. This is one extra file beyond the spec's §8 map (two new domain
  files, `auth-hash.ts` and `auth-devices.ts`).
- **`maskDestination` lives in `auth-devices.ts`.** The spec (§6.5) delegates it to "a small
  identity-domain helper" without naming a file; it is placed beside the other 2d domain helpers.
- **A password *change* keeps the acting family and device.** The spec (§6.3, D-8) says password change
  revokes "every" family and deletes "the user's `auth_devices` rows". Taken literally that signs the
  acting member out mid-change and breaks the existing `changePassword(actor, currentSessionId, …)`
  contract. 2d revokes **every other** family (`password_change`) and deletes **every other** device,
  keeping the acting session's family and device so the member stays signed in while every other device
  must step up. A password **reset** (no acting session) revokes **every** family (`password_reset`) and
  deletes **every** device, exactly as the spec says.
- **`AuthSessionRecord.familyId` and `lastSeenAt` are required.** The migration makes `family_id` and
  `last_seen_at` `not null`, so the record type matches. Two existing test helpers that fabricate
  sessions (`makeSession` in `tests/unit/security.test.ts`, `extraSession` in
  `tests/integration/security-routes.test.ts`) are updated to supply `familyId`.
- **`loginUser` returns a discriminated `LoginResult`.** The spec (§6.5, D-14) requires the step-up
  branch. Consumers that read `.user` / `.tokens` (the login route, `tests/unit/auth-service.test.ts`,
  `tests/unit/security.test.ts`) are updated to narrow on `status`.
- **`verifyEmail` now needs the caller's session id** so it can rotate in-lineage (D-11) instead of
  forking; the `verify-email/confirm` route passes `actor.sessionId`.
- **The migration also exports a retention constant.** The spec (§6.1) requires the maintenance job to
  retain rotated/revoked `auth_sessions` rows for ≥30 days; `20261203220000_schedule_pg_cron_maintenance.cjs`
  gains a documented `SESSION_ROW_RETENTION_DAYS = 30` export (the existing job only VACUUMs and reports,
  so the requirement is "never prune early", recorded as an explicit constant).
- **The register route also threads the device, and the session-revoke route needs no change.** Task 8
  carries both the login branch **and** the register-route device threading (a successful registration
  mints a session, so it must register the device on the same path as login) so that its own Step 4 run
  is green — the two cannot be split without leaving Task 8's verification failing. Conversely, the
  device-forgetting on sign-out lives inside Task 5's `revokeSession` service, so
  `app/api/auth/sessions/[id]/route.ts` is **unchanged** in 2d.

## Global constraints

1. **No backward-compatibility shims.** Okkhor has no external API consumers (2d spec §3). Existing
   routes change in place; no deprecated aliases are kept.
2. **The repository will not typecheck mid-flight.** 2d changes a domain type (`AuthSessionRecord`),
   the `AuthRepository` interface, and the auth cookies — like 2b, the tree only typechecks once the
   type surface and its consumers have all landed. Each task's **focused** verification is therefore
   `npx vitest run <the files named in that task>` (vitest does not typecheck); the **full gate** —
   `npm run typecheck && npm run lint && npm test` (plus `npm run test:postgres`) — runs once in
   **Task 13** and is the first whole-tree typecheck.
3. **Sequential execution.** Tasks are ordered; later tasks depend on earlier ones (see the table).
4. **Commit after every task.** Conventional commit, e.g.
   `feat(identity): add the identity devices and session families migration (2d)`.
5. **Bilingual parity.** Every new `identity.stepUp.*` key is added to **both** `en` and `bn` catalogs
   in the same edit; `tests/unit/i18n.test.ts` fails otherwise.
6. **No raw contact point is ever echoed.** The step-up screen names destinations only through
   `maskDestination`; the service returns masked values, never the raw email or number.

## Decomposition

| # | Title | Owner | Files (created/modified) | Depends on |
|---|-------|-------|--------------------------|-----------|
| 1 | Migration — device table + session-family columns | code-implementer | create `migrations/20261204130000_identity_devices_and_session_families.cjs`; edit `migrations/20261203220000_schedule_pg_cron_maintenance.cjs`; create `tests/unit/identity-devices-migration.test.ts` | — |
| 2 | Domain — config, types, hash, devices, JWT, schemas | code-implementer | `src/modules/identity/domain/auth-config.ts`, `auth-types.ts`, `auth-jwt.ts`; create `auth-hash.ts`, `auth-devices.ts`; `auth-schemas.ts`; create `tests/unit/auth-devices.test.ts` | 1 |
| 3 | Infrastructure — memory store (device map + CAS rotation) | code-implementer | `src/modules/identity/infrastructure/auth-store.ts`; extend `tests/unit/auth-store.test.ts` | 2 |
| 4 | Infrastructure — Postgres repository | code-implementer | `src/modules/identity/infrastructure/postgres-auth-repository.ts`; `tests/postgres/postgres-repositories.test.ts` | 3 |
| 5 | Application — session families, step-up, cap, verifyEmail, password | code-implementer | `src/modules/identity/application/auth-service.ts`; create `tests/unit/auth-session-rotation.test.ts`; `tests/unit/auth-service.test.ts`, `tests/unit/security.test.ts` | 4 |
| 6 | Application — rate limit (refresh fail-closed + step-up scopes) | code-implementer | `src/modules/identity/application/auth-rate-limit.ts`; `tests/unit/auth-rate-limit.test.ts` | 5 |
| 7 | API — auth-http cookie hardening | code-implementer | `src/modules/identity/api/auth-http.ts`; create `tests/unit/auth-http.test.ts` | 6 |
| 8 | Routes — login branch + step-up confirm/request + register device | code-implementer | `app/api/auth/login/route.ts`, `app/api/auth/register/route.ts`; create `app/api/auth/login/step-up/route.ts`, `app/api/auth/login/step-up/request/route.ts`; create `tests/integration/auth-login-stepup.test.ts`; `tests/integration/auth-routes.test.ts` | 7 |
| 9 | Routes — refresh re-key + verify-email session threading | code-implementer | `app/api/auth/refresh/route.ts`, `app/api/auth/verify-email/confirm/route.ts`; create `tests/integration/auth-refresh-reuse.test.ts`; `tests/integration/security-routes.test.ts` | 8 |
| 10 | Middleware + bounce page | code-implementer | `middleware.ts`; create `app/(okhor)/auth/bounce/page.tsx`; `tests/integration/auth-middleware.test.ts`; create `tests/integration/auth-bounce.test.ts` | 9 |
| 11 | Client & i18n — session client + step-up catalog | code-implementer | `src/modules/identity/client/session-client.ts`, `src/modules/experience/i18n/messages/{en,bn}/identity.ts`; `tests/unit/session-client.test.ts`, `tests/unit/i18n.test.ts` | 10 |
| 12 | UI — step-up panel/page, credential panel, workbench, admin labels | code-implementer | create `src/modules/identity/ui/step-up-panel.tsx`, `app/(okhor)/auth/step-up/page.tsx`; `src/modules/identity/ui/credential-auth-panel.tsx`, `ui/security-workbench.tsx`, `app/admin/settings/page.tsx`; create `tests/integration/step-up-panel.test.tsx` | 11 |
| 13 | Final verification gate | code-implementer | — | all |

---

## Task 1 — Migration: device table + session-family columns

Owner: `code-implementer`. Files: create
`migrations/20261204130000_identity_devices_and_session_families.cjs`; edit
`migrations/20261203220000_schedule_pg_cron_maintenance.cjs`; create
`tests/unit/identity-devices-migration.test.ts`.

Depends on: nothing.

### Step 1 — Write the failing test

Create `tests/unit/identity-devices-migration.test.ts`:

```ts
import { createRequire } from "node:module";

type MigrationPgm = {
  addColumns: (table: string, columns: Record<string, unknown>) => void;
  alterColumn: (table: string, column: string, options: unknown) => void;
  createIndex: (table: string, column: string | string[], options?: unknown) => void;
  dropIndex: (table: string, column: string | string[], options?: unknown) => void;
  createTable: (table: string, columns: Record<string, unknown>) => void;
  addConstraint: (table: string, name: string, constraint: unknown) => void;
  dropTable: (table: string) => void;
  dropColumns: (table: string, columns: string[]) => void;
  sql: (statement: string) => void;
};

const require = createRequire(import.meta.url);
const migration = require(
  "../../migrations/20261204130000_identity_devices_and_session_families.cjs",
) as { up: (pgm: MigrationPgm) => void; down: (pgm: MigrationPgm) => void };
const maintenance = require(
  "../../migrations/20261203220000_schedule_pg_cron_maintenance.cjs",
) as { SESSION_ROW_RETENTION_DAYS?: number };

function makePgm() {
  const events: string[] = [];
  const pgm: MigrationPgm = {
    addColumns: (table, columns) =>
      events.push(`addColumns:${table}:${Object.keys(columns).sort().join(",")}`),
    alterColumn: (table, column) => events.push(`alterColumn:${table}:${column}`),
    createIndex: (table, column, options) =>
      events.push(`createIndex:${table}:${String(column)}:${(options as { name?: string })?.name ?? ""}`),
    dropIndex: (table, column, options) =>
      events.push(`dropIndex:${table}:${String(column)}:${(options as { name?: string })?.name ?? ""}`),
    createTable: (table) => events.push(`createTable:${table}`),
    addConstraint: (table, name, constraint) => {
      events.push(`addConstraint:${table}:${name}`);
      const unique = (constraint as { unique?: string[] })?.unique;
      if (unique) {
        events.push(`addConstraintUnique:${table}:(${unique.join(", ")})`);
      }
    },
    dropTable: (table) => events.push(`dropTable:${table}`),
    dropColumns: (table) => events.push(`dropColumns:${table}`),
    sql: (statement) => events.push(`sql:${statement}`),
  };
  return { pgm, events };
}

describe("identity devices & session families migration", () => {
  it("adds the session-family columns and creates auth_devices", () => {
    const { pgm, events } = makePgm();

    migration.up(pgm);

    expect(events).toContain(
      "addColumns:auth_sessions:device_id,family_id,last_seen_at,parent_session_id,revoke_reason,rotated_at",
    );
    expect(events).toContain("createTable:auth_devices");
    expect(events).toContain("createIndex:auth_sessions:family_id:auth_sessions_family_id_idx");
    expect(events).toContain("addConstraint:auth_devices:auth_devices_user_id_device_hash_key");
    expect(events.some((event) => event.includes("(user_id, device_hash)"))).toBe(true);
    expect(events.some((event) => event.includes("family_id = id"))).toBe(true);
  });

  it("reverses cleanly", () => {
    const { pgm, events } = makePgm();

    migration.down(pgm);

    expect(events).toContain("dropTable:auth_devices");
    expect(events).toContain("dropIndex:auth_sessions:family_id:auth_sessions_family_id_idx");
    expect(events).toContain("dropColumns:auth_sessions");
  });

  it("retains rotated and revoked sessions for at least 30 days", () => {
    expect(maintenance.SESSION_ROW_RETENTION_DAYS).toBeGreaterThanOrEqual(30);
  });
});
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/identity-devices-migration.test.ts
```

Expected: the file fails to collect — `20261204130000_identity_devices_and_session_families.cjs` does
not exist, and `SESSION_ROW_RETENTION_DAYS` is not exported yet.

### Step 3 — Implement

Create `migrations/20261204130000_identity_devices_and_session_families.cjs`:

```js
/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumns("auth_sessions", {
    family_id: { type: "text" },
    parent_session_id: { type: "text" },
    rotated_at: { type: "text" },
    last_seen_at: { type: "text" },
    revoke_reason: { type: "text" },
    device_id: { type: "text" },
  });

  // Backfill so the two non-null columns are safe on existing rows: each legacy row is its own family
  // root, and its last-seen instant is its creation instant.
  pgm.sql("UPDATE auth_sessions SET family_id = id WHERE family_id IS NULL");
  pgm.sql("UPDATE auth_sessions SET last_seen_at = created_at WHERE last_seen_at IS NULL");

  pgm.alterColumn("auth_sessions", "family_id", { notNull: true });
  pgm.alterColumn("auth_sessions", "last_seen_at", { notNull: true });

  pgm.createIndex("auth_sessions", "family_id", { name: "auth_sessions_family_id_idx" });

  pgm.createTable("auth_devices", {
    id: { type: "text", primaryKey: true },
    user_id: {
      type: "text",
      notNull: true,
      references: "auth_users(id)",
      onDelete: "CASCADE",
    },
    device_hash: { type: "text", notNull: true },
    created_at: { type: "text", notNull: true },
    last_seen_at: { type: "text", notNull: true },
  });

  pgm.addConstraint("auth_devices", "auth_devices_user_id_device_hash_key", {
    unique: ["user_id", "device_hash"],
  });

  pgm.sql(
    "DO $$ BEGIN IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'okkhor_app') THEN GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE auth_devices TO okkhor_app; END IF; END $$;",
  );
  pgm.sql("ALTER TABLE auth_devices ENABLE ROW LEVEL SECURITY");
  pgm.sql(
    'CREATE POLICY "auth_devices_app_all" ON auth_devices FOR ALL USING (true) WITH CHECK (true)',
  );
};

exports.down = (pgm) => {
  pgm.sql('DROP POLICY IF EXISTS "auth_devices_app_all" ON auth_devices');
  pgm.dropTable("auth_devices");
  pgm.dropIndex("auth_sessions", "family_id", { name: "auth_sessions_family_id_idx" });
  pgm.dropColumns("auth_sessions", [
    "family_id",
    "parent_session_id",
    "rotated_at",
    "last_seen_at",
    "revoke_reason",
    "device_id",
  ]);
};
```

In `migrations/20261203220000_schedule_pg_cron_maintenance.cjs`, add an exported constant just below the
`/* eslint-disable camelcase */` banner (this file only VACUUMs and reports, so the requirement is
"never prune early" — recorded as an explicit, documented number):

```js
// (2d) Refresh-token reuse detection must still find rotated/revoked `auth_sessions` rows, so this
// job must retain them for at least this long. No scheduled statement here deletes those rows; the
// weekly report only reads them.
exports.SESSION_ROW_RETENTION_DAYS = 30;
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/identity-devices-migration.test.ts
```

Expected: 3 passing.

### Step 5 — Commit

```bash
git add migrations/20261204130000_identity_devices_and_session_families.cjs migrations/20261203220000_schedule_pg_cron_maintenance.cjs tests/unit/identity-devices-migration.test.ts
git commit -m "feat(identity): add the identity devices and session families migration (2d)"
```

---

## Task 2 — Domain: config, types, hash, devices, JWT, schemas

Owner: `code-implementer`. Files: `src/modules/identity/domain/auth-config.ts`,
`src/modules/identity/domain/auth-types.ts`, `src/modules/identity/domain/auth-jwt.ts`; create
`src/modules/identity/domain/auth-hash.ts`, `src/modules/identity/domain/auth-devices.ts`;
`src/modules/identity/domain/auth-schemas.ts`; create `tests/unit/auth-devices.test.ts`.

Depends on: Task 1 (nothing at runtime, but it is the first task of the layer onion).

### Step 1 — Write the failing test

Create `tests/unit/auth-devices.test.ts`:

```ts
// @vitest-environment node
import {
  generateDeviceId,
  hashDeviceId,
  maskDestination,
} from "@/src/modules/identity/domain/auth-devices";
import { signStepUpToken, verifyStepUpToken } from "@/src/modules/identity/domain/auth-jwt";
import { loginStepUpConfirmSchema } from "@/src/modules/identity/domain/auth-schemas";

describe("device helpers", () => {
  it("hashes a device id with sha256 hex, deterministically", () => {
    expect(hashDeviceId("device-abc")).toBe(hashDeviceId("device-abc"));
    expect(hashDeviceId("device-abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDeviceId("device-abc")).not.toBe("device-abc");
  });

  it("generates a distinct opaque 256-bit base64url device id", () => {
    const id = generateDeviceId();

    expect(generateDeviceId()).not.toBe(id);
    expect(Buffer.from(id, "base64url")).toHaveLength(32);
  });

  it("masks an email and a phone number without echoing the raw value", () => {
    expect(maskDestination("ahsan@example.com")).toBe("a•••@example.com");
    expect(maskDestination("+8801712345678")).toBe("••••5678");
  });
});

describe("step-up token", () => {
  it("round-trips the user id", async () => {
    const token = await signStepUpToken("user-1");

    await expect(verifyStepUpToken(token)).resolves.toEqual({ userId: "user-1" });
  });

  it("rejects a value that is not a signed step-up token", async () => {
    await expect(verifyStepUpToken("not-a-token")).rejects.toBeDefined();
  });
});

describe("login step-up confirm schema", () => {
  it("accepts exactly six digits and rejects anything else", () => {
    expect(loginStepUpConfirmSchema.parse({ code: "123456" })).toEqual({ code: "123456" });
    expect(loginStepUpConfirmSchema.safeParse({ code: "12345" }).success).toBe(false);
    expect(loginStepUpConfirmSchema.safeParse({ code: "abcdef" }).success).toBe(false);
  });
});
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/auth-devices.test.ts
```

Expected: the file fails to collect — `auth-devices.ts` and `auth-hash.ts` do not exist, and
`loginStepUpConfirmSchema` is not exported yet.

### Step 3 — Implement

Create `src/modules/identity/domain/auth-hash.ts`:

```ts
import { createHash } from "node:crypto";

/**
 * The single hashing convention for opaque secrets at rest — verification codes, refresh tokens, and
 * device ids. sha256 hex; the raw value is never persisted.
 */
export function hashOpaqueToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
```

Create `src/modules/identity/domain/auth-devices.ts`:

```ts
import { randomBytes } from "node:crypto";

import { hashOpaqueToken } from "@/src/modules/identity/domain/auth-hash";

/** Hashes a raw device-cookie value for storage (2d §6.2); the raw value is never persisted. */
export function hashDeviceId(raw: string): string {
  return hashOpaqueToken(raw);
}

/** Generates a fresh opaque device id (256 bits, base64url) for the `okkhor_device` cookie. */
export function generateDeviceId(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Masks a contact point for display, so the step-up screen names where a code went without echoing the
 * raw value (2d §6.5). `ahsan@example.com` becomes `a•••@example.com`; `+8801712345678` becomes
 * `••••5678`.
 */
export function maskDestination(value: string): string {
  const at = value.indexOf("@");

  if (at > 0) {
    return `${value.slice(0, 1)}•••${value.slice(at)}`;
  }

  const digits = value.replace(/\D/g, "");
  return digits.length >= 4 ? `••••${digits.slice(-4)}` : "••••";
}
```

In `src/modules/identity/domain/auth-config.ts`, append after `PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS`
(currently line 10, before `MIN_PRODUCTION_SECRET_LENGTH`):

```ts
export const DEVICE_TOKEN_COOKIE = "okkhor_device";
export const STEPUP_TOKEN_COOKIE = "okkhor_stepup";
export const DEVICE_TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;
export const LOGIN_STEPUP_MAX_AGE_SECONDS = 600;
export const LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS = 60;

function readPositiveInt(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Cap on a member's live session families; an account holding `admin` uses the smaller admin cap. */
export const MAX_ACTIVE_SESSIONS = readPositiveInt("AUTH_MAX_ACTIVE_SESSIONS", 10);
export const MAX_ACTIVE_SESSIONS_ADMIN = readPositiveInt("AUTH_MAX_ACTIVE_SESSIONS_ADMIN", 5);
export const MAX_REMEMBERED_DEVICES = 20;
```

In `src/modules/identity/domain/auth-types.ts`, add the revoke-reason union and the device record, and
extend three existing types. Add the union just above `AuthSessionRecord` (currently line 59):

```ts
export type SessionRevokeReason =
  | "logout"
  | "password_change"
  | "password_reset"
  | "family_reuse"
  | "cap_evicted"
  | "admin_revoke"
  | "device_revoke";
```

Replace `AuthSessionRecord` (currently lines 59–66) with:

```ts
export type AuthSessionRecord = {
  id: string;
  userId: string;
  familyId: string;
  parentSessionId?: string;
  deviceId?: string;
  refreshTokenHash: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  rotatedAt?: string;
  revokedAt?: string;
  revokeReason?: SessionRevokeReason;
};
```

Add `AuthDeviceRecord` immediately below the session record:

```ts
export type AuthDeviceRecord = {
  id: string;
  userId: string;
  deviceHash: string;
  createdAt: string;
  lastSeenAt: string;
};
```

Extend `ActiveSessionSummary` (currently lines 73–78) with `lastSeenAt`:

```ts
export type ActiveSessionSummary = {
  id: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt?: string;
  isCurrent: boolean;
};
```

Extend `RefreshTokenClaims` (currently lines 118–122) with `deviceId`:

```ts
export type RefreshTokenClaims = {
  sub: string;
  sessionId: string;
  deviceId?: string;
  type: "refresh";
};
```

Append the seven new methods to the `AuthRepository` interface (currently ending at `updateVerificationCode`,
line 160):

```ts
  rotateSession(session: AuthSessionRecord): Promise<boolean>;
  revokeSessionsByFamilyId(familyId: string, reason: SessionRevokeReason): Promise<void>;
  getDeviceByUserAndHash(userId: string, deviceHash: string): Promise<AuthDeviceRecord | undefined>;
  getDeviceById(id: string): Promise<AuthDeviceRecord | undefined>;
  createDevice(record: AuthDeviceRecord): Promise<void>;
  touchDevice(id: string, lastSeenAt: string): Promise<void>;
  deleteDevice(id: string): Promise<void>;
  deleteDevicesByUserId(userId: string, exceptDeviceId?: string): Promise<void>;
```

Extend `AuthStore` (currently lines 124–130) with the device map:

```ts
export type AuthStore = {
  usersById: Map<string, UserRecord>;
  usersByEmail: Map<string, string>;
  usersByPhone: Map<string, string>;
  sessionsById: Map<string, AuthSessionRecord>;
  verificationCodeById: Map<string, VerificationCodeRecord>;
  devicesById: Map<string, AuthDeviceRecord>;
};
```

In `src/modules/identity/domain/auth-jwt.ts`, add `LOGIN_STEPUP_MAX_AGE_SECONDS` to the `auth-config`
import and replace `signRefreshToken` (currently lines 31–44) so it can carry the bound device:

```ts
export async function signRefreshToken(
  userId: string,
  sessionId: string,
  deviceId?: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    jwt.sign(
      { sessionId, deviceId, type: "refresh" },
      getAuthSecret(),
      { algorithm: "HS256", subject: userId, expiresIn: REFRESH_TOKEN_MAX_AGE_SECONDS },
      (error, token) => {
        if (error || !token) {
          reject(error ?? new Error("Could not sign the refresh token."));
          return;
        }

        resolve(token);
      },
    );
  });
}
```

Add the step-up sign/verify pair immediately after `verifyRefreshToken` (currently ending at line 83):

```ts
const STEPUP_TOKEN_TYPE = "stepup";

/** Mints the short-lived step-up handle (2d §6.2, D-2): a signed JWT carrying only the user id. */
export async function signStepUpToken(userId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    jwt.sign(
      { type: STEPUP_TOKEN_TYPE },
      getAuthSecret(),
      { algorithm: "HS256", subject: userId, expiresIn: LOGIN_STEPUP_MAX_AGE_SECONDS },
      (error, token) => {
        if (error || !token) {
          reject(error ?? new Error("Could not sign the step-up token."));
          return;
        }

        resolve(token);
      },
    );
  });
}

/** Verifies the step-up handle and returns its subject; throws on a bad signature, expiry, or type. */
export async function verifyStepUpToken(token: string): Promise<{ userId: string }> {
  const { payload } = await jwtVerify(token, getAuthSecretKey(), { algorithms: ["HS256"] });

  if (payload.type !== STEPUP_TOKEN_TYPE || typeof payload.sub !== "string") {
    throw new Error("Invalid step-up token.");
  }

  return { userId: payload.sub };
}
```

In `src/modules/identity/domain/auth-schemas.ts`, add the step-up confirm schema after
`phoneVerificationConfirmSchema` (currently ending at line 128):

```ts
/**
 * The step-up confirm behind `POST /api/auth/login/step-up` (2d §6.5): the 6-digit `login_stepup` code.
 * The account comes from the signed step-up handle, never the body.
 */
export const loginStepUpConfirmSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${VERIFICATION_CODE_LENGTH}}$`),
      `Enter the ${VERIFICATION_CODE_LENGTH}-digit verification code.`,
    ),
});
```

Append the type to the type-export block at the bottom of the file (after `PhoneVerificationConfirmInput`,
currently line 182):

```ts
export type LoginStepUpConfirmInput = z.infer<typeof loginStepUpConfirmSchema>;
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/auth-devices.test.ts
```

Expected: 5 passing.

### Step 5 — Commit

```bash
git add src/modules/identity/domain/auth-config.ts src/modules/identity/domain/auth-types.ts src/modules/identity/domain/auth-jwt.ts src/modules/identity/domain/auth-hash.ts src/modules/identity/domain/auth-devices.ts src/modules/identity/domain/auth-schemas.ts tests/unit/auth-devices.test.ts
git commit -m "feat(identity): add the device, family, and step-up domain primitives (2d)"
```

---

## Task 3 — Infrastructure: memory store (device map + CAS rotation)

Owner: `code-implementer`. Files: `src/modules/identity/infrastructure/auth-store.ts`; extend
`tests/unit/auth-store.test.ts`.

Depends on: Task 2 (`AuthStore.devicesById`, `AuthRepository` methods, `AuthDeviceRecord`).

### Step 1 — Write the failing test

`tests/unit/auth-store.test.ts` **already exists** (six cases covering user lookup, email re-indexing,
and verification codes). Add the two new type imports to the existing `auth-types` import (currently
line 3) and add the new `AuthDeviceRecord`/`AuthSessionRecord` types, then append this second block,
which exercises the new session/device surface:

```ts
import type {
  AuthDeviceRecord,
  AuthSessionRecord,
} from "@/src/modules/identity/domain/auth-types";
import {
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";

function session(
  overrides: Partial<AuthSessionRecord> & { id: string; userId: string },
): AuthSessionRecord {
  return {
    familyId: overrides.id,
    refreshTokenHash: "hash",
    createdAt: "2026-01-01T00:00:00.000Z",
    lastSeenAt: "2026-01-01T00:00:00.000Z",
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    ...overrides,
  };
}

describe("memory auth repository — sessions & devices", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("rotates a live session exactly once (compare-and-set)", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createSession(session({ id: "s-1", userId: "u-1" }));

    const live = (await repository.getSessionById("s-1"))!;
    live.rotatedAt = new Date().toISOString();

    await expect(repository.rotateSession(live)).resolves.toBe(true);
    await expect(repository.rotateSession(live)).resolves.toBe(false);
  });

  it("refuses to rotate a revoked session", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createSession(
      session({ id: "s-2", userId: "u-1", revokedAt: new Date().toISOString() }),
    );

    const revoked = (await repository.getSessionById("s-2"))!;
    revoked.rotatedAt = new Date().toISOString();

    await expect(repository.rotateSession(revoked)).resolves.toBe(false);
  });

  it("revokes every live row in a family and leaves dead rows untouched", async () => {
    const repository = getMemoryAuthRepository();
    await repository.createSession(session({ id: "s-3", userId: "u-1", familyId: "f-1" }));
    await repository.createSession(
      session({
        id: "s-4",
        userId: "u-1",
        familyId: "f-1",
        revokedAt: new Date().toISOString(),
      }),
    );

    await repository.revokeSessionsByFamilyId("f-1", "family_reuse");

    const live = (await repository.getSessionById("s-3"))!;
    expect(live.revokedAt).toBeTruthy();
    expect(live.revokeReason).toBe("family_reuse");
    expect((await repository.getSessionById("s-4"))!.revokeReason).toBeUndefined();
  });

  it("stores, finds, touches, and deletes devices", async () => {
    const repository = getMemoryAuthRepository();
    const device: AuthDeviceRecord = {
      id: "d-1",
      userId: "u-1",
      deviceHash: "h-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      lastSeenAt: "2026-01-01T00:00:00.000Z",
    };

    await repository.createDevice(device);

    expect(await repository.getDeviceById("d-1")).toEqual(device);
    expect(await repository.getDeviceByUserAndHash("u-1", "h-1")).toEqual(device);
    expect(await repository.getDeviceByUserAndHash("u-1", "other")).toBeUndefined();

    await repository.touchDevice("d-1", "2026-02-02T00:00:00.000Z");
    expect((await repository.getDeviceById("d-1"))!.lastSeenAt).toBe("2026-02-02T00:00:00.000Z");

    await repository.deleteDevice("d-1");
    expect(await repository.getDeviceById("d-1")).toBeUndefined();
  });
});
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/auth-store.test.ts
```

Expected: the file fails — `createMemoryAuthRepository()` does not implement `rotateSession`,
`revokeSessionsByFamilyId`, or the device methods, so every call throws `is not a function`.

### Step 3 — Implement

In `src/modules/identity/infrastructure/auth-store.ts`, add the device map to `createStore` (currently
lines 13–21):

```ts
function createStore(): AuthStore {
  return {
    usersById: new Map(),
    usersByEmail: new Map(),
    usersByPhone: new Map(),
    sessionsById: new Map(),
    verificationCodeById: new Map(),
    devicesById: new Map(),
  };
}
```

Add the seven methods to the object returned by `createMemoryAuthRepository` (currently lines 37–124),
immediately after `updateSession`. The `rotateSession` body performs the guard **synchronously** (no
`await` before the check-and-set), so it cannot interleave:

```ts
    rotateSession: async (record) => {
      const current = store.sessionsById.get(record.id);

      if (!current || current.rotatedAt || current.revokedAt) {
        return false;
      }

      current.rotatedAt = record.rotatedAt;
      current.lastSeenAt = record.lastSeenAt;
      return true;
    },
    revokeSessionsByFamilyId: async (familyId, reason) => {
      const now = new Date().toISOString();

      for (const record of store.sessionsById.values()) {
        if (record.familyId === familyId && !record.revokedAt) {
          record.revokedAt = now;
          record.revokeReason = reason;
        }
      }
    },
    getDeviceByUserAndHash: async (userId, deviceHash) =>
      Array.from(store.devicesById.values()).find(
        (device) => device.userId === userId && device.deviceHash === deviceHash,
      ),
    getDeviceById: async (id) => store.devicesById.get(id),
    createDevice: async (record) => {
      store.devicesById.set(record.id, { ...record });
    },
    touchDevice: async (id, lastSeenAt) => {
      const device = store.devicesById.get(id);

      if (device) {
        device.lastSeenAt = lastSeenAt;
      }
    },
    deleteDevice: async (id) => {
      store.devicesById.delete(id);
    },
    deleteDevicesByUserId: async (userId, exceptDeviceId) => {
      for (const [id, device] of store.devicesById.entries()) {
        if (device.userId === userId && id !== exceptDeviceId) {
          store.devicesById.delete(id);
        }
      }
    },
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/auth-store.test.ts
```

Expected: 10 passing (the six existing cases plus the four new ones).

### Step 5 — Commit

```bash
git add src/modules/identity/infrastructure/auth-store.ts tests/unit/auth-store.test.ts
git commit -m "feat(identity): add the device map and CAS rotation to the memory store (2d)"
```

---

## Task 4 — Infrastructure: Postgres repository

Owner: `code-implementer`. Files: `src/modules/identity/infrastructure/postgres-auth-repository.ts`;
`tests/postgres/postgres-repositories.test.ts`.

Depends on: Task 3 (the memory implementation is the behavioural reference).

### Step 1 — Write the failing test

`tests/postgres/postgres-repositories.test.ts` runs only where `DATABASE_URL` is set. Extend its
`afterAll` cleanup (currently lines 27–36) so the new child table is emptied before its parent, and add
one case that round-trips a session family and a device:

```ts
  afterAll(async () => {
    if (!HAS_POSTGRES) {
      return;
    }

    const pool = getPool();
    await pool.query("DELETE FROM auth_verification_codes");
    await pool.query("DELETE FROM auth_devices");
    await pool.query("DELETE FROM auth_sessions");
    await pool.query("DELETE FROM auth_users");
  });
```

```ts
  it("round-trips a session family and a bound device", async () => {
    const repository = getPostgresAuthRepository();
    const now = new Date().toISOString();
    const user = await repository.createUser({
      id: "pg-user-1",
      email: "pg-family@example.com",
      displayName: "PG Family",
      passwordHash: "x",
      roles: ["learner"],
      locale: "bn-BD",
      createdAt: now,
      updatedAt: now,
    });

    await repository.createDevice({
      id: "pg-device-1",
      userId: user.id,
      deviceHash: "pg-hash-1",
      createdAt: now,
      lastSeenAt: now,
    });

    await repository.createSession({
      id: "pg-session-1",
      userId: user.id,
      familyId: "pg-family-1",
      deviceId: "pg-device-1",
      refreshTokenHash: "pg-token-hash",
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    const loaded = await repository.getSessionById("pg-session-1");
    expect(loaded?.familyId).toBe("pg-family-1");
    expect(loaded?.deviceId).toBe("pg-device-1");

    const live = (await repository.getSessionById("pg-session-1"))!;
    live.rotatedAt = new Date().toISOString();
    await expect(repository.rotateSession(live)).resolves.toBe(true);
    await expect(repository.rotateSession(live)).resolves.toBe(false);

    await repository.createSession({
      id: "pg-session-2",
      userId: user.id,
      familyId: "pg-family-1",
      parentSessionId: "pg-session-1",
      refreshTokenHash: "pg-token-hash-2",
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    await repository.revokeSessionsByFamilyId("pg-family-1", "family_reuse");
    expect((await repository.getSessionById("pg-session-2"))?.revokeReason).toBe("family_reuse");

    expect(await repository.getDeviceByUserAndHash(user.id, "pg-hash-1")).toBeDefined();
    await repository.deleteDevice("pg-device-1");
    expect(await repository.getDeviceById("pg-device-1")).toBeUndefined();
  });
```

### Step 2 — Run and watch it fail

```bash
npm run test:postgres
```

Expected: with `DATABASE_URL` set, the new case fails — `auth_devices` does not exist (until the
migration is applied) and the repository methods are not implemented. Without a database the whole file
auto-skips.

### Step 3 — Implement

In `src/modules/identity/infrastructure/postgres-auth-repository.ts`, extend the row type and mapper.
Replace `PostgresSessionRow` (currently lines 29–36) with:

```ts
type PostgresSessionRow = {
  id: string;
  user_id: string;
  family_id: string;
  parent_session_id: string | null;
  device_id: string | null;
  refresh_token_hash: string;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  rotated_at: string | null;
  revoked_at: string | null;
  revoke_reason: string | null;
};

type PostgresDeviceRow = {
  id: string;
  user_id: string;
  device_hash: string;
  created_at: string;
  last_seen_at: string;
};
```

Replace `mapSessionRow` (currently lines 71–80) with:

```ts
function mapSessionRow(row: PostgresSessionRow): AuthSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    familyId: row.family_id,
    parentSessionId: row.parent_session_id ?? undefined,
    deviceId: row.device_id ?? undefined,
    refreshTokenHash: row.refresh_token_hash,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    expiresAt: row.expires_at,
    rotatedAt: row.rotated_at ?? undefined,
    revokedAt: row.revoked_at ?? undefined,
    revokeReason: (row.revoke_reason ?? undefined) as SessionRevokeReason | undefined,
  };
}

function mapDeviceRow(row: PostgresDeviceRow): AuthDeviceRecord {
  return {
    id: row.id,
    userId: row.user_id,
    deviceHash: row.device_hash,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  };
}
```

Add `AuthDeviceRecord` and `SessionRevokeReason` to the `auth-types` import. Replace the session
`INSERT`/`UPDATE` (currently lines 220–248) so the new columns are written and read, and add the family
and device methods alongside them:

```ts
    createSession: async (record) => {
      await pool.query(
        `INSERT INTO auth_sessions (id, user_id, family_id, parent_session_id, device_id, refresh_token_hash, created_at, last_seen_at, expires_at, rotated_at, revoked_at, revoke_reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          record.id,
          record.userId,
          record.familyId,
          record.parentSessionId ?? null,
          record.deviceId ?? null,
          record.refreshTokenHash,
          record.createdAt,
          record.lastSeenAt,
          record.expiresAt,
          record.rotatedAt ?? null,
          record.revokedAt ?? null,
          record.revokeReason ?? null,
        ],
      );
    },
    updateSession: async (record) => {
      await pool.query(
        `UPDATE auth_sessions
         SET refresh_token_hash = $2, last_seen_at = $3, expires_at = $4, rotated_at = $5, revoked_at = $6, revoke_reason = $7
         WHERE id = $1`,
        [
          record.id,
          record.refreshTokenHash,
          record.lastSeenAt,
          record.expiresAt,
          record.rotatedAt ?? null,
          record.revokedAt ?? null,
          record.revokeReason ?? null,
        ],
      );
    },
    rotateSession: async (record) => {
      const result = await pool.query(
        `UPDATE auth_sessions
         SET rotated_at = $2, last_seen_at = $3
         WHERE id = $1 AND rotated_at IS NULL AND revoked_at IS NULL`,
        [record.id, record.rotatedAt ?? null, record.lastSeenAt],
      );

      return (result.rowCount ?? 0) > 0;
    },
    revokeSessionsByFamilyId: async (familyId, reason) => {
      await pool.query(
        `UPDATE auth_sessions
         SET revoked_at = now()::text, revoke_reason = $2
         WHERE family_id = $1 AND revoked_at IS NULL`,
        [familyId, reason],
      );
    },
    getDeviceByUserAndHash: async (userId, deviceHash) => {
      const result = await pool.query<PostgresDeviceRow>(
        "SELECT * FROM auth_devices WHERE user_id = $1 AND device_hash = $2",
        [userId, deviceHash],
      );
      const row = result.rows[0];
      return row ? mapDeviceRow(row) : undefined;
    },
    getDeviceById: async (id) => {
      const result = await pool.query<PostgresDeviceRow>(
        "SELECT * FROM auth_devices WHERE id = $1",
        [id],
      );
      const row = result.rows[0];
      return row ? mapDeviceRow(row) : undefined;
    },
    createDevice: async (record) => {
      await pool.query(
        `INSERT INTO auth_devices (id, user_id, device_hash, created_at, last_seen_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [record.id, record.userId, record.deviceHash, record.createdAt, record.lastSeenAt],
      );
    },
    touchDevice: async (id, lastSeenAt) => {
      await pool.query("UPDATE auth_devices SET last_seen_at = $2 WHERE id = $1", [id, lastSeenAt]);
    },
    deleteDevice: async (id) => {
      await pool.query("DELETE FROM auth_devices WHERE id = $1", [id]);
    },
    deleteDevicesByUserId: async (userId, exceptDeviceId) => {
      await pool.query(
        "DELETE FROM auth_devices WHERE user_id = $1 AND id <> COALESCE($2, '')",
        [userId, exceptDeviceId ?? null],
      );
    },
```

Also extend `listSessionsByUserId` (currently lines 249–256) to `SELECT *` (or add the new columns to its
column list) so the mapped records carry `familyId`, `rotatedAt`, and `revokeReason`.

### Step 4 — Run to pass

```bash
npm run test:postgres
```

Expected: green where `DATABASE_URL` is set (including the new family/device case); the suite auto-skips
when it is not.

### Step 5 — Commit

```bash
git add src/modules/identity/infrastructure/postgres-auth-repository.ts tests/postgres/postgres-repositories.test.ts
git commit -m "feat(identity): persist session families and devices in Postgres (2d)"
```

---

## Task 5 — Application: session families, step-up, cap, verifyEmail, password

Owner: `code-implementer`. Files: `src/modules/identity/application/auth-service.ts`; create
`tests/unit/auth-session-rotation.test.ts`; update `tests/unit/auth-service.test.ts`,
`tests/unit/security.test.ts`.

Depends on: Tasks 2–4 (`hashOpaqueToken` in `auth-hash.ts`, `hashDeviceId`/`generateDeviceId`/
`maskDestination` in `auth-devices.ts`, `signStepUpToken`/`verifyStepUpToken`, the new
`AuthSessionRecord`/`AuthDeviceRecord` fields, and the eight new `AuthRepository` methods).

### Step 1 — Write the failing tests

**1a. Create `tests/unit/auth-session-rotation.test.ts`:**

```ts
import { vi } from "vitest";

import {
  loginUser,
  logoutUser,
  provisionUser,
  refreshUserSession,
} from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { MAX_ACTIVE_SESSIONS } from "@/src/modules/identity/domain/auth-config";
import type { AuthSessionRecord } from "@/src/modules/identity/domain/auth-types";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import {
  getAuthStore,
  getMemoryAuthRepository,
  resetAuthStoreForTesting,
} from "@/src/modules/identity/infrastructure/auth-store";

const MEMBER = {
  email: "rotator@example.com",
  displayName: "Session Rotator",
  password: "Okkhor2026",
  locale: "bn-BD",
  roles: ["learner"] as const,
};

async function liveFamilies(userId: string) {
  const sessions = await getAuthRepository().listSessionsByUserId(userId);

  return sessions.filter((session) => !session.revokedAt && !session.rotatedAt);
}

describe("session families & rotation", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("mints the rotated successor in the same family and leaves one live row", async () => {
    const first = await provisionUser({ ...MEMBER });
    const [root] = Array.from(getAuthStore().sessionsById.values());

    await refreshUserSession(first.tokens.refreshToken);

    const successor = Array.from(getAuthStore().sessionsById.values()).find(
      (row) => row.parentSessionId === root.id,
    );
    expect(successor).toBeDefined();
    expect(successor!.familyId).toBe(root.familyId);

    const live = await liveFamilies(first.user.id);
    expect(live).toHaveLength(1);
    expect(live[0].id).toBe(successor!.id);
  });

  it("revokes the whole family when a rotated token is replayed after the grace window", async () => {
    const first = await provisionUser({ ...MEMBER });
    await refreshUserSession(first.tokens.refreshToken);

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 60_000); // past the 15 s grace

    await expect(refreshUserSession(first.tokens.refreshToken)).rejects.toMatchObject({
      code: "AUTH_TOKEN_INVALID",
      status: 401,
    });

    const rows = Array.from(getAuthStore().sessionsById.values());
    expect(rows.every((row) => row.revokedAt)).toBe(true);
    expect(rows.some((row) => row.revokeReason === "family_reuse")).toBe(true);
  });

  it("never grants grace to a token revoked by logout", async () => {
    const first = await provisionUser({ ...MEMBER });
    await logoutUser(first.tokens.refreshToken);

    await expect(refreshUserSession(first.tokens.refreshToken)).rejects.toMatchObject({
      code: "AUTH_TOKEN_INVALID",
      status: 401,
    });

    expect(
      Array.from(getAuthStore().sessionsById.values()).every((row) => row.revokeReason === "logout"),
    ).toBe(true);
  });

  it("revokes the family once the grace fork budget is exceeded", async () => {
    const first = await provisionUser({ ...MEMBER });
    await refreshUserSession(first.tokens.refreshToken); // the root becomes rotated

    // Replay the rotated root inside the grace window: each retry mints in-lineage up to the budget.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await refreshUserSession(first.tokens.refreshToken);
    }

    await expect(refreshUserSession(first.tokens.refreshToken)).rejects.toMatchObject({
      code: "AUTH_TOKEN_INVALID",
      status: 401,
    });
    expect(
      Array.from(getAuthStore().sessionsById.values()).some(
        (row) => row.revokeReason === "family_reuse",
      ),
    ).toBe(true);
  });

  it("does not double-rotate a row when two refreshes race (compare-and-set)", async () => {
    const first = await provisionUser({ ...MEMBER });
    const [root] = Array.from(getAuthStore().sessionsById.values());

    await Promise.all([
      refreshUserSession(first.tokens.refreshToken),
      refreshUserSession(first.tokens.refreshToken),
    ]);

    const successors = Array.from(getAuthStore().sessionsById.values()).filter(
      (row) => row.parentSessionId === root.id,
    );
    // The CAS lets exactly one path rotate; the loser mints within the grace budget (§6.3).
    expect(successors.length).toBeGreaterThanOrEqual(1);
    expect(successors.length).toBeLessThanOrEqual(2);
    expect(
      Array.from(getAuthStore().sessionsById.values()).every(
        (row) => row.revokeReason !== "family_reuse",
      ),
    ).toBe(true);
  });

  it("evicts the least-recently-used family at the cap, never the new one", async () => {
    const member = await provisionUser({ ...MEMBER });
    const repository = getMemoryAuthRepository();

    for (let index = 0; index < MAX_ACTIVE_SESSIONS - 1; index += 1) {
      const seeded: AuthSessionRecord = {
        id: `seed-${index}`,
        userId: member.user.id,
        familyId: `family-${index}`,
        refreshTokenHash: "seed-hash",
        createdAt: "2026-01-01T00:00:00.000Z",
        lastSeenAt: `2026-01-0${index + 1}T00:00:00.000Z`,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      };
      await repository.createSession(seeded);
    }

    const grant = await loginUser(
      { email: MEMBER.email, password: MEMBER.password },
      { deviceHash: hashDeviceId(member.deviceToken!) },
    );

    expect(grant.status).toBe("authenticated");

    const evicted = Array.from(getAuthStore().sessionsById.values()).filter(
      (row) => row.revokeReason === "cap_evicted",
    );
    expect(evicted).toHaveLength(1);
    expect(evicted[0].familyId).toBe("family-0");
    expect((await liveFamilies(member.user.id)).length).toBeLessThanOrEqual(MAX_ACTIVE_SESSIONS);
  });
});
```

**1b. Extend `tests/unit/auth-service.test.ts`.** Add `confirmLoginStepUp` to the existing
`auth-service` import and add this import:

```ts
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
```

Change three existing cases:

- In `"rotates refresh sessions"` (currently line 139) replace the revoked assertion with the rotated
  one, because rotation now sets `rotatedAt` and leaves `revokedAt` unset:

```ts
    expect(sessions.some((session) => session.rotatedAt)).toBe(true);
```

- In `"redeems the email-verification code and re-mints a verified session"` (currently line 158) and
  `"rejects an unknown or already-used email-verification code"` (currently lines 167–182),
  `verifyEmail` now takes the caller's session id (deviation f), so read it from the store and pass it:

```ts
    const sessionId = Array.from(getAuthStore().sessionsById.values())[0].id;
    const verified = await verifyEmail({ id: registered.user.id, sessionId }, { code });
```

```ts
    const registered = await registerUser({ ...LEARNER });
    const sessionId = Array.from(getAuthStore().sessionsById.values())[0].id;

    await expect(
      verifyEmail({ id: registered.user.id, sessionId }, { code: "000000" }),
    ).rejects.toMatchObject({ code: "AUTH_VERIFICATION_INVALID", status: 400 });

    const code = lastDeliveredCode();
    await verifyEmail({ id: registered.user.id, sessionId }, { code });

    await expect(
      verifyEmail({ id: registered.user.id, sessionId }, { code }),
    ).rejects.toMatchObject({ code: "AUTH_VERIFICATION_INVALID", status: 400 });
```

- In `"resets the password by email code and invalidates existing sessions"` (currently lines 199–200)
  the post-reset login is now a discriminated result: the reset wipes every device, so the next login
  must step up rather than mint a session:

```ts
    // The reset wiped every remembered device, so the next login must step up again (D-8).
    const login = await loginUser({ email: "member@example.com", password: "Okkhor3030" });
    expect(login.status).toBe("step_up_required");
```

Then append a new describe block:

```ts
describe("login step-up", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  it("requires step-up for an unknown device and mints no session", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });
    const before = getAuthStore().sessionsById.size;

    const result = await loginUser({ email: LEARNER.email, password: LEARNER.password });

    expect(result.status).toBe("step_up_required");
    if (result.status === "step_up_required") {
      expect(result.destinations.email).toBe("m•••@example.com");
    }
    expect(getAuthStore().sessionsById.size).toBe(before);
    expect(lastDeliveredCode()).toMatch(/^\d{6}$/);
  });

  it("requires step-up for an admin even on a known device", async () => {
    const provisioned = await provisionUser({ ...LEARNER, roles: ["admin"] });

    const result = await loginUser(
      { email: LEARNER.email, password: LEARNER.password },
      { deviceHash: hashDeviceId(provisioned.deviceToken!) },
    );

    expect(result.status).toBe("step_up_required");
  });

  it("trusts the device on confirm and skips step-up on the next login", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });

    const first = await loginUser({ email: LEARNER.email, password: LEARNER.password });
    if (first.status !== "step_up_required") throw new Error("expected step-up");

    const granted = await confirmLoginStepUp(first.stepUpToken, { code: lastDeliveredCode() });
    expect(granted.status).toBe("authenticated");
    expect(granted.deviceToken).toBeTruthy();

    const second = await loginUser(
      { email: LEARNER.email, password: LEARNER.password },
      { deviceHash: hashDeviceId(granted.deviceToken!) },
    );
    expect(second.status).toBe("authenticated");
  });

  it("rejects a wrong step-up code", async () => {
    await provisionUser({ ...LEARNER, roles: ["learner"] });
    const first = await loginUser({ email: LEARNER.email, password: LEARNER.password });
    if (first.status !== "step_up_required") throw new Error("expected step-up");

    await expect(confirmLoginStepUp(first.stepUpToken, { code: "000000" })).rejects.toMatchObject({
      code: "AUTH_VERIFICATION_INVALID",
      status: 400,
    });
  });
});
```

**1c. Update `tests/unit/security.test.ts`.** `AuthSessionRecord.familyId` and `lastSeenAt` are now
required, so extend the `makeSession` helper (currently lines 17–26):

```ts
function makeSession(
  overrides: Partial<AuthSessionRecord> & { id: string; userId: string },
): AuthSessionRecord {
  return {
    familyId: overrides.id,
    refreshTokenHash: "test-hash",
    createdAt: "2026-01-01T00:00:00.000Z",
    lastSeenAt: "2026-01-01T00:00:00.000Z",
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    ...overrides,
  };
}
```

And add the new field to the `listActiveSessions` shape assertion (currently lines 98–103):

```ts
    expect(sessions[0]).toEqual({
      id: "s-current",
      createdAt: "2026-03-01T00:00:00.000Z",
      expiresAt: expect.any(String),
      lastSeenAt: expect.any(String),
      isCurrent: true,
    });
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/auth-session-rotation.test.ts tests/unit/auth-service.test.ts tests/unit/security.test.ts
```

Expected: type errors and failures — `loginUser` still returns a bare `AuthSuccess` (no discriminated
`status`), `confirmLoginStepUp` does not exist, `refreshUserSession` takes no `deviceHash`, sessions carry
no `familyId`/`lastSeenAt`, and `verifyEmail` takes no `sessionId`.

### Step 3 — Implement

**Move the hash helper out of the application layer.** Delete the local `hashOpaqueToken` (currently
lines 67–69) and the now-unused `createHash` import member, then import the domain helpers:

```ts
import { randomUUID } from "node:crypto";

// …
import {
  generateDeviceId,
  hashDeviceId,
  maskDestination,
} from "@/src/modules/identity/domain/auth-devices";
import { hashOpaqueToken } from "@/src/modules/identity/domain/auth-hash";
```

Add the config/JWT/schema/type imports:

```ts
import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  EMAIL_VERIFICATION_MAX_AGE_SECONDS,
  LOGIN_STEPUP_MAX_AGE_SECONDS,
  MAX_ACTIVE_SESSIONS,
  MAX_ACTIVE_SESSIONS_ADMIN,
  PASSWORD_RESET_MAX_AGE_SECONDS,
  PHONE_VERIFICATION_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
} from "@/src/modules/identity/domain/auth-config";
import {
  signAccessToken,
  signRefreshToken,
  signStepUpToken,
  verifyAccessToken,
  verifyRefreshToken,
  verifyStepUpToken,
} from "@/src/modules/identity/domain/auth-jwt";
import {
  type LoginStepUpConfirmInput,
  loginStepUpConfirmSchema,
  // …the existing schema imports…
} from "@/src/modules/identity/domain/auth-schemas";
import type {
  ActiveSessionSummary,
  AuthDeviceRecord,
  AuthSessionRecord,
  AuthSuccess,
  // …the existing type imports…
} from "@/src/modules/identity/domain/auth-types";
```

**Replace `createSessionForUser` (currently lines 112–142)** with the family-aware mint and its two
wrappers. `mintSession` is the single place a refresh token and its row are created:

```ts
export type AuthSessionGrant = AuthSuccess & {
  /** The raw `okkhor_device` value to set when the use case minted a new device; absent otherwise. */
  deviceToken?: string;
};

/** The step-up-required branch of a login (D-14): a 200 body, never an error. */
export type LoginResult =
  | (AuthSessionGrant & { status: "authenticated" })
  | {
      status: "step_up_required";
      stepUpToken: string;
      destinations: { email: string; phoneNumber?: string };
    };

type SessionLineage = {
  familyId: string;
  parentSessionId?: string;
  deviceId?: string;
};

/**
 * Mints one refresh-token row inside a family and its matching access/refresh token pair (2d §6.3).
 * Every family has exactly one live row; a rotation creates a successor with `parentSessionId` set.
 */
async function mintSession(user: UserRecord, lineage: SessionLineage): Promise<AuthSuccess> {
  const repository = getAuthRepository();
  const sessionId = randomUUID();
  const now = new Date().toISOString();
  const accessToken = await signAccessToken(sanitizeUser(user), sessionId);
  const refreshToken = await signRefreshToken(user.id, sessionId, lineage.deviceId);
  const accessExpiresAt = toIsoDate(ACCESS_TOKEN_MAX_AGE_SECONDS);
  const refreshExpiresAt = toIsoDate(REFRESH_TOKEN_MAX_AGE_SECONDS);

  const session: AuthSessionRecord = {
    id: sessionId,
    userId: user.id,
    familyId: lineage.familyId,
    parentSessionId: lineage.parentSessionId,
    deviceId: lineage.deviceId,
    refreshTokenHash: hashOpaqueToken(refreshToken),
    createdAt: now,
    lastSeenAt: now,
    expiresAt: refreshExpiresAt,
  };

  await repository.createSession(session);
  user.lastLoginAt = now;
  user.updatedAt = now;
  await repository.updateUser(user);

  return {
    user: sanitizeUser(user),
    tokens: { accessToken, refreshToken, accessExpiresAt, refreshExpiresAt },
  };
}

/**
 * Resolves the device for a family birth: a presented hash that is already known is reused (and
 * touched); otherwise a fresh opaque id is generated, hashed, stored, and returned raw so the route
 * can set `okkhor_device` (2d §6.5, D-9).
 */
async function resolveDevice(
  user: UserRecord,
  deviceHash?: string,
): Promise<{ id: string; token?: string } | undefined> {
  const repository = getAuthRepository();
  const now = new Date().toISOString();

  if (deviceHash) {
    const known = await repository.getDeviceByUserAndHash(user.id, deviceHash);

    if (known) {
      await repository.touchDevice(known.id, now);
      return { id: known.id };
    }

    const record: AuthDeviceRecord = {
      id: randomUUID(),
      userId: user.id,
      deviceHash,
      createdAt: now,
      lastSeenAt: now,
    };
    await repository.createDevice(record);
    return { id: record.id };
  }

  const raw = generateDeviceId();
  const record: AuthDeviceRecord = {
    id: randomUUID(),
    userId: user.id,
    deviceHash: hashDeviceId(raw),
    createdAt: now,
    lastSeenAt: now,
  };
  await repository.createDevice(record);
  return { id: record.id, token: raw };
}

/**
 * Enforces the active-family cap before a family is born (2d §6.4). Live families are the rows that
 * are neither revoked nor rotated; the least-recently-used one (largest `now − lastSeenAt`) is evicted
 * with reason `cap_evicted`. The family about to be minted is newest, so it is never the evictee.
 */
async function enforceSessionCap(user: UserRecord) {
  const repository = getAuthRepository();
  const cap = user.roles.includes("admin") ? MAX_ACTIVE_SESSIONS_ADMIN : MAX_ACTIVE_SESSIONS;
  const sessions = await repository.listSessionsByUserId(user.id);
  const live = new Map<string, AuthSessionRecord>();

  for (const session of sessions) {
    if (session.revokedAt || session.rotatedAt) {
      continue;
    }

    const seen = live.get(session.familyId);

    if (!seen || session.lastSeenAt > seen.lastSeenAt) {
      live.set(session.familyId, session);
    }
  }

  const victims = Array.from(live.values())
    .sort((a, b) => a.lastSeenAt.localeCompare(b.lastSeenAt))
    .slice(0, Math.max(live.size - cap + 1, 0));

  for (const victim of victims) {
    await repository.revokeSessionsByFamilyId(victim.familyId, "cap_evicted");
  }
}

/** Births a new family root (login / registration / step-up confirm) with the cap applied first. */
async function birthSessionFamily(
  user: UserRecord,
  options?: { deviceHash?: string; deviceId?: string },
): Promise<AuthSessionGrant> {
  await enforceSessionCap(user);

  const device = options?.deviceId
    ? { id: options.deviceId }
    : await resolveDevice(user, options?.deviceHash);
  const grant = await mintSession(user, { familyId: randomUUID(), deviceId: device?.id });

  return { ...grant, ...(device && "token" in device && device.token ? { deviceToken: device.token } : {}) };
}
```

**Update `createUserWithRoles` (currently lines 249–286)** so registration/provisioning records the
presented/new device (D-9). Change its signature and last line:

```ts
async function createUserWithRoles(
  parsed: RegisteredUser | ProvisionedUser,
  roles: UserRole[],
  options: { verified: boolean; deviceHash?: string },
): Promise<AuthSessionGrant> {
```

```ts
  return birthSessionFamily(user, { deviceHash: options.deviceHash });
```

**Update `registerUser` / `provisionUser` (currently lines 288–303)** to accept and forward the device:

```ts
export async function registerUser(
  input: RegistrationInput,
  options?: { deviceHash?: string },
): Promise<AuthSessionGrant> {
  const parsed = parseSchema(registrationSchema, input);

  return createUserWithRoles(parsed, ["learner"], { verified: false, deviceHash: options?.deviceHash });
}

export async function provisionUser(
  input: ProvisionUserInput,
  options?: { deviceHash?: string },
): Promise<AuthSessionGrant> {
  const parsed = parseSchema(provisionUserSchema, input);

  return createUserWithRoles(parsed, parsed.roles, { verified: true, deviceHash: options?.deviceHash });
}
```

**Add the step-up issuer** next to `issueAndDeliverPhoneVerification`:

```ts
/** Issues and delivers a `login_stepup` code to the email and (when proven) the mobile (2d §6.5). */
async function issueLoginStepUp(user: UserRecord): Promise<{
  stepUpToken: string;
  destinations: { email: string; phoneNumber?: string };
}> {
  const { code } = await issueVerificationCode(
    user,
    "login_stepup",
    user.email,
    LOGIN_STEPUP_MAX_AGE_SECONDS,
  );
  const expiresInMinutes = Math.round(LOGIN_STEPUP_MAX_AGE_SECONDS / 60);
  const verifiedPhone = user.phoneVerifiedAt ? user.phoneNumber : undefined;

  await deliverNotification(getNotificationChannels(), {
    destination: { email: user.email, phoneNumber: verifiedPhone },
    subject: "Your Okkhor sign-in code",
    body: `Your Okkhor sign-in code is ${code}. It expires in ${expiresInMinutes} minutes. If you did not try to sign in, change your password.`,
  });

  return {
    stepUpToken: await signStepUpToken(user.id),
    destinations: {
      email: maskDestination(user.email),
      ...(verifiedPhone ? { phoneNumber: maskDestination(verifiedPhone) } : {}),
    },
  };
}
```

**Replace `loginUser` (currently lines 308–324)** with the discriminated, device-aware version:

```ts
export async function loginUser(
  input: LoginInput,
  options?: { deviceHash?: string },
): Promise<LoginResult> {
  const parsed = parseSchema(loginSchema, input);
  const user = await getUserByEmail(parsed.email);

  if (!user) {
    await compare(parsed.password, DUMMY_PASSWORD_HASH).catch(() => false);
    throw new AuthError("Invalid email or password.", "AUTH_INVALID_CREDENTIALS", 401);
  }

  const passwordValid = await compare(parsed.password, user.passwordHash);

  if (!passwordValid) {
    throw new AuthError("Invalid email or password.", "AUTH_INVALID_CREDENTIALS", 401);
  }

  const isAdmin = user.roles.includes("admin");
  const known = options?.deviceHash
    ? await getAuthRepository().getDeviceByUserAndHash(user.id, options.deviceHash)
    : undefined;

  if (!isAdmin && known) {
    const grant = await birthSessionFamily(user, { deviceId: known.id });
    return { status: "authenticated", ...grant };
  }

  const stepUp = await issueLoginStepUp(user);
  return { status: "step_up_required", ...stepUp };
}

/** Confirms a `login_stepup` code, trusts the device, and mints the session (2d §6.5). */
export async function confirmLoginStepUp(
  stepUpToken: string,
  input: LoginStepUpConfirmInput,
  options?: { deviceHash?: string },
): Promise<AuthSessionGrant> {
  const parsed = parseSchema(loginStepUpConfirmSchema, input);
  const { userId } = await verifyStepUpToken(stepUpToken);
  const repository = getAuthRepository();
  const user = await repository.getUserById(userId);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  const record = await repository.getLatestVerificationCode(user.id, "login_stepup");
  const codeMatches = record?.codeHash === hashOpaqueToken(parsed.code);

  if (
    !record ||
    record.usedAt ||
    record.destination !== user.email ||
    !codeMatches ||
    new Date(record.expiresAt).getTime() <= Date.now()
  ) {
    throw new AuthError("The verification code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400);
  }

  record.usedAt = new Date().toISOString();
  await repository.updateVerificationCode(record);

  return birthSessionFamily(user, { deviceHash: options?.deviceHash });
}

/** Re-issues and re-delivers the `login_stepup` code behind a fresh resend (`2d §6.5`). */
export async function requestLoginStepUp(stepUpToken: string): Promise<{ sent: true }> {
  const { userId } = await verifyStepUpToken(stepUpToken);
  const user = await getAuthRepository().getUserById(userId);

  if (!user) {
    throw new AuthError("Authenticated user no longer exists.", "AUTH_UNAUTHORIZED", 401);
  }

  await issueLoginStepUp(user);

  return { sent: true };
}
```

**Replace `REFRESH_ROTATION_GRACE_MS` and `refreshUserSession` (currently lines 491–531)** with the
family-rotation flow of §6.3. The grace is measured from the immutable `rotatedAt` and bounded by the
fork budget; a revoked row is never grace-eligible (D-10):

```ts
/**
 * How long a refresh token that was *just* superseded by a rotation keeps working. A browser fires
 * several requests at once (RSC prefetches, islands hydrating, sibling tabs) that can all present the
 * same refresh cookie; within the window a concurrent refresh is treated as a benign retry that mints
 * a successor in the same family instead of 401ing.
 */
export const REFRESH_ROTATION_GRACE_MS = 15_000;

/** How many successors one parent may spawn inside the grace window before its family is revoked. */
export const MAX_GRACE_FORKS = 5;

export async function refreshUserSession(
  refreshToken: string,
  options?: { deviceHash?: string },
): Promise<AuthSuccess> {
  const payload = await verifyRefreshToken(refreshToken);
  const repository = getAuthRepository();
  const session = await repository.getSessionById(payload.sessionId);

  // Unknown / forged session id: 401 with no family action.
  if (!session || session.userId !== payload.sub) {
    throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }

  // Refresh→device binding (D-12): a bound token is useless without its device cookie.
  if (session.deviceId) {
    const device = await repository.getDeviceById(session.deviceId);

    if (!device || device.deviceHash !== options?.deviceHash) {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }
  }

  if (session.refreshTokenHash !== hashOpaqueToken(refreshToken)) {
    console.warn(`[security] refresh_hash_mismatch session=${session.id}`);
    throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }

  const user = await repository.getUserById(session.userId);

  if (!user || new Date(session.expiresAt).getTime() <= Date.now()) {
    throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }

  // Dead row (logout / password change / cap / theft): never grace-eligible (D-10).
  if (session.revokedAt) {
    console.warn(`[security] refresh_reuse_on_revoked session=${session.id}`);
    throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }

  if (session.rotatedAt) {
    const withinGrace = Date.now() - new Date(session.rotatedAt).getTime() <= REFRESH_ROTATION_GRACE_MS;
    const forks = (await repository.listSessionsByUserId(session.userId)).filter(
      (row) => row.parentSessionId === session.id,
    ).length;

    if (withinGrace && forks < MAX_GRACE_FORKS) {
      return mintSession(user, {
        familyId: session.familyId,
        parentSessionId: session.id,
        deviceId: session.deviceId,
      });
    }

    await repository.revokeSessionsByFamilyId(session.familyId, "family_reuse");
    console.warn(`[security] refresh_reuse_detected session=${session.id} family=${session.familyId}`);
    throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }

  const rotated = await repository.rotateSession({
    ...session,
    rotatedAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  });

  if (!rotated) {
    // Lost the compare-and-set race: the winner just rotated (within grace) or a revocation landed.
    const fresh = await repository.getSessionById(session.id);

    if (!fresh || fresh.revokedAt) {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }
  }

  return mintSession(user, {
    familyId: session.familyId,
    parentSessionId: session.id,
    deviceId: session.deviceId,
  });
}
```

**Replace `logoutUser` (currently lines 533–550)** so it revokes the caller's family with reason `logout`
and keeps the device (D-8):

```ts
export async function logoutUser(refreshToken?: string) {
  if (!refreshToken) {
    return;
  }

  try {
    const payload = await verifyRefreshToken(refreshToken);
    const repository = getAuthRepository();
    const session = await repository.getSessionById(payload.sessionId);

    if (session) {
      await repository.revokeSessionsByFamilyId(session.familyId, "logout");
    }
  } catch {
    // Logout stays idempotent even when the refresh token is already invalid.
  }
}
```

**Replace the tail of `verifyEmail` (currently lines 577–611)** so it rotates within the caller's family
instead of forking a second live session (D-11). Change its signature and last block:

```ts
export async function verifyEmail(
  actor: { id: string; sessionId: string },
  input: EmailVerificationConfirmInput,
): Promise<AuthSuccess> {
```

```ts
  const caller = await repository.getSessionById(actor.sessionId);
  const now2 = new Date().toISOString();

  if (caller && !caller.rotatedAt && !caller.revokedAt) {
    await repository.rotateSession({ ...caller, rotatedAt: now2, lastSeenAt: now2 });
  }

  return mintSession(user, {
    familyId: caller?.familyId ?? randomUUID(),
    parentSessionId: caller?.id,
    deviceId: caller?.deviceId,
  });
```

**Replace the session-invalidation block of `confirmPasswordReset` (currently lines 788–798)** so a
password reset revokes every family and forgets every device (D-8):

```ts
  const sessions = await repository.listSessionsByUserId(user.id);

  for (const familyId of new Set(sessions.map((session) => session.familyId))) {
    await repository.revokeSessionsByFamilyId(familyId, "password_reset");
  }

  await repository.deleteDevicesByUserId(user.id);
  await repository.updateVerificationCode(record);
```

**Update `listActiveSessions` (currently lines 924–940)** to exclude superseded rows and carry
`lastSeenAt`:

```ts
  return sessions
    .filter(
      (session) =>
        !session.revokedAt && !session.rotatedAt && new Date(session.expiresAt).getTime() > now,
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
      lastSeenAt: session.lastSeenAt,
      isCurrent: session.id === currentSessionId,
    }));
```

**Replace `revokeSession` (currently lines 947–963)** so revoking a session also forgets its device
(2d §6.8):

```ts
  const revokedAt = new Date().toISOString();
  session.revokedAt = revokedAt;
  session.revokeReason = "device_revoke";
  await repository.updateSession(session);

  if (session.deviceId) {
    await repository.deleteDevice(session.deviceId);
  }

  return { id: session.id, revokedAt };
```

**Replace the session-invalidation block of `changePassword` (currently lines 994–1003)** so it revokes
every **other** family and deletes every **other** device while keeping the caller's own (deviation c):

```ts
  const sessions = await repository.listSessionsByUserId(user.id);
  const current = sessions.find((session) => session.id === currentSessionId);

  for (const familyId of new Set(sessions.map((session) => session.familyId))) {
    if (familyId !== current?.familyId) {
      await repository.revokeSessionsByFamilyId(familyId, "password_change");
    }
  }

  await repository.deleteDevicesByUserId(user.id, current?.deviceId);
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/auth-session-rotation.test.ts tests/unit/auth-service.test.ts tests/unit/security.test.ts
```

Expected: green — the six rotation/family/cap cases, the four step-up cases, and every existing
`auth-service`/`security` case with the `rotatedAt`/`sessionId`/`lastSeenAt` adjustments.

### Step 5 — Commit

```bash
git add src/modules/identity/application/auth-service.ts tests/unit/auth-session-rotation.test.ts tests/unit/auth-service.test.ts tests/unit/security.test.ts
git commit -m "feat(identity): rotate in session families with step-up and a session cap (2d)"
```

## Task 6 — Application: rate limits (refresh fail-closed + step-up scopes)

Owner: `code-implementer`. Files: `src/modules/identity/application/auth-rate-limit.ts`; update
`tests/unit/auth-rate-limit.test.ts`.

Depends on: Task 2 (`LOGIN_STEPUP_MAX_AGE_SECONDS`, `LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS` in
`auth-config.ts`).

### Step 1 — Write the failing test

Open `tests/unit/auth-rate-limit.test.ts`. Replace the `refresh` degrade case (currently lines 52–57):

```ts
  it("still degrades for the refresh scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("refresh", "203.0.113.9")).resolves.toBeUndefined();
  });
```

with a fail-closed case, then append cases for the two step-up scopes:

```ts
  it("fails closed for the refresh scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("refresh", "203.0.113.9")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("fails closed for the login step-up request scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("loginStepUpRequest", "member@example.com")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("fails closed for the login step-up confirm scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("loginStepUpConfirm", "member@example.com")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/auth-rate-limit.test.ts
```

Expected: three failures — `refresh` still resolves (degrades) instead of rejecting, and
`loginStepUpRequest`/`loginStepUpConfirm` are not keys of `AUTH_RATE_LIMITS`.

### Step 3 — Implement

In `src/modules/identity/application/auth-rate-limit.ts`:

**3a.** Extend the config import (currently lines 3–9) with the two step-up constants:

```ts
import {
  EMAIL_VERIFICATION_MAX_AGE_SECONDS,
  EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS,
  LOGIN_STEPUP_MAX_AGE_SECONDS,
  LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS,
  PASSWORD_RESET_MAX_AGE_SECONDS,
  PHONE_VERIFICATION_MAX_AGE_SECONDS,
  PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS,
} from "@/src/modules/identity/domain/auth-config";
```

**3b.** Update the `onStoreFailure` doc comment (currently lines 18–19) so nothing claims `refresh`
degrades any more:

```ts
 * `onStoreFailure` narrows ADR-005's blanket "degrade" for the authentication surface (audit L5): a
 * store outage must never remove the throttle on credential or token operations, so every scope here
 * is `fail-closed`.
```

**3c.** Replace the `refresh` line (currently line 31): fail-closed and doubled to 60 (2d spec §6.7) —
Task 9 re-keys the caller from the client address to the session id.

```ts
  // 2d flips the last `degrade` scope to `fail-closed` (audit L5): an outage must not lift the
  // token-endpoint throttle. Task 9 keys it by session, so the budget is 60/5 min.
  refresh: { keyPrefix: "okkhor:ratelimit:auth:refresh", limit: 60, windowSeconds: 300, onStoreFailure: "fail-closed" },
```

**3d.** Add the two step-up scopes immediately after `refresh`:

```ts
  // The request window is the resend cooldown, so a member cannot spam codes for one account while an
  // unknown device is trying to sign in (2d spec §6.5, §6.7).
  loginStepUpRequest: {
    keyPrefix: "okkhor:ratelimit:auth:login-stepup-request",
    limit: 5,
    windowSeconds: LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS,
    onStoreFailure: "fail-closed",
  },
  // The short 6-digit step-up code needs a brute-force floor; the window matches the handle lifetime
  // (LOGIN_STEPUP_MAX_AGE_SECONDS) so the code cannot be exhausted inside its validity.
  loginStepUpConfirm: {
    keyPrefix: "okkhor:ratelimit:auth:login-stepup-confirm",
    limit: 10,
    windowSeconds: LOGIN_STEPUP_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
```

**3e.** Below `enforceAuthRateLimit` (end of file), add the per-handle failure counter behind the
"≥5 failed confirms burns the handle" rule (2d spec §6.5). The route clears `okkhor_stepup` when this
returns `true`:

```ts
/** How many failed `login_stepup` confirms burn the step-up handle (2d §6.5). */
const LOGIN_STEPUP_MAX_FAILED_ATTEMPTS = 5;

/**
 * Counts a failed `login_stepup` confirm against one signed handle (2d §6.5). Once
 * `LOGIN_STEPUP_MAX_FAILED_ATTEMPTS` misses accumulate, the handle is burned and the caller must
 * start a fresh sign-in; the `loginStepUpConfirm` scope (10 / code lifetime) is the coarse per-client
 * floor above this. The handle is hashed before it reaches the keyspace, like every other identifier.
 */
export async function recordLoginStepUpFailure(stepUpToken: string): Promise<boolean> {
  const count = await getEphemeralStore().increment(
    buildKey("okkhor:auth:stepup-fail", stepUpToken),
    LOGIN_STEPUP_MAX_AGE_SECONDS,
  );

  return count >= LOGIN_STEPUP_MAX_FAILED_ATTEMPTS;
}
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/auth-rate-limit.test.ts
```

Expected: green — the budget case, the per-identifier case, and every fail-closed case, now including
`refresh`, `loginStepUpRequest`, and `loginStepUpConfirm`.

### Step 5 — Commit

```bash
git add src/modules/identity/application/auth-rate-limit.ts tests/unit/auth-rate-limit.test.ts
git commit -m "feat(identity): fail closed on the refresh scope and add login step-up rate limits (2d)"
```

## Task 7 — API: harden the auth cookies (`SameSite=Strict`, scoped paths)

Owner: `code-implementer`. Files: `src/modules/identity/api/auth-http.ts`; create
`tests/unit/auth-http.test.ts`.

Depends on: Task 2 (`DEVICE_TOKEN_COOKIE`, `STEPUP_TOKEN_COOKIE`, `DEVICE_TOKEN_MAX_AGE_SECONDS`,
`LOGIN_STEPUP_MAX_AGE_SECONDS` in `auth-config.ts`).

### Step 1 — Write the failing test

Create `tests/unit/auth-http.test.ts`:

```ts
import { NextResponse } from "next/server";
import { vi } from "vitest";

import {
  ACCESS_TOKEN_COOKIE,
  DEVICE_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  STEPUP_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import {
  clearAuthCookies,
  clearDeviceCookie,
  clearStepUpCookie,
  setAuthCookies,
  setDeviceCookie,
  setStepUpCookie,
} from "@/src/modules/identity/api/auth-http";

/** Reads the real `Set-Cookie` strings Next.js would send (verified to work under the jsdom env). */
function allCookies(response: NextResponse) {
  return (response.headers as unknown as { getSetCookie: () => string[] }).getSetCookie();
}

function cookieFor(response: NextResponse, name: string) {
  return allCookies(response).find((header) => header.startsWith(`${name}=`)) ?? "";
}

function pathOf(header: string) {
  return /path=([^;]*)/i.exec(header)?.[1] ?? "";
}

const TOKENS = { accessToken: "access-1", refreshToken: "refresh-1" };

describe("auth http cookies", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("pins the access cookie to strict, httpOnly at the root path", () => {
    const response = NextResponse.json({ ok: true });
    setAuthCookies(response, TOKENS);

    const access = cookieFor(response, ACCESS_TOKEN_COOKIE);

    expect(/;\s*httponly/i.test(access)).toBe(true);
    expect(/samesite=strict/i.test(access)).toBe(true);
    expect(pathOf(access)).toBe("/");
  });

  it("narrows the refresh cookie to /api/auth so it never rides ordinary app requests", () => {
    const response = NextResponse.json({ ok: true });
    setAuthCookies(response, TOKENS);

    const refresh = cookieFor(response, REFRESH_TOKEN_COOKIE);

    expect(/;\s*httponly/i.test(refresh)).toBe(true);
    expect(/samesite=strict/i.test(refresh)).toBe(true);
    expect(pathOf(refresh)).toBe("/api/auth");
  });

  it("clears both auth cookies with the same paths they were set with", () => {
    const response = NextResponse.json({ ok: true });
    clearAuthCookies(response);

    expect(pathOf(cookieFor(response, ACCESS_TOKEN_COOKIE))).toBe("/");
    expect(pathOf(cookieFor(response, REFRESH_TOKEN_COOKIE))).toBe("/api/auth");
  });

  it("scopes the device cookie to the root and the step-up cookie to /api/auth", () => {
    const response = NextResponse.json({ ok: true });
    setDeviceCookie(response, "raw-device");
    setStepUpCookie(response, "stepup-jwt");

    expect(pathOf(cookieFor(response, DEVICE_TOKEN_COOKIE))).toBe("/");
    expect(pathOf(cookieFor(response, STEPUP_TOKEN_COOKIE))).toBe("/api/auth");
    expect(/samesite=strict/i.test(cookieFor(response, DEVICE_TOKEN_COOKIE))).toBe(true);
    expect(/samesite=strict/i.test(cookieFor(response, STEPUP_TOKEN_COOKIE))).toBe(true);
  });

  it("adds the Secure attribute only in production", () => {
    const dev = NextResponse.json({ ok: true });
    setAuthCookies(dev, TOKENS);
    expect(allCookies(dev).join("\n")).not.toMatch(/;\s*secure/i);

    vi.stubEnv("NODE_ENV", "production");
    const hardened = NextResponse.json({ ok: true });
    setAuthCookies(hardened, TOKENS);

    expect(/;\s*secure/i.test(cookieFor(hardened, ACCESS_TOKEN_COOKIE))).toBe(true);
    expect(/;\s*secure/i.test(cookieFor(hardened, REFRESH_TOKEN_COOKIE))).toBe(true);
  });

  it("clears the device and step-up cookies on their own paths", () => {
    const response = NextResponse.json({ ok: true });
    clearDeviceCookie(response);
    clearStepUpCookie(response);

    expect(pathOf(cookieFor(response, DEVICE_TOKEN_COOKIE))).toBe("/");
    expect(pathOf(cookieFor(response, STEPUP_TOKEN_COOKIE))).toBe("/api/auth");
  });
});
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/auth-http.test.ts
```

Expected: the file fails to import — `setDeviceCookie`/`setStepUpCookie`/`clearDeviceCookie`/
`clearStepUpCookie` do not exist — and once they do, the access/refresh cases fail because both cookies
are still `SameSite=lax` with `Path=/`.

### Step 3 — Implement

Rewrite `src/modules/identity/api/auth-http.ts`'s cookie section. Replace the imports (currently
lines 3–10) and `setAuthCookies`/`clearAuthCookies` (currently lines 12–48) with the following; leave
`authJson`, `getClientIdentifier`, and `authErrorResponse` (lines 50–123) unchanged below it:

```ts
import {
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  DEVICE_TOKEN_COOKIE,
  DEVICE_TOKEN_MAX_AGE_SECONDS,
  LOGIN_STEPUP_MAX_AGE_SECONDS,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
  STEPUP_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { AuthTokens } from "@/src/modules/identity/domain/auth-types";

/**
 * Every auth cookie is `HttpOnly` + `SameSite=Strict` (`Secure` in production). The refresh and
 * step-up cookies are further narrowed to `/api/auth`, where both their readers live, so the
 * long-lived token never rides along on ordinary app requests (2d spec §6.6). A `clear*` helper must
 * repeat the exact `Path` its setter used or the browser keeps the stale cookie.
 */
const AUTH_API_PATH = "/api/auth";

function isSecureCookie() {
  return process.env.NODE_ENV === "production";
}

export function setAuthCookies(response: NextResponse, tokens: AuthTokens) {
  response.cookies.set(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    maxAge: ACCESS_TOKEN_MAX_AGE_SECONDS,
  });

  response.cookies.set(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: REFRESH_TOKEN_MAX_AGE_SECONDS,
  });
}

export function clearAuthCookies(response: NextResponse) {
  response.cookies.set(ACCESS_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    maxAge: 0,
  });

  response.cookies.set(REFRESH_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: 0,
  });
}

export function setDeviceCookie(response: NextResponse, rawDeviceId: string) {
  response.cookies.set(DEVICE_TOKEN_COOKIE, rawDeviceId, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    maxAge: DEVICE_TOKEN_MAX_AGE_SECONDS,
  });
}

export function clearDeviceCookie(response: NextResponse) {
  response.cookies.set(DEVICE_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: "/",
    maxAge: 0,
  });
}

export function setStepUpCookie(response: NextResponse, token: string) {
  response.cookies.set(STEPUP_TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: LOGIN_STEPUP_MAX_AGE_SECONDS,
  });
}

export function clearStepUpCookie(response: NextResponse) {
  response.cookies.set(STEPUP_TOKEN_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureCookie(),
    path: AUTH_API_PATH,
    maxAge: 0,
  });
}
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/auth-http.test.ts
```

Expected: green — six cases covering the access/refresh attributes, the narrowed refresh path, the
clearing paths, the device/step-up scoping, and the production-only `Secure` flag.

### Step 5 — Commit

```bash
git add src/modules/identity/api/auth-http.ts tests/unit/auth-http.test.ts
git commit -m "feat(identity): pin auth cookies to SameSite=Strict with scoped paths (2d)"
```

## Task 8 — Routes: login branch + step-up confirm/request + register device

Owner: `code-implementer`. Files: `app/api/auth/login/route.ts`, `app/api/auth/register/route.ts`;
create `app/api/auth/login/step-up/route.ts` and `app/api/auth/login/step-up/request/route.ts`; create
`tests/integration/auth-login-stepup.test.ts`; update `tests/integration/auth-routes.test.ts`.

Depends on: Tasks 5–7 (`loginUser`/`confirmLoginStepUp`/`requestLoginStepUp`, `recordLoginStepUpFailure`,
`registerUser(input, { deviceHash })`, and the cookie setters).

### Step 1 — Write the failing tests

**1a. Create `tests/integration/auth-login-stepup.test.ts`:**

```ts
import { NextRequest } from "next/server";
import { vi } from "vitest";

import {
  ACCESS_TOKEN_COOKIE,
  DEVICE_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  STEPUP_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import {
  getLastNotificationMessageForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";

import { POST as login } from "@/app/api/auth/login/route";
import { POST as confirmStepUp } from "@/app/api/auth/login/step-up/route";
import { POST as requestStepUp } from "@/app/api/auth/login/step-up/request/route";
import { POST as register } from "@/app/api/auth/register/route";

const MEMBER_EMAIL = "member@example.com";
const MEMBER_PASSWORD = "Okkhor2026";

function jsonRequest(url: string, body: unknown, cookies: Record<string, string> = {}) {
  const request = new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  for (const [name, value] of Object.entries(cookies)) {
    request.cookies.set(name, value);
  }

  return request;
}

function cookieValue(
  response: { cookies: { get: (name: string) => { value: string } | undefined } },
  name: string,
) {
  return response.cookies.get(name)?.value;
}

function registerBody() {
  return {
    email: MEMBER_EMAIL,
    displayName: "Ahsan Habib",
    password: MEMBER_PASSWORD,
    locale: "bn-BD",
  };
}

function loginBody() {
  return { email: MEMBER_EMAIL, password: MEMBER_PASSWORD };
}

function codeFromNotification() {
  return /(\d{6})/.exec(getLastNotificationMessageForTesting()?.body ?? "")?.[1] ?? "";
}

describe("login step-up routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("steps up an unknown device, then trusts that device on the next sign-in", async () => {
    await register(jsonRequest("http://localhost/api/auth/register", registerBody()));

    const loginResponse = await login(
      jsonRequest("http://localhost/api/auth/login", loginBody()),
    );
    const loginPayload = (await loginResponse.json()) as {
      status: string;
      destinations: { email: string; phoneNumber?: string };
    };

    expect(loginResponse.status).toBe(200);
    expect(loginPayload.status).toBe("step_up_required");
    expect(loginPayload.destinations.email).toBe("m•••@example.com");
    expect(cookieValue(loginResponse, REFRESH_TOKEN_COOKIE)).toBeFalsy();
    expect(cookieValue(loginResponse, STEPUP_TOKEN_COOKIE)).toBeTruthy();

    const stepUpCookie = String(cookieValue(loginResponse, STEPUP_TOKEN_COOKIE));
    const confirmResponse = await confirmStepUp(
      jsonRequest(
        "http://localhost/api/auth/login/step-up",
        { code: codeFromNotification() },
        { [STEPUP_TOKEN_COOKIE]: stepUpCookie },
      ),
    );

    expect(confirmResponse.status).toBe(200);
    expect(cookieValue(confirmResponse, ACCESS_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(confirmResponse, REFRESH_TOKEN_COOKIE)).toBeTruthy();
    expect(cookieValue(confirmResponse, STEPUP_TOKEN_COOKIE)).toBe("");

    const trustedDevice = String(cookieValue(confirmResponse, DEVICE_TOKEN_COOKIE));
    expect(trustedDevice).toBeTruthy();

    const secondLogin = await login(
      jsonRequest(
        "http://localhost/api/auth/login",
        loginBody(),
        { [DEVICE_TOKEN_COOKIE]: trustedDevice },
      ),
    );
    const secondPayload = (await secondLogin.json()) as { status: string };

    expect(secondPayload.status).toBe("authenticated");
    expect(cookieValue(secondLogin, REFRESH_TOKEN_COOKIE)).toBeTruthy();
  });

  it("resends a fresh code through the step-up request endpoint", async () => {
    await register(jsonRequest("http://localhost/api/auth/register", registerBody()));
    const loginResponse = await login(
      jsonRequest("http://localhost/api/auth/login", loginBody()),
    );
    const stepUpCookie = String(cookieValue(loginResponse, STEPUP_TOKEN_COOKIE));

    const resendResponse = await requestStepUp(
      jsonRequest(
        "http://localhost/api/auth/login/step-up/request",
        {},
        { [STEPUP_TOKEN_COOKIE]: stepUpCookie },
      ),
    );
    const resendPayload = (await resendResponse.json()) as { sent: boolean };

    expect(resendResponse.status).toBe(200);
    expect(resendPayload.sent).toBe(true);
    expect(codeFromNotification()).toMatch(/^\d{6}$/);
  });

  it("always steps up an admin, even on a device it already trusts", async () => {
    const admin = await provisionUser({
      email: "admin@example.com",
      displayName: "Admin",
      password: MEMBER_PASSWORD,
      locale: "bn-BD",
      roles: ["admin"],
    });

    const adminLogin = await login(
      jsonRequest(
        "http://localhost/api/auth/login",
        { email: "admin@example.com", password: MEMBER_PASSWORD },
        { [DEVICE_TOKEN_COOKIE]: String(admin.deviceToken) },
      ),
    );
    const payload = (await adminLogin.json()) as { status: string };

    expect(payload.status).toBe("step_up_required");
    expect(cookieValue(adminLogin, ACCESS_TOKEN_COOKIE)).toBeFalsy();
    expect(cookieValue(adminLogin, STEPUP_TOKEN_COOKIE)).toBeTruthy();
  });

  it("rejects a wrong code and burns the handle after five failed confirms", async () => {
    await register(jsonRequest("http://localhost/api/auth/register", registerBody()));
    const loginResponse = await login(
      jsonRequest("http://localhost/api/auth/login", loginBody()),
    );
    const stepUpCookie = String(cookieValue(loginResponse, STEPUP_TOKEN_COOKIE));

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await confirmStepUp(
        jsonRequest(
          "http://localhost/api/auth/login/step-up",
          { code: "000000" },
          { [STEPUP_TOKEN_COOKIE]: stepUpCookie },
        ),
      );
      const payload = (await response.json()) as { error: { code: string } };

      expect(response.status).toBe(400);
      expect(payload.error.code).toBe("AUTH_VERIFICATION_INVALID");

      if (attempt === 4) {
        expect(cookieValue(response, STEPUP_TOKEN_COOKIE)).toBe("");
      }
    }
  });

  it("rejects a confirm with no step-up handle", async () => {
    const response = await confirmStepUp(
      jsonRequest("http://localhost/api/auth/login/step-up", { code: "123456" }),
    );
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });
});
```

**1b. Update `tests/integration/auth-routes.test.ts`.** The "logs in, refreshes the session, and logs
out" case must now present the registering device, or login returns `step_up_required` and mints no
refresh cookie. Add `DEVICE_TOKEN_COOKIE` to the config import (line 4) and a multi-cookie helper below
`patchRequest` (line 56):

```ts
function withCookie(request: NextRequest, name: string, value: string) {
  request.cookies.set(name, value);
  return request;
}
```

Then replace the login block of that test (currently lines 124–132):

```ts
    const loginResponse = await login(
      jsonRequest("http://localhost/api/auth/login", {
        email: MEMBER_EMAIL,
        password: MEMBER_PASSWORD,
      }),
    );

    const refreshCookie = loginResponse.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
    expect(refreshCookie).toBeTruthy();
```

with a device-carrying login:

```ts
    const deviceCookie = registerResponse.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    const loginResponse = await login(
      withCookie(
        jsonRequest("http://localhost/api/auth/login", {
          email: MEMBER_EMAIL,
          password: MEMBER_PASSWORD,
        }),
        DEVICE_TOKEN_COOKIE,
        String(deviceCookie),
      ),
    );

    const refreshCookie = loginResponse.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
    expect(refreshCookie).toBeTruthy();
```

and change the test's first line (currently line 122) so the register response is captured:

```ts
    const registerResponse = await register(
      jsonRequest("http://localhost/api/auth/register", registerBody()),
    );
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/integration/auth-login-stepup.test.ts tests/integration/auth-routes.test.ts
```

Expected: `auth-login-stepup` fails to import the two new routes; `auth-routes` fails because login
ignores the device and returns a bare `AuthSuccess` body with no `status`.

### Step 3 — Implement

**3a. Rewrite `app/api/auth/login/route.ts`** to branch on `LoginResult`:

```ts
import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
  setAuthCookies,
  setDeviceCookie,
  setStepUpCookie,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { loginUser } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("login", getClientIdentifier(request));

    const body = (await request.json()) as { email?: unknown };
    if (typeof body?.email === "string" && body.email.trim()) {
      await enforceAuthRateLimit("loginAccount", body.email.trim());
    }

    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    const result = await loginUser(body as Parameters<typeof loginUser>[0], {
      deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
    });

    if (result.status === "step_up_required") {
      // 2d §6.5, D-14: an unrecognised device (or any admin) gets a 200 body plus the short-lived
      // `okkhor_stepup` handle; no session is minted until the code is confirmed.
      const response = authJson({
        status: result.status,
        destinations: result.destinations,
      });

      setStepUpCookie(response, result.stepUpToken);

      return response;
    }

    const response = authJson({
      status: result.status,
      user: result.user,
      tokenMeta: {
        accessExpiresAt: result.tokens.accessExpiresAt,
        refreshExpiresAt: result.tokens.refreshExpiresAt,
      },
    });

    setAuthCookies(response, result.tokens);

    if (result.deviceToken) {
      setDeviceCookie(response, result.deviceToken);
    }

    return response;
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

**3b. Create `app/api/auth/login/step-up/route.ts`** (confirm):

```ts
import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  clearStepUpCookie,
  getClientIdentifier,
  setAuthCookies,
  setDeviceCookie,
} from "@/src/modules/identity/api/auth-http";
import { confirmLoginStepUp } from "@/src/modules/identity/application/auth-service";
import {
  enforceAuthRateLimit,
  recordLoginStepUpFailure,
} from "@/src/modules/identity/application/auth-rate-limit";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE, STEPUP_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/**
 * Confirms the emailed/SMS `login_stepup` code behind `POST /api/auth/login/step-up` (2d §6.5). The
 * account is bound by the signed `okkhor_stepup` handle, never the body, so a caller can only finish
 * the sign-in they started. The confirmed device is trusted and cookie-bound; on the fifth wrong code
 * the handle is burned (`okkhor_stepup` cleared), forcing a fresh sign-in.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("loginStepUpConfirm", getClientIdentifier(request));

    const stepUpToken = request.cookies.get(STEPUP_TOKEN_COOKIE)?.value;

    if (!stepUpToken) {
      throw new AuthError(
        "The sign-in cannot be completed. Please sign in again.",
        "AUTH_UNAUTHORIZED",
        401,
      );
    }

    const body = await request.json();
    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;

    try {
      const result = await confirmLoginStepUp(
        stepUpToken,
        body as Parameters<typeof confirmLoginStepUp>[1],
        { deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined },
      );

      const response = authJson({
        status: "authenticated",
        user: result.user,
        tokenMeta: {
          accessExpiresAt: result.tokens.accessExpiresAt,
          refreshExpiresAt: result.tokens.refreshExpiresAt,
        },
      });

      setAuthCookies(response, result.tokens);
      clearStepUpCookie(response);

      if (result.deviceToken) {
        setDeviceCookie(response, result.deviceToken);
      }

      return response;
    } catch (error) {
      if (error instanceof AuthError && error.code === "AUTH_VERIFICATION_INVALID") {
        const burned = await recordLoginStepUpFailure(stepUpToken);

        if (burned) {
          const response = authErrorResponse(error);
          clearStepUpCookie(response);
          return response;
        }
      }

      throw error;
    }
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

**3c. Create `app/api/auth/login/step-up/request/route.ts`** (resend):

```ts
import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { requestLoginStepUp } from "@/src/modules/identity/application/auth-service";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { verifyStepUpToken } from "@/src/modules/identity/domain/auth-jwt";
import { STEPUP_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/**
 * Re-issues and re-delivers the pending `login_stepup` code (2d §6.5). The account is taken from the
 * signed handle, not the body. The `loginStepUpRequest` budget is keyed by the handle's `userId`
 * (one key per account) with the resend cooldown as its window.
 */
export async function POST(request: NextRequest) {
  try {
    const stepUpToken = request.cookies.get(STEPUP_TOKEN_COOKIE)?.value;

    if (!stepUpToken) {
      throw new AuthError(
        "The sign-in cannot be completed. Please sign in again.",
        "AUTH_UNAUTHORIZED",
        401,
      );
    }

    const { userId } = await verifyStepUpToken(stepUpToken);
    await enforceAuthRateLimit("loginStepUpRequest", userId);

    const result = await requestLoginStepUp(stepUpToken);

    return authJson(result);
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

**3d. Update `app/api/auth/register/route.ts`** so sign-up records the presented/new device and sets
`okkhor_device` (D-9) — the registering device is trusted, so the first sign-in right after registering
does not step up (and Task 8's `auth-routes` login carries this cookie):

```ts
import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
  setAuthCookies,
  setDeviceCookie,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { registerUser } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import type { RegistrationInput } from "@/src/modules/identity/domain/auth-schemas";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("register", getClientIdentifier(request));

    const body = await request.json();
    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    // Self-service registration is learner-only by construction (auth-schemas.ts); the previous
    // `roles: ["learner"]` override was removed in the M2 hardening (spec §6.2).
    const result = await registerUser(body as RegistrationInput, {
      deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
    });
    const response = authJson({
      user: result.user,
      tokenMeta: {
        accessExpiresAt: result.tokens.accessExpiresAt,
        refreshExpiresAt: result.tokens.refreshExpiresAt,
      },
    });

    setAuthCookies(response, result.tokens);

    if (result.deviceToken) {
      setDeviceCookie(response, result.deviceToken);
    }

    return response;
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

### Step 4 — Run to pass

```bash
npx vitest run tests/integration/auth-login-stepup.test.ts tests/integration/auth-routes.test.ts
```

Expected: green — the five step-up cases (unknown-device flow + trusted-device skip, resend, admin
always steps up, five-failure burn, missing handle) and every existing auth-routes case with the
device-carrying login.

### Step 5 — Commit

```bash
git add app/api/auth/login/route.ts app/api/auth/register/route.ts app/api/auth/login/step-up/route.ts app/api/auth/login/step-up/request/route.ts tests/integration/auth-login-stepup.test.ts tests/integration/auth-routes.test.ts
git commit -m "feat(identity): branch login into device step-up and trust the registering device (2d)"
```

## Task 9 — Routes: refresh re-key + verify-email session threading

Owner: `code-implementer`. Files: `app/api/auth/refresh/route.ts`,
`app/api/auth/verify-email/confirm/route.ts`; create `tests/integration/auth-refresh-reuse.test.ts`;
update `tests/integration/security-routes.test.ts`.

Depends on: Tasks 5–8 (`refreshUserSession(refreshToken, { deviceHash })`, the session-keyed `refresh`
limit, `hashDeviceId`, `verifyEmail(actor, …)` now taking `sessionId`, and `setDeviceCookie`).

> **No change to `app/api/auth/sessions/[id]/route.ts`.** The spec's file map lists it, but the
> device-forgetting lives in the service: Task 5's `revokeSession` already deletes the bound
> `auth_devices` row (2d §6.8). This task adds the integration coverage that proves it, and fixes the
> `extraSession` fixture the new required `familyId`/`lastSeenAt` fields break.

### Step 1 — Write the failing tests

**1a. Create `tests/integration/auth-refresh-reuse.test.ts`:**

```ts
import { NextRequest } from "next/server";
import { vi } from "vitest";

import {
  ACCESS_TOKEN_COOKIE,
  DEVICE_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import { resetLogNotificationChannelForTesting } from "@/src/modules/platform/infrastructure/log-notification-channel";

import { POST as refresh } from "@/app/api/auth/refresh/route";
import { POST as register } from "@/app/api/auth/register/route";

const MEMBER_EMAIL = "rotator@example.com";
const MEMBER_PASSWORD = "Okkhor2026";

function requestWithCookies(url: string, cookies: Record<string, string>, body?: unknown) {
  const request = new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  for (const [name, value] of Object.entries(cookies)) {
    request.cookies.set(name, value);
  }

  return request;
}

function cookieValue(
  response: { cookies: { get: (name: string) => { value: string } | undefined } },
  name: string,
) {
  return response.cookies.get(name)?.value;
}

function registerBody() {
  return {
    email: MEMBER_EMAIL,
    displayName: "Session Rotator",
    password: MEMBER_PASSWORD,
    locale: "bn-BD",
  };
}

describe("refresh reuse detection", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("rotates a bound refresh token, then revokes the family on a late replay", async () => {
    const registered = await register(
      requestWithCookies("http://localhost/api/auth/register", {}, registerBody()),
    );
    const originalRefresh = String(cookieValue(registered, REFRESH_TOKEN_COOKIE));
    const deviceToken = String(cookieValue(registered, DEVICE_TOKEN_COOKIE));

    expect(cookieValue(registered, ACCESS_TOKEN_COOKIE)).toBeTruthy();
    expect(originalRefresh).toBeTruthy();
    expect(deviceToken).toBeTruthy();

    const first = await refresh(
      requestWithCookies("http://localhost/api/auth/refresh", {
        [REFRESH_TOKEN_COOKIE]: originalRefresh,
        [DEVICE_TOKEN_COOKIE]: deviceToken,
      }),
    );
    const successor = String(cookieValue(first, REFRESH_TOKEN_COOKIE));

    expect(first.status).toBe(200);
    expect(successor).toBeTruthy();
    expect(successor).not.toBe(originalRefresh);

    const now = Date.now();
    vi.useFakeTimers();
    vi.setSystemTime(now + 60_000); // past the 15 s grace window

    const replay = await refresh(
      requestWithCookies("http://localhost/api/auth/refresh", {
        [REFRESH_TOKEN_COOKIE]: originalRefresh,
        [DEVICE_TOKEN_COOKIE]: deviceToken,
      }),
    );

    expect(replay.status).toBe(401);
    expect(((await replay.json()) as { error: { code: string } }).error.code).toBe("AUTH_TOKEN_INVALID");
    expect(cookieValue(replay, REFRESH_TOKEN_COOKIE)).toBe("");

    // The late replay revoked the whole family, so the successor just minted is dead too.
    const successorReplay = await refresh(
      requestWithCookies("http://localhost/api/auth/refresh", {
        [REFRESH_TOKEN_COOKIE]: successor,
        [DEVICE_TOKEN_COOKIE]: deviceToken,
      }),
    );

    expect(successorReplay.status).toBe(401);
    expect(cookieValue(successorReplay, ACCESS_TOKEN_COOKIE)).toBe("");
  });

  it("rejects a bound refresh token presented without its device cookie (D-12)", async () => {
    const registered = await register(
      requestWithCookies("http://localhost/api/auth/register", {}, registerBody()),
    );
    const refreshCookie = String(cookieValue(registered, REFRESH_TOKEN_COOKIE));

    const response = await refresh(
      requestWithCookies("http://localhost/api/auth/refresh", {
        [REFRESH_TOKEN_COOKIE]: refreshCookie,
      }),
    );

    expect(response.status).toBe(401);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("AUTH_TOKEN_INVALID");
  });
});
```

**1b. Update `tests/integration/security-routes.test.ts`.** `AuthSessionRecord` now requires `familyId`
and `lastSeenAt` (Task 2), so the `extraSession` fixture must supply them, and a device can be bound:

```ts
function extraSession(id: string, userId: string, deviceId?: string): AuthSessionRecord {
  return {
    id,
    userId,
    familyId: `family-${id}`,
    deviceId,
    refreshTokenHash: "test-hash",
    createdAt: "2026-01-01T00:00:00.000Z",
    lastSeenAt: "2026-01-01T00:00:00.000Z",
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
}
```

Add a case to the `describe("security routes", …)` block proving the device-forgetting:

```ts
  it("forgets the bound device when its session is revoked", async () => {
    const member = await persona("01712345678");
    const repository = getAuthRepository();
    await repository.createDevice({
      id: "d-extra",
      userId: member.userId,
      deviceHash: "hash-extra",
      createdAt: "2026-01-01T00:00:00.000Z",
      lastSeenAt: "2026-01-01T00:00:00.000Z",
    });
    await repository.createSession(extraSession("s-extra", member.userId, "d-extra"));

    const response = await deleteSessionRoute(
      jsonRequest("DELETE", `${SESSIONS_URL}/s-extra`, undefined, member.token),
      context("s-extra"),
    );

    expect(response.status).toBe(200);
    expect(await repository.getDeviceById("d-extra")).toBeUndefined();
  });
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/integration/auth-refresh-reuse.test.ts tests/integration/security-routes.test.ts
```

Expected: `auth-refresh-reuse` fails — the current refresh route neither verifies the token before the
limiter nor forwards `deviceHash`, so the first rotation 401s on the D-12 device check; `security-routes`
collects but the new device-forgetting case fails.

### Step 3 — Implement

**3a. Rewrite `app/api/auth/refresh/route.ts`** to verify the token, key the limiter by session, and
forward the device hash:

```ts
import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  clearAuthCookies,
  setAuthCookies,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { verifyRefreshToken } from "@/src/modules/identity/domain/auth-jwt";

export const runtime = "nodejs";

/**
 * Rotates the refresh-token pair behind `POST /api/auth/refresh` (2d §6.7, D-13). The `refresh` budget
 * is keyed by the **session id** — `getClientIdentifier` is IP-based and collides behind a NAT — so the
 * token is verified first; a bad signature is a cheap 401 that never touches the rate-limit store. A
 * token bound to a device (D-12) is useless without the matching `okkhor_device` cookie.
 */
export async function POST(request: NextRequest) {
  try {
    const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

    if (!refreshToken) {
      const response = authJson(
        { error: { code: "AUTH_UNAUTHORIZED", message: "Refresh token is required." } },
        { status: 401 },
      );
      clearAuthCookies(response);
      return response;
    }

    const payload = await verifyRefreshToken(refreshToken).catch(() => {
      throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
    });
    await enforceAuthRateLimit("refresh", payload.sessionId);

    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    const result = await refreshUserSession(refreshToken, {
      deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
    });
    const response = authJson({
      user: result.user,
      tokenMeta: {
        accessExpiresAt: result.tokens.accessExpiresAt,
        refreshExpiresAt: result.tokens.refreshExpiresAt,
      },
    });

    setAuthCookies(response, result.tokens);

    return response;
  } catch (error) {
    if (error instanceof AuthError && error.status === 429) {
      return authErrorResponse(error);
    }

    const response = authErrorResponse(error);
    clearAuthCookies(response);

    return response;
  }
}
```

**3b. Update `app/api/auth/verify-email/confirm/route.ts`** so the confirmed session rotates within the
caller's own family (D-11) — pass the acting `sessionId`:

```ts
import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
  setAuthCookies,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { getSessionFromAccessToken, verifyEmail } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/** Resolve the acting member even while the email gate is closed (2b §6.5). */
async function resolveUnverifiedActor(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  return getSessionFromAccessToken(accessToken, { allowUnverified: true });
}

/**
 * The email-verification confirm behind `POST /api/auth/verify-email/confirm` (2b §6.3, §6.7). The
 * code is brute-force limited per client; the account comes from the session. The verified session
 * rotates **within the caller's family** (2d D-11) rather than forking a second live session.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("emailVerifyConfirm", getClientIdentifier(request));

    const actor = await resolveUnverifiedActor(request);
    const body = await request.json();
    const result = await verifyEmail({ id: actor.user.id, sessionId: actor.sessionId }, body);

    const response = authJson({
      user: result.user,
      tokenMeta: {
        accessExpiresAt: result.tokens.accessExpiresAt,
        refreshExpiresAt: result.tokens.refreshExpiresAt,
      },
    });

    setAuthCookies(response, result.tokens);

    return response;
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

**3c. No code change to `app/api/auth/sessions/[id]/route.ts`.** The handler keeps calling
`revokeSession({ id: actor.id }, id)`; Task 5's service performs the `deleteDevice`. The route is left
untouched so the composition root stays thin.

### Step 4 — Run to pass

```bash
npx vitest run tests/integration/auth-refresh-reuse.test.ts tests/integration/security-routes.test.ts tests/integration/auth-email-verification.test.ts
```

Expected: green — the rotation/replay and device-binding cases, the session tests (including the new
device-forgetting case), and the unchanged email-verification flow now that the confirm threads the
acting `sessionId`.

### Step 5 — Commit

```bash
git add app/api/auth/refresh/route.ts app/api/auth/verify-email/confirm/route.ts tests/integration/auth-refresh-reuse.test.ts tests/integration/security-routes.test.ts
git commit -m "feat(identity): re-key the refresh limit by session and thread device and session ids (2d)"
```

## Task 10 — Middleware cross-site bounce + `/auth/bounce`

Owner: `code-implementer`. Files: `middleware.ts`; create `app/(okhor)/auth/bounce/page.tsx`; update
`tests/integration/auth-middleware.test.ts`; create `tests/integration/auth-bounce.test.ts`.

Depends on: Task 9 (`SameSite=Strict` cookies are on the wire, so the bounce hop is now necessary).

> The bounce route is **not** added to the middleware matcher (`config.matcher` has no `/auth` entry
> besides `/auth/verify`), so it stays reachable before a session exists; the second hop is a normal
> same-site navigation, which cannot loop because the bounce only triggers on `sec-fetch-site:
> cross-site`.

### Step 1 — Write the failing tests

**1a. Create `tests/integration/auth-bounce.test.ts`:**

```ts
import { vi } from "vitest";
import { NextRequest } from "next/server";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

vi.mock("@/src/modules/identity/domain/auth-jwt", async () => {
  const actual = await vi.importActual<typeof import("@/src/modules/identity/domain/auth-jwt")>(
    "@/src/modules/identity/domain/auth-jwt",
  );

  return {
    ...actual,
    verifyAccessTokenEdge: vi.fn(async () => ({
      sub: "u-1",
      sessionId: "sess-1",
      emailVerified: true,
      roles: ["learner"],
      type: "access" as const,
    })),
  };
});

import { middleware, config } from "@/middleware";

const BOUNCE_PATH = "/auth/bounce";

describe("auth bounce", () => {
  it("keeps the bounce route out of the matcher so it is reachable pre-session", () => {
    expect(config.matcher).not.toContain(BOUNCE_PATH);
    expect(config.matcher).not.toContain(`${BOUNCE_PATH}/:path*`);
  });

  it("redirects a cross-site top-level deep link to the same-site bounce hop", async () => {
    const request = new NextRequest("http://localhost/library", {
      headers: { "sec-fetch-site": "cross-site" },
    });
    const response = await middleware(request);

    expect(response.status).toBe(307);

    const location = new URL(String(response.headers.get("location")));
    expect(location.pathname).toBe(BOUNCE_PATH);
    expect(location.searchParams.get("next")).toBe("/library");
  });

  it("falls through to /auth on the same-site hop instead of looping back to the bounce", async () => {
    const request = new NextRequest("http://localhost/library", {
      headers: { "sec-fetch-site": "same-site" },
    });
    const response = await middleware(request);
    const location = String(response.headers.get("location"));

    expect(response.status).toBe(307);
    expect(location).toContain("/auth?");
    expect(location).not.toContain(BOUNCE_PATH);
  });

  it("reaches the target on the same-site hop once authenticated", async () => {
    const request = new NextRequest("http://localhost/library", {
      headers: { "sec-fetch-site": "same-site" },
    });
    request.cookies.set(ACCESS_TOKEN_COOKIE, "mock-access-token");

    expect((await middleware(request)).status).toBe(200);
  });
});
```

**1b. Update `tests/integration/auth-middleware.test.ts`.** Add a case after the existing
"redirects unauthenticated requests to /auth" (currently line 38):

```ts
  it("sends a cross-site deep link to the same-site bounce hop, not straight to /auth", async () => {
    const request = new NextRequest("http://localhost/community", {
      headers: { "sec-fetch-site": "cross-site" },
    });
    const response = await middleware(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/auth/bounce");
    expect(response.headers.get("location")).toContain(`next=${encodeURIComponent("/community")}`);
  });
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/integration/auth-bounce.test.ts tests/integration/auth-middleware.test.ts
```

Expected: `auth-bounce` imports fine but the cross-site case fails (the middleware still redirects to
`/auth`); `auth-middleware`'s new case fails the same way.

### Step 3 — Implement

**3a. Update `middleware.ts`.** Replace `redirectToAuth` (currently lines 117–124) so a cross-site
top-level navigation detours through the bounce hop:

```ts
/** A top-level navigation that arrived from another site (2d §6.6) — its Strict cookies are absent. */
function isCrossSiteNavigation(request: NextRequest): boolean {
  return request.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site";
}

function redirectToAuth(request: NextRequest) {
  const url = request.nextUrl.clone();
  const next = `${url.pathname}${url.search}`;

  // With `SameSite=Strict` on every auth cookie, a top-level cross-site deep link arrives without
  // them. Route it through the same-site bounce hop so the follow-up navigation presents the cookie;
  // `/auth/bounce` is not in the matcher, so it is reachable pre-session and cannot loop (2d §6.6).
  if (isCrossSiteNavigation(request)) {
    const bounceUrl = new URL("/auth/bounce", url.origin);
    bounceUrl.searchParams.set("next", next);
    return NextResponse.redirect(bounceUrl);
  }

  const authUrl = new URL("/auth", url.origin);
  authUrl.searchParams.set("next", next);

  return NextResponse.redirect(authUrl);
}
```

Leave `redirectToVerify` and `config.matcher` untouched — `/auth/bounce` must **not** appear in the
matcher.

**3b. Create `app/(okhor)/auth/bounce/page.tsx`** — a client island that immediately re-navigates
same-site:

```tsx
"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";

/**
 * The same-site bounce hop (2d §6.6). A cross-site deep link arrives without the `SameSite=Strict`
 * auth cookies, so the middleware routes it here; this island immediately performs a **same-site**
 * navigation to `next`, which does carry the cookies. If the member is still unauthenticated, the
 * middleware then falls through to the normal `/auth` redirect — and never back to the bounce.
 */
export default function AuthBouncePage() {
  const router = useRouter();

  useEffect(() => {
    const next = new URLSearchParams(window.location.search).get("next");
    router.replace(resolveSafeNextPath(next));
  }, [router]);

  return null;
}
```

### Step 4 — Run to pass

```bash
npx vitest run tests/integration/auth-bounce.test.ts tests/integration/auth-middleware.test.ts
```

Expected: green — the bounce is out of the matcher, the cross-site hop is redirected to `/auth/bounce`,
the same-site hop falls through to `/auth` (no loop) or reaches the target when authenticated, and every
existing middleware case still passes.

### Step 5 — Commit

```bash
git add middleware.ts "app/(okhor)/auth/bounce/page.tsx" tests/integration/auth-middleware.test.ts tests/integration/auth-bounce.test.ts
git commit -m "feat(identity): bounce cross-site deep links through a same-site hop (2d)"
```

## Task 11 — Client & i18n: `login` union, step-up wrappers, `identity.stepUp.*`

Owner: `code-implementer`. Files: `src/modules/identity/client/session-client.ts`;
`src/modules/experience/i18n/messages/en/identity.ts`; `src/modules/experience/i18n/messages/bn/identity.ts`;
`tests/unit/session-client.test.ts`; `tests/unit/i18n.test.ts`.

Depends on: Tasks 8–9 (the login/step-up endpoints exist and return the discriminated bodies this client
consumes).

> The client is the second consumer of the `status: "step_up_required"` wire shape (Task 8's login
> route). `login()` returns a discriminated result instead of a bare `UserProfile` (spec §6.8); the
> masked destinations ride along so the step-up screen can name where the code went without re-fetching.
> The `sentToEmail` / `sentToEmailAndPhone` / `subtitle` copy resolves server-side and is threaded into
> the island as labels (`ADR-002`), exactly like `identity.verify.*`.

### Step 1 — Write the failing tests

**1a. Update `tests/unit/session-client.test.ts`.** Extend the import at the top (currently lines 3–11)
and add three cases inside `describe("session client", …)`:

```ts
import {
  confirmEmailVerification,
  confirmLoginStepUp,
  confirmPhoneVerification,
  ensureSession,
  getUserInitials,
  login,
  removePhoneNumber,
  requestEmailVerification,
  requestLoginStepUp,
  requestPhoneVerification,
} from "@/src/modules/identity/client/session-client";
```

```ts
  it("returns an authenticated result when the device is already trusted", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ status: "authenticated", user: { id: "u-1" }, tokenMeta: {} }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(login("member@example.com", "Okkhor2026")).resolves.toMatchObject({
      status: "authenticated",
      user: { id: "u-1" },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ email: "member@example.com", password: "Okkhor2026" }),
      }),
    );
  });

  it("returns a step-up-required result with masked destinations for a new device", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ status: "step_up_required", destinations: { email: "m•••@example.com" } }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(login("member@example.com", "Okkhor2026")).resolves.toEqual({
      status: "step_up_required",
      destinations: { email: "m•••@example.com" },
    });
  });

  it("drives the step-up confirm and resend endpoints", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: "u-1" } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ sent: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    expect((await confirmLoginStepUp("123456")).id).toBe("u-1");
    await expect(requestLoginStepUp()).resolves.toEqual({ sent: true });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/auth/login/step-up",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ code: "123456" }) }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/login/step-up/request",
      expect.objectContaining({ method: "POST" }),
    );
  });
```

**1b. Update `tests/unit/i18n.test.ts`.** Add a case inside `describe("i18n catalog", …)` after the
email-verification case (currently line 59–62):

```ts
  it("ships the new-device step-up screen copy in both locales", () => {
    expect(t("en", "identity.stepUp.title").length).toBeGreaterThan(0);
    expect(t("en", "identity.stepUp.fieldCode").length).toBeGreaterThan(0);
    expect(t("bn", "identity.stepUp.fieldCode").length).toBeGreaterThan(0);
  });
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/session-client.test.ts tests/unit/i18n.test.ts
```

Expected: `session-client` fails to resolve `login` / `confirmLoginStepUp` / `requestLoginStepUp` from
the module; `i18n` throws `Missing message` for `identity.stepUp.title`.

### Step 3 — Implement

**3a. Update `src/modules/identity/client/session-client.ts`.** Add the discriminated login and the two
step-up wrappers next to `ensureSession` (after `logoutSession`, currently line 79). `postAuthJson`
already carries the body/headers and `credentials: "include"`, so nothing else changes:

```ts
/** The step-up-required login branch, carrying the masked destinations the screen names (2d §6.5). */
export type CredentialLoginResult =
  | { status: "authenticated"; user: UserProfile }
  | {
      status: "step_up_required";
      destinations: { email: string; phoneNumber?: string };
    };

/**
 * Signs a member in. A known device returns `authenticated`; an unrecognised device (or any admin)
 * returns `step_up_required` with the masked destinations — a 200 from the route, never an error
 * (`2d` §6.5, D-14). Only the confirmed step-up mints a session.
 */
export async function login(email: string, password: string): Promise<CredentialLoginResult> {
  const payload = await postAuthJson<{
    status?: string;
    user?: UserProfile;
    destinations?: { email: string; phoneNumber?: string };
  }>("/api/auth/login", { email, password });

  if (payload.status === "step_up_required" && payload.destinations) {
    return { status: "step_up_required", destinations: payload.destinations };
  }

  if (!payload.user) {
    throw new Error("Authentication request failed.");
  }

  return { status: "authenticated", user: payload.user };
}

/** Confirms the emailed/SMS `login_stepup` code and returns the now-authenticated member (2d §6.5). */
export async function confirmLoginStepUp(code: string): Promise<UserProfile> {
  const payload = await postAuthJson<{ user: UserProfile }>("/api/auth/login/step-up", { code });

  return payload.user;
}

/** Re-issues the pending `login_stepup` code; the account is bound by the `okkhor_stepup` cookie. */
export async function requestLoginStepUp(): Promise<{ sent: boolean }> {
  return postAuthJson<{ sent: boolean }>("/api/auth/login/step-up/request");
}
```

**3b. Append the `identity.stepUp.*` block to `src/modules/experience/i18n/messages/en/identity.ts`**
(after the `securityWorkbench` block, before the closing `} as const;`):

```ts
  // app/(okhor)/auth/step-up/page.tsx + step-up-panel.tsx — the new-device step-up screen (2d §6.5/§6.9).
  "identity.stepUp.title": "Confirm it's you",
  "identity.stepUp.subtitle":
    "This looks like a new device. Enter the 6-digit code we sent you to continue.",
  "identity.stepUp.sentToEmail": "We sent a 6-digit code to {destination}.",
  "identity.stepUp.sentToEmailAndPhone":
    "We sent a 6-digit code to {destination} and to your mobile number.",
  "identity.stepUp.fieldCode": "Sign-in code",
  "identity.stepUp.submit": "Confirm and sign in",
  "identity.stepUp.submitting": "Confirming...",
  "identity.stepUp.resend": "Resend code",
  "identity.stepUp.resendIn": "Resend in {seconds}s",
  "identity.stepUp.resent": "A new code is on its way.",
  "identity.stepUp.invalid": "That code is incorrect or has expired.",
  "identity.stepUp.requestFailed": "Could not send the code. Please try again.",
  "identity.stepUp.signOut": "Start over",
```

**3c. Add the exhaustive Bangla parity to `src/modules/experience/i18n/messages/bn/identity.ts`** (the
same order, before the closing `};`; `identityMessagesBn` is a `Record<IdentityKey, string>`, so the
build fails if any key is missing):

```ts
  // app/(okhor)/auth/step-up/page.tsx + step-up-panel.tsx — the new-device step-up screen (2d §6.5/§6.9).
  "identity.stepUp.title": "আপনি যে আপনিই তা নিশ্চিত করুন",
  "identity.stepUp.subtitle": "এটি একটি নতুন ডিভাইস বলে মনে হচ্ছে। চালিয়ে যেতে আমরা পাঠানো ৬ সংখ্যার কোডটি লিখুন।",
  "identity.stepUp.sentToEmail": "আমরা {destination}-এ একটি ৬ সংখ্যার কোড পাঠিয়েছি।",
  "identity.stepUp.sentToEmailAndPhone": "আমরা {destination}-এ এবং আপনার মোবাইল নম্বরে একটি ৬ সংখ্যার কোড পাঠিয়েছি।",
  "identity.stepUp.fieldCode": "সাইন-ইন কোড",
  "identity.stepUp.submit": "নিশ্চিত করে সাইন ইন করুন",
  "identity.stepUp.submitting": "নিশ্চিত করা হচ্ছে...",
  "identity.stepUp.resend": "কোড পুনরায় পাঠান",
  "identity.stepUp.resendIn": "{seconds} সেকেন্ডে পুনরায় পাঠান",
  "identity.stepUp.resent": "একটি নতুন কোড পাঠানো হয়েছে।",
  "identity.stepUp.invalid": "কোডটি ভুল বা মেয়াদোত্তীর্ণ।",
  "identity.stepUp.requestFailed": "কোড পাঠানো যায়নি। আবার চেষ্টা করুন।",
  "identity.stepUp.signOut": "আবার শুরু করুন",
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/session-client.test.ts tests/unit/i18n.test.ts
```

Expected: green — the login union returns `authenticated` vs `step_up_required` with masked destinations,
both step-up wrappers hit their endpoints, and the new catalog block resolves in both locales with exact
en/bn parity (the "same key set in every locale" case holds).

### Step 5 — Commit

```bash
git add src/modules/identity/client/session-client.ts src/modules/experience/i18n/messages/en/identity.ts src/modules/experience/i18n/messages/bn/identity.ts tests/unit/session-client.test.ts tests/unit/i18n.test.ts
git commit -m "feat(identity): add the login step-up client and its bilingual copy (2d)"
```

## Task 12 — UI: step-up panel & page, credential routing, last-seen, admin labels

Owner: `code-implementer`. Files: create `src/modules/identity/ui/step-up-panel.tsx`; create
`app/(okhor)/auth/step-up/page.tsx`; update `src/modules/identity/ui/credential-auth-panel.tsx`;
update `src/modules/identity/ui/security-workbench.tsx`; update `app/admin/settings/page.tsx`; create
`tests/integration/step-up-panel.test.tsx`; update `tests/integration/security-page.test.tsx`.

Depends on: Tasks 5–7 (`listActiveSessions` carries `lastSeenAt`; the step-up endpoints and cookie
helpers exist) and Task 11 (`login` union, `confirmLoginStepUp`, `requestLoginStepUp`, the
`identity.stepUp.*` copy).

> `/auth/step-up` is **not** in the middleware matcher (Task 10 note), so it is reachable before a
> session exists. The page resolves no privileged data; the masked destination the island names rides
> in on the `to`/`also` query params the credential island set — values that are already masked, so no
> raw contact point is ever placed in a URL (2d §6.9, D-8). `app/(okhor)/auth/page.tsx` is unchanged:
> the credential island needs no new label to hand off to the step-up route.

### Step 1 — Write the failing tests

**1a. Create `tests/integration/step-up-panel.test.tsx`:**

```tsx
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, refresh: vi.fn(), push: vi.fn() }),
}));

import { LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS } from "@/src/modules/identity/domain/auth-config";
import { StepUpPanel, type StepUpPanelLabels } from "@/src/modules/identity/ui/step-up-panel";

const labels: StepUpPanelLabels = {
  subtitle: "This looks like a new device.",
  sentToEmail: "We sent a 6-digit code to {destination}.",
  sentToEmailAndPhone: "We sent a 6-digit code to {destination} and your mobile.",
  fieldCode: "Sign-in code",
  submit: "Confirm and sign in",
  submitting: "Confirming...",
  resend: "Resend code",
  resendIn: "Resend in {seconds}s",
  resent: "A new code is on its way.",
  invalid: "That code is incorrect or has expired.",
  requestFailed: "Could not send the code. Please try again.",
  signOut: "Start over",
};

describe("step-up panel", () => {
  beforeEach(() => {
    replaceMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("names the masked destination and confirms the code", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ user: { id: "u-1" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<StepUpPanel labels={labels} nextPath="/library" sentTo="m•••@example.com" />);

    expect(screen.getByText(/m•••@example\.com/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Sign-in code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm and sign in" }));

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/library"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login/step-up",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ code: "123456" }) }),
    );
  });

  it("resends the code once the cooldown elapses", async () => {
    vi.useFakeTimers();

    try {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ sent: true }), { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);

      render(<StepUpPanel labels={labels} nextPath="/library" />);

      expect(screen.getByRole("button", { name: /Resend/ })).toBeDisabled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS * 1000);
      });

      fireEvent.click(screen.getByRole("button", { name: /Resend/ }));
      await act(async () => {});

      expect(fetchMock).toHaveBeenCalledWith(
        "/api/auth/login/step-up/request",
        expect.objectContaining({ method: "POST" }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("surfaces a rejected code as an alert", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: { message: "The verification code is invalid or expired." } }), {
          status: 400,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<StepUpPanel labels={labels} nextPath="/library" />);

    fireEvent.change(screen.getByLabelText("Sign-in code"), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm and sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The verification code is invalid or expired.",
    );
  });
});
```

**1b. Update `tests/integration/security-page.test.tsx`.** Add a case after "signs a session out
through the API" (currently line 69):

```tsx
  it("shows when a session was last seen", () => {
    render(
      <SecurityWorkbench
        sessions={[
          {
            id: "s-current",
            createdAt: "2026-03-01T00:00:00.000Z",
            expiresAt: "2026-04-01T00:00:00.000Z",
            lastSeenAt: "2026-03-20T00:00:00.000Z",
            isCurrent: true,
          },
        ]}
      />,
    );

    expect(screen.getByText("Last seen 2026-03-20")).toBeInTheDocument();
  });
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/integration/step-up-panel.test.tsx tests/integration/security-page.test.tsx
```

Expected: `step-up-panel` fails to import `step-up-panel.tsx` (it does not exist); `security-page` has
no "Last seen …" line because `SecurityWorkbench` renders none.

### Step 3 — Implement

**3a. Create `src/modules/identity/ui/step-up-panel.tsx`:**

```tsx
"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { confirmLoginStepUp, requestLoginStepUp } from "@/src/modules/identity/client/session-client";
import { LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS } from "@/src/modules/identity/domain/auth-config";

const INPUT_CLASSES =
  "w-full px-4 py-3 rounded-xl bg-surface-container-low border border-outline-variant/35 text-center text-lg tracking-[0.4em] text-on-surface focus:outline-none focus:border-primary";
const PRIMARY_BUTTON_CLASSES =
  "w-full py-3 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary text-sm font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-opacity disabled:opacity-50";
const SECONDARY_BUTTON_CLASSES =
  "w-full py-2.5 rounded-xl bg-surface-container-high border border-outline-variant/35 text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors disabled:opacity-50";

/** The localized copy the step-up island needs, resolved server-side (`ADR-002`). */
export type StepUpPanelLabels = {
  subtitle: string;
  sentToEmail: string;
  sentToEmailAndPhone: string;
  fieldCode: string;
  submit: string;
  submitting: string;
  resend: string;
  resendIn: string;
  resent: string;
  invalid: string;
  requestFailed: string;
  signOut: string;
};

/**
 * The new-device step-up island on `/auth/step-up` (`2d` §6.5/§6.8). It mirrors the verify-email
 * island: an explicit submit (never on the sixth digit), a live 60 s resend cooldown, and a
 * `role="alert"` status. The account is bound by the `okkhor_stepup` cookie, so the island never
 * sends a user id — only the code.
 */
export function StepUpPanel({
  nextPath,
  sentTo,
  sentToPhone = false,
  labels,
}: {
  nextPath: string;
  /** The already-masked destination (`a•••@x.com`) the login response produced; optional. */
  sentTo?: string;
  /** Whether the code was also delivered to a verified mobile (`sentToEmailAndPhone`). */
  sentToPhone?: boolean;
  labels: StepUpPanelLabels;
}) {
  const router = useRouter();
  const codeInputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS);
  const [statusTone, setStatusTone] = useState<"neutral" | "success" | "error">("neutral");
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    codeInputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (secondsLeft <= 0) {
      return;
    }

    const timer = setInterval(() => {
      setSecondsLeft((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsLeft]);

  const destinationLabel = sentTo
    ? (sentToPhone ? labels.sentToEmailAndPhone : labels.sentToEmail).replace("{destination}", sentTo)
    : labels.subtitle;

  async function handleSubmit() {
    setSubmitting(true);

    try {
      await confirmLoginStepUp(code.trim());
      router.replace(nextPath);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.invalid);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    setResending(true);

    try {
      await requestLoginStepUp();
      setSecondsLeft(LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS);
      setStatusTone("success");
      setStatusMessage(labels.resent);
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.requestFailed);
    } finally {
      setResending(false);
    }
  }

  const statusToneClass =
    statusTone === "error"
      ? "text-error"
      : statusTone === "success"
        ? "text-primary"
        : "text-on-surface-variant";

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmit();
      }}
    >
      <p className="text-xs text-on-surface-variant leading-relaxed">{destinationLabel}</p>

      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-on-surface-variant" htmlFor="sign-in-code">
          {labels.fieldCode}
        </label>
        <input
          autoComplete="one-time-code"
          className={INPUT_CLASSES}
          id="sign-in-code"
          inputMode="numeric"
          maxLength={6}
          name="sign-in-code"
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
          ref={codeInputRef}
          value={code}
        />
      </div>

      {statusMessage ? (
        <p
          className={`text-xs leading-relaxed ${statusToneClass}`}
          role={statusTone === "error" ? "alert" : "status"}
        >
          {statusMessage}
        </p>
      ) : null}

      <button
        className={PRIMARY_BUTTON_CLASSES}
        disabled={submitting || code.length !== 6}
        type="submit"
      >
        {submitting ? labels.submitting : labels.submit}
      </button>

      <button
        className={SECONDARY_BUTTON_CLASSES}
        disabled={resending || secondsLeft > 0}
        onClick={handleResend}
        type="button"
      >
        {secondsLeft > 0 ? labels.resendIn.replace("{seconds}", String(secondsLeft)) : labels.resend}
      </button>

      <p className="text-center text-xs text-on-surface-variant">
        <button
          className="font-bold text-primary hover:underline"
          onClick={() => router.replace("/auth")}
          type="button"
        >
          {labels.signOut}
        </button>
      </p>
    </form>
  );
}
```

**3b. Create `app/(okhor)/auth/step-up/page.tsx`** — a server page mirroring `/auth/verify`:

```tsx
import type { Metadata } from "next";
import Link from "next/link";
import React from "react";

import { resolveSafeNextPath } from "@/src/modules/identity/domain/auth-navigation";
import { StepUpPanel, type StepUpPanelLabels } from "@/src/modules/identity/ui/step-up-panel";
import { t } from "@/src/modules/experience/i18n";

import { getLocale } from "../../../i18n";

export const metadata: Metadata = {
  title: "Confirm Sign-In | Okkhor",
};

/**
 * The new-device step-up screen (`2d` §6.5/§6.8). It resolves no privileged data — the account is
 * bound by the `okkhor_stepup` cookie, not the URL — and only reads `next` (where to continue) plus
 * the masked `to`/`also` the credential island forwarded. `/auth/step-up` is not in the middleware
 * matcher, so it renders before any session exists.
 */
export default async function LoginStepUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; to?: string; also?: string }>;
}) {
  const locale = await getLocale();
  const params = await searchParams;

  const stepUpLabels: StepUpPanelLabels = {
    subtitle: t(locale, "identity.stepUp.subtitle"),
    sentToEmail: t(locale, "identity.stepUp.sentToEmail"),
    sentToEmailAndPhone: t(locale, "identity.stepUp.sentToEmailAndPhone"),
    fieldCode: t(locale, "identity.stepUp.fieldCode"),
    submit: t(locale, "identity.stepUp.submit"),
    submitting: t(locale, "identity.stepUp.submitting"),
    resend: t(locale, "identity.stepUp.resend"),
    resendIn: t(locale, "identity.stepUp.resendIn"),
    resent: t(locale, "identity.stepUp.resent"),
    invalid: t(locale, "identity.stepUp.invalid"),
    requestFailed: t(locale, "identity.stepUp.requestFailed"),
    signOut: t(locale, "identity.stepUp.signOut"),
  };

  return (
    <div className="okhor-shell min-h-screen bg-surface text-on-surface flex flex-col justify-between editorial-grid">
      <header className="h-16 px-6 lg:px-12 flex items-center justify-between border-b border-outline-variant/20 bg-surface/80 backdrop-blur-md">
        <Link
          href="/"
          className="text-2xl font-extrabold font-headline tracking-tight text-on-surface"
        >
          Okkhor
        </Link>
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="text-xs font-semibold text-on-surface-variant hover:text-on-surface transition-colors"
          >
            {t(locale, "identity.auth.landingLink")}
          </Link>
          <span className="px-3 py-1.5 rounded-lg bg-surface-container-high border border-outline-variant/30 text-xs font-bold flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-primary">language</span>
            {t(locale, "identity.auth.language")}
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <section className="w-full max-w-md p-8 sm:p-10 space-y-6">
          <div>
            <h1 className="font-headline font-extrabold text-2xl sm:text-3xl text-on-surface">
              {t(locale, "identity.stepUp.title")}
            </h1>
          </div>

          <StepUpPanel
            labels={stepUpLabels}
            nextPath={resolveSafeNextPath(params.next)}
            sentTo={params.to}
            sentToPhone={params.also === "phone"}
          />
        </section>
      </main>

      <footer className="py-5 px-6 text-center text-[11px] text-outline">
        {t(locale, "identity.auth.federatedNote")}
      </footer>
    </div>
  );
}
```

**3c. Update `src/modules/identity/ui/credential-auth-panel.tsx`.** Extend the client import
(currently line 7) and replace `handleLogin` (currently lines 164–179) so a step-up-required login
hands off to the step-up route:

```ts
import {
  ensureSession,
  getUserInitials,
  login,
  logoutSession,
  type SessionPayload,
} from "@/src/modules/identity/client/session-client";
```

```ts
  async function handleLogin() {
    setLoading(true);

    try {
      const result = await login(email, password);

      if (result.status === "step_up_required") {
        // 2d §6.8: an unrecognised device needs the emailed/SMS code first. Forward the masked
        // destination the login response produced so the step-up screen can name where it went; the
        // values are already masked, so no raw contact point is placed in the URL (D-8).
        const params = new URLSearchParams({ next: nextPath });

        params.set("to", result.destinations.email);

        if (result.destinations.phoneNumber) {
          params.set("also", "phone");
        }

        router.replace(`/auth/step-up?${params.toString()}`);
        return;
      }

      setStatusTone("success");
      setStatusMessage(labels.loginSuccess);
      router.replace(nextPath);
      router.refresh();
    } catch (error) {
      setStatusTone("error");
      setStatusMessage(error instanceof Error ? error.message : labels.loginFailed);
    } finally {
      setLoading(false);
    }
  }
```

(`postJson` stays — registration and the reset flow still use it.)

**3d. Update `src/modules/identity/ui/security-workbench.tsx`** to show when each session was last
seen (2d §6.8). Add `lastSeen` to the label type (after `expires`, currently line 20), to
`DEFAULT_LABELS` (after `expires`, currently line 42), and a line to the session row (after the
`expires` span, currently line 155):

```ts
  lastSeen: string;
```

```ts
  lastSeen: "Last seen {date}",
```

```tsx
                  {session.lastSeenAt ? (
                    <span>{labels.lastSeen.replace("{date}", formatDay(session.lastSeenAt))}</span>
                  ) : null}
```

**3e. Update `app/admin/settings/page.tsx`** — the `RATE_LIMIT_LABELS` map (currently lines 24–36) is
typed `Record<keyof typeof AUTH_RATE_LIMITS, string>`, so Task 6's two new scopes must be labelled:

```ts
  loginAccount: "Sign in (account)",
  loginStepUpRequest: "Sign-in step-up code request",
  loginStepUpConfirm: "Sign-in step-up confirmation",
  register: "Registration",
```

### Step 4 — Run to pass

```bash
npx vitest run tests/integration/step-up-panel.test.tsx tests/integration/security-page.test.tsx
```

Expected: green — the island names the masked destination, confirms the code and redirects to `next`,
resends behind the live cooldown, and surfaces a rejected code as an alert; the workbench prints the
"Last seen …" line; every existing security-page case still passes.

### Step 5 — Commit

```bash
git add src/modules/identity/ui/step-up-panel.tsx "app/(okhor)/auth/step-up/page.tsx" src/modules/identity/ui/credential-auth-panel.tsx src/modules/identity/ui/security-workbench.tsx app/admin/settings/page.tsx tests/integration/step-up-panel.test.tsx tests/integration/security-page.test.tsx
git commit -m "feat(identity): add the step-up screen and surface device last-seen (2d)"
```

---

## Task 13 — Final verification gate

Owner: `code-implementer`. Files: none.

Depends on: all.

### Step 1 — Full static + unit gate

```bash
npm run typecheck && npm run lint && npm test
```

Expected: `tsc --noEmit` clean, `eslint .` clean, and the full vitest suite green (including the 2d
files: `tests/unit/identity-devices-migration.test.ts`, the new `tests/unit/auth-devices.test.ts`, the
extended `tests/unit/auth-store.test.ts`, `tests/postgres/postgres-repositories.test.ts`, the new
`tests/unit/auth-session-rotation.test.ts` and the extended `tests/unit/auth-service.test.ts` /
`tests/unit/security.test.ts`, the extended `tests/unit/auth-rate-limit.test.ts`, the new
`tests/unit/auth-http.test.ts`, the new `tests/integration/auth-login-stepup.test.ts` and extended
`tests/integration/auth-routes.test.ts`, the new `tests/integration/auth-refresh-reuse.test.ts` and
extended `tests/integration/security-routes.test.ts`, the extended `tests/integration/auth-middleware.test.ts`
and the new `tests/integration/auth-bounce.test.ts`, the extended `tests/unit/session-client.test.ts`
and `tests/unit/i18n.test.ts`, and the new `tests/integration/step-up-panel.test.tsx` and extended
`tests/integration/security-page.test.tsx`).

### Step 2 — The Postgres suite

2d adds the `auth_devices` table and the `family_id` / `last_seen_at` / `rotated_at` / `revoked_at`
columns on `auth_sessions`, so the Postgres repository coverage that Task 4 extended must pass against
a real database:

```bash
npm run test:postgres
```

Expected: green where `DATABASE_URL` is set; the suite auto-skips when it is not.

### Step 3 — Resolve residues

If Steps 1–2 surface failures, fix them and re-run the focused file list from the owning task before
re-running the full gate. Commit any residue fix as a follow-up of the task that owned the file.

### Step 4 — Grep checks

Confirm the surface is complete and nothing leaked out of scope:

```bash
grep -rn "login_stepup" src app | sort
grep -rn "auth_devices\|device_hash\|family_id" src app migrations | sort
grep -rn "LOGIN_STEPUP_MAX_AGE_SECONDS\|LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS\|REFRESH_ROTATION_GRACE_MS\|MAX_GRACE_FORKS\|DEVICE_TOKEN_MAX_AGE_SECONDS\|MAX_ACTIVE_SESSIONS_PER_USER" src | sort
grep -rn "SameSite" src app | sort
grep -rni "TBD\|TODO\|FIXME" docs/plans/2026-12-04-identity-hardening-2d.md
```

Expected:
- `login_stepup` appears only in `auth-service.ts` (the issue + redeem calls against
  `auth_verification_codes`).
- `auth_devices` / `device_hash` appear in the migration, `auth-devices.ts`, the memory store, the
  Postgres repository, and `auth-service.ts` — and nowhere in the UI.
- Every `LOGIN_STEPUP_*`, `REFRESH_ROTATION_*`, `MAX_GRACE_FORKS`, `DEVICE_TOKEN_MAX_AGE_SECONDS`, and
  `MAX_ACTIVE_SESSIONS_PER_USER` constant is defined in `auth-config.ts` and referenced only by the
  layers that consume it.
- `SameSite` appears only in `auth-http.ts` (all four cookies set `SameSite=Strict`).
- The placeholder grep prints nothing.

### Step 5 — Commit

```bash
git commit --allow-empty -m "chore: finish identity-hardening sub-phase 2d (new-device step-up + session/token hardening)"
```

---

## Acceptance criteria (EARS)

- When a member signs in from an **unrecognised device**, the login endpoint returns `200` with
  `status: "step_up_required"` and the masked destinations, issues a short-lived `login_stepup` handle,
  and mints **no** session until the code is redeemed. *(Task 5, 8)*
- When a member signs in from a **trusted device** (a live `auth_devices` row for that user), the login
  endpoint skips the step-up and mints the session directly. *(Task 5, 8)*
- When an **admin** signs in, the system always requires step-up regardless of device trust. *(Task 5)*
- While a step-up is pending, when the member submits the delivered code to `/api/auth/login/step-up`,
  the system redeems the latest unused `login_stepup` code, mints the session, registers the device, and
  clears the step-up cookie. *(Task 5, 8)*
- When the confirmation code is wrong, expired, or already used, the system returns
  `AUTH_VERIFICATION_INVALID` (400) and stamps nothing; after **five** failed attempts the handle is
  burned. *(Task 5, 8)*
- When a rotated refresh token is presented again after the grace window, the system revokes the
  **entire family**; the whole token chain is dead. *(Task 5, 9)*
- When a refresh token is presented **within** the grace window, the system returns the same rotated row
  (no additional fork), and `MAX_GRACE_FORKS` bounds concurrent forks. *(Task 5, 9)*
- When a member exceeds `MAX_ACTIVE_SESSIONS_PER_USER`, the system silently evicts the
  least-recently-seen family. *(Task 5)*
- When the `refresh` rate-limit key's ephemeral store is unavailable, the limit fails **closed** and the
  request is refused with `AUTH_RATE_LIMITED`. *(Task 6)*
- When a member changes their password, every **other** family is revoked (`password_change`) and every
  **other** device is deleted, keeping the acting session signed in; a password **reset** revokes
  **every** family and deletes **every** device. *(Task 5)*
- When an email-verified member confirms the verify-email code, the session is rotated **in lineage**
  (the same family), not forked. *(Task 5, 9)*
- All four auth cookies (`okkhor_access`, `okkhor_refresh`, `okkhor_device`, `okkhor_stepup`) set
  `HttpOnly`, `SameSite=Strict`, and `Secure` in production; `okkhor_refresh` and `okkhor_stepup` are
  scoped `Path=/api/auth`. *(Task 7)*
- When a **cross-site** navigation reaches a protected page, the middleware redirects it to the
  same-site `/auth/bounce` route carrying `next`, and `/auth/bounce` is outside the matcher. *(Task 10)*
- The step-up client surfaces the discriminated `CredentialLoginResult` (either `authenticated` or
  `step_up_required` with `destinations`), and the step-up wrappers drive the two `/api/auth/login/step-up*`
  endpoints. *(Task 11)*
- The step-up island names the masked destination, keeps the resend control disabled through the live
  cooldown, submits only on an explicit press, and renders a rejected code as a `role="alert"` status.
  *(Task 12)*
- The security workbench prints each session's **last seen** day. *(Task 12)*
- The admin settings page labels the two new step-up rate-limit scopes; the bilingual catalog keeps the
  same key set in every locale and `identity.stepUp.*` resolves in both `en` and `bn`. *(Task 11, 12)*
- The full gate — `npm run typecheck && npm run lint && npm test`, plus `npm run test:postgres` — passes
  on the completed slice. *(Task 13)*

## Out-of-scope follow-ups (separate plans)

- **Deferred within SP2** — idle-family expiry (`SESSION_IDLE_MAX_DAYS`); a member-facing
  `GET /api/auth/devices` surface; absolute family-lifetime caps.
- **Deferred, unassigned** — device fingerprinting; DPoP / mTLS-bound tokens; a SIEM pipeline for auth
  events; phone-as-sign-in; SMS password reset.
- **L12** — password policy hardening.
- **Parent-spec follow-ups** — transport/input hardening (**SP4**); discipline catalog (**SP3**).
