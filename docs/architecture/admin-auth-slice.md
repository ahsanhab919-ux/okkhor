# Admin Auth Slice

- Status: `Implemented`
- Related ADRs: `ADR-001` (Modular Monolith), `ADR-002` (Next.js App Router), `ADR-011` (Application-Layer Authorization)
- Related slice notes: `authentication-backend-slice.md`, `security-settings-slice.md`, `password-reset-delivery-slice.md`
- Design: `docs/archive/superpowers/specs/2026-12-05-admin-signin-hardening-design.md`
- Owner: `Engineering Lead`

## 1. Purpose

Give **administrator** sign-in a second factor without touching the member journey. Members keep
signing in with a password plus an emailed/SMS `login_stepup` code on an unrecognised device
(`authentication-backend-slice.md`); administrators must instead prove possession of an authenticator
(RFC 6238 TOTP). This slice adds the admin factor, the one-time recovery codes, and a queryable
sign-in audit trail — a superset that only the `admin` role ever sees.

## 2. Definition of Ready (`§7.2`)

- The two-role model is in place (`DATABASE_URL` runtime `okkhor_app`; `MIGRATION_DATABASE_URL`
  owner), and the migration engine is the Supabase CLI (`supabase/migrations`).
- `UserRole = "learner" | "scholar" | "admin"` already rides on the `auth_users.roles` `jsonb` column.
- `AUTH_JWT_SECRET` already exists for JWT signing (`auth-config.ts`).
- The member step-up path (`issueLoginStepUp`, `confirmLoginStepUp`, `/api/auth/login/step-up`) is
  the model the admin flow mirrors; it stays unmodified.

## 3. Business Outcome and Acceptance Criteria

1. An administrator who submits a correct password is routed to the authenticator challenge, never a
   member session — whether or not the device is already trusted.
2. A first-time administrator is forced to enrol: the sign-in response carries a base32 secret and
   an `otpauth://` URI, and the account is not confirmed until a valid code is proven.
3. A confirmed administrator confirms a 6-digit code to receive a session; a replayed code inside the
   same 30 s step is rejected.
4. On a successful first enrolment the administrator is shown **ten single-use recovery codes** exactly
   once; a code redeems once and never again.
5. Five consecutive wrong codes burn the pending second-factor handle, forcing a fresh sign-in.
6. Every admin sign-in event (password accepted, enrolment started/finished, TOTP success/failure,
   recovery success/failure) writes exactly one `auth_admin_audit` row, readable newest-first by an
   administrator through `GET /api/admin/audit`.

A member is never asked for a TOTP, and a member session can never be minted from an admin handle.

## 4. Scope

**In scope**

- `POST /api/auth/login` — a widened `LoginResult` that routes admins to `totp_required` /
  `totp_enroll_required` and sets the `okkhor_admin_totp` handle cookie.
- `POST /api/auth/admin/totp` — confirm an enrolled admin's authenticator code.
- `POST /api/auth/admin/totp/enroll` — confirm a first-time enrolment and mint the recovery codes.
- `POST /api/auth/admin/recovery` — redeem a single-use recovery code.
- `GET /api/admin/audit` — the admin-gated audit trail (newest first).
- The `/auth/admin` screen (server page + `AdminSigninPanel` island) and the member-page hand-off.
- Four-part migration `20261205200000_admin_totp_and_audit.cjs`.

**Out of scope (honest omissions, `ADR-001`)**

- **TOTP for members** — members keep email/SMS step-up; the admin factor is deliberate.
- **WebAuthn / hardware keys** — a later factor, not designed here.
- **Self-service "reset my authenticator"** — recovery is the designed escape hatch; a re-enrolment
  path is an operational action (see §11).
- **A TOTP UI inside member settings** — the admin screen is the only surface.

## 5. Factors and the Crypto Scheme

- **Primitive** (`domain/totp.ts`): RFC 6238, HMAC-SHA1, 6 digits, 30 s step, ±1 step skew, base32
  secret. Implemented with Node `crypto` only — **no new npm dependency**.
- **Secret at rest** (`domain/admin-totp.ts`): AES-256-GCM. The key is derived with HKDF-SHA256 from
  `AUTH_JWT_SECRET`; only the ciphertext is stored in `auth_totp_credentials.secret_ciphertext`.
  **Rotation caveat:** rotating `AUTH_JWT_SECRET` invalidates stored secrets, so every admin must
  re-enrol after a rotation (see §11).
- **Replay guard:** the matched step is stored as `last_used_step`; a second submission in the same
  step is refused.
- **Recovery codes** (`XXXXX-XXXXX`, normalized before hashing): ten per enrolment, stored as
  `hashOpaqueToken(normalizeRecoveryCode(code))` (sha256) in `auth_recovery_codes`; each carries a
  `used_at` and is single-use with no expiry.

## 6. API Contracts

### 6.1 `POST /api/auth/login` (admin branch)

When the credentials belong to an `admin`, the response is a 200 with one of:

- `{ "status": "totp_required" }` — a confirmed authenticator exists; the `okkhor_admin_totp` cookie
  carries the handle.
- `{ "status": "totp_enroll_required", "secret", "otpAuthUri" }` — no confirmed credential yet.

Both set the dedicated `okkhor_admin_totp` cookie (HttpOnly, `SameSite=Strict`, `Path=/api/auth`,
600 s). The member branches (`authenticated`, `step_up_required`) are unchanged.

