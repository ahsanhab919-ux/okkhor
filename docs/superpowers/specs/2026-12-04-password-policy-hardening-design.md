# Okkhor Identity Hardening (SP2) — L12 Design: Breached-Password Check

- **Date:** 2026-12-04
- **Status:** Proposed — awaiting user review
- **Author:** brainstorming session (user-directed)
- **Scope:** the audit follow-up **L12** — add an offline-first common/breached-password check to the
  three user-facing credential flows (`registerUser`, `confirmPasswordReset`, `changePassword`). The
  existing length/composition policy (`min 8`, one letter, one digit) is **unchanged**. Code changes
  are **not** part of this document; it is the design the L12 implementation plan will follow.

> Parent spec: `docs/superpowers/specs/2026-12-04-identity-hardening-design.md` (§12 follow-ups — L12)
> Source report: `docs/security/2026-12-04-security-audit-report.md` (finding **L12**)
> Model reference: NIST SP 800-63B §5.1.1.2 (memorized-secret blocklist), HIBP Pwned Passwords
> k-anonymity API, `crypto.timingSafeEqual`-adjacent constant-cost checks

## 1. Problem

The audit's **L12 — moderate password policy** finding (`auth-schemas.ts:6-11`):

> Minimum 8 characters, one letter and one digit; no symbol/complexity or breached-password check.
> **Remediation:** Raise the minimum (e.g. 12), and/or check against a breached-password list
> (k-anonymity).

A single `passwordSchema` (`src/modules/identity/domain/auth-schemas.ts:6-11`) enforces `min(8)`,
`max(128)`, "at least one letter", and "at least one number". It is reused by registration
(`registrationSchema`), password-reset confirm (`passwordResetConfirmSchema`), and password change
(`passwordChangeSchema`). Nothing stops a member from choosing `password1`, `12345678`, or any other
credential already published in a breach corpus — the exact passwords an offline cracker tries first.

The owner chose **"Keep 8 + blocklist"** (not a length raise) and **"Local list + HIBP driver"**
(a bundled offline list as the always-on floor, with an opt-in online k-anonymity check).

## 2. Goals

1. **Offline baseline, always on.** Every password that reaches a credential flow is checked against a
   bundled common/breached-password denylist before it is hashed. This check is synchronous, offline,
   and cannot be disabled — it is the defence that survives a network outage.
2. **Optional online layer.** When `PASSWORD_BREACH_DRIVER=hibp`, the password is additionally checked
   against the HIBP Pwned Passwords range API using k-anonymity, so only a 5-character SHA-1 prefix
   ever leaves the server.
3. **Fail-open on the online layer.** A HIBP timeout, network error, or non-2xx response **never
   blocks** registration or a password change: the offline list has already run, a structured warning
   is logged, and the password is accepted. Availability of the credential flows is preserved.
4. **A distinct, non-revealing rejection.** A denied password returns **HTTP 400** with code
   **`AUTH_PASSWORD_BREACHED`** and a message that does not echo the password or reveal list
   membership beyond "this one is known-breached".
5. **Trusted paths stay exempt.** The seeds/`provisionUser` bootstrap path is **not** checked, so dev
   environments and seed scripts keep working (see §4, D-3).

## 3. Non-goals (deferred)

- **Raising the minimum length** to 12 (or adding symbol/complexity rules). The owner chose
  "Keep 8 + blocklist"; length policy is untouched.
- **Password history / reuse prevention** and **expiry**.
- **The HIBP account-breach API** (`/breachedaccount/…`), which needs an API key and returns which
  breaches an *email* appears in. Only the Pwned Passwords *range* API (no key, k-anonymity) is used.
- **A breach-check on login.** Login must stay fast and must not reveal policy membership; a wrong
  password still returns the generic `AUTH_INVALID_CREDENTIALS`. The check applies only where a
  password is *set*.
