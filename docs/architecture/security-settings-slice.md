# Security Settings Slice

- Status: `Implemented`
- Related ADRs: `ADR-001` (Modular Monolith), `ADR-004` (Persistence Driver Selection)
- Related slice notes: `settings-slice.md`, `password-reset-delivery-slice.md`, `broadcast-center-slice.md`
- Owner: `Engineering Lead`

## 1. Purpose

Give the member settings surface its **Security** section — the Stitch "Security Settings" screen
(`22968f1f…`, "Security Settings - Okkhor Desktop"). The settings slice deliberately omitted it
because there was no change-password flow and no session management (`settings-slice.md` §4). This
slice supplies that backing, so the previously-omitted sub-nav entry now leads somewhere real: a
member can see the sessions their account is signed in on, sign out a session they no longer trust,
and change their password — which signs out every other session.

Everything here is already backed by the `auth_sessions` table and the `identity` module's existing
repository surface; **no migration is needed**.

## 2. Definition of Ready (`§7.2`)

- The `auth_sessions` table exists (`20260718222000_create_auth_identity_tables.cjs`) with
  `id`, `user_id`, `refresh_token_hash`, `created_at`, `expires_at`, `revoked_at`.
- `AuthRepository` already exposes `getSessionById`, `listSessionsByUserId`, and `updateSession`.
- `getSessionFromAccessToken` already returns the caller's `sessionId`.
- The settings page already frames the Security sub-nav as an honest omission to be filled in.

Nothing new needs to be provisioned.

## 3. Business Outcome and Acceptance Criteria

A signed-in member can:

1. Open `/settings/security` and see every **active** session on their account (created time, expiry,
   and a "This device" marker for the one they are using) — newest first. Revoked and expired
   sessions are not listed.
2. Sign out any other session; the row disappears after the page refreshes.
3. Change their password by supplying the current one and a new one that meets the existing password
   policy; every **other** session is signed out as a result, while the current one keeps working.

A member can never see or revoke another member's session, and a wrong current password changes
nothing.

## 4. Scope

**In scope**

- `GET /api/auth/sessions` — the caller's active sessions.
- `DELETE /api/auth/sessions/[id]` — revoke one of the caller's own sessions.
- `PATCH /api/auth/password` — change the caller's password (and revoke other sessions).
- A `/settings/security` page and a `SecurityWorkbench` island.
- A shared settings sub-nav (`Account` | `Security`).

**Out of scope (honest omissions, `ADR-001`)**

- **Two-factor authentication / recovery codes** — the account model has no second factor.
- **Per-session device labelling** (browser, OS, location) — the session record stores no device
  metadata, so rows are labelled by time, not by an invented device name.
- **Billing / "Upgrade to Pro"** — still no payments provider behind the settings sub-nav.
- **Email-on-password-change notification** — no notification type is added for this; the change is
  confirmed in-page only.

## 5. Core Entities and Domain Changes

All additions live in the `identity` module's `domain` and `application` layers; **no new module and
no repository-interface change**.

- `domain/auth-types.ts` — add:
  ```ts
  /** A session as the owner sees it: no token material, just when it started and the current one. */
  export type ActiveSessionSummary = {
    id: string;
    createdAt: string;
    expiresAt: string;
    isCurrent: boolean;
  };
  ```
- `domain/auth-schemas.ts` — add `passwordChangeSchema` (`currentPassword` non-empty;
  `newPassword` reusing the existing password policy) and export `PasswordChangeInput`.
- `domain/auth-errors.ts` — extend the `AuthError` code union with `AUTH_PASSWORD_MISMATCH` (400) and
  `AUTH_SESSION_NOT_FOUND` (404).

## 6. API Contracts

### 6.1 `GET /api/auth/sessions`

Requires an authenticated session (`okkhor_access`). Returns
`{ "sessions": [ { "id", "createdAt", "expiresAt", "isCurrent" } ] }`, newest first, active only.
`401 AUTH_UNAUTHORIZED` without a session; `500 AUTH_UNKNOWN` otherwise.

### 6.2 `DELETE /api/auth/sessions/[id]`

Requires an authenticated session. Revokes one session **owned by the caller**. Returns
`{ "session": { "id", "revokedAt" } }`. A session that is unknown *or* owned by someone else both
return `404 AUTH_SESSION_NOT_FOUND`, so the endpoint cannot be used to probe for foreign session ids.
`401 AUTH_UNAUTHORIZED` without a session.

### 6.3 `PATCH /api/auth/password`

Requires an authenticated session. Body `{ "currentPassword", "newPassword" }`. On success, returns
`{ "changed": true }` and **revokes every session except the caller's current one** (the safe default:
a password change invalidates other devices while keeping the user signed in here).

