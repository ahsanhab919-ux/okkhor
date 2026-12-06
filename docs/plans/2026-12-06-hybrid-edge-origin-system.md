# Plan: Hybrid Edge–Origin System (Phase 1 — the origin-side primitives)

- **Date:** 2026-12-06
- **Design spec:** `docs/superpowers/specs/2026-12-06-hybrid-edge-origin-system-design.md`
  (commit `819d42a`, approved 2026-12-06)
- **Extends:** `docs/superpowers/specs/2026-12-02-ha-multi-node-production-design.md`
- **Consumes:** `docs/superpowers/specs/2026-12-06-outbound-resilience-command-design.md`
- **Branch:** `development`
- **Scope:** the framework-free, four-gate-testable slices of the hybrid design that live **inside the
  existing Next.js repo**: the general (non-auth) origin rate limiter, the EdDSA key/config providers,
  the EdDSA access-token signing + dual-accept verification path, the JWKS builder, and the origin
  JWKS route. Five source files (two modified, three created), five focused test files.
- **Out of scope (operator runbooks, not gated):** the Cloudflare Worker itself, its `wrangler.toml`,
  the Workers-Assets / R2-custom-domain move, the Cloudflare Rate Limiting Rules, the N-replica
  scale-out with Tunnel-per-node + Load Balancer, the transaction pooler / `SET LOCAL` RLS discipline /
  read replica, and the payments invariant. These change infrastructure or a live deployment and **cannot
  be verified by `typecheck`/`lint`/`test`/`build`**; they are captured as an operator runbook at the end
  of this plan so the path is single and non-contradictory (spec §14), without pretending a vitest task
  covers a Cloudflare deploy.
- **Also out of scope:** wiring the new limiter into the ~90 existing route handlers (a mechanical bulk
  edit that would break file-disjoint task boundaries), EdDSA for refresh / step-up / admin-TOTP handles
  (origin-only, they never traverse the edge — see the deviation log), and any GraphQL work (spec D5).

## Deviations & clarifications from the spec (recorded)

- **EdDSA covers the access token only.** The spec §6.4 says "sign with EdDSA … the current session
  cookie". Only the **access token** is verified at the edge, so only `signAccessToken`,
  `verifyAccessToken`, and `verifyAccessTokenEdge` change. Refresh, step-up, and admin-TOTP handles stay
  HS256 because they never leave the origin (they are redeemed at origin endpoints) and migrating them
  would widen the blast radius of the one irreversible-ish step (spec §12).
- **A `AUTH_JWT_PUBLIC_KEY` env var is added.** The spec §8 lists only `AUTH_JWT_PRIVATE_KEY` at the
  origin. Edge-runtime middleware cannot import `node:crypto`, so the origin cannot derive the public key
  from the private key on the request path. The public SPKI key is therefore supplied directly
  (`AUTH_JWT_PUBLIC_KEY`), read with `jose.importSPKI` — jose-only, no Node builtin, Edge-safe. The Worker
  continues to consume the **JWKS** (public), never either env var.
- **The origin JWKS route is `/well-known/jwks.json`, and the edge publishes `/.well-known/jwks.json`.**
  Next.js App Router does not route folders whose name begins with a dot, so the origin route cannot live
  at `app/.well-known/`. The route is created at `app/well-known/jwks.json/route.ts` and the public
  `/.well-known/jwks.json` path is a Worker rewrite (runbook W1). This keeps the canonical public URL from
  spec §8 while avoiding a Next.js routing limitation.
- **The limiter is a primitive, not an adoption.** The spec §6.6 says "a general limiter is added". This
  plan delivers the tested primitive (the budgets registry and `enforceApiRateLimit`); wiring it into each
  route handler is a follow-up mechanical plan, exactly as the resilience plan shipped its primitive
  before wrapping the adapters.
- **`RateLimitError` is co-located in the limiter module.** `platform/` has no shared error class and
  `platform/domain/*` files are pure value modules; `TaskError` in `domain/task-schemas.ts` sets the
  precedent for a module-own error living beside its logic. A route that adopts the limiter maps it
  through `apiErrorResponse` with a `isDomainError` guard on the `code`/`status` shape.
- **No EARS section in the source.** The spec carries a numbered `## 11. Acceptance` checklist, not an
  EARS block, so each Task's test is derived manually from that checklist (noted per task).

## Global constraints

1. **Framework-free domain/application.** `src/modules/platform/application/` and
   `src/modules/identity/domain/` import no `next/*`, no React (ADR-001). The one route file
   (`app/well-known/jwks.json/route.ts`) is the composition root and may import `next/server`.
2. **No new dependency.** `jose ^6.2.3` is already installed and provides every primitive used here
   (`SignJWT`, `jwtVerify`, `importPKCS8`, `importSPKI`, `exportJWK`, `calculateJwkThumbprint`,
   `generateKeyPair`, `createLocalJWKSet`). `node:crypto` is used only inside origin-only modules.
3. **Edge-safe verify path.** `auth-jwt.ts` is imported by the Edge-runtime `middleware.ts`; it must not
   gain a `node:crypto` import. EdDSA verification uses `jose.importSPKI` on `AUTH_JWT_PUBLIC_KEY` only.
4. **ADR-005 boundary.** The general limiter is `fail-open` (`onStoreFailure: "degrade"`) because it
   guards ordinary API traffic, unlike the auth surface which stays `fail-closed` (audit L5).
5. **ADR-011.** The origin remains authoritative; nothing here grants the edge authority. The Worker is a
   filter and is not part of these tasks.
6. **Behaviour preserved by default.** With `AUTH_JWT_ALG` unset, every token is HS256 exactly as today,
   so all pre-existing auth tests stay green by construction.
7. **Focused command per task.** Each task runs `npx vitest run <file>`; the whole-tree four-gate suite is
   Task 6.
