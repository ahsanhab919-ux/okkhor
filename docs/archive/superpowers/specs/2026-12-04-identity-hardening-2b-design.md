# Okkhor Identity Hardening (SP2) — Sub-phase 2b Design: Email-First Identity + Verification Gate

- **Date:** 2026-12-04
- **Status:** Proposed — awaiting user review
- **Author:** brainstorming session (user-directed)
- **Scope:** sub-phase **2b** of **SP2** — make the account **email-first** and gate full platform
  access behind **email verification** (audit finding **L10**), and fold password resets into a
  generalized **`auth_verification_codes`** table. Code changes are **not** part of this document; it
  is the design the 2b implementation plan will follow.

> Parent spec: `docs/superpowers/specs/2026-12-04-identity-hardening-design.md` (SP2, §6.1/§6.2/§6.5/§7/§8/§11)
> Predecessor sub-phase: `docs/plans/2026-12-04-identity-hardening-2a.md` (2a — L13, L5, M4-UI; shipped)
> Source report: `docs/security/2026-12-04-security-audit-report.md`
> Model reference: the Netflix sign-in flow (email-first account; contact points proven before use)

## 1. Problem

The parent spec turns the account email-first and proves every contact point before it can be used.
2b delivers the first half of that: the **email-first account model** and the **email-verification
access gate** (L10, email half). Today:

- `auth_users.phone_number` is the unique NOT NULL identifier; `auth_users.email` is optional and
  explicitly **not** an identifier (`migrations/20261128180000_add_user_email.cjs`). Registration,
  login, and password reset are all keyed on the phone number
  (`src/modules/identity/domain/auth-schemas.ts`).
- No email is ever **proven**. A self-registered member reaches the whole platform the instant they
  register, with no evidence they control the address they typed (audit L10).
- Password reset is the only code flow, backed by its own table `auth_password_resets` and a
  reset-only helper (`generatePasswordResetCode` in `src/modules/identity/domain/auth-codes.ts`).

The in-memory store mirrors this: users are indexed by phone only
(`src/modules/identity/infrastructure/auth-store.ts`). The session resolver every module API shares is
`getSessionFromAccessToken` (`src/modules/identity/application/auth-service.ts`), reached through ~37
per-module `*-actor.ts` / `*-session.ts` files.

## 2. Goals

1. **Email-first account:** `email` becomes the unique, required account identifier; `phone_number`
   becomes **optional** and unique-when-present. Registration, login, and password reset switch their
   identifier from phone to email.
2. **Verification capability:** a general, hashed-at-rest, single-use, time-boxed, rate-limited
   **verification code** model with purposes `email_verify | phone_verify | login_stepup |
   password_reset`, backed by one `auth_verification_codes` table that folds and replaces
   `auth_password_resets`.
3. **Verification gate:** a self-registered, unverified member **can log in** but is restricted to the
   verification surface; every other platform surface is refused until the email is verified. The gate
   is enforced at the edge (fast path) **and** authoritatively in the server-side session resolver.
4. **Verification UX:** a new bilingual `/auth/verify` screen where an unverified member enters the
   code and can resend it.

## 3. Non-goals (deferred to later sub-phases / specs)

- **Optional mobile enrollment + SMS verification (2c):** `phone_verified_at` is added to the schema
  here, but the enroll/verify flow, SMS delivery, and phone-as-sign-in are 2c.
- **New-device step-up / real OTP (2d):** the `login_stepup` purpose exists in the code model, but the
  device registry, `auth_devices` table, and step-up endpoints are 2d. **No `auth_devices` table is
  created in 2b** (see §4 D-3).
- **Parent-spec follow-ups:** L12 password policy (descoped), transport/input hardening (SP4),
  discipline catalog (SP3).
- **Backward-compatibility shims:** pre-launch, no external consumers, no production identity data.
  The register/login/reset contract changes directly.

## 4. 2b decisions log