- **A metrics pipeline / dashboard.** A structured `console.warn` JSON line (matching the CSP
  collector's convention) is the observability deliverable.
- **Applying the check to `provisionUser`/seeds** (see D-3).
- **Broader L12 scope** such as a password-strength meter in the UI.

## 4. L12 decisions log

| # | Decision | Rationale |
|---|----------|-----------|
| D-1 | **Keep the min-8 policy; add a blocklist** rather than raising the minimum | Owner-approved ("Keep 8 + blocklist"). A breached-password check removes the highest-value weak passwords without the friction of a length raise, and is what NIST 800-63B §5.1.1.2 actually asks for. |
| D-2 | **`local \| hibp`, default `local`; a bundled ~10k list is the always-on floor** | Owner-approved. `local` runs everywhere with zero network and is fully deterministic/testable; production opts into `hibp` explicitly. |
| D-3 | **The check wraps only the three user-facing flows; `provisionUser`/seeds are exempt** | Owner-approved. Seeds and `provisionUser` are trusted bootstrap paths (`auth-service.ts:460`) that must not break when a fixture collides with the list; the policy targets member-chosen credentials. |
| D-4 | **HIBP is fail-open** with a **2.5 s `AbortController` timeout**, **zero retries** | Owner-approved. The offline list provides the baseline during an outage; a vendor slowdown must never stall a user request. The timer is cleared in `finally` to avoid handle leaks. |
| D-5 | **Normalize with `NFKC` + lowercase before both the local Set check and the SHA-1 hash; do not trim** | The refinement the owner asked for: `NFKC` folds look-alike Unicode so `ＰＡＳＳＷＯＲＤ` is caught, and lowercasing matches the list's normalization; leading/trailing spaces are **valid password characters** and must not be stripped. |
| D-6 | **Error code `AUTH_PASSWORD_BREACHED` (400)** — the `AUTH_*`-prefixed form | Owner-approved the prefix over a bare `PASSWORD_BREACHED`: it matches the existing `AuthError` code union (`auth-errors.ts:4-18`) and the module's route mapping. |
| D-7 | **Structured JSON `console.warn`** for `password_breached` and `password_breach_check_failed` | Mirrors the `[security] csp_violation` line from SP4; no metrics module exists and none is needed for this app. |
| D-8 | **The bundled list is server-only**; a verification-time check asserts no `"use client"` file imports it | Keeps ~10k entries out of the client bundle and out of an attacker's offline enumeration aid. |
| D-9 | **Fixed HIBP endpoint** with `Add-Padding: true` and a descriptive `User-Agent` | Owner-approved. Padding blunts a response-size correlation attack; a descriptive UA is the API's usage requirement. No env override (one fewer knob). |

## 5. Threat model (L12 scope)

- **Credential stuffing / offline cracking with a known weak password:** a member picks a password that
  appears in a public breach corpus; the offline list rejects the common/breached ones before the hash
  is ever stored, and the online layer (when enabled) catches the long tail.
- **Password-policy as an oracle:** the rejection message is fixed and does not echo the input or
  distinguish "common" from "breached", so the endpoint cannot be used to test membership of arbitrary
  strings beyond the single submitted password.
- **k-anonymity on the wire:** only the first 5 hex characters of `SHA-1(password)` are transmitted; the
  server matches the remaining 35 characters locally. The full hash and the password never leave the
  process.
- **Availability regression from a third party:** a HIBP outage cannot block sign-up/change (fail-open,
  bounded by a 2.5 s timeout, zero retries).
- **Client-bundle disclosure of the denylist:** the list is never imported by a client component
  (D-8), so it is not shipped to browsers as an enumeration shortcut.
- **Recorded, not addressed:** a password just *below* the list's coverage that is nonetheless weak (the
  list is finite); a user who reuses a strong-but-leaked-unlisted password; the seed path accepting any
  password (by design, D-3).

## 6. Design

### 6.1 Components

The slice adds one **pure domain module**, one **infrastructure client**, one **infrastructure
orchestrator**, and wires them into three service functions plus env/docs/copy.