8. **Commit after every task.** Conventional Commits; stage only that task's files.

## Decomposition (draft)

| # | Title | Owner | Files (modified / created) | Test file | Depends on |
|---|-------|-------|----------------------------|-----------|-----------|
| 1 | General origin rate limiter | `code-implementer` | create `src/modules/platform/application/api-rate-limit.ts` | `tests/unit/api-rate-limit.test.ts` | — |
| 2 | EdDSA key + algorithm providers | `code-implementer` | modify `src/modules/identity/domain/auth-config.ts` | `tests/unit/auth-eddsa-config.test.ts` | — |
| 3 | EdDSA access-token sign + dual-accept verify | `code-implementer` | modify `src/modules/identity/domain/auth-jwt.ts` | `tests/unit/auth-jwt-eddsa.test.ts` | 2 |
| 4 | JWKS builder | `code-implementer` | create `src/modules/identity/domain/auth-jwks.ts` | `tests/unit/auth-jwks.test.ts` | 2 |
| 5 | Origin JWKS route | `code-implementer` | create `app/well-known/jwks.json/route.ts` | `tests/integration/jwks-route.test.ts` | 4 |
| 6 | Final verification gate | `code-implementer` | — | — | 1, 2, 3, 4, 5 |

No file appears in two tasks. Task 1 is independent; Tasks 2 → 3 and 2 → 4 → 5 are ordered; Task 6 gates
the whole. Tasks 1 and 2 are file-disjoint and can run in parallel.

## Files (whole-plan)

- Create:
  - `src/modules/platform/application/api-rate-limit.ts`
  - `src/modules/identity/domain/auth-jwks.ts`
  - `app/well-known/jwks.json/route.ts`
- Modify:
  - `src/modules/identity/domain/auth-config.ts`
  - `src/modules/identity/domain/auth-jwt.ts`
- Test:
  - `tests/unit/api-rate-limit.test.ts`
  - `tests/unit/auth-eddsa-config.test.ts`
  - `tests/unit/auth-jwt-eddsa.test.ts`
  - `tests/unit/auth-jwks.test.ts`
  - `tests/integration/jwks-route.test.ts`

---

## Task 1 — General origin rate limiter

Owner: `code-implementer`. Estimated: 5 min.

### Files

- Create: `src/modules/platform/application/api-rate-limit.ts`
- Modify: none
- Test: `tests/unit/api-rate-limit.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/api-rate-limit.test.ts`

```ts
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  API_RATE_LIMITS,
  RateLimitError,
  enforceApiRateLimit,
} from "@/src/modules/platform/application/api-rate-limit";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";

beforeEach(() => {
  resetEphemeralStoreForTesting();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
  vi.doUnmock("@/src/modules/platform/infrastructure/ephemeral-store");
});

describe("enforceApiRateLimit", () => {
  it("allows requests up to the scope budget and rejects the one past it", async () => {
    const budget = API_RATE_LIMITS.write.limit;

    for (let attempt = 0; attempt < budget; attempt += 1) {
      await expect(enforceApiRateLimit("write", "user-1")).resolves.toBeUndefined();
    }

    await expect(enforceApiRateLimit("write", "user-1")).rejects.toBeInstanceOf(RateLimitError);
  });

  it("meters each identifier against its own budget", async () => {
    const budget = API_RATE_LIMITS.report.limit;

    for (let attempt = 0; attempt < budget; attempt += 1) {
      await enforceApiRateLimit("report", "user-1");
    }

    await expect(enforceApiRateLimit("report", "user-2")).resolves.toBeUndefined();
    await expect(enforceApiRateLimit("report", "user-1")).rejects.toBeInstanceOf(RateLimitError);
  });

  it("fails open when the ephemeral store is unavailable (ADR-005)", async () => {
    vi.resetModules();
    vi.doMock("@/src/modules/platform/infrastructure/ephemeral-store", () => ({
      getEphemeralStore: () => ({
        increment: () => Promise.reject(new Error("redis is unreachable")),
      }),
    }));

    const { enforceApiRateLimit: enforce } = await import(
      "@/src/modules/platform/application/api-rate-limit"
    );

    await expect(enforce("write", "user-1")).resolves.toBeUndefined();
  });

  it("declares every scope fail-open with a positive budget", () => {
    const scopes = Object.keys(API_RATE_LIMITS);

    expect(scopes.length).toBeGreaterThan(0);

    for (const rule of Object.values(API_RATE_LIMITS)) {
      expect(rule.onStoreFailure).toBe("degrade");
      expect(rule.limit).toBeGreaterThan(0);
      expect(rule.windowSeconds).toBeGreaterThan(0);
    }
  });

  it("carries the 429 status and RATE_LIMITED code on the thrown error", async () => {
    const budget = API_RATE_LIMITS.upload.limit;

    for (let attempt = 0; attempt < budget; attempt += 1) {
      await enforceApiRateLimit("upload", "user-1");
    }

    await expect(enforceApiRateLimit("upload", "user-1")).rejects.toMatchObject({
      code: "RATE_LIMITED",
      status: 429,
    });
  });
});
```

Why: it proves the limiter meters per scope and per identifier, refuses the request past the budget with
the shared 429 shape, and — unlike the auth surface — **fails open** when Redis is down (ADR-005).

### Step 2 — Run to confirm failure

Command: `npx vitest run tests/unit/api-rate-limit.test.ts`

Expected output:

```
Error: Failed to resolve import "@/src/modules/platform/application/api-rate-limit" from "tests/unit/api-rate-limit.test.ts". Does the file exist?
```

The suite fails because the module does not exist yet.

### Step 3 — Implement

Files:
- Create: `src/modules/platform/application/api-rate-limit.ts`

