# Admin Sign-In Hardening — WP-C Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **This plan has five ordered parts.** **A** — data + domain primitives (migration, TOTP, encryption, config, JWT handle, types, repository round-trip). **B** — application services (the `loginUser` admin branch, the three confirm use-cases, the best-effort audit writer, rate-limit scopes). **C** — routes. **D** — the `/auth/admin` page, the island, `credential-auth-panel` hand-off, and en/bn copy. **E** — tests + docs close-out. Execute **A → B → C → D → E** in order; each depends on the one before.

**Goal:** Give administrators a dedicated sign-in entry (`/auth/admin`) with their own second factor — **TOTP / authenticator** (RFC 6238), single-use **recovery codes**, and a queryable **admin authn audit trail** — while leaving the member journey untouched.

**Architecture:** Everything lives inside the **`identity` module** (`domain` / `application` / `infrastructure` / `ui` / `api`), which already owns the member credential path and depends only on `platform` (`module-boundaries.md`). The dedicated `/auth/admin` page lives in the `(okhor)` group and renders in the okhor shell. The admin second factor reuses the **existing `POST /api/auth/login`** credential path (one enumeration defence, one rate limiter, one device handler) and swaps the email/SMS `login_stepup` factor for a possession factor only for accounts holding `admin`. All copy is resolved server-side and passed as a typed `labels` prop (`ADR-002`).

**Tech Stack:** TypeScript (strict), Next.js 15 App Router / React 19, zod, vitest 4, the `pg` driver, node-pg-migrate, `node:crypto` (HMAC-SHA1, AES-256-GCM, HKDF, `randomBytes`/`randomInt`), the `@` root alias. Shell is PowerShell 5. **No new npm dependency** (decision C9).

**Spec:** [2026-12-05-admin-signin-hardening-design.md](../specs/2026-12-05-admin-signin-hardening-design.md) §3 (C1–C12), §4 (flow), §5 (data model), §6 (module placement), §7 (gating), §9 (test plan).
**Workplan:** [2026-12-05-master-workplan.md](2026-12-05-master-workplan.md) §2 WP-C, §3 D1, §4 Wave 3.

## Global Constraints

