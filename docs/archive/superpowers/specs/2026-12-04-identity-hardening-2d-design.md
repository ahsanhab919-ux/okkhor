# Okkhor Identity Hardening (SP2) — Sub-phase 2d Design: New-Device Step-Up + Session & Token Hardening

- **Date:** 2026-12-04
- **Status:** Proposed — awaiting user review
- **Author:** brainstorming session (user-directed)
- **Scope:** sub-phase **2d** of **SP2** — the new-device step-up (`M4`) plus the session/token hardening
  the owner pulled into the same sub-phase: a signed **device registry**, refresh-token **family**
  rotation with reuse detection, keyed **session cap**, a **cookie-attribute audit** with a same-site
  bounce route, and a **strict token-endpoint** rate limit. Code changes are **not** part of this
  document; it is the design the 2d implementation plan will follow.

> Parent spec: `docs/superpowers/specs/2026-12-04-identity-hardening-design.md` (SP2, §6.4 step-up, §7 data model, §11 phasing)
> Predecessor sub-phase: `docs/superpowers/specs/2026-12-04-identity-hardening-2c-design.md` (2c — optional mobile + SMS; shipped)
> Source report: `docs/security/2026-12-04-security-audit-report.md` (finding **M4**)
> Model reference: OAuth 2.0 Security BCP (refresh-token rotation + reuse detection) and device/session management
> Advisor input: a Netflix-backend-patterns review of the session/token model (read-only) shaped §6.3–§6.7

## 1. Problem