### 6.2 `POST /api/auth/admin/totp`

Bound by the `okkhor_admin_totp` cookie (401 without it). Body `{ "code" }`. On success returns
`{ "status": "authenticated", "user", "tokenMeta" }`, sets the session + device cookies, and clears
the handle cookie. A wrong code returns `400 AUTH_VERIFICATION_INVALID`; the fifth wrong code clears
the handle cookie (a burn).

### 6.3 `POST /api/auth/admin/totp/enroll`

Same shape, but on success additionally returns `{ "recoveryCodes": [ … 10 … ] }` — plaintext exactly
once.

### 6.4 `POST /api/auth/admin/recovery`

Body `{ "code" }` in `XXXXX-XXXXX` form (normalized server-side). On success consumes the code and
returns the authenticated session; a reused or unknown code returns `400 AUTH_VERIFICATION_INVALID`.

### 6.5 `GET /api/admin/audit`

Requires an authenticated admin session. `401` without a session, `403 AUTH_FORBIDDEN` for a
non-admin. Returns `{ "entries": [ { id, userId?, event, ip?, userAgent?, metadata, createdAt } ] }`,
newest first.

### 6.6 Error codes

| Code | Status | Meaning |
| --- | --- | --- |
| `AUTH_UNAUTHORIZED` | 401 | No admin handle / no session, or the credential is not available |
| `AUTH_VERIFICATION_INVALID` | 400 | Wrong or expired code / recovery code |
| `AUTH_FORBIDDEN` | 403 | A non-admin called `GET /api/admin/audit` |
| `AUTH_RATE_LIMITED` | 429 | The per-client rate limit on the confirm endpoints |

## 7. Authorization Model

The confirm endpoints are **handle-bound**, not body-bound: the account is resolved from the signed
`okkhor_admin_totp` JWT (claim `type: "admin_totp"`), so a caller can only finish the sign-in they
started and no user id is ever accepted from the request. `GET /api/admin/audit` re-checks the
`admin` role in the service (`ADR-011` — the edge middleware is a fast path, the service is
authoritative). Rate limits on `adminTotpConfirm` / `adminTotpEnroll` / `adminRecoveryConfirm` are
`fail-closed`.

## 8. Module Placement and Dependencies

Everything lives in the `identity` module (`domain` → `application` → `api`/`ui`) plus the `app/**`
composition root and the `experience` i18n catalog. `identity` depends only on `platform`. The
`GET /api/admin/audit` route and the `/auth/admin` page are composed at the root. No new module.

## 9. Persistence and Migration

The baseline at `supabase/migrations` adds three tables, each following the runbook checklist
(grant to `okkhor_app`, enable RLS, revoke `PUBLIC`/`anon`/`authenticated`, one app policy):

- `auth_totp_credentials` — one row per account (`user_id` PK → `auth_users`); `secret_ciphertext`,
  `confirmed_at` (NULL while pending), `last_used_step`.
- `auth_recovery_codes` — `id` PK, `user_id`, `code_hash`, `used_at`, indexed by `user_id`.
- `auth_admin_audit` — `id` PK, `user_id` (ON DELETE SET NULL so the trail survives account deletion),
  `event`, `ip`, `user_agent`, `metadata` `jsonb`, indexed by `(user_id, created_at)`.

The `down` reverses all three.

## 10. Audit Event List (`AdminAuditEvent`, C7)

| Event | Written when |
| --- | --- |
| `password_ok` | An administrator's password is accepted, before the factor |
| `totp_enroll_started` | A brand-new enrolment secret is minted |
| `totp_enrolled` | A first-time enrolment is confirmed |
| `totp_success` | An authenticator code is confirmed |
| `totp_failure` | A code is wrong or replayed |
| `recovery_success` | A recovery code is redeemed |
| `recovery_failure` | A recovery code is wrong |
| `totp_reset` | Reserved for an operational re-enrolment |

Audit writes are **best-effort** (a failure is logged, never surfaced), so a full audit store never
blocks a legitimate sign-in.

## 11. Operations: resetting an administrator's authenticator

There is no self-service reset. To re-enrol an administrator (lost device with no recovery codes, or
after an `AUTH_JWT_SECRET` rotation that invalidates every stored secret):

1. Delete the account's `auth_totp_credentials` row (and any unused `auth_recovery_codes`) — the next
   sign-in then routes to `totp_enroll_required` and issues a fresh secret.
2. Record a `totp_reset` `auth_admin_audit` row for the action.

## 12. Testing Plan (`§7.3`)

- **Unit** (`tests/unit/admin-auth-service.test.ts`, `tests/unit/admin-totp*.test.ts`): primitive
  vectors, secret encrypt/decrypt, recovery-code format/normalization, forced enrolment, replay
  rejection, recovery single-use, audit role gating, migration shape.
- **Integration** (`tests/integration/admin-auth-routes.test.ts`, `auth-login-stepup.test.ts`): the
  four routes end-to-end (enrol → codes, confirm, redeem, burn after five, 401 without a handle, audit
  gating) and the admin login branch.
- **Integration** (`tests/integration/admin-signin-page.test.tsx`): the `/auth/admin` screen renders
  and walks enrol → confirm → recovery codes → redirect.

## 13. Definition of Done (`§7.3`)

- The four endpoints and the `/auth/admin` screen exist and are covered.
- `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` all pass.
- The migration is reversible and covered by its shape test.
- This note and its `architecture/README.md` index entry are in place.