- `AUTH_VALIDATION_FAILED` (400) — a missing current password or a new password that fails the policy.
- `AUTH_PASSWORD_MISMATCH` (400) — the current password is wrong.
- `AUTH_UNAUTHORIZED` (401) — no session.

### 6.4 Error codes

| Code | Status | Meaning |
| --- | --- | --- |
| `AUTH_VALIDATION_FAILED` | 400 | The body failed schema validation |
| `AUTH_PASSWORD_MISMATCH` | 400 | The supplied current password is incorrect |
| `AUTH_UNAUTHORIZED` | 401 | No authenticated session |
| `AUTH_SESSION_NOT_FOUND` | 404 | The session id is unknown or not owned by the caller |

## 7. Authorization Model

Every operation is **owner-scoped**, not rule-scoped: the composition root resolves the actor from the
access-token cookie, and the service re-reads the caller's own record. There is no role check — any
signed-in member manages their own sessions and password — and there is **no administrator path** into
another member's sessions. The router (`/settings/:path*`) already enforces authentication at the edge
(`middleware.ts`); the endpoints re-check the session defensively.

## 8. Module Placement and Dependencies

- The domain types, schema, and new error codes live in `identity/domain`.
- The three use cases live in `identity/application/auth-service.ts`: `listActiveSessions`,
  `revokeSession`, `changePassword`.
- No other module is touched; the identity module already owns sessions and password hashing. The
  `/settings/security` page is composed at the root and imports identity's public surface plus a
  shared settings nav.

## 9. Persistence and Migration

**No migration.** `auth_sessions` already backs everything. `listActiveSessions` reads
`listSessionsByUserId` and filters revoked/expired rows in the service; `revokeSession` and
`changePassword` write through the existing `updateSession` / `updateUser`. No new column, index, or
table.

## 10. What This Does Not Trigger

- No new environment variable and no new driver selector.
- No new notification type.
- No change to the `AuthRepository` interface.
- No change to the session/refresh-token lifecycle.

## 11. Testing Plan (`§7.3`)

- **Unit** (`tests/unit/security.test.ts`): the password policy is enforced on the new password; the
  session summary excludes revoked and expired sessions and flags the current one; the service revokes
  only the caller's own session, 404s a foreign id, and, on password change, keeps the current session
  while revoking the others; a wrong current password raises `AUTH_PASSWORD_MISMATCH` and writes
  nothing.
- **Integration** (`tests/integration/security-routes.test.ts`): `GET` requires a session and returns
  active rows with `isCurrent`; `DELETE` revokes an owned session and 404s an unknown/foreign one with
  no write; `PATCH` changes the password and revokes other sessions, 400s a wrong current password,
  and 400s a weak new password.
- **Integration** (`tests/integration/security-page.test.tsx`): the page redirects an anonymous
  visitor, renders the session rows and the change-password form, marks the current session, wires the
  revoke button to `DELETE`, and wires the form to `PATCH`.

## 12. Risks and Mitigations

- **Revoking the current session logs the user out.** The UI offers sign-out only on *other* rows, so
  the current session can never be revoked by accident. The service still allows it (it is the
  caller's own session).
- **Password change mid-flight.** Other sessions are revoked *after* the password is written, so a
  failure leaves the password either unchanged or changed with the old sessions still valid — never a
  half-written password.
- **Enumeration.** A foreign or unknown session id both return `404`, so the endpoint reveals nothing
  about other members' sessions.

## 13. Resolved Decisions

1. **A dedicated `/settings/security` route**, not a section on `/settings`, because the design screen
   is its own page and the member-settings designs show a sub-nav. The two pages share one `SettingsNav`.
2. **Change-password revokes other sessions but keeps the current one.** This mirrors the reset flow's
   "revoke all" intent while not ejecting the person who just changed their password.
3. **Rows are labelled by time, not by device.** The session record carries no device metadata, so a
   device label would be fabricated (`ADR-001`).
4. **No 2FA, no billing.** Both are unbacked and stay omitted rather than faked.

## 14. Definition of Done (`§7.3`)

- The three endpoints exist and are covered by integration tests.
- `/settings/security` renders the sessions and the change-password form; the shared sub-nav links it
  from `/settings`.
- `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` all pass.
- Docs updated: `api-contracts.md`, `data-models.md`, `module-boundaries.md`, `system-overview.md`,
  `server-vs-client-components.md`, and this note's index entry.

## 15. Recommended Implementation Order

1. The identity domain additions (types, schema, error codes).
2. The three application use cases.
3. The three endpoints.
4. The shared `SettingsNav` and the `/settings/security` page + `SecurityWorkbench` island.
5. The tests, then the docs.
