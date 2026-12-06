# Okkhor Identity Hardening (SP2) — Sub-phase 2c Design: Optional Mobile Enrollment + SMS Verification

- **Date:** 2026-12-04
- **Status:** Proposed — awaiting user review
- **Author:** brainstorming session (user-directed)
- **Scope:** sub-phase **2c** of **SP2** — let an already-registered member **optionally** add a mobile
  number and prove ownership with a 6-digit **SMS** code (`phone_verify`), stamping `phone_verified_at`.
  Code changes are **not** part of this document; it is the design the 2c implementation plan will
  follow.

> Parent spec: `docs/superpowers/specs/2026-12-04-identity-hardening-design.md` (SP2, §6.2/§11)
> Predecessor sub-phase: `docs/plans/2026-12-04-identity-hardening-2b.md` (2b — email-first + verification gate; shipped)
> Source report: `docs/security/2026-12-04-security-audit-report.md`
> Model reference: contact-point verification (a contact point is proven before it is trusted)

## 1. Problem

2b made the account **email-first** and proved the email before granting platform access. It also
generalized the code model to `VerificationCodePurpose = "email_verify" | "phone_verify" |
"login_stepup" | "password_reset"` and widened `NotificationDestination` to
`{ email?: string; phoneNumber?: string }`, so the pieces needed for a phone flow exist — but nothing
uses them yet:

- `auth_users.phone_number` is **optional** and unique-when-present
  (`migrations/20261204120000_identity_email_first.cjs`), and `auth_users.phone_verified_at` was added
  by the 2b migration but is never written.
- `UserProfile.phoneVerifiedAt?: string` and the repository's `phone_verified_at` read/write exist
  (`src/modules/identity/infrastructure/postgres-auth-repository.ts`), but no flow sets them.
- The `sms` notification channel ships (`src/modules/platform/infrastructure/sms-notification-channel.ts`)
  and the `log` channel already renders a phone-only destination, but no code is ever sent to a phone.

A member therefore cannot record a mobile number, and a stored number is never proven. 2c closes that:
it adds the **enroll → send code → confirm** flow for an optional mobile number.

## 2. Goals

1. **Optional mobile enrollment:** the owner may add, change, or remove a mobile number on `/profile`.
2. **SMS verification:** a `phone_verify` code is delivered by SMS (the existing `sms` channel) and
   redeemed to stamp `phone_verified_at`.
3. **Ownership rule:** changing the number clears the verified stamp and issues a fresh code; a number
   already owned by another account cannot be claimed.
4. **Honest controls:** the resend control is cooldown-gated in the UI and server-side, mirroring 2b.

## 3. Non-goals (deferred to later sub-phases / specs)

- **Phone-as-sign-in:** login stays **email + password**; a phone number is never an identifier and is
  not accepted in `loginSchema`. Deferred (no sub-phase assigned).
- **SMS password reset:** reset stays email-only. Deferred.
- **Gating:** **nothing** on the platform requires a verified phone; `phone_verified_at` is
  informational in 2c.
- **Access-token claims:** `phoneVerified` is **not** added to `AccessTokenClaims`; the phone is not an
  auth factor, so the edge and the server resolver are untouched.
- **New-device step-up / real OTP (2d):** the `login_stepup` purpose stays unused; `auth_devices` is 2d.
- **SIM-swap / SMS-interception resistance:** recorded, not addressed (the phone proves nothing
  security-critical in 2c); transport hardening is SP4.

## 4. 2c decisions log