```ts
// src/modules/platform/application/api-rate-limit.ts
import { createHash } from "node:crypto";

import { getEphemeralStore } from "@/src/modules/platform/infrastructure/ephemeral-store";

/**
 * The general (non-auth) API rate limiter — the fine layer of the two-layer edge throttle (hybrid spec
 * §6.6, D7). The coarse per-IP layer is Cloudflare; this is the per-user/per-route layer that lives at
 * the origin because the `redis` client is Node-only.
 *
 * Every scope is `degrade`, not `fail-closed`: ADR-005 says losing the ephemeral store must degrade
 * behaviour rather than deny it, and this surface guards ordinary traffic (unlike the authentication
 * scopes in `auth-rate-limit.ts`, which stay `fail-closed` per audit L5).
 */
export const API_RATE_LIMITS = {
  read: { keyPrefix: "okkhor:ratelimit:api:read", limit: 600, windowSeconds: 60, onStoreFailure: "degrade" },
  write: { keyPrefix: "okkhor:ratelimit:api:write", limit: 120, windowSeconds: 60, onStoreFailure: "degrade" },
  search: { keyPrefix: "okkhor:ratelimit:api:search", limit: 120, windowSeconds: 60, onStoreFailure: "degrade" },
  upload: { keyPrefix: "okkhor:ratelimit:api:upload", limit: 30, windowSeconds: 60, onStoreFailure: "degrade" },
  report: { keyPrefix: "okkhor:ratelimit:api:report", limit: 20, windowSeconds: 3600, onStoreFailure: "degrade" },
} as const;

export type ApiRateLimitScope = keyof typeof API_RATE_LIMITS;

/**
 * The throttle failure, shaped to satisfy `DomainErrorLike` (`code`/`message`/`status`) so a route maps
 * it through `apiErrorResponse` exactly like every module error.
 */
export class RateLimitError extends Error {
  readonly code = "RATE_LIMITED";
  readonly status = 429;

  constructor(message = "Too many requests. Please try again later.") {
    super(message);
    this.name = "RateLimitError";
  }
}

/** Identifiers are hashed before they reach a key, so a raw user id never appears in the keyspace (ADR-005). */
function buildKey(keyPrefix: string, identifier: string) {
  const digest = createHash("sha256").update(identifier).digest("hex");

  return `${keyPrefix}:${digest}`;
}

/**
 * Counts one request for the scope against the identifier's budget and throws a 429 when it is spent.
 * A store outage is swallowed (`degrade`), so Redis loss never turns into an API outage.
 */
export async function enforceApiRateLimit(scope: ApiRateLimitScope, identifier: string) {
  const rule = API_RATE_LIMITS[scope];

  let count: number;

  try {
    count = await getEphemeralStore().increment(buildKey(rule.keyPrefix, identifier), rule.windowSeconds);
  } catch (error) {
    if (rule.onStoreFailure === "fail-closed") {
      console.error(`[api] Rate-limit store unavailable for the ${scope} scope.`, error);

      throw new RateLimitError();
    }

    return;
  }

  if (count > rule.limit) {
    throw new RateLimitError();
  }
}
```

### Step 4 — Run to verify pass

Command: `npx vitest run tests/unit/api-rate-limit.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/api-rate-limit.test.ts (5 tests) 12ms
 Test Files  1 passed (1)
      Tests  5 passed (5)
```

### Step 5 — Commit

Message:

```
feat(platform): add general origin api rate limiter
```

Files staged: `src/modules/platform/application/api-rate-limit.ts`,
`tests/unit/api-rate-limit.test.ts`

---

## Task 2 — EdDSA key + algorithm providers

Owner: `code-implementer`. Estimated: 4 min.

### Files

- Create: none
- Modify: `src/modules/identity/domain/auth-config.ts`
- Test: `tests/unit/auth-eddsa-config.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/auth-eddsa-config.test.ts`

```ts
// @vitest-environment node
import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getAuthJwksUrl,
  getAuthPublicKey,
  getAuthSigningAlgorithm,
  getAuthSigningPrivateKey,
} from "@/src/modules/identity/domain/auth-config";

afterEach(() => vi.unstubAllEnvs());

describe("EdDSA signing configuration", () => {
  it("defaults to HS256 when nothing is configured", () => {
    vi.stubEnv("AUTH_JWT_ALG", "");

    expect(getAuthSigningAlgorithm()).toBe("HS256");
  });

  it("selects EdDSA only for the explicit EdDSA value", () => {
    vi.stubEnv("AUTH_JWT_ALG", "EdDSA");
    expect(getAuthSigningAlgorithm()).toBe("EdDSA");

    vi.stubEnv("AUTH_JWT_ALG", "eddsa");
    expect(getAuthSigningAlgorithm()).toBe("EdDSA");

    vi.stubEnv("AUTH_JWT_ALG", "RS256");
    expect(getAuthSigningAlgorithm()).toBe("HS256");
  });

  it("returns the configured private and public keys", async () => {
    const { privateKey, publicKey } = await generateKeyPair("EdDSA", { crv: "Ed25519" });
    const privatePem = await exportPKCS8(privateKey);
    const publicPem = await exportSPKI(publicKey);

    vi.stubEnv("AUTH_JWT_PRIVATE_KEY", privatePem);
    vi.stubEnv("AUTH_JWT_PUBLIC_KEY", publicPem);

    expect(getAuthSigningPrivateKey()).toBe(privatePem);
    expect(getAuthPublicKey()).toBe(publicPem);
  });

  it("throws when the private key is required but absent", () => {
    vi.stubEnv("AUTH_JWT_PRIVATE_KEY", "");

    expect(() => getAuthSigningPrivateKey()).toThrow(/AUTH_JWT_PRIVATE_KEY is required/);
  });

  it("throws when the public key is required but absent", () => {
    vi.stubEnv("AUTH_JWT_PUBLIC_KEY", "");

    expect(() => getAuthPublicKey()).toThrow(/AUTH_JWT_PUBLIC_KEY is required/);
  });

  it("returns undefined when no JWKS url is configured", () => {
    vi.stubEnv("AUTH_JWT_JWKS_URL", "");

    expect(getAuthJwksUrl()).toBeUndefined();
  });
});
```