```
src/modules/identity/
  domain/
    common-passwords.ts              (new) — bundled denylist + isCommonPassword()
    auth-errors.ts                   (edit) — add "AUTH_PASSWORD_BREACHED" to the code union
  infrastructure/
    password-breach-hibp.ts          (new) — checkHibpRange(password): Promise<boolean>
    password-breach.ts               (new) — resolvePasswordBreachDriver(), checkPasswordBreached()
  application/
    auth-service.ts                  (edit) — call checkPasswordBreached in the 3 flows
```

### 6.2 Offline denylist — `src/modules/identity/domain/common-passwords.ts`

- Bundles a curated **~10,000-entry** common-password list derived from public breach corpora
  (SecLists `10-million-password-list-top-10000` / NCSC top breached passwords). Provenance and license
  are recorded in the file header comment.
- Entries are **normalized to lowercase** at author time and **entries shorter than the minimum
  password length (8) are pruned** before bundling, so the artifact stays lean and every entry is a
  value the policy could actually admit.
- Loaded **once** at module import into a module-scoped `Set<string>` for `O(1)` lookups:
  `const COMMON_PASSWORDS = new Set<string>([...])`. If the list ever needs to grow to millions, a
  Bloom filter is the documented swap-in (design note only; not built here).
- Exports:
  ```ts
  /** Normalize for comparison: NFKC-fold then lowercase; never trims (spaces are valid characters). */
  export function normalizePasswordForComparison(password: string): string {
    return password.normalize("NFKC").toLowerCase();
  }

  /** True when the (normalized) password is in the bundled common/breached set. Offline; no I/O. */
  export function isCommonPassword(password: string): boolean {
    return COMMON_PASSWORDS.has(normalizePasswordForComparison(password));
  }
  ```
- This module has **no imports** and **no side effects** beyond building the Set. It is server-only
  (D-8).

### 6.3 HIBP client — `src/modules/identity/infrastructure/password-breach-hibp.ts`

```ts
const HIBP_RANGE_BASE = "https://api.pwnedpasswords.com/range/";
const HIBP_TIMEOUT_MS = 2500;
const HIBP_USER_AGENT = "okkhor-auth-service";

/** True when the password's SHA-1 suffix appears in the HIBP range response. Throws on transport failure. */
export async function checkHibpRange(password: string): Promise<boolean>;
```

- Computes `sha1 = createHash("sha1").update(normalizePasswordForComparison(password)).digest("hex").toUpperCase()`
  (note: the SHA-1 input is the **same NFKC+lowercase** normalization used by the local check — D-5).
  `prefix = sha1.slice(0, 5)`, `suffix = sha1.slice(5)`.
- `GET ${HIBP_RANGE_BASE}${prefix}` with headers `{ "Add-Padding": "true", "User-Agent": HIBP_USER_AGENT }`.
- Wrapped in an `AbortController` with a `setTimeout(…, HIBP_TIMEOUT_MS)`; the timer is cleared in a
  `finally` block. **Zero retries.**
- On non-2xx, a network throw, or an abort, it **throws** (the orchestrator decides fail-open).
- Parses the newline-separated `SUFFIX:COUNT` body; returns `true` iff a line's suffix equals `suffix`
  **and** its count parses to a number `> 0`. Padding lines (`…:0`) are ignored.
- Uses the global `fetch` (Node ≥ 22). No new dependency.

### 6.4 Orchestrator — `src/modules/identity/infrastructure/password-breach.ts`

```ts
export type PasswordBreachDriver = "local" | "hibp";

export function resolvePasswordBreachDriver(): PasswordBreachDriver {
  const value = process.env.PASSWORD_BREACH_DRIVER?.trim().toLowerCase();
  return value === "hibp" ? "hibp" : "local"; // any other value → "local"
}

/** True when the password must be refused. Fail-open: an online failure returns false. */
export async function checkPasswordBreached(password: string): Promise<boolean>;
```

Flow of `checkPasswordBreached`:

1. `if (isCommonPassword(password))` → log `password_breached` with `{ source: "local" }` → **return
   true**. (Offline, synchronous, always evaluated.)
