# Okkhor Identity Hardening (SP2 — sub-phase 2a) — Implementation Plan

- **Date:** 2026-12-04
- **Design spec:** `docs/superpowers/specs/2026-12-04-identity-hardening-design.md` (commit `14e2a85`)
- **Source report:** `docs/security/2026-12-04-security-audit-report.md`
- **Branch:** `development`
- **Scope (sub-phase 2a only):** **L13** (remove the hardcoded dev JWT secret fallback), **L5** (make
  authentication-critical rate-limited scopes fail closed when the ephemeral store is unreachable),
  **M4-UI** (delete the client-side demo OTP island).
- **Out of scope here:** sub-phase **2b** (email-first identity + email-verification access gate),
  **2c** (optional mobile enrollment + SMS verification), **2d** (new-device step-up / real OTP),
  **L12** (password policy — descoped by user decision, spec §4 D4), **SP3**, **SP4**.

> The SP2 spec (§11, decision D1) gives **each sub-phase its own plan**. This is the plan for **2a**;
> 2b/2c/2d will each get their own plan later.

## Deviations from the spec (recorded)

- **L13 mechanism (spec §6.7 said "ephemeral random secret per process").** The edge middleware
  (`middleware.ts` → `verifyAccessTokenEdge`) and the Node route handlers are **separate bundles**;
  they share `process.env` but not module state. A per-module random secret would mint a token the
  edge cannot verify, breaking dev sign-in. The correct fix is therefore: **remove the fallback and
  require `AUTH_JWT_SECRET` in every environment**; tests get a fixed test-only value from
  `vitest.setup.ts`. The goal (no repository constant can sign a token in a deployed environment) is
  preserved.
- **L5 scope.** The spec named login/register/password-reset request+confirm. This plan also marks
  `loginAccount` (the per-account sub-limit of login) and `passwordChange` fail-closed, since both are
  credential operations; `refresh` keeps the ADR-005 degrade behavior.

## Global constraints

1. **No backward-compatibility shims.** Interfaces change directly; Okkhor has no external API
   consumers (spec §3).
2. **Per-task verification:** `npx vitest run <task test files>`. **The full gate** —
   `npm run typecheck && npm run lint && npm test` — runs once in the final task.
3. **Sequential execution.** Tasks are ordered and independent; each is small.
4. **Commit after every task.** Conventional commit, e.g. `fix(identity): require a configured JWT
   secret in every environment (L13)`.

## Decomposition

| # | Title | Owner | Files (created/modified) | Depends on |
|---|-------|-------|--------------------------|-----------|
| 1 | L13 — require a configured JWT secret | code-implementer | `src/modules/identity/domain/auth-config.ts`, `vitest.setup.ts`, `tests/unit/auth-secret.test.ts` (new), `tests/unit/security-hardening.test.ts` | — |
| 2 | L5 — fail-closed auth rate limits | code-implementer | `src/modules/identity/application/auth-rate-limit.ts`, `tests/unit/auth-rate-limit.test.ts` | — |
| 3 | M4-UI — remove the demo OTP island | code-implementer | `src/modules/identity/ui/phone-auth-flow.tsx` (delete), `src/modules/identity/ui/auth-page-shell.tsx`, `app/(okhor)/auth/page.tsx`, `src/modules/experience/i18n/messages/{en,bn}/identity.ts`, `tests/unit/i18n.test.ts` | — |
| 4 | Final verification gate | code-implementer | — | all |

---

## Task 1 — L13: require a configured JWT secret

Owner: `code-implementer`. Files: `src/modules/identity/domain/auth-config.ts`, `vitest.setup.ts`,
`tests/unit/auth-secret.test.ts` (new), `tests/unit/security-hardening.test.ts`.

### Step 1 — Write the failing test

Create `tests/unit/auth-secret.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";

import { getAuthSecret } from "@/src/modules/identity/domain/auth-config";

describe("getAuthSecret", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("returns the configured secret", () => {
    vi.stubEnv("AUTH_JWT_SECRET", "a".repeat(40));

    expect(getAuthSecret()).toBe("a".repeat(40));
  });

  it("throws when no secret is configured outside production", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("AUTH_JWT_SECRET", "");

    expect(() => getAuthSecret()).toThrow(/AUTH_JWT_SECRET is required/);
  });

  it("requires at least 32 characters in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_JWT_SECRET", "too-short");

    expect(() => getAuthSecret()).toThrow(/at least 32 characters/);
  });
});
```

