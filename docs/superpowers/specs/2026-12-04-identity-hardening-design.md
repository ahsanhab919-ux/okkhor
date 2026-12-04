# Okkhor Identity Hardening (SP2) — Design

- **Date:** 2026-12-04
- **Status:** Proposed — awaiting user review
- **Author:** brainstorming session (user-directed)
- **Scope:** remediate the identity findings from the 2026-12-04 security audit — **M4** (no real MFA;
  a client-side demo OTP), **L5** (auth rate limiter fails open), **L10** (no email/phone verification),
  **L12** (weak password policy — **descoped**, see §4 D4), **L13** (hardcoded dev JWT secret fallback).
  Code changes are **not** part of this document; it is the design that the implementation plan will
  follow.

> Source report: `docs/security/2026-12-04-security-audit-report.md`
> Predecessor spec: `docs/superpowers/specs/2026-12-04-authorization-hardening-design.md` (SP1)
> Model reference: the Netflix sign-in flow (email-first account; optional, verified mobile; one-time
> code step-up at new-device sign-in).

## 1. Problem

The audit found the identity module's second factor and contact verification to be nominal:

- **M4** — there is no real MFA. `src/modules/identity/ui/phone-auth-flow.tsx` holds
  `const DEMO_OTP = "246810"` and compares the typed code to it **in the browser**; no server ever
  issues or checks a code. The "OTP" screen is a UI demo, not an authentication control.
- **L5** — `enforceAuthRateLimit` (`src/modules/identity/application/auth-rate-limit.ts`) `catch`es a
  store failure and `return`s, so a Redis outage silently removes every auth throttle (login,
  register, password-reset, refresh). An attacker who can degrade the store bypasses all limits.
- **L10** — registration accepts any `email` string with no verification, and there is no phone
  verification at all. `auth_users.email` is optional and explicitly **not** an identifier
  (`migrations/20261128180000_add_user_email.cjs`); `auth_users.phone_number` is the unique NOT NULL
  identifier. A member reaches the whole platform the moment they register, with no proof they control
  any contact point.
- **L12** — the password policy is min 8 with one letter and one digit (`auth-schemas.ts`). The audit
  flags it as weak. **Descoped by user decision** (§4 D4).
- **L13** — `getAuthSecret()` (`src/modules/identity/domain/auth-config.ts`) falls back to the
  hardcoded constant `"okkhor-dev-secret-change-me-before-production"` outside production. That value is
  in the repository, so anyone can mint a valid token against any non-production deployment.

The root cause of M4/L10 is that **contact points are never proven**, and the account is keyed on the
one field (`phone_number`) that was never intended to be the platform identity. SP2 makes the account
**email-first** and proves every contact point before it can be used.

## 2. Goals

1. **L13:** remove the hardcoded dev secret so no repository constant can ever sign a token.
2. **L5:** make authentication-critical rate-limited scopes **fail closed** when the ephemeral store is
   unreachable, so degrading the store cannot remove the throttle.
3. **M4:** replace the client-side demo OTP with a **real, server-issued, single-use, time-boxed
   one-time code**, delivered through the existing notification gateway, required for new-device
   sign-in (and always for admins).
4. **L10:** make the account **email-first** — email is the identifier and must be **verified** before
   full platform access; a mobile number is **optional** and must be **SMS-verified** before it can be
   used.

## 3. Non-goals

- **L12 password policy** — kept at min 8 with letter+digit per user decision (D4); recorded as an
  accepted risk rather than silently dropped.
- **TOTP / WebAuthn second factors** — not modelled; the second factor is an out-of-band one-time code
  (the Netflix shape the user chose).
- **Discipline-category catalog (I1)** — deferred to **SP3**.
- **Transport/input hardening (L1 CSP, L2 CSRF, L3 XFF, L4 timing-safe compare, L8 un-zod'd route,
  L9 tag length, L11 media content-type)** — deferred to **SP4**.
- **Backward-compatibility shims** — Okkhor has no external API consumers; the register/login contract
  changes directly. The platform is pre-launch, so there is no production identity data to migrate.
- **DB RLS work** — SP1/ADR-011 stands; this stays application-layer authoritative.