| # | Decision | Rationale |
|---|----------|-----------|
| D-1 | Scope is **enroll + verify only**; sign-in stays email-only; nothing is gated on the phone | User-approved scope. Keeps 2c a small, self-contained slice; phone-as-sign-in and SMS reset are deferred. |
| D-2 | Reuse **`auth_verification_codes`** with `purpose = "phone_verify"`; **no new table and no migration** | The table, the `phone_verify` purpose, `phone_verified_at`, the partial-unique `phone_number`, and the widened `NotificationDestination` all shipped in 2b. 2c is code-only. |
| D-3 | The enroll/verify UI is an **inline island on `/profile`** (`PhoneEnrollmentForm`, sibling of `EmailSettingsForm`), not a dedicated route | User-approved. No new route and no middleware change; mirrors the existing account-email island. |
| D-4 | `POST /api/auth/verify-phone { phoneNumber }` both **sets/changes** the phone and issues the code; `POST /api/auth/verify-phone/confirm { code }` redeems; `DELETE /api/auth/verify-phone` removes | One endpoint covers enroll and resend (the phone travels in the body because it must be set, unlike the email route which re-sends to the account's existing address). |
| D-5 | **Changing** the phone clears `phoneVerifiedAt` and issues a fresh code | Ownership must be re-proven after a change; the same rule `setEmail` applies to the email (`2026-12-04-identity-hardening-2b-design.md` §6.3). |
| D-6 | `verifyPhone` **does not re-mint the session**; it returns the updated `UserProfile` | The phone is absent from the access-token claims and gates nothing, so there is no claim to refresh (contrast `verifyEmail`, which re-mints to open the gate). |
| D-7 | The phone is **removable**: `DELETE` (or an empty value) clears `phoneNumber` **and** `phoneVerifiedAt` | It is an optional field, so clearing is allowed — unlike the required email, which 2b refuses to clear. |
| D-8 | Resend is disabled for a **60-second cooldown**, in the UI and server-side via the code-issue rate limit | Mirrors 2b D-6; keeps the control honest and curbs code-send abuse. |
| D-9 | Rate-limit scopes `phoneVerifyRequest` / `phoneVerifyConfirm` fail **closed** on store failure | Follows the 2a/2b policy (`L5`): auth scopes refuse rather than degrade. |

## 5. Threat model (2c scope)

- **Owner-only enrollment:** the acting account is taken from the session, never the request body, so a
  caller can only enroll a number against their own account (no IDOR).
- **Code-harvesting:** a `phone_verify` code is cryptographically random, **hashed at rest**
  (`hashOpaqueToken`), single-use via `usedAt`, time-boxed via `expiresAt`, rate-limited, and bound to
  `destination` — a code issued for a former number cannot be redeemed after a change.
- **Number squatting:** enrolling a number already held by another account is refused
  (`AUTH_USER_EXISTS`, 409), preserving the partial-unique invariant.
- **Recorded, not addressed here:** SIM-swap, SMS interception, and gateway compromise (out of 2c's
  scope; the phone is not a credential in 2c).

## 6. Design

### 6.1 Domain

- `auth-config.ts`: add `PHONE_VERIFICATION_MAX_AGE_SECONDS` (900, matching the email TTL) and
  `PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS` (60).
- `auth-schemas.ts`: add
  - `phoneEnrollmentSchema = z.object({ phoneNumber: <required phone> })` — the required variant of the
    existing `optionalPhoneSchema` (trim, `normalizeBangladeshPhone`, `isValidBangladeshPhone`), so an
    empty or malformed number is refused with `AUTH_VALIDATION_FAILED`.
  - `phoneVerificationConfirmSchema = z.object({ code: <6-digit> })` — mirrors
    `emailVerificationConfirmSchema`.
  - Types `PhoneEnrollmentInput` / `PhoneVerificationConfirmInput`.
- `auth-codes.ts`, `auth-types.ts`: **unchanged** — `phone_verify` is already a known purpose, and
  `UserProfile.phoneVerifiedAt`, the code CRUD, and `getUserByPhone` all exist.

### 6.2 Application — `auth-service.ts` flows

- **New** `issueAndDeliverPhoneVerification(user, phoneNumber)`: `issueVerificationCode(user,
  "phone_verify", phoneNumber, PHONE_VERIFICATION_MAX_AGE_SECONDS)`, then
  `deliverNotification(getNotificationChannels(), { destination: { phoneNumber }, subject, body })` —
  the same delivery seam `issueAndDeliverEmailVerification` uses. Under the dev/test `log` channel the
  message is captured in-process; in production the `sms` channel POSTs to the gateway.
- **New** `requestPhoneVerification(actor, { phoneNumber })`: parse the schema; load the user (401 when
  gone); refuse `AUTH_USER_EXISTS` (409) when the number belongs to a **different** account; when the
  number changed, write it, clear `phoneVerifiedAt`, and bump `updatedAt`; then issue and deliver a
  fresh code. A no-op when the number is unchanged **and** already verified (a double-submit cannot
  re-open a closed stamp); otherwise it re-issues.
- **New** `verifyPhone(actor, { code })`: parse the schema; validate the latest `phone_verify` code
  (hash match, unused, unexpired, `destination === user.phoneNumber`); on success mark the code used,
  stamp `phoneVerifiedAt = now`, persist, and return the updated `UserProfile`. **No** session re-mint
  (D-6).
- **New** `removePhoneNumber(actor)`: clear `phoneNumber` and `phoneVerifiedAt`, persist, return the
  updated `UserProfile` (D-7).
- `setEmail` / `updateProfile` / the sign-in flows are **unchanged**.

### 6.3 API routes

- **New** `app/api/auth/verify-phone/route.ts`:
  - `POST` — resolve the actor with the **default** (verified) resolver; enforce `phoneVerifyRequest`
    keyed on the account email; call `requestPhoneVerification`; respond `{ sent: true }`.
  - `DELETE` — resolve the actor; call `removePhoneNumber`; respond `{ user }`.
- **New** `app/api/auth/verify-phone/confirm/route.ts`: `POST` — enforce `phoneVerifyConfirm` per client;
  resolve the actor; call `verifyPhone`; respond `{ user }`.
- `register` / `login` / `session` / `refresh` / `logout` / the email routes are **unchanged**.

### 6.4 Client & UI

- `src/modules/identity/client/session-client.ts`: add `requestPhoneVerification(phoneNumber)`,
  `confirmPhoneVerification(code)`, and `removePhoneNumber()` — thin fetch wrappers mirroring
  `requestEmailVerification` / `confirmEmailVerification`.
- **New** `src/modules/identity/ui/phone-enrollment-form.tsx` (`"use client"` island), a sibling of
  `EmailSettingsForm`, props `{ initialPhoneNumber?: string; initialVerified: boolean; labels }`:
  - **idle** (no number): a mobile field + **Send code**;
  - **code** (awaiting a code): a 6-digit field + **Confirm**, **Resend** (disabled for the live 60s
    cooldown), and **Change number**;
  - **verified**: a verified badge + **Change number** + **Remove**; an unverified-but-set number shows
    the code state directly.
  - Explicit submit only (no auto-submit on the sixth digit), matching the `/auth/verify` island.
- `app/profile/page.tsx`: render `<PhoneEnrollmentForm initialPhoneNumber={viewer.user.phoneNumber}
  initialVerified={Boolean(viewer.user.phoneVerifiedAt)} labels={…} />` in the account section, after
  `EmailSettingsForm`, with labels resolved server-side (ADR-002).

### 6.5 i18n

- `src/modules/experience/i18n/messages/{en,bn}/identity.ts`: add an `identity.phoneForm.*` block kept in
  exact en/bn parity — `fieldPhone`, `statusNone`, `statusUnverified`, `statusVerified`, `send`,
  `sending`, `fieldCode`, `confirm`, `confirming`, `resend`, `resendIn`, `resent`, `change`, `remove`,
  `removing`, `invalid`, `requestFailed`, `saved`, `savedVerified`.

## 7. Data model & migration

**None.** 2c adds no table and no column. It consumes what 2b shipped: `auth_users.phone_number`
(optional, partial-unique), `auth_users.phone_verified_at`, `auth_verification_codes` (with the
`phone_verify` purpose), and the widened `NotificationDestination`.

## 8. Interfaces & file map

| Area | File | Change |
|------|------|--------|
| Domain | `src/modules/identity/domain/auth-config.ts` | add phone-verify TTL + resend cooldown constants |
| Domain | `src/modules/identity/domain/auth-schemas.ts` | `phoneEnrollmentSchema`, `phoneVerificationConfirmSchema` + types |
| App | `src/modules/identity/application/auth-service.ts` | `issueAndDeliverPhoneVerification`, `requestPhoneVerification`, `verifyPhone`, `removePhoneNumber` |
| App | `src/modules/identity/application/auth-rate-limit.ts` | add fail-closed scopes `phoneVerifyRequest`, `phoneVerifyConfirm` |
| Route | `app/api/auth/verify-phone/route.ts` | **new** — POST request/change, DELETE remove |
| Route | `app/api/auth/verify-phone/confirm/route.ts` | **new** — POST confirm |
| Client | `src/modules/identity/client/session-client.ts` | `requestPhoneVerification` / `confirmPhoneVerification` / `removePhoneNumber` |
| UI | `src/modules/identity/ui/phone-enrollment-form.tsx` | **new** client island |
| UI | `app/profile/page.tsx` | render `PhoneEnrollmentForm` with resolved labels |
| i18n | `src/modules/experience/i18n/messages/{en,bn}/identity.ts` | `identity.phoneForm.*` (en/bn parity) |

**Unchanged:** `middleware.ts`, `auth-jwt.ts`, `auth-types.ts`, `auth-codes.ts`,
`notification-types.ts`, the `sms` channel, the migration, and every existing route.

## 9. Testing & verification

- `tests/unit/auth-service.test.ts` — extend: request sets/changes the number and clears the stamp;
  verify stamps `phoneVerifiedAt`; a wrong/expired/used/foreign-destination code →
  `AUTH_VERIFICATION_INVALID` (400); a number owned by another account → `AUTH_USER_EXISTS` (409);
  remove clears both fields.
- `tests/unit/auth-rate-limit.test.ts` — extend: `phoneVerifyRequest` / `phoneVerifyConfirm` fail
  **closed** on store failure.
- `tests/integration/auth-phone-verification.test.ts` — **new**: `POST /api/auth/verify-phone` issues a
  code (read from the dev/test `log` channel) → `POST …/confirm` stamps `phoneVerifiedAt` → resend works
  → a used/expired code is refused → changing the number resets the stamp.
- `tests/unit/session-client.test.ts` — extend: the three client wrappers hit the right endpoints with
  the right bodies.
- `tests/integration/phone-enrollment-form.test.tsx` — **new**: the island sends, enters the code state
  with a live cooldown, confirms, and shows the verified badge.
- **Gate:** `npm run typecheck && npm run lint && npm test` all green, plus `npm run test:postgres`
  where a database is available (no schema change is expected from 2c).

## 10. Risks & rollout

- **SMS delivery in production** requires `NOTIFICATION_SMS_WEBHOOK_URL`; the existing production boot
  guard (`assertNotificationDeliveryConfigured()`) already refuses to start when `sms` is a resolved
  channel without a gateway, so a misconfigured instance fails on boot rather than silently dropping
  codes.
- **No lockout risk:** the phone is not a credential, so a lost or unverified number affects nothing but
  its own badge.
- **Fail-closed rate limits:** a rate-limit store outage refuses enroll/confirm (consistent with 2b),
  which is acceptable because the phone is optional.
- **No feature flag:** internal, pre-launch, no external consumers; ship directly on `development`.

## 11. Deviations from the parent spec (recorded)

- **Parent §11 lists "phone-as-sign-in" under 2c.** This design narrows 2c to **enroll + verify only**
  (D-1, user-approved); phone-as-sign-in is deferred with no assigned sub-phase.
- **No migration.** The parent spec §7 put the phone-verified column in the 2b migration; 2c therefore
  has no data change (consistent with the per-sub-phase phasing decision 2b recorded as D-3).

## 12. Out of scope (next sub-phases)

- **2d** — new-device step-up (`login_stepup`), `auth_devices`, admin-always step-up.
- **Deferred, unassigned** — phone-as-sign-in; SMS password reset.
- **Parent-spec follow-ups** — L12 password policy; transport/input hardening (SP4); discipline catalog
  (SP3).