Why: it pins the four configuration readers — the algorithm switch with an HS256 default, the two PEM
secrets, and the optional JWKS url — using a freshly generated Ed25519 keypair so no key material is
hard-coded.

### Step 2 — Run to confirm failure

Command: `npx vitest run tests/unit/auth-eddsa-config.test.ts`

Expected output:

```
TypeError: (0 , auth_config_1.getAuthSigningAlgorithm) is not a function
```

The suite fails because `auth-config.ts` does not export the new providers yet.

### Step 3 — Implement

Files:
- Modify: `src/modules/identity/domain/auth-config.ts`

Append the following block to the end of `src/modules/identity/domain/auth-config.ts` (after
`getAuthSecretKey`):

```ts
/** The default signing algorithm; HS256 keeps every current deployment byte-identical until cutover. */
const DEFAULT_AUTH_ALGORITHM = "HS256";

/**
 * The access-token signing algorithm (hybrid spec D2). `EdDSA` selects the asymmetric path the edge can
 * verify from a public key; anything else keeps today's symmetric HS256 behaviour.
 */
export function getAuthSigningAlgorithm(): "HS256" | "EdDSA" {
  return process.env.AUTH_JWT_ALG?.trim().toUpperCase() === "EDDSA" ? "EdDSA" : DEFAULT_AUTH_ALGORITHM;
}

/**
 * The Ed25519 private key (PKCS8 PEM) that signs access tokens. Origin-only: it is never shipped to the
 * Worker, which receives only the public JWKS.
 */
export function getAuthSigningPrivateKey(): string {
  const configured = process.env.AUTH_JWT_PRIVATE_KEY?.trim();

  if (!configured) {
    throw new Error("AUTH_JWT_PRIVATE_KEY is required when AUTH_JWT_ALG=EdDSA.");
  }

  return configured;
}

/**
 * The Ed25519 public key (SPKI PEM) the origin verifies access tokens with. Supplied directly rather
 * than derived from the private key so the Edge-runtime middleware never imports `node:crypto`.
 */
export function getAuthPublicKey(): string {
  const configured = process.env.AUTH_JWT_PUBLIC_KEY?.trim();

  if (!configured) {
    throw new Error("AUTH_JWT_PUBLIC_KEY is required when AUTH_JWT_ALG=EdDSA.");
  }

  return configured;
}

/** The public JWKS url the edge consumes; unset at the origin, which uses the local public key. */
export function getAuthJwksUrl(): string | undefined {
  return process.env.AUTH_JWT_JWKS_URL?.trim() || undefined;
}
```

### Step 4 — Run to verify pass

Command: `npx vitest run tests/unit/auth-eddsa-config.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/auth-eddsa-config.test.ts (6 tests) 9ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

### Step 5 — Commit

Message:

```
feat(identity): add eddsa signing key and algorithm providers
```

Files staged: `src/modules/identity/domain/auth-config.ts`,
`tests/unit/auth-eddsa-config.test.ts`

---

## Task 3 — EdDSA access-token signing + dual-accept verification

Owner: `code-implementer`. Estimated: 5 min. Depends on Task 2.

### Files

- Create: none
- Modify: `src/modules/identity/domain/auth-jwt.ts`
- Test: `tests/unit/auth-jwt-eddsa.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/auth-jwt-eddsa.test.ts`

```ts
// @vitest-environment node
import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  signAccessToken,
  verifyAccessToken,
  verifyAccessTokenEdge,
} from "@/src/modules/identity/domain/auth-jwt";
import type { UserProfile } from "@/src/modules/identity/domain/auth-types";

function makeUser(): UserProfile {
  return {
    id: "user-1",
    email: "user-1@example.com",
    displayName: "User One",
    locale: "en",
    roles: ["learner"],
    createdAt: "2026-12-06T00:00:00.000Z",
    updatedAt: "2026-12-06T00:00:00.000Z",
    passwordUpdatedAt: "2026-12-06T00:00:00.000Z",
  };
}

async function stubEdDsaKeys() {
  const { privateKey, publicKey } = await generateKeyPair("EdDSA", { crv: "Ed25519" });
  vi.stubEnv("AUTH_JWT_ALG", "EdDSA");
  vi.stubEnv("AUTH_JWT_PRIVATE_KEY", await exportPKCS8(privateKey));
  vi.stubEnv("AUTH_JWT_PUBLIC_KEY", await exportSPKI(publicKey));
}

afterEach(() => vi.unstubAllEnvs());