## 4. Decisions log

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | Structure as **SP2**, executed in sub-phases 2a–2d (§11) | Five findings of very different blast radius; keep each sub-phase independently shippable |
| D2 | **Email-first** account: email is the unique identifier + credential; phone becomes **optional** and must be SMS-verified before use | The Netflix model the user chose; makes the identifier a contact point that can be proven |
| D3 | Email verification **gates full platform access**; an unverified member **can log in but is restricted** to the verification surface | Netflix behavior; avoids a dead-end registration while still requiring proof |
| D4 | **Password policy stays min 8** (L12 descoped) | Explicit user decision; recorded as an accepted risk |
| D5 | Authentication-critical rate-limit scopes **fail closed**; `refresh` keeps degrading | Closes L5; a deliberate, documented narrowing of ADR-005's blanket "degrade" for the auth surface |
| D6 | Real second factor = **out-of-band one-time code** for new-device sign-in; **admins always** step up, known non-admin devices skip | Netflix step-up; adds MFA where it matters without punishing every sign-in |
| D7 | Private contact edits and code delivery reuse the **existing notification gateway**; codes stored **hashed** | No new transport; matches the proven password-reset pattern |
| D8 | Fold `auth_password_resets` into a generalized `auth_verification_codes` table (no shim) | One code model for every purpose; the reset flow becomes a purpose, not a parallel table |

## 5. Threat model (SP2 scope)

- **Adversary A — credential thief (has email + password):** must not obtain a usable session from a
  device the account has never used without also controlling the account's email or verified mobile
  (D6). Admins are never exempt.
- **Adversary B — store-degrader:** must not be able to remove auth throttles by making the ephemeral
  store unreachable (D5).
- **Adversary C — unverified registrant:** must not reach platform surfaces until they prove control of
  the registered email (D3).
- **Adversary D — token forger:** must not be able to sign a token with a secret readable from the
  repository (L13).
- **Recorded, not addressed here:** compromised email inbox, SIM-swap, insider admin compromise, and the
  transport findings deferred to SP4.

## 6. Design

### 6.1 Email-first identity model (D2)

- `auth_users.email` becomes **unique + NOT NULL** and the account identifier; `auth_users.phone_number`
  becomes **optional** and **unique when present** (partial unique index), so it can still be looked up
  as an alternative sign-in channel once verified.
- `AuthRepository`: add `getUserByEmail(email)`; keep `getUserByPhone(phone)` for the optional mobile
  channel. The in-memory store's `usersByPhone` map gains a sibling `usersByEmail` index.
- `UserProfile` (`auth-types.ts`): `email: string` (required), `phoneNumber?: string`, plus
  `emailVerifiedAt?: string` and `phoneVerifiedAt?: string`. `UserRecord`, `PublicProfile`,
  `MemberRosterEntry` are re-projected so no contact point leaks through a public/roster route
  (existing invariant preserved).
- `registrationSchema` / `loginSchema` / `passwordResetRequestSchema` switch their identifier from
  `phoneNumber` to `email` (validated with the existing `EMAIL_PATTERN`). `phoneNumber` becomes an
  optional registration field, and when supplied it is stored **unverified**.
- `AccessTokenClaims` gains `emailVerified: boolean`; `phoneNumber` becomes optional. `signAccessToken`
  sets `emailVerified` from `emailVerifiedAt !== undefined`.

### 6.2 Email verification gates platform access (D3)

- Registration (and any later email change) issues an **email-verify** code and the session is minted
  with `emailVerified: false`.
- **Gate enforcement (two layers, consistent with SP1/ADR-011 "app layer authoritative"):**
  - **Edge middleware** reads the `emailVerified` claim (fast path). For an access token that is
    valid but unverified, it allows only an allowlist — `/auth*` (including `/auth/verify`),
    `/api/auth/*`, static assets, and public routes — and redirects everything else to
    `/auth/verify?next=<path>`.
  - **Server side**, a new `requireVerifiedSession(accessToken)` guard (in `auth-service.ts`) is the
    authoritative check, applied in the authenticated API routes and the account flow. The middleware
    claim is a fast path only; the server re-reads the user, exactly as the SP1 admin gate does.
- Successfully verifying re-mints the session (`emailVerified: true`); the member is sent to `next`.
- New screen `app/(okhor)/auth/verify/page.tsx` (bilingual copy per ADR-002).

### 6.3 Optional mobile enrollment + verification (L10)

- A member may enroll a mobile number from Security settings; it is stored with
  `phone_verified_at = NULL` and is **inert** — it cannot be used for sign-in or recovery until a
  **phone-verify** code is entered.
- Once verified, the number becomes a usable alternative channel: it can receive step-up codes (D6)
  and, if unique, act as an alternative sign-in identifier.
- Re-enrolling a number clears its verified state and re-issues a code.

### 6.4 New-device sign-in step-up (M4) (D6)

- A signed, httpOnly `okkhor_device` cookie holds a random device id. The server keeps a per-user set of
  known-device hashes in `auth_devices` (`unique(user_id, device_hash)`).