### Step 2 — Run and watch it fail

`npx vitest run tests/unit/auth-secret.test.ts` → the "throws when no secret is configured" case fails
(today it returns the fallback constant).

### Step 3 — Implement

**`src/modules/identity/domain/auth-config.ts`** — delete `FALLBACK_JWT_SECRET` and make a configured
secret mandatory in every environment:

```ts
export const ACCESS_TOKEN_COOKIE = "okkhor_access";
export const REFRESH_TOKEN_COOKIE = "okkhor_refresh";

export const ACCESS_TOKEN_MAX_AGE_SECONDS = 60 * 15;
export const REFRESH_TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
export const PASSWORD_RESET_MAX_AGE_SECONDS = 60 * 15;

const MIN_PRODUCTION_SECRET_LENGTH = 32;

/**
 * The JWT signing secret. There is no development fallback: a constant in the repository would let
 * anyone forge a token against a deployed instance (audit L13, spec §6.7). Every environment must
 * configure `AUTH_JWT_SECRET`; local development sets it in `.env.local`.
 */
export function getAuthSecret() {
  const configured = process.env.AUTH_JWT_SECRET?.trim();

  if (!configured) {
    throw new Error(
      "AUTH_JWT_SECRET is required. Set it in the environment (for local development, add it to .env.local).",
    );
  }

  if (process.env.NODE_ENV === "production" && configured.length < MIN_PRODUCTION_SECRET_LENGTH) {
    throw new Error(
      `AUTH_JWT_SECRET must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production.`,
    );
  }

  return configured;
}

export function getAuthSecretKey(): Uint8Array {
  return new TextEncoder().encode(getAuthSecret());
}
```

**`vitest.setup.ts`** — give the test runner a fixed, explicitly test-only secret:

```ts
import "@testing-library/jest-dom/vitest";

// A configured signing secret is now mandatory (audit L13). Tests use a fixed, obviously-test-only
// value; individual tests that assert the missing/short-secret behaviour stub their own value.
process.env.AUTH_JWT_SECRET ??= "okkhor-test-only-signing-secret-please-do-not-use";
```

**`tests/unit/security-hardening.test.ts`** — rename the existing test at line 50 to reflect the new
behaviour (its assertions still hold); change only the title and remove the word "fallback":

```ts
  it("requires a configured AUTH_JWT_SECRET and a 32-character minimum in production", () => {
```

### Step 4 — Run to pass

```
npx vitest run tests/unit/auth-secret.test.ts tests/unit/security-hardening.test.ts tests/unit/phone-auth.test.ts
```

Green. (Confirm the whole suite still mints/verifies tokens now that `vitest.setup.ts` supplies the
secret — see Task 4.)

### Step 5 — Commit

```
fix(identity): require a configured JWT secret in every environment (L13)
```

---

## Task 2 — L5: fail-closed auth rate limits

Owner: `code-implementer`. Files: `src/modules/identity/application/auth-rate-limit.ts`,
`tests/unit/auth-rate-limit.test.ts`.

### Step 1 — Write the failing test

In `tests/unit/auth-rate-limit.test.ts`, replace the existing "degrades by allowing the request…" test
(lines 42–49) with a fail-closed assertion and add a refresh-degrade assertion:

```ts
  it("fails closed for authentication scopes when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("login", "203.0.113.9")).rejects.toMatchObject({
      code: "AUTH_RATE_LIMITED",
      status: 429,
    });
  });

  it("still degrades for the refresh scope when the ephemeral store is unavailable", async () => {
    process.env.EPHEMERAL_STORAGE_DRIVER = "redis";
    delete process.env.REDIS_URL;

    await expect(enforceAuthRateLimit("refresh", "203.0.113.9")).resolves.toBeUndefined();
  });
```

### Step 2 — Run and watch it fail

`npx vitest run tests/unit/auth-rate-limit.test.ts` → the fail-closed case resolves instead of
rejecting.

### Step 3 — Implement

**`src/modules/identity/application/auth-rate-limit.ts`** — add a per-scope `onStoreFailure` policy and
honour it in the `catch`:

```ts
/**
 * Auth rate limiting is the first workload on the ADR-005 ephemeral boundary. Counters live in Redis
 * when it is configured and fall back to memory otherwise. Windows and namespacing are documented in
 * docs/configuration.md.
 *
 * `onStoreFailure` narrows ADR-005's blanket "degrade" for the authentication surface (audit L5): a
 * store outage must not remove the throttle on credential operations. Only `refresh` keeps degrading.
 */
export const AUTH_RATE_LIMITS = {
  login: { keyPrefix: "okkhor:ratelimit:auth:login", limit: 10, windowSeconds: 300, onStoreFailure: "fail-closed" },
  loginAccount: { keyPrefix: "okkhor:ratelimit:auth:login-account", limit: 10, windowSeconds: 300, onStoreFailure: "fail-closed" },
  register: { keyPrefix: "okkhor:ratelimit:auth:register", limit: 5, windowSeconds: 3600, onStoreFailure: "fail-closed" },
  passwordChange: {
    keyPrefix: "okkhor:ratelimit:auth:password-change",
    limit: 5,
    windowSeconds: 900,
    onStoreFailure: "fail-closed",
  },
  refresh: { keyPrefix: "okkhor:ratelimit:auth:refresh", limit: 30, windowSeconds: 300, onStoreFailure: "degrade" },
  passwordResetRequest: {
    keyPrefix: "okkhor:ratelimit:auth:password-reset",
    limit: 5,
    windowSeconds: 3600,
    onStoreFailure: "fail-closed",
  },
  // The short 6-digit reset code needs a brute-force floor; the window matches the code lifetime
  // (PASSWORD_RESET_MAX_AGE_SECONDS), so a code cannot be exhausted inside its validity
  // (`password-reset-delivery-slice.md` §7, §9).
  passwordResetConfirm: {
    keyPrefix: "okkhor:ratelimit:auth:password-reset-confirm",
    limit: 10,
    windowSeconds: PASSWORD_RESET_MAX_AGE_SECONDS,
    onStoreFailure: "fail-closed",
  },
} as const;
```

Then replace `enforceAuthRateLimit` (lines 53–72):

```ts
const AUTH_STORE_FAILURE_MESSAGE = "Authentication is temporarily unavailable. Please try again later.";

/**
 * Counts one attempt for the scope and throws a 429 when the window budget is spent. When the
 * ephemeral store is unreachable, a `fail-closed` scope refuses the request (audit L5); a `degrade`
 * scope is allowed through, per ADR-005.
 */
export async function enforceAuthRateLimit(scope: AuthRateLimitScope, identifier: string) {
  const rule = AUTH_RATE_LIMITS[scope];

  let count: number;

  try {
    count = await getEphemeralStore().increment(buildKey(rule.keyPrefix, identifier), rule.windowSeconds);
  } catch (error) {
    if (rule.onStoreFailure === "fail-closed") {
      console.error(`[auth] Rate-limit store unavailable for the ${scope} scope.`, error);

      throw new AuthError(AUTH_STORE_FAILURE_MESSAGE, "AUTH_RATE_LIMITED", 429);
    }

    return;
  }

  if (count > rule.limit) {
    throw new AuthError("Too many attempts. Please try again later.", "AUTH_RATE_LIMITED", 429);
  }
}
```

### Step 4 — Run to pass

`npx vitest run tests/unit/auth-rate-limit.test.ts` → green.

### Step 5 — Commit

```
fix(identity): fail closed for auth rate limits when the store is down (L5)
```

---

## Task 3 — M4-UI: remove the demo OTP island

Owner: `code-implementer`. Files: `src/modules/identity/ui/phone-auth-flow.tsx` (delete),
`src/modules/identity/ui/auth-page-shell.tsx`, `app/(okhor)/auth/page.tsx`,
`src/modules/experience/i18n/messages/en/identity.ts`, `src/modules/experience/i18n/messages/bn/identity.ts`,
`tests/unit/i18n.test.ts`.

Depends on: none. (The real step-up island is rebuilt in sub-phase 2d.)

### Step 1 — Write the failing test

Add to `tests/unit/i18n.test.ts` inside the `describe("i18n catalog", …)` block:

```ts
  it("no longer ships the removed phone-OTP demo copy", () => {
    expect(Object.keys(catalogs.en).some((key) => key.startsWith("identity.phone."))).toBe(false);
  });
```

### Step 2 — Run and watch it fail

`npx vitest run tests/unit/i18n.test.ts` → fails: `identity.phone.*` keys still exist.