SP2's `2b` generalized the code model to `VerificationCodePurpose = "email_verify" | "phone_verify" |
"login_stepup" | "password_reset"` and reserved `login_stepup` explicitly for **2d**, but nothing consumes
it — sign-in today mints a session on the first correct password from **any** device:

- There is **no device registry**: `auth_devices` does not exist (`grep` finds only placeholder comments in
  `auth-page-shell.tsx`).
- `loginUser` (`src/modules/identity/application/auth-service.ts`) verifies the password and returns
  `createSessionForUser(user)` unconditionally — no step-up branch.
- Verification codes already ship (`auth_verification_codes`, hashed, single-use, time-boxed) and the
  `NotificationDestination { email?, phoneNumber? }` seam can reach both channels — so the pieces for a
  real OTP exist and are unused.

Alongside that, three latent weaknesses sit in the session layer and are exposed the moment a device gate
is added:

- **The refresh grace window is too broad.** `refreshUserSession` computes `withinGrace` from
  `session.revokedAt` — the *same* field set by rotation **and** by logout / password change. A stolen
  refresh token replayed within 30 s of a **password change** is therefore treated as a benign retry
  (`auth-service.ts` `REFRESH_ROTATION_GRACE_MS`, §6.3).
- **`verifyEmail` forks a second live session** instead of rotating the caller's session, inflating the
  session count and the forthcoming device list.
- **Rotation is a read-then-write** across an `await`, so two concurrent refreshes both observe
  `revokedAt === undefined` and both mint.

There is also **no bound** on a user's active sessions, no refresh-token **reuse detection**, and the
`refresh` rate-limit scope is the one deliberate `degrade` scope. 2d closes all of this.

## 2. Goals

1. **New-device step-up (M4):** an unknown device does not receive a session; the password check is
   followed by a `login_stepup` code emailed to the account email (and the verified mobile when present),
   redeemed before the session is minted.
2. **Device registry:** a `auth_devices` row bound to a signed `okkhor_device` cookie records the
   devices a member has proven; a known device skips step-up.
3. **Admin-always:** an account holding `admin` steps up on **every** login, known device or not.
4. **Refresh-token families:** rotation links each session to its predecessor; reuse of a rotated token
   after the grace window revokes the whole family.
5. **Bounded active sessions:** a per-user cap on live families with silent LRU eviction.
6. **Cookie hardening:** `Secure` + `HttpOnly` + `SameSite=Strict` on all four auth cookies, exact
   attributes pinned, plus a same-site **bounce** route so cross-site deep links still land authenticated.
7. **Strict token endpoint:** `refresh` becomes fail-closed and is re-keyed by session, not client IP.
8. **Owner controls:** the existing Security settings session list gains a `lastSeenAt`, and revoking a
   session also forgets its device (so it must step up again).

## 3. Non-goals (deferred)

- **Device fingerprinting / impossible-travel / behavioural scoring** — privacy cost and false positives;
  a random opaque device id is strictly better here.
- **DPoP / mTLS / hardware-bound tokens / TLS token binding** — far beyond scope.
- **A SIEM or paging pipeline** for reuse alerts — a structured log line and a counter answer every
  question this app will ask.
- **A dedicated `auth_token_families` table** — two columns on `auth_sessions` suffice at this scale.
- **Netflix's 2/4 concurrent-*stream* caps** — a licensing control, not an auth control; not copied.
- **Idle-family expiry** (`SESSION_IDLE_MAX_DAYS`) — cheap once `last_seen_at` exists, but deferred to keep
  2d focused.
- **Phone-as-sign-in / SMS reset** — still deferred, unassigned.

## 4. 2d decisions log

| # | Decision | Rationale |
|---|----------|-----------|
| D-1 | **Scope is the full hardening set** (step-up + devices + families + cap + cookie audit + strict token limit), one sub-phase | User-approved ("fold it all into 2d"); keeps the identity surface hardened in one reviewable gate. |
| D-2 | The step-up handle is a **short-lived signed JWT** (`type:"stepup"`, HS256) stored in an `httpOnly` \`okkhor_stepup\` cookie | User chose the cookie transport; a signed value needs **no new pending-state table** and binds `userId` + expiry. Single-use is already enforced by the underlying code (`usedAt`). |
| D-3 | The device cookie carries an **opaque 256-bit random id**, **sha256-hashed at rest** — not a JWT | It is a lookup key, not a credential: a forged value simply resolves to "unknown device → step-up", the safe default. Matches the `refresh_token_hash` / `code_hash` convention. |
| D-4 | **`SameSite=Strict` on all four auth cookies**, with a public `/auth/bounce` route | User-approved ("Strict everywhere + bounce route"). The bounce hop re-establishes same-site context so cross-site deep links do not bounce to `/auth`. |
| D-5 | **Keep the grace window; late reuse revokes the family** | User-approved. Grace is measured from the **immutable `rotatedAt`** (never slidable) and bounded by a fork budget (§6.3). |
| D-6 | Cap **10 active families** (5 for admins), **20 remembered devices**, env-overridable | "Netflix production": bound the blast radius without hostile UX; a multi-device research user never hits 10. |
| D-7 | On overflow, **silently evict the least-recently-used** family (never the current one) | Silent LRU eviction is the consumer-standard behaviour; refusing a login is hostile. |
| D-8 | Device trust is **indefinite until revoked**; **password change revokes all devices and all families**; **logout keeps the device** | User-approved. The point of the registry is to survive sessions; a credential change is the trust-reset boundary. |
| D-9 | The **registering device is recorded at sign-up**, so the first login right after registering does not step up | User-approved assumption. |
| D-10 | **Split `rotatedAt` from `revokedAt`**, and make rotation a **compare-and-set** | Mandatory: the current single `revokedAt` makes the grace window apply to logout/password-change revocations, and the read-then-write races. |
| D-11 | **`verifyEmail` rotates within the caller's family** instead of forking a second live session | Restores the "one live row per family" invariant the cap depends on. |
| D-12 | **Refresh→device binding**: the refresh JWT carries `deviceId`, and a bound refresh token is rejected without the matching device cookie | Cheapest high-value add: a stolen refresh token alone is then useless. Legacy sessions without a `deviceId` are grandfathered. |
| D-13 | `refresh` becomes **fail-closed**, limit raised to **60 / 300 s**, keyed by **session id** | User asked for a strict token endpoint. Session keying removes NAT collisions (`getClientIdentifier` is IP-based today); the raised limit absorbs multi-tab bursts. |
| D-14 | Step-up-required is a **200 discriminated body** (`{ stepUpRequired: true, destinations }`), not an error | The credentials were valid — a second factor is required; an error code would misreport it. |
| D-15 | Rate limits stay **fail-closed** for login, step-up request, step-up confirm, and (now) refresh | Follows the 2a/2b/2c policy (audit `L5`): the auth surface refuses rather than degrades. |

## 5. Threat model (2d scope)

- **Credential-stuffing → session:** a correct password on an unproven device yields **no session**; the
  attacker also needs the emailed/SMS `login_stepup` code.
- **Stolen refresh token replay:** rotation + family reuse detection means a replayed rotated token after
  the grace window revokes the **entire** family; refresh→device binding means the token alone is
  insufficient.
- **Rotated-token replay inside the grace window:** bounded by the fork budget (`MAX_GRACE_FORKS`); each
  attempt mints in-lineage, and the window cannot be slid (measured from immutable `rotatedAt`).
- **Session hoarding:** the family cap evicts the LRU, so a compromised account cannot accumulate
  unlimited live credentials.
- **CSRF:** `SameSite=Strict` on all four cookies plus the existing same-origin middleware
  (`validateSameOriginCsrf`).
- **Code brute force:** `login_stepup` confirm is 6-digit, single-use, time-boxed, and capped at **5
  attempts per handle** in addition to the fail-closed `loginStepUpConfirm` scope.
- **Recorded, not addressed:** SIM-swap / SMS interception (the email is always a delivery target, so the
  phone is a convenience channel, not the sole gate); device-id theft (mitigated only by the device
  cookie being httpOnly + Strict).

## 6. Design

### 6.1 Data model & migration

One additive migration, `migrations/20261204130000_identity_devices_and_session_families.cjs` (timestamp
later than `20261204120000_identity_email_first.cjs`). House style: `text` timestamps, explicit indexes,
RLS/grants consistent with `20261203150000_enable_rls_all_tables.cjs`.

**Extend `auth_sessions`** (baseline `20260718222000_create_auth_identity_tables.cjs`):

| Column | Type | Notes |
|---|---|---|
| `family_id` | `text not null` | constant across a rotation chain; indexed (`auth_sessions_family_id_idx`) |
| `parent_session_id` | `text` | the row this was rotated from; `null` at login (family root) |
| `rotated_at` | `text` | set **only** when superseded by rotation (grace-eligible) |
| `last_seen_at` | `text` | bumped on each successful rotation; drives LRU eviction |
| `revoke_reason` | `text` | `logout` \| `password_change` \| `password_reset` \| `family_reuse` \| `cap_evicted` \| `admin_revoke` \| `device_revoke` |
| `device_id` | `text` | the `auth_devices.id` that birthed the family |

`revoked_at` keeps its current meaning ("this row must not be used"); `rotated_at` gains the distinct
"superseded" meaning. **Retention:** the `20261203220000_schedule_pg_cron_maintenance.cjs` job must retain
revoked/rotated rows for **≥30 days** — reuse detection must still find the rotated row, or theft degrades
to a silent 401.

**New table `auth_devices`:**

```
auth_devices(
  id           text primary key,
  user_id      text not null references auth_users(id) on delete cascade,
  device_hash  text not null,            -- sha256(raw cookie value)
  created_at   text not null,
  last_seen_at text not null,
  unique (user_id, device_hash)
)
```

### 6.2 Domain types & config

- `auth-types.ts`:
  - `AuthSessionRecord` gains `familyId`, `parentSessionId?`, `rotatedAt?`, `lastSeenAt?`, `revokeReason?`,
    `deviceId?`.
  - New `AuthDeviceRecord { id, userId, deviceHash, createdAt, lastSeenAt }`.
  - New `SessionRevokeReason` union (the `revoke_reason` values).
  - `RefreshTokenClaims` gains `deviceId?`.
  - `ActiveSessionSummary` gains `lastSeenAt?`.
  - `AuthRepository` gains `rotateSession(session): Promise<boolean>` (CAS),
    `revokeSessionsByFamilyId(familyId, reason)`, `getDeviceByUserAndHash(userId, deviceHash)`,
    `getDeviceById(id)`, `createDevice(record)`, `touchDevice(id, lastSeenAt)`, `deleteDevice(id)`.
- `auth-config.ts`: add
  `DEVICE_TOKEN_COOKIE = "okkhor_device"`, `STEPUP_TOKEN_COOKIE = "okkhor_stepup"`,
  `DEVICE_TOKEN_MAX_AGE_SECONDS = 60*60*24*180`, `LOGIN_STEPUP_MAX_AGE_SECONDS = 600`,
  `LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS = 60`, `MAX_ACTIVE_SESSIONS = 10`,
  `MAX_ACTIVE_SESSIONS_ADMIN = 5`, `MAX_REMEMBERED_DEVICES = 20`, with env overrides
  `AUTH_MAX_ACTIVE_SESSIONS` / `AUTH_MAX_ACTIVE_SESSIONS_ADMIN`.
- `auth-jwt.ts`: `signRefreshToken(userId, sessionId, deviceId?)`; new `signStepUpToken(userId)` /
  `verifyStepUpToken(token)` (`type:"stepup"`).
- New `auth-devices.ts` (domain): `hashDeviceId(raw) = hashOpaqueToken(raw)` — reuse the existing sha256
  helper so the hashing convention stays single-sourced.
- `auth-store.ts` (`AuthStore`): add a `devicesById: Map<string, AuthDeviceRecord>`; `createMemoryAuthRepository`
  implements the new methods, with `rotateSession` performing the guard **without yielding** (the JS event
  loop interleaves across `await`, so an async read-then-write races even in memory).

### 6.3 Rotation, families & reuse detection

A **family** is a chain of `auth_sessions` rows sharing `family_id`; rotation sets `rotated_at` on the
parent and creates a successor **in the same family**, so **exactly one live row per family** exists at any
instant. `REFRESH_ROTATION_GRACE_MS` drops from `30_000` to `15_000`.

`refreshUserSession(refreshToken, { deviceHash })`:

```
claims  = verifyRefreshToken(token)                         // bad signature/exp → 401
session = getSessionById(claims.sessionId)
if !session or session.userId != claims.sub: 401            // unknown/forged id → 401, no family action
if session.deviceId and presented deviceHash does not match the bound device: 401   // D-12
if session.refreshTokenHash != hashOpaqueToken(token):      // hash mismatch
    log security.refresh_hash_mismatch; 401                 // no family action
