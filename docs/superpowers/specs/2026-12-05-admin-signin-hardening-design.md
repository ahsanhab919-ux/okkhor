# Admin Sign-In Hardening — Design

**Date:** 2026-12-05
**Status:** Approved (decision D1) — pending implementation plan
**Branch:** `development`
**Workstream:** WP-C of [2026-12-05-master-workplan.md](../plans/2026-12-05-master-workplan.md) §2
**Fixes:** audit **A5** (admin sign-in is a shared, email/SMS-only second factor)
**Guiding skill:** `brainstorming` (design recorded before code)

---

## 1. Context

The master workplan's decision gate **D1** asked whether to harden the existing `/auth` with a
second factor or to give administrators a *dedicated* sign-in entry. The approved answer
(`master-workplan.md` §3) is:

> **Dedicated route + TOTP.** A separate admin entry isolates the admin second factor, enables a
> distinct audit trail, and keeps member authn unchanged.

Today every administrator re-authenticates with the **same email/SMS `login_stepup` code** every
member uses ([auth-service.ts L581–596](../../../src/modules/identity/application/auth-service.ts#L581-L596)):
`const isAdmin = user.roles.includes("admin")` forces a step-up even on a trusted device, but the
second factor is a **receiver-side** secret (the email inbox or the SIM). A compromised mailbox is a
compromised console. There is **no authenticator (TOTP), no recovery codes, and no admin audit
table** — the only trail is `console.warn("[security] …")` and the derived `auth_sessions` history
([auth-service.ts L849–880](../../../src/modules/identity/application/auth-service.ts#L849-L880)).

---

## 2. Findings

| # | Finding | Location |
|---|---|---|
| F1 | Admins are detected only from `user.roles`; the same `login_stepup` email/SMS code secures them | [auth-service.ts L581 L595](../../../src/modules/identity/application/auth-service.ts#L581-L596), [issueLoginStepUp L448–475](../../../src/modules/identity/application/auth-service.ts#L448-L475) |
| F2 | The step-up handle is a signed JWT carrying only the user id, in the `okkhor_stepup` cookie, fused to `login_stepup` codes | [auth-jwt.ts L93–123](../../../src/modules/identity/domain/auth-jwt.ts#L93-L123), [auth-config.ts L14 L16–17](../../../src/modules/identity/domain/auth-config.ts#L14-L17) |
| F3 | No authenticator secret store, no recovery-code store, no audit table exist | `auth-users`, `auth-sessions`, `auth-devices`, `auth-verification-codes` only ([auth-types.ts L196–235](../../../src/modules/identity/domain/auth-types.ts#L196-L235)) |
| F4 | The admin gate is middleware `/admin` + `/admin-console` role checks plus the server layouts | [middleware.ts L18–35 L206–214](../../../middleware.ts#L18-L35), [app/admin/layout.tsx L12–23](../../../app/admin/layout.tsx#L12-L23) |
| F5 | `/auth` (member sign-in) is reachable unauthenticated; `/auth/*` is **not** a protected prefix, so a new `/auth/admin` page is reachable too | [middleware.ts L44–52](../../../middleware.ts#L44-L52) |
| F6 | The step-up handle is burned after 5 wrong codes; rate limiting is fail-closed | [step-up route L86–98](../../../app/api/auth/login/step-up/route.ts#L86-L98), [auth-rate-limit.ts L39–52 L141–157](../../../src/modules/identity/application/auth-rate-limit.ts#L39-L52) |

---

## 3. Decisions

| # | Decision | Rationale |
|---|----------|-----------|
| **C1** | **Dedicated admin sign-in page at `/auth/admin`** — a sibling of `/auth` and `/auth/step-up` in the `(okhor)` group, reachable while unauthenticated (F5) and carrying the okhor shell + i18n. | D1. A distinct entry isolates the admin factor without a forked credential path. |
| **C2** | **The admin page posts to the *same* `POST /api/auth/login`.** For an account holding `admin`, the response is `totp_required` or `totp_enroll_required` instead of the member email/SMS step-up. | One credential-verification path keeps rate limiting, enumeration defence, and device handling in one place. |
| **C3** | **TOTP replaces email/SMS as the admin second factor** (RFC 6238 · HMAC-SHA1 · 6 digits · 30 s · ±1 step skew). Administrators still always factor — now with a possession secret. | A possession factor beats a receiver-side one; C2 keeps members unchanged. |
| **C4** | **First admin sign-in forces enrolment.** A password-valid admin with no confirmed TOTP credential is handed a one-time enrolment handle + a freshly generated secret; the session is minted only after a code is confirmed. | The bootstrapped admin has no authenticator yet; lock-out must be impossible on first run. |
| **C5** | **The secret is encrypted at rest** (AES-256-GCM, key derived from the mandatory `AUTH_JWT_SECRET`), stored as `iv:tag:ciphertext`. | A DB dump must not yield live authenticator secrets. Consistent with the "no secret fallback" posture ([auth-config.ts L36–52](../../../src/modules/identity/domain/auth-config.ts#L36-L52)). |
| **C6** | **Ten single-use recovery codes**, generated at enrolment confirm, shown once, stored only as `hashOpaqueToken` hashes. Redeeming one completes sign-in and consumes it. | Recovery must not require a second channel; hashing matches the verification-code convention. |
| **C7** | **A dedicated `auth_admin_audit` table** records admin authn events (password-ok, enrol-start, enrolled, totp-success/failure, recovery-success/failure, totp-reset) with actor, ip, user-agent, and a jsonb metadata bag. | D1: a distinct, queryable admin trail. |
| **C8** | **A dedicated `okkhor_admin_totp` handle cookie** with a distinct JWT `type` (`admin_totp`), separate from `okkhor_stepup`. | An admin handle must not be redeemable at the member step-up endpoint and vice-versa (F2). |
| **C9** | **No new npm dependency.** Enrolment shows the base32 secret and a copyable `otpauth://` URI for manual entry. | A QR renderer would be the only reason to add a package; manual entry is universally supported and offline-safe. A QR is recorded as follow-on **J7**. |
| **C10** | **The admin audit trail ships with a write path and an admin-only read endpoint**; its admin-console viewer is deferred to WP-E consolidation. | The trail must be recorded and inspectable-by-API now; a UI belongs with the single surviving console (WP-E). |

---

## 4. Flow

### 4.1 Admin sign-in (`/auth/admin`)

```
 email + password ──► POST /api/auth/login
                        │
        role holds admin│
        ┌───────────────┴────────────────────────┐
        ▼                                        ▼
 TOTP confirmed?                            no confirmed TOTP
        │                                        │
   status:"totp_required"               status:"totp_enroll_required"
   + okkhor_admin_totp handle            + handle + { secret, otpAuthUri }
        │                                        │
   ┌────┴─────┐                        show secret/URI, enter a 6-digit code
   ▼          ▼                                  │
 6-digit   "Use a recovery code"       POST /api/auth/admin/totp/enroll
 code      ─► POST …/admin/recovery              │
   │              │                        confirm → recovery codes (shown once)
   └──────┬───────┘                              │
          ▼                                       ▼
 POST /api/auth/admin/totp               POST …/admin/totp  (same as left)
          │
    session minted + okkhor_admin_totp cleared → redirect to next (default /admin)
```

* A **member** who reaches `/auth/admin` with a valid password is returned the normal
  `step_up_required`/`authenticated`; the page shows “This account is not an administrator” and
  links back to `/auth`.
* An **admin** who signs in at the member `/auth` page receives `totp_required` /
  `totp_enroll_required`; `credential-auth-panel` routes them to `/auth/admin` (the handle cookie
  carries across).

### 4.2 TOTP enrolment

1. `loginUser` (admin, no confirmed credential) generates a 20-byte secret, stores it **pending**
   (`confirmed_at NULL`) under an enrolment handle, and returns `{ secret, otpAuthUri }`.
2. The page shows the secret + URI and asks for the current 6-digit code.
3. `confirmTotpEnrollment` verifies the code against the pending secret (±1 step). On success:
   `confirmed_at := now`, generate **10** recovery codes (hash-only persist), return them **once**,
   and mint the session.
4. Re-starting enrolment before confirming replaces the pending secret (a fresh secret each attempt).

### 4.3 Endpoints

| Method | Path | Body | Purpose |
|---|---|---|---|
| POST | `/api/auth/login` *(existing)* | `{email,password}` | Now returns admin `totp_*` statuses (C2). |
| POST | `/api/auth/admin/totp` | `{code}` | Verify a TOTP code → session. Handle: `okkhor_admin_totp`. |
| POST | `/api/auth/admin/totp/enroll` | `{code}` | Confirm enrolment → session + recovery codes. |
| POST | `/api/auth/admin/recovery` | `{code}` | Redeem a recovery code → session. |
| GET | `/api/admin/audit` | — | Admin-only: recent `auth_admin_audit` rows (C10). |

All admin TOTP endpoints are rate-limited fail-closed and burn the handle after 5 failures (mirrors
F6).

---

## 5. Data model — migration `20261205200000_admin_totp_and_audit.cjs`

Sorts after the applied head `20261205190000` (`check-order` safe). Follows the runbook checklist of
[20261205160000](../../../migrations/20261205160000_account_identity_hub.cjs#L66-L87): grant to
`okkhor_app`, enable RLS, revoke `PUBLIC`/`anon`/`authenticated`, `TO okkhor_app` policy.

```sql
auth_totp_credentials
  user_id            text PRIMARY KEY REFERENCES auth_users(id) ON DELETE CASCADE
  secret_ciphertext  text NOT NULL          -- iv:tag:ciphertext (C5)
  confirmed_at       timestamptz            -- NULL while enrolment is pending (C4)
  last_used_step     bigint                 -- replay guard (a code is single-use per step)
  created_at         timestamptz NOT NULL
  updated_at         timestamptz NOT NULL

auth_recovery_codes
  id         text PRIMARY KEY
  user_id    text NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE
  code_hash  text NOT NULL
  used_at    timestamptz
  created_at timestamptz NOT NULL
  -- index (user_id)

auth_admin_audit
  id          text PRIMARY KEY
  user_id     text REFERENCES auth_users(id) ON DELETE SET NULL
  event       text NOT NULL
  ip          text
  user_agent  text
  metadata    jsonb NOT NULL DEFAULT '{}'::jsonb
  created_at  timestamptz NOT NULL
  -- index (user_id, created_at DESC)
```

`auth_admin_audit.event` values: `password_ok`, `totp_enroll_started`, `totp_enrolled`,
`totp_success`, `totp_failure`, `recovery_success`, `recovery_failure`, `totp_reset`.

---

## 6. Module placement

* `src/modules/identity/domain/totp.ts` — RFC 6238 primitives + base32 + `otpauth://` builder.
* `src/modules/identity/domain/admin-totp.ts` — secret encrypt/decrypt (C5), recovery-code mint/format.
* `src/modules/identity/domain/auth-config.ts` — `ADMIN_TOTP_TOKEN_COOKIE`, `ADMIN_TOTP_MAX_AGE_SECONDS`,
  `ADMIN_TOTP_MAX_FAILED_ATTEMPTS`, `ADMIN_RECOVERY_CODE_COUNT`.
* `src/modules/identity/domain/auth-jwt.ts` — `signAdminTotpToken` / `verifyAdminTotpToken` (C8).
* `src/modules/identity/domain/auth-types.ts` — credentials/recovery/audit records; repository methods.
* `src/modules/identity/application/auth-service.ts` — admin branch in `loginUser`; `confirmAdminTotp`,
  `confirmTotpEnrollment`, `confirmAdminRecovery`, `listAdminAudit`, `recordAdminAudit`.
* `src/modules/identity/application/auth-rate-limit.ts` — `adminTotpConfirm`, `adminTotpEnroll` scopes.
* `src/modules/identity/ui/admin-signin-panel.tsx` — the `/auth/admin` island.
* `app/(okhor)/auth/admin/page.tsx` — the server page (i18n labels, `next` param).
* `app/api/auth/admin/totp/route.ts`, `.../totp/enroll/route.ts`, `.../recovery/route.ts`,
  `app/api/admin/audit/route.ts`.
* `src/modules/experience/i18n/messages/{en,bn}/identity.ts` — `identity.adminAuth.*` keys.
* `src/modules/identity/ui/credential-auth-panel.tsx` — route admins to `/auth/admin`.

Boundaries hold: `identity` depends on `platform` only; the new tables/code all live inside `identity`.

---

## 7. Gating & safety

```
member sign-in ..................  unchanged (email/SMS step-up on unknown device)
admin, TOTP confirmed ...........  totp_required → TOTP or recovery code → session
admin, no TOTP ..................  totp_enroll_required → enrol → recovery codes → session
wrong TOTP ×5 ...................  burn the okkhor_admin_totp handle; force a fresh sign-in
recovery code ...................  single-use; consuming it is audited
admin audit .....................  every admin authn event written best-effort (never load-bearing)
no new dependency ...............  manual secret + otpauth URI (C9)
```

The audit write is best-effort: a logging failure must never block or fail a sign-in.

---

## 8. Non-goals

* No member-flow change (their step-up path is untouched).
* No TOTP on the member journey.
* No WebAuthn/passkeys (recorded as a future option).
* No QR renderer (J7).
* No admin-console audit **viewer** (WP-E owns the surviving console).
* No change to role storage (`auth_users.roles` stays the single source of truth).

---

## 9. Test plan

| Area | Test |
|---|---|
| TOTP primitives | `tests/unit/totp.test.ts`: RFC 6238 test vectors; base32 round-trip; `otpauth://` shape; skew ±1 accepted, ±2 rejected. |
| Secret at rest | `tests/unit/admin-totp.test.ts`: encrypt→decrypt round-trip; tamper rejects; recovery-code format + hashing. |
| Admin service | `tests/unit/admin-auth-service.test.ts`: admin with no TOTP → `totp_enroll_required`; enrol confirm mints session + 10 recovery codes; wrong code rejected; confirmed TOTP → `totp_required`; recovery code consumes once; replay of the same TOTP step rejected; audit rows written. |
| Routes | `tests/integration/admin-auth-routes.test.ts`: `/api/auth/admin/totp`, `/enroll`, `/recovery` happy + failure paths; handle burn after 5; `/api/admin/audit` admin-only. |
| Login branch | Extend `tests/unit/auth-service.test.ts`: an admin login returns a `totp_*` status (no `login_stepup` code issued). |
| Migration | `tests/unit/admin-totp-migration.test.ts`: table/policy/grant assertions (mirrors the other `*-migration.test.ts`). |
| Page | `tests/integration/admin-signin-page.test.tsx`: renders the panel; enrol → confirm → redirects. |
| Gates | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` green. |

---

## 10. Rollout & risks

* **Lock-out:** recovery codes are the escape hatch; a bootstrapped admin enrols on first sign-in
  (C4). If every factor is lost, an operator resets TOTP via SQL (documented in the runbook).
* **Secret rotation:** rotating `AUTH_JWT_SECRET` invalidates stored secrets (C5). Recorded as a
  runbook note; not solvable without a KMS.
* **Clock skew:** ±1 step (30 s) tolerance covers typical drift.
* **Migration ordering:** `20261205200000` sorts after the applied head `20261205190000`.
* **Audit volume:** admin authn is low-frequency; no retention policy needed at this scale.

---

## 11. Follow-on (recorded, not built)

* **J7** — QR enrolment (would add one small dependency).
* **WP-E** — the admin-console audit viewer on the surviving console.
* **J4** — the post-sign-in sting covers `(okhor)` only; the admin page lives there, so the admin
  sign-in does show the sting.

<!-- END OF DOCUMENT -->