2. `if (resolvePasswordBreachDriver() === "local")` → **return false**. (No network.)
3. Otherwise (`hibp`): `try { const hit = await checkHibpRange(password); if (hit) { log
   password_breached { source: "hibp" }; return true; } return false; } catch { log
   password_breach_check_failed; return false; }`

### 6.5 Wiring — `src/modules/identity/application/auth-service.ts`

Immediately **after** each `parseSchema(...)` and **before** any hashing/`createUserWithRoles`, insert a
guard that throws when `await checkPasswordBreached(password)` is true:

- `registerUser` (`auth-service.ts:451`) — check `parsed.password`.
- `confirmPasswordReset` (`auth-service.ts:1054`) — check `parsed.newPassword`.
- `changePassword` (`auth-service.ts:1265`) — check `parsed.newPassword`.

The thrown error is:

```ts
throw new AuthError(
  "Choose a different password — this one has appeared in a known data breach.",
  "AUTH_PASSWORD_BREACHED",
  400,
);
```

`provisionUser` (`auth-service.ts:460`) is **not** touched (D-3).

### 6.6 Error code — `src/modules/identity/domain/auth-errors.ts`

Add `"AUTH_PASSWORD_BREACHED"` to the `AuthError` code union (alongside the other `AUTH_*` codes). The
existing route-level `AuthError` mapping already turns `code`/`status` into the
`{ error: { code, message } }` JSON envelope, so no route change is required.

### 6.7 Env & docs

- **`.env.example`** — add after the auth/notification block:
  ```bash
  # Breached-password check driver: local | hibp. "local" uses the bundled offline denylist only
  # (default); "hibp" additionally checks the Pwned Passwords range API (k-anonymity, fail-open).
  PASSWORD_BREACH_DRIVER=local
  ```
- **`docs/configuration.md`** — a new `### PASSWORD_BREACH_DRIVER` section: the two values, the
  `local` default, the always-on offline list, the HIBP fail-open/2.5 s-timeout behaviour, and the
  k-anonymity property (only the 5-char SHA-1 prefix leaves the server).

### 6.8 UI copy & i18n

The change-password hint currently promises only the length rule
(`security-workbench.tsx:51-52` and `i18n/messages/{en,bn}/identity.ts`). Update it to also mention the
breach check, e.g. *"At least 8 characters, including a letter and a number. Common or breached
passwords are rejected."* Both `en` and `bn` catalogs are updated so the two locales stay in parity.

### 6.9 Data flow

```
POST /api/auth/register        ─┐
POST /api/auth/password-reset/confirm ─┤→ <service fn>
PATCH /api/auth/password       ─┘        │
                                         ▼
                          parseSchema(<schema>)          (existing)
                                         ▼
                          checkPasswordBreached(password)  (new)
                          ├─ isCommonPassword()  → true  → AuthError(AUTH_PASSWORD_BREACHED, 400)
                          └─ driver==="hibp"     → checkHibpRange()
                                                   ├─ hit        → true  → AuthError(…)
                                                   ├─ miss       → false → continue
                                                   └─ throw/abort → false (warn) → continue
                                         ▼
                          createUserWithRoles / apply new hash   (existing)
```

### 6.10 Testing strategy

- **`tests/unit/common-passwords.test.ts`** — `isCommonPassword` returns true for a known bundled
  entry; is **case-insensitive** (`"PASSWORD1"` and `"password1"` both hit); is **NFKC-normalized**
  (a full-width look-alike hits); returns false for a high-entropy password; the bundled set contains
  no entry shorter than 8.
- **`tests/unit/password-breach.test.ts`** — with a mocked global `fetch`:
  - local hit → true **without** any fetch call;
  - local miss + `PASSWORD_BREACH_DRIVER=local` → false **without** any fetch call;
  - `PASSWORD_BREACH_DRIVER=hibp` + mocked range response containing the suffix → true, and the request
    asserts the URL prefix, the `User-Agent`, and `Add-Padding: true`;
  - `hibp` + response without the suffix → false;
  - `hibp` + `fetch` rejects → false and a `password_breach_check_failed` warning is logged;
  - an unresolved/HANGING fetch is aborted at the timeout → false (assert the abort path and that the
    timer does not keep the test open).