| # | Decision | Rationale |
|---|----------|-----------|
| D-1 | **Only self-registered** accounts start unverified. `provisionUser` (and any seeded/migrated account) starts **verified**; a later email change re-opens verification | Provisioning is trusted, and it keeps the ~90 provision-based integration tests valid without marking their setup users verified by hand. Enforces the gate exactly where an untrusted party types the address: self-service. |
| D-2 | Identifier fields (`registrationSchema`, `loginSchema`, `passwordResetRequestSchema`, `provisionUserSchema`) switch from `phoneNumber` to **`email`**; `phoneNumber` becomes optional everywhere | The email-first model (§6.1 of the parent spec). `EMAIL_PATTERN` already exists for validation. |
| D-3 | The 2b migration ships **only 2b's schema**: the email-first column changes and `auth_verification_codes`. `auth_devices` lands in 2d with the code that uses it | The parent spec §7 lists both tables in one migration, but §11 phases devices into 2d. Shipping each table with its consumer keeps every sub-phase independently shippable. |
| D-4 | The server-side guard is enforced **inside the shared `getSessionFromAccessToken`**, which requires a verified email by default; the verification surface opts out with `{ allowUnverified: true }` | A new `requireVerifiedSession` the caller must remember to use (the parent spec's literal §6.2 wording) compiles fine when a route forgets it. Making the **default** verified, with an explicit, reviewable opt-out, means no route can be missed. |
| D-5 | `/auth/verify` is **code entry + resend only** — no inline email edit | Keeps the gate surface small and deterministic. A mistyped email is corrected by signing out and registering again. |
| D-6 | Resend is disabled for a **60-second cooldown**, both in the UI and server-side via the code-issue rate limit | Prevents code-send abuse; the UI mirrors the server policy so the control is honest. |
| D-7 | Under the dev/test `log` channel (outside production) the issue response returns a `codePreview`, mirroring the existing `resetTokenPreview` | Keeps the flow testable in-process without weakening production (the log channel never runs there). |
| D-8 | `NotificationDestination` widens to `{ email?: string; phoneNumber?: string }` | The email-first account has no guaranteed phone; the email channel must be able to send on email alone. The type comment already anticipates this. |

## 5. Threat model (2b scope)

- **Adversary C — unverified registrant:** must not reach any platform surface (page or API) until they
  prove control of the registered email. The edge gate covers navigations; the server resolver covers
  direct API calls; both read the same `emailVerified` fact.
- **Adversary A (email half) — credential thief:** out of scope for 2b's *step-up* half (that is 2d),
  but 2b closes the "register a throwaway address and use the platform" gap.
- **Code-harvesting:** codes are cryptographically random, **hashed at rest**, single-use, time-boxed,
  and rate-limited — reusing the guarantees proven for password reset.
- **Recorded, not addressed here:** compromised email inbox, SIM-swap, transport findings (SP4).

## 6. Design

### 6.1 Domain — email-first

- `auth-schemas.ts`: the identifier becomes `email` (required, `EMAIL_PATTERN`) in `registrationSchema`,
  `loginSchema`, `passwordResetRequestSchema`, and `provisionUserSchema`; `phoneNumber` becomes an
  optional field in each. `passwordResetConfirmSchema`, `passwordChangeSchema`,
  `profileUpdateSchema`, `profileEmailUpdateSchema` are unchanged.
- `auth-types.ts`:
  - `UserProfile` / `UserRecord`: `email: string` (**required**), `phoneNumber?: string`,
    `emailVerifiedAt?: string`, `phoneVerifiedAt?: string`.
  - `AccessTokenClaims`: add `emailVerified: boolean`; `phoneNumber?: string`.
  - `AuthRepository`: add `getUserByEmail(email)`; keep `getUserByPhone(phone)`; replace the
    `PasswordResetRecord` CRUD (`createPasswordReset` / `updatePasswordReset` /
    `getPasswordResetByTokenHash`) with `VerificationCodeRecord` CRUD:
    `createVerificationCode` / `getLatestVerificationCode(userId, purpose)` / `updateVerificationCode`.
  - `AuthStore`: replace `usersByPhone`-only indexing with `usersByEmail` **plus** `usersByPhone`;
    replace `passwordResetById` with `verificationCodeById`.
- `auth-codes.ts`: generalize to `VERIFICATION_CODE_LENGTH = 6`, `generateVerificationCode()`, and
  `VerificationCodePurpose = "email_verify" | "phone_verify" | "login_stepup" | "password_reset"`
  (removes `PASSWORD_RESET_CODE_LENGTH` / `generatePasswordResetCode`).
- `auth-jwt.ts`: `signAccessToken` sets `emailVerified` from `emailVerifiedAt !== undefined` and the
  optional `phoneNumber`; both `verifyAccessToken` and `verifyAccessTokenEdge` reconstruct
  `emailVerified` and the optional `phoneNumber`.
- `auth-config.ts`: add `EMAIL_VERIFICATION_MAX_AGE_SECONDS` (15 min, matching reset) and
  `EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS` (60).

### 6.2 Domain — verification codes

- `VerificationCodeRecord = { id, userId, purpose, destination, codeHash, createdAt, expiresAt,
  usedAt? }`. `destination` records where the code was sent (the email address, later a phone number)
  so a stale code cannot be redeemed against a changed contact point.
- Codes are hashed with the existing `hashOpaqueToken` (sha256); single-use via `usedAt`; time-boxed via
  `expiresAt`; looked up by `(userId, purpose)` and validated by comparing the **hash** of the supplied
  code.
- One record per `(user, purpose)` matters: issuing a new code marks prior codes for that purpose used,
  so only the latest is redeemable.

### 6.3 Application — auth-service.ts flows

- `createUserWithRoles(parsed, roles, { verified })`: looks up `getUserByEmail`; writes the required
  email and the optional phone; sets `emailVerifiedAt` **iff** `verified`.
- `registerUser`: creates the user **unverified**, then issues and delivers an `email_verify` code to
  the account email.
- `provisionUser`: creates the user **verified** (D-1).
- `loginUser`: looks up by email; the error becomes "Invalid email or password."; an unverified member
  **still logs in** (session minted `emailVerified: false`) — the gate, not login, restricts them.
- `requestPasswordReset` / `confirmPasswordReset`: email-first; the record is now a
  `VerificationCodeRecord` with `purpose = "password_reset"`.
- **New** `requestEmailVerification(actor)`: issues or re-issues an `email_verify` code to the actor's
  current email, subject to D-6/D-7; returns a neutral accepted result (with `codePreview` only under
  the dev/test log channel outside production).
- **New** `verifyEmail(actor, code)`: validates the latest `email_verify` code (hash match, unused,
  unexpired), sets `emailVerifiedAt`, marks the code used, and **re-mints the session**
  (`emailVerified: true`) so the client's cookie immediately passes the gate.
- `setEmail` / `updateProfile`: when the email **changes**, clear `emailVerifiedAt` and issue a fresh
  `email_verify` code (writing the email is what re-opens verification).
- **Guard (approach A, D-4):** `getSessionFromAccessToken(accessToken, options?: { allowUnverified?:
  boolean })` throws `AuthError(..., "AUTH_EMAIL_UNVERIFIED", 403)` when the resolved user's email is
  unverified and `allowUnverified` is not set. The session-resolution value it returns otherwise is
  unchanged.

### 6.4 Platform — notification destination

- `NotificationDestination` becomes `{ email?: string; phoneNumber?: string }` (§4 D-8). The email
  channel sends only when `email` is present; SMS only when `phoneNumber` is present; the log channel
  records whichever is present. `getNotificationDestinationById` / `toBroadcastRecipient` build the
  widened shape (`{ email: user.email, phoneNumber: user.phoneNumber }`).

### 6.5 Gate enforcement (two layers, ADR-011 "app layer authoritative")

- **Edge (`middleware.ts`, fast path):** after `verifyAccessTokenEdge` succeeds, if
  `claims.emailVerified === false`, the request is redirected to `/auth/verify?next=<path>`. The
  `/api/*` branch keeps returning early (API routes are gated by the server resolver, not the edge —
  the edge cannot know revocation and must not be the authority). `/auth/verify` is added both to the
  matcher (an unauthenticated hit goes to `/auth`) and to the verified allowlist (an unverified token
  may reach it). `/auth` remains public. The redirect target must survive a `next` loop (already
  verified → forward to `next`), which the screen handles (§6.6).
- **Server (authoritative, D-4):** `getSessionFromAccessToken` refuses every gated consumer for an
  unverified user. Consumers that legitimately serve an unverified member pass
  `{ allowUnverified: true }`: `/api/auth/session`, `/api/auth/refresh`, `/api/auth/logout`, and the
  `/api/auth/verify-email/*` routes. Every other API keeps the default and is therefore gated.

### 6.6 UI — `/auth/verify` screen

Frontend-skill direction (utility surface, Linear-style restraint, consistent with the ported
`(okhor)` foundation in `theme.css` — one idea, no card mosaic):

- **Visual thesis:** a calm, single-column proof-of-ownership panel — one dominant action (enter the
  code), everything else subordinate; no marketing hero.
- **Content plan:** (1) heading + one-sentence explanation naming the masked destination email; (2) the
  code field + primary **Verify** action; (3) secondary **Resend code** with a live cooldown;
  (4) a quiet "sign out / use another account" escape.
- **Interaction thesis:** (a) the code field auto-focuses on mount; (b) explicit submit only — **no**
  auto-submit on the sixth digit, so a wrong code is always an intentional action; (c) the resend
  control counts the 60s cooldown down to enablement, and the post-verify state transitions to the
  `next` destination.
- Copy is utility/product language (orientation + action), not campaign language; bilingual per
  ADR-002.

Concretely:

- **New** `app/(okhor)/auth/verify/page.tsx` (server component): resolves the session; **no session** →
  redirect `/auth`; **already verified** → redirect to `next` (or `/home`); otherwise renders the
  panel. It shares the `(okhor)` header/footer shell with `/auth`.
- **New** `src/modules/identity/ui/email-verification-panel.tsx` (client island): masked email, the
  code field, Verify, Resend (cooldown-gated), and the sign-out escape.
- `credential-auth-panel.tsx` + `app/(okhor)/auth/page.tsx`: fields become **email** (required) and
  **phone** (optional); on register/login success, an unverified result routes the member to
  `/auth/verify`.
- `src/modules/identity/client/session-client.ts`: add `requestEmailVerification()` and
  `confirmEmailVerification(code)` (thin fetch wrappers, mirroring the existing client).
- i18n (`src/modules/experience/i18n/messages/{en,bn}/identity.ts`): add an `identity.verify.*` block
  (heading, lead, code label, verify, resend, cooldown, signed-out, errors) kept in en/bn parity; update
  the credential labels (`fieldEmail` required, `fieldPhoneOptional`).

### 6.7 API routes

- **New** `app/api/auth/verify-email/route.ts` (POST, session required via the allow-unverified path):
  `requestEmailVerification`; rate-limit scope `emailVerifyRequest` (fail-closed).
- **New** `app/api/auth/verify-email/confirm/route.ts` (POST): `verifyEmail`; on success `setAuthCookies`
  with the re-minted session; rate-limit scope `emailVerifyConfirm` (fail-closed).
- `register` / `login` / `password-reset/*` route bodies become email-first (they pass the parsed body
  through, so the change is in the schemas and service, not the routers).
- The four allow-unverified consumers (§6.5) pass `{ allowUnverified: true }`.

## 7. Data model & migration

One migration, `migrations/20261204120000_identity_email_first.cjs` (D-3, name reflects content):

- `auth_users`: add `email_verified_at text`, `phone_verified_at text`; backfill any NULL `email`
  (e.g. `'user-' || id || '@placeholder.invalid'`) then `SET NOT NULL`; add `UNIQUE(email)`; drop the
  `phone_number` NOT NULL; drop the plain `UNIQUE(phone_number)` and add a **partial**
  `UNIQUE(phone_number) WHERE phone_number IS NOT NULL`; backfill `email_verified_at = created_at` for
  pre-existing rows (pre-existing accounts count as provisioned, D-1).
- **new** `auth_verification_codes(id text PK, user_id text FK auth_users ON DELETE CASCADE, purpose
  text NOT NULL, destination text NOT NULL, code_hash text NOT NULL, created_at text NOT NULL,
  expires_at text NOT NULL, used_at text)` + index `(user_id, purpose)`.
- **drop** `auth_password_resets` (folded into `auth_verification_codes`).
- `down` reverses every step (recreate `auth_password_resets`, drop the new table, restore the phone
  NOT NULL and its plain unique, drop the added columns). Pre-launch, no production data.

## 8. Interfaces & file map

| Area | File | Change |
|------|------|--------|
| Domain | `src/modules/identity/domain/auth-config.ts` | email-verify TTL + resend cooldown constants |
| Domain | `src/modules/identity/domain/auth-codes.ts` | `VERIFICATION_CODE_LENGTH`, `generateVerificationCode`, `VerificationCodePurpose` |
| Domain | `src/modules/identity/domain/auth-schemas.ts` | email-first register/login/reset/provision; optional phone |
| Domain | `src/modules/identity/domain/auth-types.ts` | `email` required + `phoneNumber?` + verified fields; `AccessTokenClaims.emailVerified`; `VerificationCodeRecord`; repo `getUserByEmail` + code CRUD; store re-index |
| Domain | `src/modules/identity/domain/auth-jwt.ts` | carry `emailVerified` + optional `phoneNumber` in sign and both verifies |
| App | `src/modules/identity/application/auth-service.ts` | email-first register/login/reset; `requestEmailVerification`/`verifyEmail`; unverified-on-email-change; `getSessionFromAccessToken` guard (D-4) |
| App | `src/modules/identity/application/auth-rate-limit.ts` | add fail-closed scopes `emailVerifyRequest`, `emailVerifyConfirm` |
| Platform | `src/modules/platform/domain/notification-types.ts` | `NotificationDestination` widened (§4 D-8) |
| API | `src/modules/identity/api/auth-http.ts` | unchanged (cookie helpers reused) |
| Route | `app/api/auth/verify-email/route.ts` | **new** — request/resend email verification |
| Route | `app/api/auth/verify-email/confirm/route.ts` | **new** — confirm, re-mint session |
| Route | `app/api/auth/{register,login,password-reset/*}/route.ts` | email-first contract (via schema/service) |
| Route | `app/api/auth/{session,refresh,logout}/route.ts` | pass `{ allowUnverified: true }` |
| UI | `app/(okhor)/auth/verify/page.tsx` | **new** verification screen |
| UI | `src/modules/identity/ui/email-verification-panel.tsx` | **new** client island |
| UI | `src/modules/identity/ui/credential-auth-panel.tsx` | email required / phone optional |
| UI | `app/(okhor)/auth/page.tsx` | email-first labels; unverified → `/auth/verify` |
| Client | `src/modules/identity/client/session-client.ts` | `requestEmailVerification` / `confirmEmailVerification` |
| i18n | `src/modules/experience/i18n/messages/{en,bn}/identity.ts` | `identity.verify.*`; credential labels |
| Edge | `middleware.ts` | unverified-claim gate + `/auth/verify` matcher/allowlist |
| Data | `src/modules/identity/infrastructure/auth-store.ts` | `usersByEmail`; `verificationCodeById`; code CRUD |
| Data | `src/modules/identity/infrastructure/postgres-auth-repository.ts` | `getUserByEmail`; code CRUD; drop reset CRUD |
| Data | `migrations/20261204120000_identity_email_first.cjs` | **new** migration (§7) |

**Call sites to update:** every test and seed that constructs a user via `registerUser` /
`provisionUser` (the identifier field changes: `phoneNumber` → `email`; the compiler enforces it via
the required-schema type), the auth client, the sign-in screen, the Security settings screen, and the
notification-destination consumers.

## 9. Testing & verification

- `tests/unit/auth-verification-code.test.ts` — **new**: code length/charset; purpose handling; hashing
  at rest; single-use (a used code is rejected); expiry.
- `tests/unit/auth-rate-limit.test.ts` — extend: `emailVerifyRequest` / `emailVerifyConfirm` fail
  **closed** on store failure.
- `tests/unit/auth-service.test.ts` / `tests/unit/auth-registration.test.ts` — extend: email-first
  register yields an unverified session and issues a code; `provisionUser` yields a verified session;
  email change clears verification.
- `tests/integration/auth-login.test.ts` — extend: an unverified member logs in but a gated API refuses
  them with `AUTH_EMAIL_UNVERIFIED` (403); verifying promotes access.
- `tests/integration/auth-email-verification.test.ts` — **new**: unverified session blocked on a
  protected route and page → `/api/auth/verify-email/confirm` with the code promotes it → resend works
  → a used/expired code is refused.
- `tests/integration/auth-middleware.test.ts` — extend: an unverified token is redirected to
  `/auth/verify?next=…`; a verified token reaches the target; `/auth/verify` itself is reachable while
  unverified.
- `tests/integration/auth-page.test.tsx` — extend: email field required, phone optional; unverified
  success routes to `/auth/verify`.
- `tests/postgres/postgres-repositories.test.ts` — extend: `getUserByEmail`; verification-code
  round-trip (create/latest/used).
- **Gate:** `npm run typecheck && npm run lint && npm test` all green, plus `npm run test:postgres`
  against the local container where available.

## 10. Risks & rollout

- **2b is the disruptive sub-phase:** the identifier moves from phone to email, touching the
  register/login/reset contract, schemas, ~90 test/seed call sites, and the sign-in screen. Mechanical
  and compiler-guided, but broad.
- **Verified-gate UX:** an unverified member is funnelled to `/auth/verify`; the screen must be
  reachable from every redirect target and must not loop. The server resolver is the backstop if the
  edge claim is stale (e.g. a token minted before verification within its 15-minute TTL).
- **Stale edge claim:** a token minted just before verification carries `emailVerified: false` until
  the re-mint; the screen's "already verified" branch forwards such a member without dead-ending them.
- **Delivery misconfiguration:** covered by the existing production boot guard
  (`assertNotificationDeliveryConfigured()`); the dev log-channel preview keeps the flow testable.
- **No feature flag:** internal, pre-launch, no external consumers; ship directly on `development`.

## 11. Deviations from the parent spec (recorded)

- **§7 single migration** → split per sub-phase (D-3): 2b ships `auth_verification_codes` only;
  `auth_devices` moves to 2d.
- **§6.2 `requireVerifiedSession`** → enforced as the **default** behavior of the shared resolver with
  an explicit `{ allowUnverified: true }` opt-out (D-4), so no gated route can silently omit the check.
- **§6.2 edge allowlist** → the API surface is gated server-side, not at the edge; the edge gate is the
  navigation fast path only (consistent with the existing admin gate and ADR-011).
- **Unverified scope** → narrowed to **self-registered** accounts (D-1); provisioned/seeded accounts
  start verified.

## 12. Out of scope (next sub-phases)

- **2c** — optional mobile enrollment + SMS verification (`phone_verify`), phone-as-sign-in.
- **2d** — new-device step-up (`login_stepup`), `auth_devices`, admin-always step-up.