describe("EdDSA access tokens", () => {
  it("signs the access token with the EdDSA algorithm when configured", async () => {
    await stubEdDsaKeys();

    const token = await signAccessToken(makeUser(), "session-1");
    const [encodedHeader] = token.split(".");
    const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString());

    expect(header.alg).toBe("EdDSA");
  });

  it("round-trips through the origin verifier", async () => {
    await stubEdDsaKeys();

    const token = await signAccessToken(makeUser(), "session-1");

    await expect(verifyAccessToken(token)).resolves.toMatchObject({
      sub: "user-1",
      sessionId: "session-1",
      type: "access",
    });
  });

  it("round-trips through the edge verifier", async () => {
    await stubEdDsaKeys();

    const token = await signAccessToken(makeUser(), "session-1");

    await expect(verifyAccessTokenEdge(token)).resolves.toMatchObject({
      sub: "user-1",
      sessionId: "session-1",
      type: "access",
    });
  });

  it("still signs and verifies HS256 when EdDSA is not configured", async () => {
    vi.stubEnv("AUTH_JWT_ALG", "");
    const token = await signAccessToken(makeUser(), "session-1");
    const [encodedHeader] = token.split(".");
    const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString());

    expect(header.alg).toBe("HS256");
    await expect(verifyAccessToken(token)).resolves.toMatchObject({ sub: "user-1" });
    await expect(verifyAccessTokenEdge(token)).resolves.toMatchObject({ sub: "user-1" });
  });

  it("rejects a token whose signature is tampered with", async () => {
    await stubEdDsaKeys();

    const token = await signAccessToken(makeUser(), "session-1");
    const [header, payload] = token.split(".");
    const forged = `${header}.${payload}.AAAAtampered`;

    await expect(verifyAccessToken(forged)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
    await expect(verifyAccessTokenEdge(forged)).rejects.toMatchObject({ code: "AUTH_TOKEN_INVALID" });
  });
});
```

Why: it proves the access token is signed EdDSA when configured, that both the origin and edge verifiers
accept it, that HS256 is untouched by default (dual-accept), and that a bad signature is refused.

### Step 2 — Run to confirm failure

Command: `npx vitest run tests/unit/auth-jwt-eddsa.test.ts`

Expected output:

```
AssertionError: expected 'HS256' to be 'EdDSA'
```

The suite fails because `signAccessToken` still signs HS256 regardless of `AUTH_JWT_ALG`.

### Step 3 — Implement

Files:
- Modify: `src/modules/identity/domain/auth-jwt.ts`

Change the `jose` import on line 1 and add the config imports; then replace `signAccessToken`,
`verifyAccessToken`, and `verifyAccessTokenEdge` with the versions below. Leave `signRefreshToken`,
`verifyRefreshToken`, the step-up pair, and the admin-TOTP pair unchanged (they stay HS256).

Replace the import block at the top of `src/modules/identity/domain/auth-jwt.ts`:

```ts
import { SignJWT, importPKCS8, importSPKI, jwtVerify } from "jose";
import jwt from "jsonwebtoken";

import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  ADMIN_TOTP_MAX_AGE_SECONDS,
  LOGIN_STEPUP_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
  getAuthPublicKey,
  getAuthSecret,
  getAuthSecretKey,
  getAuthSigningAlgorithm,
  getAuthSigningPrivateKey,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { AccessTokenClaims, RefreshTokenClaims, UserProfile } from "@/src/modules/identity/domain/auth-types";
```

Replace `signAccessToken` with:

```ts
const ACCESS_TOKEN_CLAIM_TYPE = "access";

/**
 * Signs the access token. With `AUTH_JWT_ALG=EdDSA` it uses the asymmetric path the edge can verify from
 * the published public key; otherwise it keeps the historical HS256 signature. The payload shape and the
 * TTL are identical on both paths.
 */
export async function signAccessToken(user: UserProfile, sessionId: string) {
  const claims = {
    phoneNumber: user.phoneNumber,
    emailVerified: user.emailVerifiedAt !== undefined,
    roles: user.roles,
    sessionId,
    type: ACCESS_TOKEN_CLAIM_TYPE,
  } satisfies Omit<AccessTokenClaims, "sub">;

  if (getAuthSigningAlgorithm() === "EdDSA") {
    const privateKey = await importPKCS8(getAuthSigningPrivateKey(), "EdDSA");

    return new SignJWT({ ...claims })
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_MAX_AGE_SECONDS}s`)
      .sign(privateKey);
  }

  return jwt.sign(claims, getAuthSecret(), {
    algorithm: "HS256",
    subject: user.id,
    expiresIn: ACCESS_TOKEN_MAX_AGE_SECONDS,
  });
}
```

Replace `verifyAccessToken` with:

```ts
/** Verifies an access token, accepting the EdDSA signature on both the origin and the edge. */
export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  try {
    const payload = await verifyAccessTokenPayload(token);

    if (payload.type !== ACCESS_TOKEN_CLAIM_TYPE || typeof payload.sub !== "string" || typeof payload.sessionId !== "string") {
      throw new AuthError("Access token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    return {
      sub: payload.sub,
      sessionId: payload.sessionId,
      phoneNumber: typeof payload.phoneNumber === "string" ? payload.phoneNumber : undefined,
      emailVerified: payload.emailVerified === true,
      roles: Array.isArray(payload.roles) ? (payload.roles as UserProfile["roles"]) : ["learner"],
      type: "access",
    };
  } catch {
    throw new AuthError("Access token is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}
```

Replace `verifyAccessTokenEdge` with:

```ts
/**
 * The edge verifier. It accepts the current EdDSA access token and, during the 15-minute cutover overlap
 * (hybrid spec §12), an in-flight HS256 token — so rotating the algorithm never invalidates a live
 * session. It is jose-only and imports no Node builtin, so the Edge-runtime middleware can call it.
 */
export async function verifyAccessTokenEdge(token: string): Promise<AccessTokenClaims> {
  try {
    const payload = await verifyAccessTokenPayload(token);

    if (payload.type !== ACCESS_TOKEN_CLAIM_TYPE || typeof payload.sub !== "string" || typeof payload.sessionId !== "string") {
      throw new AuthError("Access token is invalid.", "AUTH_TOKEN_INVALID", 401);
    }

    return {
      sub: payload.sub,
      sessionId: payload.sessionId,
      phoneNumber: typeof payload.phoneNumber === "string" ? payload.phoneNumber : undefined,
      emailVerified: payload.emailVerified === true,
      roles: Array.isArray(payload.roles) ? (payload.roles as UserProfile["roles"]) : ["learner"],
      type: "access",
    };
  } catch {
    throw new AuthError("Access token is invalid or expired.", "AUTH_TOKEN_INVALID", 401);
  }
}

/**
 * Verifies the signature and returns the raw payload; throws on a bad token. It is jose-only and touches
 * no Node builtin, so the Edge-runtime middleware can call it. During the cutover overlap the configured
 * algorithm is EdDSA while an in-flight token may still be HS256, so the EdDSA attempt falls through to
 * the symmetric check rather than failing the request (hybrid spec §12).
 */
async function verifyAccessTokenPayload(token: string) {
  if (getAuthSigningAlgorithm() === "EdDSA") {
    try {
      const publicKey = await importSPKI(getAuthPublicKey(), "EdDSA");
      const { payload } = await jwtVerify(token, publicKey, { algorithms: ["EdDSA"] });

      return payload;
    } catch {
      // Fall through to the HS256 dual-accept below (a live pre-cutover token).
    }
  }

  const { payload } = await jwtVerify(token, await getAuthSecretKey(), { algorithms: ["HS256"] });

  return payload;
}
```

### Step 4 — Run to verify pass

Command: `npx vitest run tests/unit/auth-jwt-eddsa.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/auth-jwt-eddsa.test.ts (5 tests) 24ms
 Test Files  1 passed (1)
      Tests  5 passed (5)
```

### Step 5 — Commit

Message:

```
feat(identity): sign access tokens with eddsa and dual-accept verify
```

Files staged: `src/modules/identity/domain/auth-jwt.ts`,
`tests/unit/auth-jwt-eddsa.test.ts`

### Amendment E6 (folded from the unified plan) — remove the Node-only `jsonwebtoken` import

`auth-jwt.ts` is imported by the Edge-runtime `middleware.ts`, yet it statically imports the Node-only
`jsonwebtoken` (line 2). `jose` already does HS256 **and** EdDSA, and `jsonwebtoken` is used in exactly
this one file, so the fix is to **remove the hazard, not guard it**.

In Step 3, do **not** keep `import jwt from "jsonwebtoken";`. Drop that import line, and sign the HS256
branch with `jose` as well:

```ts
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_MAX_AGE_SECONDS}s`)
    .sign(await getAuthSecretKey());