- **Integration (`tests/integration/auth-routes.test.ts`, `security-routes.test.ts`)** — register /
  reset-confirm / change with a listed password → **400 `AUTH_PASSWORD_BREACHED`**; a strong password →
  200/OK.
- **Fixture-collision audit** — any register/reset/change fixture that collides with the list is
  updated; see §7 risk 1.

## 7. Risks

1. **Existing test fixtures collide with the denylist.** The suite uses literal passwords
   (`"Password1"` ×8 across 3 files; `"Okkhor2026"` widely). `"Password1"` is almost certainly in a
   top-10k list and would start failing register/reset/change tests. **Mitigation:** the plan audits
   every fixture on the three covered flows and replaces colliding values with a **high-entropy,
   brand-independent helper** (the owner's refinement), e.g. `Okkhor#2026!test9x` or a small
   `strongPassword()` test helper — deliberately *not* a brand-year pattern that a future list update
   could re-collide with. `provisionUser`/seed fixtures are unaffected (D-3).
2. **Denylist leaks into the client bundle.** A client component importing `common-passwords.ts` would
   ship ~10k entries to browsers. **Mitigation:** D-8 — the plan includes an explicit check asserting no
   file containing `"use client"` imports the module, and `security-workbench.tsx` (client) does **not**
   import it (its hint is a static string).
3. **HIBP availability / latency.** **Mitigation:** fail-open + 2.5 s `AbortController` timeout + zero
   retries (D-4); the offline list still runs.
4. **`fetch` mocking surface.** The orchestrator must accept an injectable fetch for tests. **Mitigation:**
   tests stub the global `fetch` (as the CSP/webhook tests already do) rather than add a parameter; the
   client reads `globalThis.fetch` at call time.
5. **Regex/`normalize` availability.** `String.prototype.normalize("NFKC")` and `createHash("sha1")`
   are both available on Node ≥ 22 (the project floor) — no polyfill.

## 8. Acceptance criteria (EARS)

- **When** a password reaches `registerUser`, `confirmPasswordReset`, or `changePassword`, **the system
  shall** check it against the bundled common-password denylist before hashing it.
- **When** the submitted password is in the bundled denylist, **the system shall** refuse it with HTTP
  400 and code `AUTH_PASSWORD_BREACHED`, and **shall not** store or hash the password.
- **When** the password is compared against the denylist, **the system shall** normalize it with
  `NFKC` + lowercase and **shall not** trim leading/trailing whitespace.
- **When** `PASSWORD_BREACH_DRIVER` is unset or has any value other than `hibp`, **the system shall**
  use the offline driver only.
- **When** `PASSWORD_BREACH_DRIVER=hibp`, **the system shall** additionally query the Pwned Passwords
  range API with only the 5-character SHA-1 prefix, an `Add-Padding: true` header, and a descriptive
  `User-Agent`, within a 2.5 s `AbortController` timeout and with no retries.
- **When** the HIBP call times out, errors, or returns non-2xx, **the system shall** accept the
  password (fail-open, offline list already enforced) and **shall** log a structured
  `password_breach_check_failed` warning.
- **When** a HIBP or local check refuses a password, **the system shall** log a structured
  `password_breached` warning including the `source` (`local`/`hibp`).
- **When** a password is provisioned through `provisionUser` (seeds/tests), **the system shall not**
  apply the breach check.
- **When** the code base is built, **the module `common-passwords.ts` shall not** be imported by any
  file marked `"use client"`.
- The i18n change-password hint in both `en` and `bn` **shall** mention that common or breached
  passwords are rejected.

## 9. Out-of-scope follow-ups (separate plans)

- **Length policy** (raise to 12) — declined for this slice; revisit only if the threat model changes.
- **SP3 — discipline catalog** (the other named follow-up in §12).
- **Password history / expiry**, **breach check on login**, **HIBP account-breach API**, **strength
  meter UI** — all deferred (§3).
- **L5 (rate-limiter fail-open), L10 (contact verification), L6/L7** — separate, untouched here.