- On `POST /api/auth/login`, after the password check:
  - **Known device, non-admin** → mint the session as today.
  - **Unknown device, or admin (always)** → **do not mint a session**. Issue a **login-stepup** code to
    the account's email (and to the verified mobile when one exists), returned to the client as a
    "step-up required" result carrying a short-lived step-up handle. `POST /api/auth/login/step-up`
    verifies the code, records the device, and only then mints the session.
  - Admins are never exempt, even from a known device.
- Codes reuse the guarantees proven for password reset: cryptographically random, **hashed at rest**,
  **single-use**, **time-boxed**, and **rate-limited**.

### 6.5 Verification codes + delivery (D7, D8)

- `auth-codes.ts` generalizes from the reset-only helper to
  `VERIFICATION_CODE_LENGTH` / `generateVerificationCode()` plus a `VerificationCodePurpose` union:
  `email_verify | phone_verify | login_stepup | password_reset`.
- New table `auth_verification_codes(id, user_id, purpose, destination, code_hash, created_at,
  expires_at, used_at)` with a `(user_id, purpose)` index. All four flows share it; the existing
  `auth_password_resets` table is **dropped** (D8, no shim) and the reset flow reads/writes
  `purpose = 'password_reset'`.
- Delivery goes through `getNotificationChannels()` (email codes via the email channel, mobile codes via
  SMS), exactly as password reset does today. The dev/test `log` channel keeps codes testable, and
  `assertNotificationDeliveryConfigured()` already fails a misconfigured production boot.

### 6.6 Rate-limiter outage resilience (L5) (D5)

- `AUTH_RATE_LIMITS` entries gain an `onStoreFailure: "fail-closed" | "degrade"` policy.
  `login`, `register`, `passwordResetRequest`, `passwordResetConfirm`, and the new OTP
  send/verify scopes are **fail-closed**: a store failure throws a retry-later `AuthError`
  (`AUTH_RATE_LIMITED`, 429) instead of allowing the request. `refresh` keeps `degrade`.
- `enforceAuthRateLimit` reads the policy and honours it in the `catch`. A comment records that this
  deliberately narrows ADR-005's blanket "degrade" for the authentication surface and why.

### 6.7 JWT secret fallback (L13)

- Delete `FALLBACK_JWT_SECRET`. `getAuthSecret()` keeps the production contract unchanged
  (`AUTH_JWT_SECRET` required, ≥32 chars).
- Outside production, when `AUTH_JWT_SECRET` is unset, generate an **ephemeral random secret per
  process** (e.g. `crypto.randomBytes(32)`) cached in a module-level variable, and log a one-line
  warning. No constant is ever used, so no repository value can sign a token; the trade-off is that
  dev sessions do not survive a restart (acceptable, and true of the in-memory store anyway).

### 6.8 Demo OTP removal (M4 UI)

- Remove `DEMO_OTP` and the client-side comparison from `phone-auth-flow.tsx`. The island becomes a
  real form that calls the step-up endpoints; any purely local demo affordance is deleted rather than
  left in place.

## 7. Data model & migration

One additive migration, `migrations/20261204120000_identity_verification_and_devices.cjs`:

- `auth_users`: add `email_verified_at text`, `phone_verified_at text`; drop the `phone_number`
  NOT NULL; make `email` NOT NULL; add `UNIQUE(email)` and a partial `UNIQUE(phone_number) WHERE
  phone_number IS NOT NULL`.
- **new** `auth_verification_codes` (see §6.5) and **new** `auth_devices(id, user_id, device_hash,
  created_at, last_seen_at, UNIQUE(user_id, device_hash))`.
- **drop** `auth_password_resets` (folded into `auth_verification_codes`).
- Pre-launch there is no production data; the `down` migration reverses every step.

## 8. Interfaces & file map