### Step 3 — Implement

- **Delete** `src/modules/identity/ui/phone-auth-flow.tsx` (the client-side `DEMO_OTP = "246810"` demo).
- **`src/modules/identity/ui/auth-page-shell.tsx`** — drop the phone island and its prefill hand-off;
  the credential panel is the sole sign-in surface:

```tsx
"use client";

import { CredentialAuthPanel, type CredentialAuthPanelLabels } from "./credential-auth-panel";

/**
 * The sign-in card. The former phone-OTP demo island was removed (audit M4, spec §6.8); the
 * credential island is the sign-in surface until the server-backed step-up flow lands in sub-phase 2d.
 */
export function AuthPageShell({ credentialLabels }: { credentialLabels: CredentialAuthPanelLabels }) {
  return (
    <div className="w-full max-w-md rounded-2xl overflow-hidden bg-surface-container border border-outline-variant/30 shadow-2xl">
      <CredentialAuthPanel labels={credentialLabels} panelId="credential-auth-panel" />
    </div>
  );
}
```

  (`CredentialAuthPanel`'s `lg:col-span-7` class is inert outside a 12-column grid; no change needed
  there. `initialPhoneNumber` is optional and defaults internally.)

- **`app/(okhor)/auth/page.tsx`** — remove the `phoneLabels` object, the
  `PhoneAuthFlowLabels` import, and the `phoneLabels={phoneLabels}` prop; pass only
  `credentialLabels`. Update the page doc comment to drop "the phone OTP island in the editorial
  column".
- **`src/modules/experience/i18n/messages/en/identity.ts`** and **`…/bn/identity.ts`** — delete the
  entire `identity.phone.*` block (the comment line `// phone-auth-flow.tsx — the OTP sign-in island.`
  through the last `identity.phone.requestedDestination` key).

### Step 4 — Run to pass

```
npx vitest run tests/unit/i18n.test.ts tests/unit/phone-auth.test.ts tests/integration/i18n-pages.test.tsx
```

Green. (`tests/unit/phone-auth.test.ts` still passes — `phone-auth.ts` keeps its number helpers, which
`auth-schemas.ts` and the future 2d flow use.)

### Step 5 — Commit

```
refactor(identity): remove the client-side demo OTP island (M4)
```

---

## Task 4 — Final verification gate

Owner: `code-implementer`. Files: none.

### Step 1 — Full gate

```
npm run typecheck && npm run lint && npm test
```

### Step 2 — Postgres suite (when a DB is available)

```
npm run test:postgres
```

### Step 3 — Resolve any residues

Fix any leftover reference to `phone-auth-flow` / `PhoneAuthFlow` / `identity.phone.*`, and any test
that failed because it relied on the removed JWT fallback (the `vitest.setup.ts` secret should cover
them). Re-run Step 1.

### Step 4 — Verify the hardening landed

- `Grep FALLBACK_JWT_SECRET` returns nothing.
- `Glob src/modules/identity/ui/phone-auth-flow.tsx` returns nothing.
- `Grep "onStoreFailure"` shows the auth scopes and the `enforceAuthRateLimit` policy branch.

### Step 5 — Commit (only if Step 3 changed anything)

```
chore: finish identity-hardening sub-phase 2a (L13, L5, M4)
```

---

## Acceptance criteria (EARS)

- **Where** `AUTH_JWT_SECRET` is unset, the system **shall** refuse to sign or verify a token in every
  environment. *(Task 1)*
- **Where** `AUTH_JWT_SECRET` is set shorter than 32 characters in production, the system **shall**
  throw. *(Task 1)*
- **When** the ephemeral store is unreachable, the system **shall** reject login/register/password
  operations with a 429, and **shall** still allow `refresh`. *(Task 2)*
- **The** sign-in surface **shall not** contain a client-side demo OTP. *(Task 3)*

## Out-of-scope follow-ups (separate plans)

- **2b** — email-first identity + email-verification access gate (L10).
- **2c** — optional mobile enrollment + SMS verification (L10).
- **2d** — new-device step-up and the real one-time-code flow (M4), rebuilding the sign-in island
  against real endpoints.
- **L12** — password policy (descoped; spec §4 D4).
- **SP3** — discipline catalog (I1); **SP4** — input/transport hardening (L1–L4, L8, L9, L11).