if session.revokedAt:                                       // logout / password change / cap / theft
    log security.refresh_reuse_on_revoked; 401              // NEVER grace (D-10)
if session.rotatedAt:                                       // superseded by a rotation
    withinGrace = (now - session.rotatedAt) <= GRACE
    childCount  = count(rows where parent_session_id == session.id)
    if withinGrace and childCount < MAX_GRACE_FORKS:
        mint in-lineage (same familyId, parentSessionId = session.id)   // benign concurrent retry
    else:
        revokeFamily(session.familyId, "family_reuse")      // THEFT (late, or too many forks)
        log security.refresh_reuse_detected; 401
// live row → CAS rotate
if rotateSession(session):                                  // UPDATE … WHERE rotated_at IS NULL AND revoked_at IS NULL
    mint in-lineage
else:
    re-enter (falls into the rotated branch)
```

- **Grace never weakens the guarantee**: it applies only to `rotatedAt`, from that immutable instant, and
  the fork budget (`MAX_GRACE_FORKS = 5`) caps how many successors one parent may spawn before the family
  is revoked.
- `revokeFamily(familyId, reason)`: `UPDATE auth_sessions SET revoked_at=now, revoke_reason=reason WHERE
  family_id=$1 AND revoked_at IS NULL`.
- **Password change / reset** call `revokeFamily` for **every** family of the user (`password_change` /
  `password_reset`) and delete the user's `auth_devices` rows (D-8). `logoutUser` revokes the presented
  session with reason `logout` and **keeps** the device.

### 6.4 Bounded active sessions

- Cap = `MAX_ACTIVE_SESSIONS` (10) or `MAX_ACTIVE_SESSIONS_ADMIN` (5) when the user holds `admin`.
- Enforced **at family birth only** (login / step-up), never per rotation — a rotation keeps the family.
- Before minting a family, count the user's live families (rows with `revoked_at IS NULL AND rotated_at IS
  NULL`), excluding the new one; if `count >= cap`, `revokeFamily` the **LRU** family
  (largest `now − (last_seen_at ?? created_at)`) with reason `cap_evicted`. The new family is newest, so it
  is never the evictee.
- `last_seen_at` is bumped on each successful rotation (bounded to ≤ once per access-token TTL), not on
  every request.

### 6.5 Device registry & step-up flow

- **Sign-up:** `registerUser` records the presented/new device (`auth_devices` row) and sets `okkhor_device`,
  so the registering device is trusted (D-9).
- **`loginUser(input, { deviceHash })`** returns a discriminated `LoginResult`:
  - `isAdmin = user.roles.includes("admin")`; `known = deviceHash && getDeviceByUserAndHash(user.id, deviceHash)`.
  - `!isAdmin && known` → `touchDevice`, mint a session bound to `known.id` → `{ status:"authenticated", … }`.
  - otherwise → issue `login_stepup` (`issueVerificationCode(user, "login_stepup", user.email,
    LOGIN_STEPUP_MAX_AGE_SECONDS)`) and deliver to the email **and** the verified mobile when one exists
    (one code, both channels) → `{ status:"step_up_required", stepUpToken: signStepUpToken(user.id),
    destinations: { email: maskDestination(user.email), phoneNumber?: user.phoneNumber &&
    maskDestination(user.phoneNumber) } }`. **No session is minted.** `maskDestination` is a small
    identity-domain helper (`a•••@x.com` / `••••1234`) so the step-up screen names where the code went
    without echoing the raw contact point.
- **`POST /api/auth/login`**: branch on `LoginResult` — authenticated sets auth cookies; step-up-required
  sets `okkhor_stepup` (httpOnly, Strict, `/api/auth`, 10 min) and returns 200 with the discriminated body
  (D-14).
- **`POST /api/auth/login/step-up`**: reads `okkhor_stepup`, `verifyStepUpToken` → `userId`, loads the user,
  validates the latest `login_stepup` code (hash match, unused, unexpired, `destination === user.email`),
  marks it used, then:
  - reads the presented `okkhor_device` or generates a fresh 32-byte base64url id;
  - upserts `auth_devices` for `(userId, sha256(id))`, sets `okkhor_device`;
  - mints the session bound to the new device, sets auth cookies, clears `okkhor_stepup`.
  - **Attempt cap:** the `loginStepUpConfirm` scope (10 / code lifetime) is the coarse per-account floor; on
    top of it, ≥5 failed confirms against one handle burns that handle (`okkhor_stepup` cleared) and
    requires a fresh login.
- **`POST /api/auth/login/step-up/request`** (resend): re-issues a fresh `login_stepup` code to the same
  destinations, cooldown-gated (60 s) in the UI and server-side.

### 6.6 Cookies, attributes & the bounce route

| Cookie | Value | httpOnly | Secure | SameSite | Path | Max-Age |
|---|---|---|---|---|---|---|
| `okkhor_access` | access JWT | yes | prod | **Strict** | `/` | `ACCESS_TOKEN_MAX_AGE_SECONDS` (900) |
| `okkhor_refresh` | refresh JWT | yes | prod | **Strict** | **`/api/auth`** | `REFRESH_TOKEN_MAX_AGE_SECONDS` (604800) |
| `okkhor_device` | 32-byte base64url random id | yes | prod | **Strict** | `/` | `DEVICE_TOKEN_MAX_AGE_SECONDS` (15552000) |
| `okkhor_stepup` | signed step-up JWT | yes | prod | **Strict** | **`/api/auth`** | `LOGIN_STEPUP_MAX_AGE_SECONDS` (600) |

- `setAuthCookies` / `clearAuthCookies` (`auth-http.ts`) pin these attributes; `clearAuthCookies` must use
  the **same `Path`** it set (`/api/auth` for refresh) or the browser keeps the stale cookie.
- Narrowing `okkhor_refresh` to `/api/auth` keeps the long-lived token off every app request; both readers
  (`/api/auth/refresh`, `/api/auth/logout`) live there.
- **Bounce route** — new public `app/(okhor)/auth/bounce/page.tsx`:
  - `middleware.ts`, when there is no access token (or it fails verification), checks `sec-fetch-site`.
    When it is `cross-site` (a top-level cross-site deep link), redirect to `/auth/bounce?next=<path>`
    instead of `/auth`.
  - The bounce page is a client island that, on mount, `router.replace(next)` — a **same-site** navigation
    that carries the Strict cookie. If still unauthenticated, the middleware then falls through to the
    normal `/auth` redirect. `/auth/bounce` is **not** added to the middleware matcher (it must be
    reachable pre-session), and the bounce only triggers on `sec-fetch-site: cross-site`, so the second hop
    cannot loop.

### 6.7 Rate limiting

- `refresh` (`AUTH_RATE_LIMITS`): `onStoreFailure` → `fail-closed`, `limit` → **60**, `windowSeconds` →
  **300**. `app/api/auth/refresh/route.ts` re-keys it by **session id** (verify the refresh JWT first, then
  `enforceAuthRateLimit("refresh", payload.sessionId)`); a token that fails signature verification is a
  cheap 401 that never touches the store.
- New scopes, both `fail-closed`:
  - `loginStepUpRequest` — `limit 5`, `windowSeconds = LOGIN_STEPUP_RESEND_COOLDOWN_SECONDS`, keyed by the
    account email (mirrors `emailVerifyRequest`).
  - `loginStepUpConfirm` — `limit 10`, `windowSeconds = LOGIN_STEPUP_MAX_AGE_SECONDS`, keyed by the account
    email (mirrors `emailVerifyConfirm`).
- `login` / `loginAccount` are unchanged.

### 6.8 Client & UI

- `session-client.ts`: `login()` returns a discriminated result (`authenticated` | `step_up_required`);
  add `confirmLoginStepUp(code)` and `requestLoginStepUp()` wrappers; `getUserInitials` and the rest are
  unchanged.
- **New** `app/(okhor)/auth/step-up/page.tsx`: a server page mirroring `/auth/verify` (resolves nothing
  privileged; reads `next` from the query), rendering **new**
  `src/modules/identity/ui/step-up-panel.tsx` — a 6-digit island (explicit submit, live 60 s resend
  cooldown, masked destination label, `role="alert"`), the same pattern as `email-verification-panel.tsx`.
- `credential-auth-panel.tsx`: on `step_up_required`, `router.replace('/auth/step-up?next=…')`.
- Security settings session list: show `lastSeenAt`; revoking a session (`DELETE /api/auth/sessions/[id]`)
  also deletes the bound `auth_devices` row (`deleteDevice`), so that device must step up again.

### 6.9 i18n

- `src/modules/experience/i18n/messages/{en,bn}/identity.ts`: add an `identity.stepUp.*` block in exact
  en/bn parity — `title`, `subtitle`, `fieldCode`, `submit`, `submitting`, `resend`, `resendIn`, `resent`,
  `sentToEmail`, `sentToEmailAndPhone`, `invalid`, `requestFailed`, `signOut`, plus the two admin-console
  audit labels for the new codes (`loginStepUpRequest`, `loginStepUpConfirm`) added where
  `app/admin/settings/page.tsx` maps rate-limit scopes.

## 7. Failure & abuse matrix

| Endpoint | Rate-limit store down | Rationale |
|---|---|---|
| `POST /api/auth/login` | fail-closed | unthrottled = credential stuffing |
| `POST /api/auth/login/step-up` (request) | fail-closed | code-send spam control |
| `POST /api/auth/login/step-up` (confirm) | fail-closed | 6-digit brute-force floor; must never degrade |
| `POST /api/auth/refresh` | fail-closed (D-13) | honoured as requested; caveat below |

`auth_devices` and `auth_sessions` share the Postgres with `auth_users`, so there is **no independent
device-store availability decision** — if the database is down, login already fails closed at the user
read. The only store with an independent failure mode is the ephemeral rate-limit store (Redis, with the
`auto` driver's in-memory fallback); the `fail-closed` flip on `refresh` means a Redis outage blocks
refresh for everyone, accepted and documented (the memory fallback covers single-instance deploys).

## 8. Interfaces & file map

| Area | File | Change |
|------|------|--------|
| Migration | `migrations/20261204130000_identity_devices_and_session_families.cjs` | **new** — `auth_sessions` columns + `auth_devices` + indexes |
| Migration | `migrations/20261203220000_schedule_pg_cron_maintenance.cjs` | retain revoked/rotated rows ≥30 days |
| Domain | `src/modules/identity/domain/auth-config.ts` | device/step-up cookies + TTLs, cap constants |
| Domain | `src/modules/identity/domain/auth-types.ts` | session/device fields, `SessionRevokeReason`, `RefreshTokenClaims.deviceId`, `AuthRepository` methods |
| Domain | `src/modules/identity/domain/auth-jwt.ts` | `deviceId` in refresh, `signStepUpToken` / `verifyStepUpToken` |
| Domain | `src/modules/identity/domain/auth-devices.ts` | **new** — `hashDeviceId` |
| Infra | `src/modules/identity/infrastructure/auth-store.ts` | device map + new repo methods (CAS `rotateSession`) |
| Infra | `src/modules/identity/infrastructure/postgres-auth-repository.ts` | new columns/table + CAS + family revoke + device CRUD |
| App | `src/modules/identity/application/auth-service.ts` | family rotation + reuse detection, cap/LRU, `LoginResult`, step-up issue/verify, `verifyEmail` in-family, password-change family+device revoke |
| App | `src/modules/identity/application/auth-rate-limit.ts` | `refresh` fail-closed/60-300, `loginStepUpRequest`, `loginStepUpConfirm` |
| API | `src/modules/identity/api/auth-http.ts` | device/step-up cookie setters; pinned attributes; refresh `Path=/api/auth` |
| Route | `app/api/auth/login/route.ts` | branch on `LoginResult`; set `okkhor_stepup` |
| Route | `app/api/auth/login/step-up/route.ts` | **new** — confirm |
| Route | `app/api/auth/login/step-up/request/route.ts` | **new** — resend |
| Route | `app/api/auth/refresh/route.ts` | session-keyed `refresh` limit; pass `deviceHash` |
| Route | `app/api/auth/sessions/[id]/route.ts` | revoke also deletes the bound device |
| Route/UI | `app/(okhor)/auth/bounce/page.tsx` | **new** — same-site bounce |
| UI | `app/(okhor)/auth/step-up/page.tsx` | **new** — step-up page |
| UI | `src/modules/identity/ui/step-up-panel.tsx` | **new** — 6-digit island |
| UI | `src/modules/identity/ui/credential-auth-panel.tsx` | route to `/auth/step-up` on step-up-required |
| Client | `src/modules/identity/client/session-client.ts` | `login` union + step-up wrappers |
| Middleware | `middleware.ts` | cross-site bounce; nothing else |
| i18n | `src/modules/experience/i18n/messages/{en,bn}/identity.ts` | `identity.stepUp.*` + two audit labels |
| Admin | `app/admin/settings/page.tsx` | label-map entries for the two new scopes |

**Unchanged:** `auth-codes.ts` (`login_stepup` already exists), the notification channels, the email/phone
verification flows, `auth-navigation.ts`.

## 9. Testing & verification

- `tests/unit/auth-service.test.ts` — extend/new: unknown device → `step_up_required` and **no** session;
  known device → session; admin → **always** step-up; correct `login_stepup` code → device recorded +
  session minted; wrong/expired/used code → `AUTH_VERIFICATION_INVALID` (400); password change revokes all
  families **and** devices; logout keeps the device but kills the session.
- `tests/unit/auth-session-rotation.test.ts` — **new**: a rotated token within grace mints **in the same
  family**; a rotated token after grace revokes the **whole family**; a token revoked by login/logout is
  **never** grace-eligible; exceeding `MAX_GRACE_FORKS` revokes; the cap evicts the LRU family; the current
  family is never evicted; CAS under two concurrent rotations leaves exactly one live row.
- `tests/unit/auth-rate-limit.test.ts` — extend: `refresh` fails **closed**; `loginStepUpRequest` /
  `loginStepUpConfirm` fail closed.
- `tests/integration/auth-login-stepup.test.ts` — **new**: `POST /api/auth/login` → step-up body + cookie →
  read the code from the dev/test `log` channel → `POST /api/auth/login/step-up` mints a session and sets
  `okkhor_device` → a second login on the same device skips step-up → an admin never skips.
- `tests/integration/auth-refresh-reuse.test.ts` — **new**: two rotations → replay the first token → family
  revoked → subsequent refresh 401 with cookies cleared.
- `tests/integration/step-up-panel.test.tsx` — **new**: the island submits, shows the cooldown, confirms,
  and masks the destination.
- `tests/integration/auth-bounce.test.ts` — **new**: a cross-site top-level navigation to a gated path
  redirects to `/auth/bounce?next=…`; the bounce hop then reaches the target; no loop.
- **Gate:** `npm run typecheck && npm run lint && npm test` all green, plus `npm run test:postgres` where a
  database is available (the migration is exercised there).

## 10. Risks & rollout

- **Availability:** `refresh` fail-closed couples the token endpoint to the rate-limit store; documented and
  accepted (D-13). The memory fallback covers single-instance deploys.
- **`SameSite=Strict` regression:** without the bounce route, cross-site deep links would land on `/auth`;
  the bounce route is therefore a **prerequisite**, not an optional extra.
- **Refresh→device binding (D-12):** a user who clears only the device cookie is signed out at the next
  refresh. Legacy sessions without `deviceId` are grandfathered and unaffected.
- **Migration:** additive only; the new `auth_sessions` columns are nullable except `family_id`, which is
  backfilled from the row id for existing rows so the change is non-breaking.
- **No feature flag:** internal, pre-launch, no external consumers; ship directly on `development`.

## 11. Deviations from the parent spec (recorded)

- **Parent §11 assigns 2d "new-device step-up (M4)".** This design also folds in refresh-token families,
  the session cap, the cookie audit, and the strict token endpoint (D-1, user-approved) — a deliberate,
  owner-directed widening of the sub-phase.
- **Parent §6.4 describes the step-up handle as a returned value.** This design carries it in an `httpOnly`
  `okkhor_stepup` cookie (D-2, user-approved).
- **Parent §6.4 fixes `login_stepup` delivery to "email (and the verified mobile when one exists)".** Kept,
  as a single code delivered to both channels.

## 12. Out of scope (next sub-phases / deferred)

- **Idle-family expiry** (`SESSION_IDLE_MAX_DAYS`) — deferred; `last_seen_at` makes it a later one-liner.
- **Absolute family-lifetime cap** — the 7-day refresh TTL already bounds it.
- **A `GET /api/auth/devices` surface** for remembered devices with no live session — add only if the
  Security screen is to list remembered devices; the session list already covers the live case.
- **SP4 transport/input hardening**, **SP3 discipline catalog**, **L12 password policy** — parent-spec
  follow-ups, untouched here.