```

`getAuthSecretKey()` (auth-config.ts) imports the raw secret through Web Crypto
(`crypto.subtle.importKey("raw", …, { name: "HMAC", hash: "SHA-256" }, …, ["sign", "verify"])`) and
returns a cached `CryptoKey` — **not** a `TextEncoder().encode(…)` `Uint8Array`. This is deliberate:
jose v6 recognises a symmetric key with `key instanceof Uint8Array`, which is false for a `Uint8Array`
minted in another realm, so under the jsdom test environment it rejects an otherwise valid key. A
`CryptoKey` is branded reliably (jose checks `Symbol.toStringTag`) and `crypto.subtle` is present on
both the Node origin and the Edge runtime, so the sign/verify pair stays symmetric — the origin verifier
awaits the same key in `jose.jwtVerify(token, await getAuthSecretKey(), { algorithms: ["HS256"] })` —
and every pre-existing HS256 test stays green. The keys are cached per secret value, so a rotated secret
is never served stale. After this, nothing imports `jsonwebtoken`; remove it from `package.json`
dependencies in the same commit. `npm run build` then proves the Edge middleware bundle is Edge-safe **by
construction**.

> Note: `ACCESS_TOKEN_MAX_AGE_SECONDS` is already imported (used by the EdDSA branch); no new import is
> needed for the HS256 branch.

---

## Task 4 — JWKS builder

Owner: `code-implementer`. Estimated: 4 min. Depends on Task 2.

### Files

- Create: `src/modules/identity/domain/auth-jwks.ts`
- Modify: none
- Test: `tests/unit/auth-jwks.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/auth-jwks.test.ts`

```ts
// @vitest-environment node
import { SignJWT, createLocalJWKSet, exportPKCS8, exportSPKI, generateKeyPair, jwtVerify } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildJwks } from "@/src/modules/identity/domain/auth-jwks";

let privateKeyPem = "";
let publicKeyPem = "";