- **No new npm package** (C9). TOTP, base32, `otpauth://`, encryption, and hashing are all built on `node:crypto` and the existing `hashOpaqueToken`/`constantTimeEqualsHex` helpers ([auth-hash.ts](../../../src/modules/identity/domain/auth-hash.ts)). A QR renderer is the only thing a package would buy, and it is deferred (J7).
- **One migration, timestamped after the applied head.** `migrations/20261205200000_admin_totp_and_audit.cjs` sorts after `20261205190000` (the current head) so `check-order: true` passes. It **creates three tables only** — no existing table is rewritten.
- **RLS + the one-policy runbook checklist.** Every new table gets the exact pattern from [20261205160000_account_identity_hub.cjs](../../../migrations/20261205160000_account_identity_hub.cjs#L66-L87): a guarded `GRANT … TO okkhor_app`, `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL … FROM PUBLIC`, a `DO $do$` loop revoking `anon`/`authenticated`, and a `"<table>_app_all" AS PERMISSIVE FOR ALL TO okkhor_app USING (true) WITH CHECK (true)` policy. The `down` drops the three tables (and their policies).
- **The member path is unchanged.** A non-admin account still gets `authenticated` (known device) or `step_up_required` (email/SMS). Only `user.roles.includes("admin")` takes the TOTP branch. No `login_stepup` code is issued to an admin.
- **The secret is never stored in clear and never logged.** AES-256-GCM, key derived via HKDF-SHA256 from the mandatory `AUTH_JWT_SECRET`; stored as `iv:tag:ciphertext` (hex). A DB dump yields no live authenticator secret (C5).
- **The admin handle is separate from the member handle.** A distinct cookie (`okkhor_admin_totp`) and a distinct JWT `type` (`admin_totp`), so an admin handle cannot be redeemed at the member step-up endpoint and vice-versa (C8, F2).
- **Audit writes are best-effort.** `recordAdminAudit` swallows its own errors — a logging failure must never block or fail a sign-in (§7).
- **`t(locale, key)` never enters the client bundle** (ADR-002): the `/auth/admin` server page resolves its strings and passes them down as `labels` props.
- **Every admin TOTP endpoint is rate-limited fail-closed and burns the handle after 5 failures** (mirrors F6, the member step-up model).
- **`PublicProfile` is not touched.** Nothing here is publicly renderable.

### Resolved decisions (from the approved design — correct before implementing if any is wrong)

- **C1** — dedicated page `/auth/admin` (sibling of `/auth`, `/auth/step-up`; reachable unauthenticated).
- **C2** — the admin page posts to the **same** `POST /api/auth/login`; the response is `totp_required` or `totp_enroll_required` for an admin.
- **C3** — TOTP replaces email/SMS **as the admin factor only**; members keep the email/SMS step-up.
- **C4** — first admin sign-in **forces enrolment** (no lock-out; the bootstrapped admin has no authenticator yet).
- **C5** — the secret is encrypted at rest (AES-256-GCM, key derived from `AUTH_JWT_SECRET`).
- **C6** — **ten** single-use recovery codes, generated at enrolment confirm, shown once, stored only as `hashOpaqueToken` hashes.
- **C7** — a dedicated `auth_admin_audit` table.
- **C8** — a dedicated `okkhor_admin_totp` handle cookie with JWT `type: "admin_totp"`.
- **C9** — no new npm dependency (manual base32 secret + copyable `otpauth://` URI).
- **C10** — the audit trail ships with a write path **and** an admin-only `GET /api/admin/audit`; the console viewer is deferred to WP-E.
- **C11** *(plan-level)* — TOTP parameters: HMAC-SHA1, **6** digits, **30 s** step, **±1 step** skew; a code is single-use per step (a `last_used_step` replay guard).
- **C12** *(plan-level)* — recovery codes are formatted as two 5-character base32 groups (`XXXXX-XXXXX`), normalized (uppercase, hyphen-stripped) before hashing/comparison.

## File Structure

**Create**
- `migrations/20261205200000_admin_totp_and_audit.cjs` — the three tables.
- `src/modules/identity/domain/totp.ts` — RFC 6238 primitives + base32 + `otpauth://` builder.
- `src/modules/identity/domain/admin-totp.ts` — secret encrypt/decrypt + recovery-code mint/normalize.
- `src/modules/identity/ui/admin-signin-panel.tsx` — the `/auth/admin` credential+TOTP island.
- `app/(okhor)/auth/admin/page.tsx` — the server page (i18n labels, `next` param).
- `app/api/auth/admin/totp/route.ts`, `app/api/auth/admin/totp/enroll/route.ts`, `app/api/auth/admin/recovery/route.ts` — POST the admin second factor.
- `app/api/admin/audit/route.ts` — admin-only audit read.
- `tests/unit/totp.test.ts`, `tests/unit/admin-totp.test.ts`, `tests/unit/admin-auth-service.test.ts`, `tests/unit/admin-totp-migration.test.ts`, `tests/integration/admin-auth-routes.test.ts`, `tests/integration/admin-signin-page.test.tsx`.

**Modify**
- `src/modules/identity/domain/auth-config.ts` — admin TOTP constants.
- `src/modules/identity/domain/auth-jwt.ts` — `signAdminTotpToken` / `verifyAdminTotpToken`.
- `src/modules/identity/domain/auth-types.ts` — records + repository methods.
- `src/modules/identity/domain/auth-schemas.ts` — the three confirm schemas.
- `src/modules/identity/infrastructure/auth-store.ts` and `src/modules/identity/infrastructure/postgres-auth-repository.ts` — the new repository methods.
- `src/modules/identity/application/auth-service.ts` — admin branch + the confirm use-cases + audit.
- `src/modules/identity/application/auth-rate-limit.ts` — three scopes + `recordAdminTotpFailure`.
- `src/modules/identity/api/auth-http.ts` — `setAdminTotpCookie` / `clearAdminTotpCookie`.
- `src/modules/identity/client/session-client.ts` — the admin totp statuses + client calls.
- `src/modules/identity/ui/credential-auth-panel.tsx` — forward an admin to `/auth/admin`.
- `src/modules/experience/i18n/messages/en/identity.ts` and `bn/identity.ts` — `identity.adminAuth.*`.
- `tests/unit/auth-service.test.ts` — the admin-branch assertion.

---

## Part A — Data + domain primitives

### Task A1 — Migration: TOTP credentials, recovery codes, admin audit

**Files:**
- Create `migrations/20261205200000_admin_totp_and_audit.cjs`
- Create `tests/unit/admin-totp-migration.test.ts`

**Interfaces**
- `auth_totp_credentials`: `user_id text PRIMARY KEY REFERENCES auth_users(id) ON DELETE CASCADE`, `secret_ciphertext text NOT NULL`, `confirmed_at timestamptz`, `last_used_step bigint`, `created_at timestamptz NOT NULL`, `updated_at timestamptz NOT NULL`.
- `auth_recovery_codes`: `id text PRIMARY KEY`, `user_id text NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE`, `code_hash text NOT NULL`, `used_at timestamptz`, `created_at timestamptz NOT NULL`; index on `(user_id)`.
- `auth_admin_audit`: `id text PRIMARY KEY`, `user_id text REFERENCES auth_users(id) ON DELETE SET NULL`, `event text NOT NULL`, `ip text`, `user_agent text`, `metadata jsonb NOT NULL DEFAULT '{}'::jsonb`, `created_at timestamptz NOT NULL`; index on `(user_id, created_at DESC)`.

- [ ] **Step 1 — Write the migration.** Mirror the header (`/* eslint-disable camelcase */`, `exports.shorthands = undefined;`) and structure of [20261205160000_account_identity_hub.cjs](../../../migrations/20261205160000_account_identity_hub.cjs). Create the three tables with `pgm.createTable`, add the two indexes with `pgm.createIndex`, then apply the **runbook checklist per table** exactly as that migration does (guarded grant, `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL … FROM PUBLIC`, the `anon`/`authenticated` `DO $do$` revoke loop, and the `"<table>_app_all" … TO okkhor_app` policy). The `down` drops each policy with `DROP POLICY IF EXISTS` then `pgm.dropTable` in reverse dependency order (`auth_recovery_codes`, `auth_admin_audit`, `auth_totp_credentials`).
- [ ] **Step 2 — Write the migration test.** Follow the widened fake-PGM harness in [account-identity-hub-migration.test.ts](../../../tests/unit/account-identity-hub-migration.test.ts) (`addColumns`/`createIndex`/`createTable`/`dropTable`/`dropColumns`/`sql`, each pushing `event:string`). Load `../../migrations/20261205200000_admin_totp_and_audit.cjs` and assert: `up` emits `createTable:auth_totp_credentials`, `createTable:auth_recovery_codes`, `createTable:auth_admin_audit`, the `auth_recovery_codes` `(user_id)` index, the `auth_admin_audit` `(user_id,created_at)` index, and three `sql:` events each containing `TO okkhor_app`; `down` emits the three `dropTable:` events.
- [ ] **Step 3 — Run it.** `npm run test -- tests/unit/admin-totp-migration.test.ts` → green.
- [ ] **Step 4 — Commit.** `feat(identity): add TOTP credential, recovery-code, and admin audit tables`.

### Task A2 — TOTP primitives (`domain/totp.ts`)

**Files:**
- Create `src/modules/identity/domain/totp.ts`
- Create `tests/unit/totp.test.ts`

**Interfaces** (all exported, all `node:crypto`-only)
- `generateTotpSecret(): string` — 20 random bytes (`randomBytes(20)`) base32-encoded, **no padding**.
- `encodeBase32(buffer: Buffer): string` / `decodeBase32(secret: string): Buffer` — RFC 4648 alphabet `A–Z2–7`, case-insensitive decode, ignore spaces/hyphens.
- `generateTotpCode(secret: string, options?: { at?: number | Date; stepSeconds?: number; digits?: number }): string` — HMAC-SHA1 over the 8-byte big-endian counter, dynamic truncation, zero-padded to `digits`.
- `verifyTotpCode(secret: string, code: string, options?: { at?: number | Date; window?: number }): { valid: boolean; step?: number }` — tries `-window … +window` (default ±1); on a match returns the matched `step: number` (floor(epoch/30)); a shape mismatch returns `{ valid: false }`.
- `buildOtpAuthUri(params: { secret: string; accountName: string; issuer: string }): string` — `otpauth://totp/<issuer>:<accountName>?secret=<secret>&issuer=<issuer>&algorithm=SHA1&digits=6&period=30` (label and query URL-encoded).

- [ ] **Step 1 — Implement the primitives.** `generateTotpCode`: `const counter = Math.floor(atSeconds / stepSeconds)`; write it into an 8-byte buffer (`writeBigUInt64BE`); `createHmac("sha1", decodeBase32(secret)).update(counterBuffer).digest()`; dynamic truncation (offset = `digest[19] & 0x0f`; 31-bit big-endian int) then `% 10**digits`, `padStart(digits, "0")`.
- [ ] **Step 2 — Unit tests.** In `tests/unit/totp.test.ts`: (a) **RFC 6238 SHA1 vectors** — secret = ASCII `"12345678901234567890"` (i.e. `encodeBase32(Buffer.from("12345678901234567890"))`), and assert the 6-digit code equals the **last six digits** of the RFC's 8-digit value at T = 59, 1111111109, 1111111111, 1234567890, 2000000000, 20000000000 (`287082`, `081804`, `050471`, `005924`, `279037`, `353130`); (b) base32 round-trip `decodeBase32(encodeBase32(buf))` equals `buf`; (c) `buildOtpAuthUri` starts with `otpauth://totp/Okkhor%3A`… and carries `secret=`, `issuer=`, `digits=6`, `period=30`; (d) **skew**: a code generated at step *n* verifies at step *n±1* but **not** at *n±2*.
- [ ] **Step 3 — Run it.** `npm run test -- tests/unit/totp.test.ts` → green.
- [ ] **Step 4 — Commit.** `feat(identity): add RFC 6238 TOTP primitives and an otpauth URI builder`.

### Task A3 — Secret encryption + recovery codes (`domain/admin-totp.ts`)

**Files:**
- Create `src/modules/identity/domain/admin-totp.ts`
- Create `tests/unit/admin-totp.test.ts`

**Interfaces**
- `encryptTotpSecret(secret: string): string` — AES-256-GCM with a key derived by **HKDF-SHA256** (`hkdfSync("sha256", getAuthSecret(), SALT, INFO, 32)`, `INFO = "okkhor-admin-totp-v1"`), a fresh 12-byte `randomBytes` iv; output `iv:tag:ciphertext` (all hex).
- `decryptTotpSecret(payload: string): string` — reverses it; a tampered ciphertext/tag **throws**.
- `generateRecoveryCodes(count: number): string[]` — each `XXXXX-XXXXX` (10 random base32 chars from `randomBytes`, uppercased, grouped 5-5).
- `normalizeRecoveryCode(code: string): string` — uppercase, strip non-alphanumerics (so `abcde-fghij` and `ABCDE FGHIJ` hash identically).

- [ ] **Step 1 — Implement it.** Import `getAuthSecret` from [auth-config.ts](../../../src/modules/identity/domain/auth-config.ts). Use `createCipheriv("aes-256-gcm", key, iv)`, `createDecipheriv` with `setAuthTag` for decrypt. Recovery chars: map random bytes to the RFC 4648 alphabet (`A–Z2–7`), take 10.
- [ ] **Step 2 — Unit tests.** In `tests/unit/admin-totp.test.ts`: encrypt→decrypt round-trips the exact secret; flipping a ciphertext byte makes `decryptTotpSecret` throw; `generateRecoveryCodes(10)` returns 10 unique `XXXXX-XXXXX` strings; `normalizeRecoveryCode("abcde-FGHIJ")` === `"ABCDEFGHIJ"`.
- [ ] **Step 3 — Run it.** `npm run test -- tests/unit/admin-totp.test.ts` → green.
- [ ] **Step 4 — Commit.** `feat(identity): encrypt admin TOTP secrets and mint recovery codes`.

### Task A4 — Config, JWT handle, types, repository round-trip

**Files:**
- Modify `src/modules/identity/domain/auth-config.ts`
- Modify `src/modules/identity/domain/auth-jwt.ts`
- Modify `src/modules/identity/domain/auth-types.ts`
- Modify `src/modules/identity/domain/auth-schemas.ts`
- Modify `src/modules/identity/infrastructure/auth-store.ts`
- Modify `src/modules/identity/infrastructure/postgres-auth-repository.ts`

**Interfaces**
- **auth-config.ts** adds: `ADMIN_TOTP_TOKEN_COOKIE = "okkhor_admin_totp"`, `ADMIN_TOTP_MAX_AGE_SECONDS = 600`, `ADMIN_TOTP_MAX_FAILED_ATTEMPTS = 5`, `ADMIN_RECOVERY_CODE_COUNT = 10`.
- **auth-jwt.ts** adds: `signAdminTotpToken(userId: string): Promise<string>` (HS256, subject = userId, `{ type: "admin_totp" }`, `expiresIn: ADMIN_TOTP_MAX_AGE_SECONDS`) and `verifyAdminTotpToken(token: string): Promise<{ userId: string }>` (validates the type, else throws `AuthError("...", "AUTH_TOKEN_INVALID", 401)`). Mirror `signStepUpToken`/`verifyStepUpToken`.
- **auth-types.ts** adds:
  ```ts
  export type TotpCredentialRecord = {
    userId: string; secretCiphertext: string; confirmedAt?: string;
    lastUsedStep?: number; createdAt: string; updatedAt: string;
  };
  export type RecoveryCodeRecord = {
    id: string; userId: string; codeHash: string; usedAt?: string; createdAt: string;
  };
  export type AdminAuditEvent =
    | "password_ok" | "totp_enroll_started" | "totp_enrolled" | "totp_success"
    | "totp_failure" | "recovery_success" | "recovery_failure" | "totp_reset";
  export type AdminAuditRecord = {
    id: string; userId?: string; event: AdminAuditEvent; ip?: string;
    userAgent?: string; metadata: Record<string, unknown>; createdAt: string;
  };
  ```
  and these `AuthRepository` methods: `getTotpCredential(userId)`, `upsertTotpCredential(record)`, `getRecoveryCodesByUserId(userId)`, `createRecoveryCodes(records)`, `consumeRecoveryCode(id, usedAt)`, `deleteRecoveryCodesByUserId(userId)`, `createAdminAudit(record)`, `listAdminAudit(options?: { limit?: number; userId?: string })`.
- **auth-schemas.ts** adds: `adminTotpCodeSchema = z.object({ code: z.string().regex(/^\d{6}$/) })` → `AdminTotpCodeInput`; reuse it for enrol; `adminRecoveryCodeSchema = z.object({ code: z.string().trim().min(6).max(32) })` → `AdminRecoveryCodeInput`.

- [ ] **Step 1 — Config + JWT.** Add the four constants; add the two JWT functions modelled on the step-up pair ([auth-jwt.ts L93–123](../../../src/modules/identity/domain/auth-jwt.ts)).
- [ ] **Step 2 — Types + schemas.** Add the records, the two input schemas, and the eight `AuthRepository` methods (typed, no bodies).
- [ ] **Step 3 — In-memory store.** In [auth-store.ts](../../../src/modules/identity/infrastructure/auth-store.ts): extend `AuthStore` with `totpCredentialsByUserId: Map<string, TotpCredentialRecord>`, `recoveryCodesByUserId: Map<string, RecoveryCodeRecord[]>`, `adminAudit: AdminAuditRecord[]` (init them in `createStore`), and implement the eight methods (`upsertTotpCredential` sets by `userId`; `consumeRecoveryCode` stamps `usedAt`; `listAdminAudit` returns newest-first, capped by `limit`).
- [ ] **Step 4 — Postgres repository.** In [postgres-auth-repository.ts](../../../src/modules/identity/infrastructure/postgres-auth-repository.ts) implement the same eight methods with SQL (row ↔ record mapping; `metadata` as `jsonb`; `listAdminAudit` ordered `created_at DESC LIMIT $1`).
- [ ] **Step 5 — Typecheck.** `npm run typecheck` → the repository interface is satisfied by both implementations.
- [ ] **Step 6 — Commit.** `feat(identity): add the admin TOTP handle, records, and repository methods`.

---

## Part B — Application services

### Task B1 — The `loginUser` admin branch

**Files:**
- Modify `src/modules/identity/application/auth-service.ts`
- Modify `tests/unit/auth-service.test.ts`

**Interfaces**
- `LoginResult` gains two variants:
  ```ts
  | { status: "totp_required"; adminToken: string }
  | { status: "totp_enroll_required"; adminToken: string; secret: string; otpAuthUri: string }
  ```
- In `loginUser`, replace the `isAdmin` handling (currently `[auth-service.ts L581–596](../../../src/modules/identity/application/auth-service.ts#L581-L596)`): after `passwordValid`, if `user.roles.includes("admin")` →
  1. `await recordAdminAudit("password_ok", { userId: user.id, ...options?.deviceContext })`;
  2. `const credential = await getAuthRepository().getTotpCredential(user.id)`;
  3. **confirmed** → `return { status: "totp_required", adminToken: await signAdminTotpToken(user.id) }`;
  4. **not confirmed** → `secret = generateTotpSecret()`, `upsertTotpCredential({ userId, secretCiphertext: encryptTotpSecret(secret), confirmedAt: undefined, createdAt, updatedAt })`, `await recordAdminAudit("totp_enroll_started", { userId })`, `return { status: "totp_enroll_required", adminToken, secret, otpAuthUri: buildOtpAuthUri({ secret, accountName: user.email, issuer: "Okkhor" }) }`.
  - The admin branch returns **before** `issueLoginStepUp`, so no email/SMS code is sent (C3).

- [ ] **Step 1 — Implement the branch.** Import `signAdminTotpToken`, `generateTotpSecret`, `encryptTotpSecret`, `buildOtpAuthUri`, and the audit writer from B2 (write B2 first if needed, or stub `recordAdminAudit` inline). Keep the member branch (`!isAdmin`) byte-for-byte unchanged.
- [ ] **Step 2 — Test.** In `tests/unit/auth-service.test.ts`, add a case: provision an `admin`, call `loginUser` with the right password → the result is `totp_required` (or `totp_enroll_required` on the first run) and **no** `login_stepup` verification code exists for the user (`getLatestVerificationCode(id,"login_stepup")` is `undefined`). Add a member case asserting the member still gets `authenticated`/`step_up_required`.
- [ ] **Step 3 — Run.** `npm run test -- tests/unit/auth-service.test.ts` → green.
- [ ] **Step 4 — Commit.** `feat(identity): route admins to TOTP instead of email step-up on login`.

### Task B2 — Confirm use-cases + the audit writer

**Files:**
- Modify `src/modules/identity/application/auth-service.ts`
- Create `tests/unit/admin-auth-service.test.ts`

**Interfaces**
- `recordAdminAudit(event: AdminAuditEvent, details: { userId?: string; ip?: string; userAgent?: string; metadata?: Record<string, unknown> }): Promise<void>` — **best-effort**: builds an `AdminAuditRecord` (`id: randomUUID()`, `createdAt: now`) and `await repository.createAdminAudit(record)` inside a `try/catch` that only `console.error`s (never throws).
- `confirmAdminTotp(adminToken, input: AdminTotpCodeInput, options?: DeviceSignInOptions): Promise<AuthSessionGrant & { status: "authenticated" }>` — `verifyAdminTotpToken` → user; load the **confirmed** credential (else `AUTH_UNAUTHORIZED`); decrypt; `verifyTotpCode(secret, code)`; require `valid` **and** `step !== credential.lastUsedStep` (replay guard); on failure `recordAdminAudit("totp_failure", …)` + throw `AuthError("The code is invalid or expired.", "AUTH_VERIFICATION_INVALID", 400)`; on success set `lastUsedStep = step`, `upsertTotpCredential`, `recordAdminAudit("totp_success", …)`, `birthSessionFamily(user, { deviceHash: options?.deviceHash })`, return `{ status: "authenticated", ...grant }`.
- `confirmTotpEnrollment(adminToken, input: AdminTotpCodeInput, options?): Promise<AuthSessionGrant & { status: "authenticated"; recoveryCodes: string[] }>` — verify handle → user; load the **pending** credential (`confirmedAt` unset, else `AUTH_UNAUTHORIZED`); decrypt; verify the code; on success: `confirmedAt = now`, `deleteRecoveryCodesByUserId(user.id)`, `codes = generateRecoveryCodes(ADMIN_RECOVERY_CODE_COUNT)`, `createRecoveryCodes(codes.map(c => ({ id: randomUUID(), userId, codeHash: hashOpaqueToken(normalizeRecoveryCode(c)), createdAt: now })))`, upsert credential, `recordAdminAudit("totp_enrolled", …)`, mint the session, return the grant **plus the plaintext `recoveryCodes` (shown once)**.
- `confirmAdminRecovery(adminToken, input: AdminRecoveryCodeInput, options?): Promise<AuthSessionGrant & { status: "authenticated" }>` — verify handle → user; load the user's recovery codes; find the one whose `codeHash` matches `hashOpaqueToken(normalizeRecoveryCode(input.code))` with `constantTimeEqualsHex`, unused; if none → `recordAdminAudit("recovery_failure", …)` + throw `AUTH_VERIFICATION_INVALID`; else `consumeRecoveryCode(id, now)`, `recordAdminAudit("recovery_success", …)`, mint the session.
- `listAdminAudit(actor: { id: string; roles: UserRole[] }, options?: { limit?: number }): Promise<AdminAuditRecord[]>` — throws `AuthError("Administrator access required.", "AUTH_FORBIDDEN", 403)` unless `actor.roles.includes("admin")`; else `repository.listAdminAudit(options)`.

- [ ] **Step 1 — Implement `recordAdminAudit`.** Place it near the other internal helpers. It must never reject.
- [ ] **Step 2 — Implement the three confirms + `listAdminAudit`.** Reuse `assertDeviceCapacity`/`birthSessionFamily` exactly as `confirmLoginStepUp` does so the device-cap and session-family behaviour is identical (`[auth-service.ts L600–633](../../../src/modules/identity/application/auth-service.ts#L600-L633)` is the model).
- [ ] **Step 3 — Unit tests.** In `tests/unit/admin-auth-service.test.ts` cover: admin-no-TOTP → `totp_enroll_required`; `confirmTotpEnrollment` with a code generated from the returned secret mints a session and returns **10** recovery codes; a wrong enrolment code is rejected; a confirmed admin → `totp_required`; `confirmAdminTotp` with a valid code succeeds; **replaying the same step** is rejected; `confirmAdminRecovery` succeeds once and the **same code fails** the second time; a non-admin `listAdminAudit` throws 403; and every path writes the expected `auth_admin_audit` row.
- [ ] **Step 4 — Run.** `npm run test -- tests/unit/admin-auth-service.test.ts` → green.
- [ ] **Step 5 — Commit.** `feat(identity): add admin TOTP, enrolment, and recovery confirm use cases`.

### Task B3 — Rate-limit scopes + failure counter

**Files:**
- Modify `src/modules/identity/application/auth-rate-limit.ts`

**Interfaces**
- Add to `AUTH_RATE_LIMITS`: `adminTotpConfirm`, `adminTotpEnroll`, `adminRecoveryConfirm` — each `onStoreFailure: "fail-closed"`, `limit: 10`, `windowSeconds: ADMIN_TOTP_MAX_AGE_SECONDS`.
- `recordAdminTotpFailure(adminToken: string): Promise<boolean>` — mirrors `recordLoginStepUpFailure` with key `"okkhor:auth:admin-totp-fail"` and `ADMIN_TOTP_MAX_FAILED_ATTEMPTS`.

- [ ] **Step 1 — Add the scopes + helper.** Import `ADMIN_TOTP_MAX_AGE_SECONDS` and `ADMIN_TOTP_MAX_FAILED_ATTEMPTS` from auth-config.
- [ ] **Step 2 — Typecheck.** `npm run typecheck` (the new `AuthRateLimitScope` keys are valid).
- [ ] **Step 3 — Commit.** `feat(identity): rate-limit the admin TOTP confirms and count failures`.

---

## Part C — Routes

### Task C1 — Cookie helpers

**Files:**
- Modify `src/modules/identity/api/auth-http.ts`

**Interfaces**
- `setAdminTotpCookie(response, token)` and `clearAdminTotpCookie(response)` — `path: AUTH_API_PATH` (`/api/auth`), `httpOnly`, `sameSite: "strict"`, `secure` in prod, `maxAge: ADMIN_TOTP_MAX_AGE_SECONDS` / `0`. Mirror `setStepUpCookie`/`clearStepUpCookie`.

- [ ] **Step 1 — Add both helpers.**
- [ ] **Step 2 — Commit.** `feat(identity): add the admin TOTP handle cookie helpers`.

### Task C2 — Admin second-factor routes + audit read

**Files:**
- Create `app/api/auth/admin/totp/route.ts`
- Create `app/api/auth/admin/totp/enroll/route.ts`
- Create `app/api/auth/admin/recovery/route.ts`
- Create `app/api/admin/audit/route.ts`
- Create `tests/integration/admin-auth-routes.test.ts`

**Interfaces**
- Each POST route: `enforceAuthRateLimit(<scope>, getClientIdentifier(request))`; read the `ADMIN_TOTP_TOKEN_COOKIE` (else `AuthError(…, "AUTH_UNAUTHORIZED", 401)`); call the matching service with `{ deviceHash, deviceContext, resolveDeviceLimit: resolveDeviceLimitForUser }` (copied from [step-up/route.ts](../../../app/api/auth/login/step-up/route.ts)); on success `setAuthCookies` + `clearAdminTotpCookie` (+ `setDeviceCookie` + `notifyNewDeviceSignIn` when a device was created); on `AUTH_VERIFICATION_INVALID`, `recordAdminTotpFailure(adminToken)` and, when it returns `true`, `clearAdminTotpCookie` before returning the error. The **enroll** route additionally returns `{ recoveryCodes }` from the service in its 200 body.
- `GET /api/admin/audit`: resolve the actor from the access-token cookie with `getSessionFromAccessToken` (the [admin task route pattern](../../../app/api/admin/tasks/route.ts)), build `{ id, roles }`, call `listAdminAudit`, return `{ entries }`; `401` when unauthenticated, `403` when not an admin (the service throws `AUTH_FORBIDDEN`).

- [ ] **Step 1 — Write the three POST routes** (model on `login/step-up/route.ts`; each ~60 lines).
- [ ] **Step 2 — Write the audit GET route** (model on `app/api/admin/tasks/route.ts`).
- [ ] **Step 3 — Integration tests.** In `tests/integration/admin-auth-routes.test.ts` (follow the existing auth-route integration harness): totp happy path → 200 + session cookies; `enroll` → 200 + 10 recovery codes; `recovery` → 200; wrong code ×5 → handle burned (the `okkhor_admin_totp` cookie is cleared on the 5th); missing cookie → 401; `/api/admin/audit` → 401 unauthenticated, 403 for a non-admin, 200 for an admin.
- [ ] **Step 4 — Run.** `npm run test -- tests/integration/admin-auth-routes.test.ts` → green.
- [ ] **Step 5 — Commit.** `feat(identity): add the admin TOTP, enrolment, recovery, and audit routes`.

---

## Part D — UI + copy

### Task D1 — Client session helpers

**Files:**
- Modify `src/modules/identity/client/session-client.ts`

**Interfaces**
- `CredentialLoginResult` widens to include `{ status: "totp_required" }` and `{ status: "totp_enroll_required"; secret: string; otpAuthUri: string }`, and `login()` maps those two payload statuses (the handle travels in the cookie, not the body).
- New: `confirmAdminTotp(code): Promise<UserProfile>`, `confirmTotpEnrollment(code): Promise<{ user: UserProfile; recoveryCodes: string[] }>`, `confirmAdminRecovery(code): Promise<UserProfile>` — each `postAuthJson` to its route.

- [ ] **Step 1 — Add the helpers** beside `confirmLoginStepUp`.
- [ ] **Step 2 — Typecheck.** `npm run typecheck`.
- [ ] **Step 3 — Commit.** `feat(identity): add the admin TOTP client calls`.

### Task D2 — The `/auth/admin` page + island

**Files:**
- Create `src/modules/identity/ui/admin-signin-panel.tsx`
- Create `app/(okhor)/auth/admin/page.tsx`

**Interfaces**
- `AdminSigninPanelLabels = { heading; lead; fieldEmail; fieldPassword; signIn; signingIn; totpTitle; totpLead; fieldCode; verify; verifying; useRecovery; recoveryTitle; recoveryLead; recoveryField; redeem; redeeming; enrolTitle; enrolLead; secretLabel; uriLabel; copy; copied; enrolConfirm; enrolling; recoveryCodesTitle; recoveryCodesLead; recoveryCodesNote; continue; notAdmin; backToMember; invalid; requestFailed }`.
- `AdminSigninPanel({ nextPath, labels })` — `"use client"`. Four states: `credentials` (email+password → `login()`); if `totp_required` → `totp`; if `totp_enroll_required` → `enrol` (show `secret` + copyable `otpAuthUri`, then `CodeInput` → `confirmTotpEnrollment`); after a successful enrol → `codes` (list the 10 recovery codes with a "saved them" confirm → `markSignInSting()` + `router.replace(nextPath)` + `router.refresh()`). On `totp_required` failure with 5 burns the cookie is gone → reset to `credentials`. A member result (`authenticated`/`step_up_required`) shows `labels.notAdmin` + a link to `/auth`.
- `app/(okhor)/auth/admin/page.tsx` — server page mirroring [step-up/page.tsx](../../../app/(okhor)/auth/step-up/page.tsx) (okhor shell + header/footer + `resolveSafeNextPath(searchParams.next)`), resolving every `identity.adminAuth.*` key into `AdminSigninPanelLabels`.

- [ ] **Step 1 — Build the island.** Reuse `CodeInput` and the `PRIMARY_BUTTON_CLASSES`/`INPUT_CLASSES` conventions from [credential-auth-panel.tsx](../../../src/modules/identity/ui/credential-auth-panel.tsx). `markSignInSting()` fires only on a completed sign-in.
- [ ] **Step 2 — Build the page.** Copy the shell markup from [step-up/page.tsx](../../../app/(okhor)/auth/step-up/page.tsx); pass `nextPath`.
- [ ] **Step 3 — Page test.** In `tests/integration/admin-signin-page.test.tsx` (follow an existing `*-page.test.tsx`): renders the panel; an enrol → confirm → recovery-codes → redirect path with `fetch` mocked.
- [ ] **Step 4 — Commit.** `feat(identity): add the dedicated /auth/admin sign-in screen`.

### Task D3 — Member-page hand-off + copy

**Files:**
- Modify `src/modules/identity/ui/credential-auth-panel.tsx`
- Modify `src/modules/experience/i18n/messages/en/identity.ts`
- Modify `src/modules/experience/i18n/messages/bn/identity.ts`

**Interfaces**
- In `handleLogin`, after `login(...)`: if the result is `totp_required` or `totp_enroll_required`, `router.replace(\`/auth/admin?next=${encodeURIComponent(nextPath)}\`)` (the `okkhor_admin_totp` cookie carries the handle across).
- Add the `identity.adminAuth.*` keys to both catalogs (`bn/identity.ts` is an exhaustive `Record<IdentityKey, string>`, so a missing mirror fails typecheck).

- [ ] **Step 1 — Add the hand-off** in `credential-auth-panel.tsx`.
- [ ] **Step 2 — Add the copy** (en then bn, matching keys): `identity.adminAuth.heading`, `.lead`, `.fieldEmail`, `.fieldPassword`, `.signIn`, `.signingIn`, `.totpTitle`, `.totpLead`, `.fieldCode`, `.verify`, `.verifying`, `.useRecovery`, `.recoveryTitle`, `.recoveryLead`, `.recoveryField`, `.redeem`, `.redeeming`, `.enrolTitle`, `.enrolLead`, `.secretLabel`, `.uriLabel`, `.copy`, `.copied`, `.enrolConfirm`, `.enrolling`, `.recoveryCodesTitle`, `.recoveryCodesLead`, `.recoveryCodesNote`, `.continue`, `.notAdmin`, `.backToMember`, `.invalid`, `.requestFailed`.
- [ ] **Step 3 — Typecheck.** `npm run typecheck` (a missing bn mirror fails here).
- [ ] **Step 4 — Commit.** `feat(identity): localize the admin sign-in flow and route admins off the member page`.

---

## Part E — Verification + close-out

### Task E1 — Gates, docs, and the final commit

**Files:**
- Create `docs/architecture/admin-auth-slice.md` (optional slice note)
- Modify `docs/runbooks/*` if a TOTP-reset note is warranted

- [ ] **Step 1 — Full gate.** `npm run typecheck` (0 errors), `npm run lint` (0 errors, ≤ the pre-existing warning count), `npm test` (green; only the Postgres suites skipped), `npm run build` (succeeds).
- [ ] **Step 2 — Migration smoke (local, if a DB is configured).** `npm run db:migrate` applies `20261205200000`; `npm run db:migrate:down` reverses it. If no DB is available, note it and rely on Task A1's unit test.
- [ ] **Step 3 — Audit parity check.** Confirm every admin sign-in path writes exactly one `auth_admin_audit` row per event (`password_ok`, `totp_*`, `recovery_*`) and that `GET /api/admin/audit` returns them newest-first.
- [ ] **Step 4 — Slice note (optional).** `docs/architecture/admin-auth-slice.md`: the factor split (member email/SMS vs admin TOTP), the encrypt-at-rest scheme and its `AUTH_JWT_SECRET` rotation caveat, the recovery-code model, and the audit event list. Add a one-line TOTP-reset note to the auth runbook.
- [ ] **Step 5 — Commit.** `test(identity): cover the admin TOTP flow; document the admin-auth slice`. **Do not push.**

---

## Self-Review

- **Spec coverage:** C1 (D2/Task D2), C2 (B1 + C2), C3 (B1), C4 (B1/B2), C5 (A3), C6 (A3/B2/D2), C7 (A1), C8 (A4/C1), C9 (no dep — A2/A3), C10 (C2 route), C11 (A2), C12 (A3). Design §9 test plan → Tasks A1/A2/A3/B1/B2/C2/D2.
- **Member journey untouched:** the admin branch is the only new branch in `loginUser`; `confirmLoginStepUp`, `issueLoginStepUp`, and the member step-up route are unmodified.
- **Boundaries:** everything is inside `identity` (→ `platform` only); `t` stays server-side; the client islands receive strings, never keys.
- **Migration:** three new tables, each with the full RLS/grant/policy checklist; `down` drops them; the timestamp sorts after the applied head.
- **No dependency added:** TOTP, base32, AES-GCM, HKDF, and hashing are all `node:crypto` + the existing helpers.

## Open Items (confirm before/at implementation)

1. **C9/J7** — ship without a QR renderer (manual secret + `otpauth://` URI)? (Default: yes; QR deferred.)
2. **C4** — force enrolment on the first admin sign-in (no separate "enrol" command)? (Default: yes.)
3. **C6** — exactly **10** recovery codes, single-use, no expiry? (Default: yes.)
4. **A1 index** — the audit read is `(user_id, created_at DESC)` only; is a global `created_at DESC` index wanted for the future console? (Default: no — add it in WP-E with the viewer.)

## Execution Handoff

Execute **A → B → C → D → E** in order. Run `npm run typecheck` after each task and `npm run test` + `npm run lint` before each commit; run the full four-gate set (`typecheck`, `lint`, `test`, `build`) at Task E1. Commit per task with Conventional Commits on `development`; **do not push**.