| Area | File | Change |
|------|------|--------|
| Domain | `src/modules/identity/domain/auth-config.ts` | remove fallback secret; ephemeral dev secret; device-cookie name + code TTLs |
| Domain | `src/modules/identity/domain/auth-codes.ts` | generalize to verification codes + `VerificationCodePurpose` |
| Domain | `src/modules/identity/domain/auth-schemas.ts` | email-first register/login/reset; add verify/enroll/step-up schemas |
| Domain | `src/modules/identity/domain/auth-types.ts` | `UserProfile.email` required + `phoneNumber?` + verified fields; `AccessTokenClaims.emailVerified`; `VerificationCodeRecord`, `DeviceRecord`; repo `getUserByEmail` |
| Domain | `src/modules/identity/domain/auth-jwt.ts` | sign/verify carry `emailVerified`; optional `phoneNumber` |
| App | `src/modules/identity/application/auth-service.ts` | email-first register/login; `requestEmailVerification`/`verifyEmail`; `enrollPhone`/`verifyPhone`; `requestLoginStepUp`/`verifyLoginStepUp`; device registry; `requireVerifiedSession` |
| App | `src/modules/identity/application/auth-rate-limit.ts` | per-scope `onStoreFailure` policy; fail-closed auth scopes |
| API | `src/modules/identity/api/auth-http.ts` | set/clear `okkhor_device` cookie; read device id |
| Route | `app/api/auth/{register,login,password-reset/*}/route.ts` | email-first contract |
| Route | `app/api/auth/verify-email/{route,confirm/route}.ts` | **new** — request + confirm email verification |
| Route | `app/api/auth/login/step-up/{route,verify/route}.ts` | **new** — request + verify step-up code |
| Route | `app/api/auth/phone/{route,verify/route}.ts` | **new** — enroll + verify mobile |
| UI | `app/(okhor)/auth/verify/page.tsx` | **new** verification screen |
| UI | `src/modules/identity/ui/phone-auth-flow.tsx` | remove `DEMO_OTP`; wire the real flow |
| Edge | `middleware.ts` | verified-access gate (claim fast-path + allowlist) |
| Data | `src/modules/identity/infrastructure/{postgres-auth-repository,auth-store}.ts` | email lookup, verification codes, devices; fold resets |
| Data | `migrations/20261204120000_identity_verification_and_devices.cjs` | **new** migration (§7) |

**Call sites to update:** every test and seed that constructs a user via `registerUser`/`provisionUser`
(the identifier field changes), the auth client (`src/modules/identity/client/session-client.ts`), the
sign-in screen (`app/(okhor)/auth/page.tsx`), and the Security settings screen.

## 9. Testing & verification

- `tests/unit/auth-verification-code.test.ts` — **new**: code generation, purposes, hashing, single-use.
- `tests/unit/auth-secret.test.ts` — **new**: no constant is ever returned; ephemeral in dev; production
  requires `AUTH_JWT_SECRET` ≥32.
- `tests/unit/auth-rate-limit.test.ts` — extend: auth scopes fail **closed** on store failure; `refresh`
  degrades.
- `tests/integration/auth-registration.test.ts` / `auth-login.test.ts` — extend: email-first contract;
  unverified session is gated; a verify code promotes it.
- `tests/integration/auth-step-up.test.ts` — **new**: new-device login requires a code; known device
  skips it; admin always steps up.
- `tests/integration/auth-middleware.test.ts` — extend: unverified token is redirected to
  `/auth/verify`; verified reaches the target.
- `tests/postgres/postgres-repositories.test.ts` — extend: `getUserByEmail`; verification-code and
  device round-trips.
- **Gate:** `npm run typecheck && npm run lint && npm test` all green (plus `test:postgres` where a
  database is available).

## 10. Risks & rollout

- **2b is the disruptive sub-phase:** the identifier moves from phone to email, which touches the
  register/login contract, schemas, seeds, and many integration tests. Mechanical and
  compiler-guided, but broad. Pre-launch, so no data migration risk.
- **Verified-gate UX:** an unverified member is funnelled to `/auth/verify`. Must be reachable from
  every redirect target and degrade gracefully if delivery is misconfigured (the existing production
  boot guard covers the latter).
- **ADR-005 deviation (L5):** failing closed is a deliberate policy change; if the store is down and the
  platform is otherwise healthy, all sign-in is temporarily refused. Documented and intentional.
- **Ephemeral dev secret:** dev sessions do not survive a process restart. Intended.
- **No feature flag:** internal app, no external consumers; ship directly on `development`.

## 11. Phasing (each sub-phase: its own plan + per-task commits)

- **2a — quick hardening (independent, low risk):** L13 (ephemeral secret), L5 (fail-closed auth
  scopes), M4-UI (`DEMO_OTP` removal).
- **2b — email-first + verification gate (L10):** email-first schema/identity, email verification,
  access gate, `auth_verification_codes` (fold resets).
- **2c — optional mobile enrollment + SMS verification (L10).**
- **2d — new-device step-up (M4):** device registry, `auth_devices`, admin-always, real OTP end-to-end.

## 12. Follow-ups (separate specs)

- **SP3 — Discipline catalog:** discipline entity/table/admin CRUD/membership (I1).
- **SP4 — Input/transport hardening:** CSP, CSRF strictness, XFF, timing-safe compare, zod on the
  publisher route, tag length, media content-type (L1–L4, L8, L9, L11).
- **L12 — password policy:** revisit the min-8 policy and a common-password blocklist in a dedicated
  change (deferred by D4).