beforeEach(async () => {
  const { privateKey, publicKey } = await generateKeyPair("EdDSA", { crv: "Ed25519" });
  privateKeyPem = await exportPKCS8(privateKey);
  publicKeyPem = await exportSPKI(publicKey);
  vi.stubEnv("AUTH_JWT_PUBLIC_KEY", publicKeyPem);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("buildJwks", () => {
  it("publishes exactly one EdDSA signing key", async () => {
    const jwks = await buildJwks();

    expect(jwks.keys).toHaveLength(1);
    expect(jwks.keys[0]).toMatchObject({ kty: "OKP", crv: "Ed25519", use: "sig", alg: "EdDSA" });
    expect(typeof jwks.keys[0].kid).toBe("string");
  });

  it("never exposes the private key material", async () => {
    const jwks = await buildJwks();

    expect(jwks.keys[0]).not.toHaveProperty("d");
  });

  it("verifies a token signed by the matching private key", async () => {
    const { importPKCS8 } = await import("jose");
    const jwks = await buildJwks();
    const token = await new SignJWT({ scope: "test" })
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject("user-1")
      .setExpirationTime("5m")
      .sign(await importPKCS8(privateKeyPem, "EdDSA"));

    const { payload } = await jwtVerify(token, createLocalJWKSet(jwks), { algorithms: ["EdDSA"] });

    expect(payload.sub).toBe("user-1");
  });
});
```

Why: it proves the builder emits a public-only, EdDSA-signing JWKS whose key verifies a token signed by the
corresponding private key.

### Step 2 — Run to confirm failure

Command: `npx vitest run tests/unit/auth-jwks.test.ts`

Expected output:

```
Error: Failed to resolve import "@/src/modules/identity/domain/auth-jwks" from "tests/unit/auth-jwks.test.ts". Does the file exist?
```

The suite fails because the module does not exist yet.

### Step 3 — Implement

Files:
- Create: `src/modules/identity/domain/auth-jwks.ts`

```ts
// src/modules/identity/domain/auth-jwks.ts
import { calculateJwkThumbprint, exportJWK, importSPKI, type JSONWebKeySet } from "jose";

import { getAuthPublicKey } from "@/src/modules/identity/domain/auth-config";

/**
 * Builds the public JSON Web Key Set the edge verifies access tokens against (hybrid spec §6.4). The set
 * carries only the public half of the Ed25519 signing key; the private key never leaves the origin. The
 * `kid` is the RFC 7638 JWK thumbprint, so a key rotation produces a new, self-describing `kid` that the
 * Worker resolves without a redeploy.
 */
export async function buildJwks(): Promise<JSONWebKeySet> {
  const publicKey = await importSPKI(getAuthPublicKey(), "EdDSA");
  const jwk = await exportJWK(publicKey);
  const kid = await calculateJwkThumbprint(jwk);

  return { keys: [{ ...jwk, use: "sig", alg: "EdDSA", kid }] };
}
```

### Step 4 — Run to verify pass

Command: `npx vitest run tests/unit/auth-jwks.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/auth-jwks.test.ts (3 tests) 15ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

### Step 5 — Commit

Message:

```
feat(identity): add public jwks builder for edge verification
```

Files staged: `src/modules/identity/domain/auth-jwks.ts`,
`tests/unit/auth-jwks.test.ts`

---

## Task 5 — Origin JWKS route

Owner: `code-implementer`. Estimated: 4 min. Depends on Task 4.

### Files

- Create: `app/well-known/jwks.json/route.ts`
- Modify: none
- Test: `tests/integration/jwks-route.test.ts`

### Step 1 — Write the failing test

File: `tests/integration/jwks-route.test.ts`

```ts
// @vitest-environment node
import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let publicKeyPem = "";
let privateKeyPem = "";

beforeEach(async () => {
  const { privateKey, publicKey } = await generateKeyPair("EdDSA", { crv: "Ed25519" });
  privateKeyPem = await exportPKCS8(privateKey);
  publicKeyPem = await exportSPKI(publicKey);
  vi.stubEnv("AUTH_JWT_ALG", "EdDSA");
  vi.stubEnv("AUTH_JWT_PRIVATE_KEY", privateKeyPem);
  vi.stubEnv("AUTH_JWT_PUBLIC_KEY", publicKeyPem);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("GET /well-known/jwks.json", () => {
  it("returns 200 with the public JWKS and a cacheable response", async () => {
    const { GET } = await import("@/app/well-known/jwks.json/route");

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toContain("max-age");
    expect(body.keys).toHaveLength(1);
    expect(body.keys[0]).toMatchObject({ kty: "OKP", crv: "Ed25519", use: "sig", alg: "EdDSA" });
    expect(body.keys[0]).not.toHaveProperty("d");
  });
});
```

Why: it proves the origin serves the public JWKS as `application/json` with a cache header and no private
material, at the path the edge rewrite will publish as `/.well-known/jwks.json`.

### Step 2 — Run to confirm failure

Command: `npx vitest run tests/integration/jwks-route.test.ts`

Expected output:

```
Error: Failed to resolve import "@/app/well-known/jwks.json/route" from "tests/integration/jwks-route.test.ts". Does the file exist?
```

The suite fails because the route does not exist yet.

### Step 3 — Implement

Files:
- Create: `app/well-known/jwks.json/route.ts`

```ts
// app/well-known/jwks.json/route.ts
import { NextResponse } from "next/server";

import { buildJwks } from "@/src/modules/identity/domain/auth-jwks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Publishes the public JSON Web Key Set the edge verifies access tokens against (hybrid spec §6.4). The
 * edge rewrite exposes this at the canonical `/.well-known/jwks.json`; the route lives at
 * `/well-known/jwks.json` because Next.js does not route dot-prefixed folders. The response is cacheable
 * so edge and intermediary caches absorb the JWKS fetch without touching the origin on every request.
 */
export async function GET() {
  const jwks = await buildJwks();

  return NextResponse.json(jwks, {
    headers: {
      "cache-control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
```

### Step 4 — Run to verify pass

Command: `npx vitest run tests/integration/jwks-route.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/integration/jwks-route.test.ts (1 test) 14ms
 Test Files  1 passed (1)
      Tests  1 passed (1)
```

### Step 5 — Commit

Message:

```
feat(identity): serve the public jwks from the origin
```

Files staged: `app/well-known/jwks.json/route.ts`,
`tests/integration/jwks-route.test.ts`

---

## Task 6 — Final verification gate

Owner: `code-implementer`. Estimated: 5 min. Depends on Tasks 1, 2, 3, 4, 5.

### Files

- Create: none
- Modify: none
- Test: none (runs the whole tree)

### Step 1 — Confirm the gap

The five focused suites are green; the whole-tree gate has not run since the slices landed, and Task 3
edited a file (`auth-jwt.ts`) imported by the Edge-runtime `middleware.ts`.

### Step 2 — Run the focused suites together

Command: `npx vitest run tests/unit/api-rate-limit.test.ts tests/unit/auth-eddsa-config.test.ts tests/unit/auth-jwt-eddsa.test.ts tests/unit/auth-jwks.test.ts tests/integration/jwks-route.test.ts`

Expected output:

```
 Test Files  5 passed (5)
      Tests  20 passed (20)
```

### Step 3 — Run the four gates

The shell is PowerShell 5, which has no `&&`; run each command on its own line (or chain with `;`):

```
npm run typecheck
npm run lint
npm test
npm run build
```

- `typecheck` — clean; the platform/application and identity/domain files import no `next/*`, and the
  `auth-jwt.ts` changes add no `node:crypto` import.
- `lint` — no new warnings.
- `test` — every existing auth/middleware suite stays green (the default algorithm is unchanged) plus the
  five new suites.
- `build` — the Edge-runtime middleware bundle builds, proving `auth-jwt.ts` stayed Edge-safe.

### Step 4 — Verify pass

Expected: all four commands exit 0; `npm test` reports the five new files among the passing suites and
zero failures.

### Step 5 — Commit

Message:

```
chore(platform): verify hybrid edge-origin primitives against the four gates
```

Files staged: none (nothing changed) — if a gate surfaced a fix, stage only the corrected file(s) from
this task and keep the message scoped to that fix.

---

## Verification

1. `npm run typecheck` — the new domain/application modules stay framework-free (ADR-001) and the edge
   verify path imports no Node builtin.
2. `npm run lint` — no new warnings.
3. `npm test` — five new suites (19 tests plus the route test: 20 total) pass; all pre-existing suites stay
   green because the default algorithm is HS256 and no route was rewired.
4. `npm run build` — the standalone build and the Edge middleware bundle compile cleanly.

## Risks

- **Edge-runtime regression.** `middleware.ts` imports `auth-jwt.ts`. If a future edit adds `node:crypto`
  or a Node-only import to that file, the middleware bundle fails. Task 6's `build` gate is the guard;
  the public key is supplied as an env PEM rather than derived, so no such import is needed.
- **Dual-accept window.** A token signed HS256 stays valid until it expires (15 minutes). This is intended
  (spec §12) and bounded; dropping HS256 later is a one-line removal of the fallback branch in
  `verifyAccessTokenPayload`.
- **Limiter not yet wired.** The primitive is tested but no route calls it yet; until adoption lands, the
  fine layer is inert. This mirrors the resilience plan's Phase-1 primitive and is deliberate (recorded
  deviation).
- **JWKS path indirection.** The public `/.well-known/jwks.json` depends on the Worker rewrite (runbook
  W1). Until the Worker is live the origin path `/well-known/jwks.json` works directly.

---

## Operator runbook (non-gated — not covered by `typecheck`/`lint`/`test`/`build`)

These steps change infrastructure or a live deployment and are verified by observation, not by the four
gates. They complete the spec's waves W1, W3, and W5 around the code shipped above. Run them in order;
each is reversible.

### W1 — Edge scaffold (reversible)

1. Create the Worker project and static binding. In a new `workers/edge/` directory run
   `npx wrangler init edge --no-deploy`, then set the static-assets binding in
   `workers/edge/wrangler.toml` to the build output so Workers Assets serve it for free (spec §6.3):

   ```toml
   name = "okkhor-edge"
   main = "src/index.ts"
   compatibility_date = "2026-12-01"
   assets = { directory = "../../public", binding = "ASSETS" }
   ```
2. Deploy the Worker with `npx wrangler deploy` and confirm Cloudflare reports the route on `okkhor.io`.
3. Point the media host at R2 **without** the Worker: create the R2 custom domain `media.okkhor.io`,
   confirm `next.config.ts` already allow-lists `media.okkhor.io` (it does), and verify a media URL
   resolves with `cf-cache-status` present and **no** Worker request in the dashboard.
4. Add Cloudflare Rate Limiting Rules (per-IP, per-ASN) at the zone level as the coarse throttle (spec
   D7). Verify a scripted burst is challenged at the edge and never increments origin logs.
5. Add the Worker rewrite `/.well-known/jwks.json` → origin `/well-known/jwks.json`; verify
   `curl -s https://okkhor.io/.well-known/jwks.json` returns the JWKS (Task 5's route).

### W2 — Edge auth cutover (highest risk; dual-accept is the guard)

1. Generate an Ed25519 keypair at the origin (`openssl genpkey -algorithm ed25519`), set
   `AUTH_JWT_PRIVATE_KEY` and `AUTH_JWT_PUBLIC_KEY` (PEM) and `AUTH_JWT_ALG=EdDSA` in the origin's secret
   store (Doppler), and confirm `/well-known/jwks.json` now serves the new key.
2. Configure the Worker to verify from `AUTH_JWT_JWKS_URL=https://okkhor.io/.well-known/jwks.json`; deploy.
3. Confirm the acceptance checklist: a bad/expired token is `401` at the edge with no origin log line
   (spec §11 item 2); a bypass of the Worker through the tunnel still enforces auth and CSRF (spec §11
   item 4). After the 15-minute TTL drains, remove the HS256 fallback branch in `verifyAccessTokenPayload`.

### W3 — Origin scale-out

1. Size the VPS against measured concurrency (4 vCPU / 8 GB starting point, spec §6.8).
2. Run N stateless replicas behind one `cloudflared` Tunnel per node, pooled by a Cloudflare Load Balancer
   with the `GET /api/health/ready` probe (HA spec §6.5).
3. Enable the Postgres advisory-lock scheduler leader (`pg_try_advisory_lock`) so the recurring scheduler
   does not double-run across replicas (HA spec §6.3).
4. Remove the in-stack `caddy` from production `compose.yaml` once Cloudflare plus the Worker own the edge
   (spec §6.8).

### Database security

1. Point `DATABASE_URL` at a transaction-mode pooler (Neon pooled endpoint or PgBouncer).
2. Audit every RLS context set to use `SET LOCAL` inside the transaction, never session-scope `SET`
   (spec §6.9).
3. Route read-eligible repositories (catalog, discovery, analytics) to the read replica; keep writes on
   the primary.
4. Keep `DB_POOL_MAX ≈ 5` per replica so N replicas × 5 stays within the pooler budget.

### W5 — Payments invariant

Confirm the existing payment tests already assert origin-only, idempotent, never-retried behaviour for
`stripe`, `sslcommerz`, and `bkash` (spec §6.7, §11 item 6); add the equivalent signature verification for
SSLCommerz and bKash if it is absent, then re-run `npm test`.
