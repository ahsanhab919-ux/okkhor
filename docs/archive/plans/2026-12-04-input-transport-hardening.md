# Okkhor Identity Hardening (SP2 — sub-phase SP4) — Implementation Plan

- **Date:** 2026-12-04
- **Design spec:** `docs/superpowers/specs/2026-12-04-input-transport-hardening-design.md`
  (commit `45cc9cd`)
- **Source report:** `docs/security/2026-12-04-security-audit-report.md` (findings **L1, L2, L3, L4,
  L8, L9, L11**)
- **Branch:** `development`
- **Scope (sub-phase SP4 only):** a nonce-based **Content-Security-Policy** emitted by the edge
  middleware and collected at `POST /api/csp-report` (**L1**), a production-gated
  **deny-by-default CSRF** rule with an explicit allow-list (**L2**), a production-gated
  **edge-IP gate** plus a `getClientIdentifier` that stops trusting `x-forwarded-for` (**L3**),
  **constant-time** comparison of credential hashes (**L4**), **zod** validation on the episode
  publisher route (**L8**), a per-tag **length cap** in both tag schemas (**L9**), and
  **media delivery hardening** — a signature-bound `Content-Disposition` on the presigned upload
  plus a documented media-host header contract (**L11**).
- **Out of scope here:** magic-byte/content sniffing of uploaded media, a CSRF token /
  double-submit scheme, CSP enforcement on day one, a violation dashboard, per-request nonces for
  `_next/*` static assets, **L5** (rate-limiter fail-open), **L12** (password policy), **L10**
  (contact verification), **L6/L7** (RLS predicates), **SP3** (discipline catalog).

> The SP2 spec (§11, decision D1) gives **each sub-phase its own plan**. This is the plan for **SP4**.
> Predecessors: `docs/plans/2026-12-04-identity-hardening-2d.md` (shipped, commit `ea86de3`). SP4 is
> **code + docs only**: no new migration, no new dependency, no new store. It consumes the existing
> `middleware.ts`, the `hashOpaqueToken` helper, the episodes/content/media schema modules, and the
> media SigV4 presigner.

## Deviations & clarifications from the SP4 spec (recorded)

- **`app/layout.tsx` needs no change.** The spec (§6.1, §8) lists the root layout as modified to read
  `x-nonce` and opt into dynamic rendering. The layout already reads the request cookie through
  `getLocale()` → `cookies()` (`app/i18n.ts`), so every route is **already** dynamically rendered,
  and Next.js applies the middleware's CSP nonce to its own framework/page scripts automatically
  from the response header. The app renders **no** manual `<script>` / `next/script` tags (verified
  by grep), so there is nothing for the layout to nonce. The middleware still sets `x-nonce` on the
  request headers for completeness; no component consumes it, so `app/layout.tsx` is untouched.
- **`resolveCspOrigins()` returns one de-duplicated list.** The spec (§6.2) describes the media
  origins and the R2 S3 endpoint as separate policy placeholders (`<media-origins>` vs
  `<r2-s3-endpoint>`) but the function as a single list. The implementation returns **one** de-
  duplicated list (the R2 public base URL, the QA media host `https://media-qa.okkhor.io`, and
  `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`) and feeds it to `img-src`, `media-src`, and
  `connect-src`. Including the S3 endpoint in `img-src`/`media-src` is harmless (it serves no
  document sub-resources) and keeps the builder one list, as §6.2's function signature states.
- **`contentDispositionFor` takes the filename.** The spec (§6.8) writes `contentDispositionFor(kind)`
  yet requires `filename="<safe>"` "reusing the existing filename sanitisation". It is implemented as
  `contentDispositionFor(kind: MediaAssetKind, filename: string): string`; the sanitisation in
  `buildObjectKey` is extracted into a module-local `sanitizeFilename(filename)` that both call.
- **The SigV4 signed-header set is sorted.** The spec (§6.8) enumerates the possible sets as `host`,
  `content-type;host`, `content-disposition;host`, or both. AWS SigV4 requires the signed headers to
  be listed in sorted order, so the set is built from a name→value map and sorted by header name —
  which yields `content-disposition;content-type;host` when both are present (the `host`-only and
  `content-type;host` cases are unchanged and keep the existing test green).
- **The nonce is 128-bit hex, not base64.** The spec/docs example uses base64. SP4 uses
  `crypto.getRandomValues(new Uint8Array(16))` hex-encoded — a valid CSP `base64-value`, available in
  both the Edge runtime and the jsdom test environment, so the middleware is testable without
  depending on `Buffer` or `crypto.randomUUID` being present in jsdom.
- **The edge-IP helper lives in the middleware.** The spec (§6.4) calls `edgeClientIp` "shared", but
  §8's file map adds no file for it. It is a module-local helper in `middleware.ts`; `auth-http.ts`'s
  `getClientIdentifier` keeps its own two-line lookup (it returns the `"unknown"` sentinel rather than
  `""`), so the two are intentionally not unified.
- **`contentDisposition` joins the ticket and the port input.** Both `MediaUploadTicket`
  (`media-types.ts`) and `PresignedUploadInput` gain the field, so the browser can send the exact
  signed header the URL was minted for.
- **The CSRF deny rule and the edge-IP gate are production-gated inside the handler**, so the
  existing middleware tests and the `post-merge-stabilization.test.tsx` CSRF harness (which run
  under `NODE_ENV=test`) stay green unchanged.

## Global constraints

1. **No backward-compatibility shims.** Okkhor has no external API consumers (SP4 spec §10). Existing
   routes and helpers change in place; no deprecated aliases are kept.
2. **The repository will not typecheck mid-flight.** SP4 changes a shared port type
   (`PresignedUploadInput`), a ticket type (`MediaUploadTicket`), and a service signature
   (`grantPublishingPermission`) whose consumers land in later tasks. Each task's **focused**
   verification is therefore `npx vitest run <the files named in that task>` (vitest does not
   typecheck); the **full gate** — `npm run typecheck && npm run lint && npm test` — runs once in
   **Task 11** and is the first whole-tree typecheck.
3. **Production-gated rules stay inert in dev/test.** L2's deny rule and L3's edge-IP gate are read
   from `process.env.NODE_ENV` **inside** the handler; no test that runs in `NODE_ENV=test` may see
   them fire.
4. **Read the environment inside handlers, not at module load.** `resolveCspMode()` and the
   `NODE_ENV` checks are called per request, so a test can toggle them with `vi.stubEnv`.
5. **Sequential execution.** Tasks are numbered; the **Depends on** column names the predecessors.
   Tasks 1–8 are mutually independent and may be done in number order; Task 9 depends on 1 and 8;
   Task 10 documents 1 and 9; Task 11 depends on all.
6. **Commit after every task.** Conventional commit, e.g.
   `feat(platform): add the nonce CSP policy module (SP4)`.

## Decomposition

| # | Title | Owner | Files (created/modified) | Depends on |
|---|-------|-------|--------------------------|-----------|
| 1 | Platform — CSP policy module | code-implementer | create `src/modules/platform/domain/content-security-policy.ts`; create `tests/unit/content-security-policy.test.ts` | — |
| 2 | Identity — constant-time hex compare (L4) | code-implementer | `src/modules/identity/domain/auth-hash.ts`, `src/modules/identity/application/auth-service.ts`; create `tests/unit/auth-hash.test.ts` | — |
| 3 | Identity — drop the XFF fallback (L3) | code-implementer | `src/modules/identity/api/auth-http.ts`; `tests/unit/auth-http.test.ts` | — |
| 4 | Episodes — zod on the publisher route (L8) | code-implementer | `src/modules/episodes/domain/episode-schemas.ts`, `src/modules/episodes/application/episode-service.ts`, `app/api/episodes/publishers/route.ts`; `tests/unit/episodes.test.ts` | — |
| 5 | Content & media — tag length cap (L9) | code-implementer | `src/modules/content/domain/content-schemas.ts`, `src/modules/media/domain/media-schemas.ts`; `tests/unit/content-authoring.test.ts`, `tests/unit/media.test.ts` | — |
| 6 | Media — sign the content disposition (L11, server) | code-implementer | `src/modules/media/domain/media-types.ts`, `src/modules/media/domain/media-state.ts`, `src/modules/media/infrastructure/sigv4.ts`, `src/modules/media/infrastructure/r2-object-store.ts`, `src/modules/media/application/media-service.ts`; `tests/unit/media.test.ts` | — |
| 7 | Media — send the signed headers from the workbench (L11, client) | code-implementer | `src/modules/media/ui/bulk-upload-workbench.tsx` | 6 |
| 8 | Route — the CSP report collector | code-implementer | create `app/api/csp-report/route.ts`; create `tests/integration/csp-report.test.ts` | — |
| 9 | Middleware restructure (L1 + L3 + L2 spine) | code-implementer | `middleware.ts`; `tests/integration/auth-middleware.test.ts`, `tests/integration/auth-bounce.test.ts` | 1, 8 |
| 10 | Docs & env — CSP_MODE, media-host contract | code-implementer | `.env.example`, `docs/configuration.md`; create `docs/security/media-delivery-hardening.md` | — |
| 11 | Final verification gate | code-implementer | — | all |

---

## Task 1 — Platform: the CSP policy module

Owner: `code-implementer`. Files: create
`src/modules/platform/domain/content-security-policy.ts`; create
`tests/unit/content-security-policy.test.ts`.

Depends on: nothing.

### Step 1 — Write the failing test

Create `tests/unit/content-security-policy.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildContentSecurityPolicy,
  contentSecurityPolicyHeaderName,
  resolveCspMode,
  resolveCspOrigins,
} from "@/src/modules/platform/domain/content-security-policy";

describe("content security policy", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to report-only and reads off/enforce from the environment", () => {
    vi.stubEnv("CSP_MODE", "");
    expect(resolveCspMode()).toBe("report-only");

    vi.stubEnv("CSP_MODE", "off");
    expect(resolveCspMode()).toBe("off");

    vi.stubEnv("CSP_MODE", "enforce");
    expect(resolveCspMode()).toBe("enforce");

    vi.stubEnv("CSP_MODE", "not-a-mode");
    expect(resolveCspMode()).toBe("report-only");
  });

  it("names the header after the mode", () => {
    expect(contentSecurityPolicyHeaderName("enforce")).toBe("Content-Security-Policy");
    expect(contentSecurityPolicyHeaderName("report-only")).toBe(
      "Content-Security-Policy-Report-Only",
    );
  });

  it("locks down the directives, embeds the nonce, and reports to /api/csp-report", () => {
    const policy = buildContentSecurityPolicy("abc123");

    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("base-uri 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'self'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(policy).toContain("worker-src 'self' blob:");
    expect(policy).toContain("report-uri /api/csp-report");
  });

  it("adds the media and R2 origins, de-duplicated, and only when configured", () => {
    vi.stubEnv("R2_PUBLIC_BASE_URL", "https://media.okkhor.io/");
    vi.stubEnv("R2_ACCOUNT_ID", "acct123");

    const origins = resolveCspOrigins();

    expect(origins).toContain("https://media.okkhor.io");
    expect(origins).toContain("https://media-qa.okkhor.io");
    expect(origins).toContain("https://acct123.r2.cloudflarestorage.com");
    expect(new Set(origins).size).toBe(origins.length);

    const policy = buildContentSecurityPolicy("n");
    expect(policy).toContain("https://media.okkhor.io");
    expect(policy).toContain("https://acct123.r2.cloudflarestorage.com");
  });

  it("returns only the QA media host when the R2 environment is unset", () => {
    vi.stubEnv("R2_PUBLIC_BASE_URL", "");
    vi.stubEnv("R2_ACCOUNT_ID", "");

    expect(resolveCspOrigins()).toEqual(["https://media-qa.okkhor.io"]);
  });
});
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/content-security-policy.test.ts
```

Expected: the file fails to collect — `src/modules/platform/domain/content-security-policy.ts` does
not exist.

### Step 3 — Implement

Create `src/modules/platform/domain/content-security-policy.ts`:

```ts
/**
 * The Content-Security-Policy the edge middleware attaches to every document response (SP4 §6.2,
 * D-1/D-2). A nonce defeats `unsafe-inline` where hashes cannot enumerate the App Router's bootstrap
 * scripts; the policy is emitted **report-only** by default so the real policy can be observed
 * against a live app before enforcement can break anything.
 */
export type CspMode = "off" | "report-only" | "enforce";

/** The QA media host already allow-listed in `next.config.ts` (`images.remotePatterns`). */
const QA_MEDIA_ORIGIN = "https://media-qa.okkhor.io";

/** The CSP posture, defaulting to the non-breaking `report-only`. */
export function resolveCspMode(): CspMode {
  const value = process.env.CSP_MODE?.trim().toLowerCase();

  return value === "off" || value === "enforce" ? value : "report-only";
}

/** `Content-Security-Policy` when enforcing, `Content-Security-Policy-Report-Only` otherwise. */
export function contentSecurityPolicyHeaderName(mode: CspMode): string {
  return mode === "enforce" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
}

/**
 * The origins the policy must allow beyond `'self'`: the media CDN (`R2_PUBLIC_BASE_URL` and the QA
 * media host) and the R2 S3 endpoint the ingestion workbench `PUT`s bytes straight to
 * (`https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`). De-duplicated; the QA host is always present.
 */
export function resolveCspOrigins(): string[] {
  const origins = new Set<string>([QA_MEDIA_ORIGIN]);

  const publicBaseUrl = process.env.R2_PUBLIC_BASE_URL?.trim();
  if (publicBaseUrl) {
    origins.add(publicBaseUrl.replace(/\/+$/, ""));
  }

  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  if (accountId) {
    origins.add(`https://${accountId}.r2.cloudflarestorage.com`);
  }

  return [...origins];
}

/** The full policy literal for one request, single-spaced and nonce-bound (SP4 §6.2). */
export function buildContentSecurityPolicy(nonce: string): string {
  const origins = resolveCspOrigins();
  const originSuffix = origins.length > 0 ? ` ${origins.join(" ")}` : "";

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${originSuffix}`,
    `media-src 'self' blob:${originSuffix}`,
    "worker-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src 'self'${originSuffix}`,
    "frame-src 'self'",
    "report-uri /api/csp-report",
  ].join("; ");
}
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/content-security-policy.test.ts
```

Expected: green — the default mode, the header name per mode, the locked-down directives with the
nonce, and the origins (with and without the R2 environment) all pass.

### Step 5 — Commit

```bash
git add src/modules/platform/domain/content-security-policy.ts tests/unit/content-security-policy.test.ts
git commit -m "feat(platform): add the nonce-based CSP policy module (SP4)"
```

---

## Task 2 — Identity: constant-time hex compare (L4)

Owner: `code-implementer`. Files: `src/modules/identity/domain/auth-hash.ts`,
`src/modules/identity/application/auth-service.ts`; create `tests/unit/auth-hash.test.ts`.

Depends on: nothing.

### Step 1 — Write the failing test

Create `tests/unit/auth-hash.test.ts`:

```ts
import { constantTimeEqualsHex, hashOpaqueToken } from "@/src/modules/identity/domain/auth-hash";

describe("constant-time hex compare", () => {
  it("is true for equal digests", () => {
    expect(constantTimeEqualsHex(hashOpaqueToken("a"), hashOpaqueToken("a"))).toBe(true);
  });

  it("is false for a differing digest of equal length", () => {
    expect(constantTimeEqualsHex(hashOpaqueToken("a"), hashOpaqueToken("b"))).toBe(false);
  });

  it("is false for a length mismatch", () => {
    expect(constantTimeEqualsHex("abcd", "abcdef")).toBe(false);
  });

  it("is false when either input is empty or is not hex", () => {
    expect(constantTimeEqualsHex("", hashOpaqueToken("a"))).toBe(false);
    expect(constantTimeEqualsHex(hashOpaqueToken("a"), "")).toBe(false);
    expect(constantTimeEqualsHex("zzzz", "zzzz")).toBe(false);
  });
});
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/auth-hash.test.ts
```

Expected: the file fails to collect — `constantTimeEqualsHex` is not exported yet.

### Step 3 — Implement

**3a.** Replace the whole of `src/modules/identity/domain/auth-hash.ts`:

```ts
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * The single hashing convention for opaque secrets at rest — verification codes, refresh tokens, and
 * device ids. sha256 hex; the raw value is never persisted.
 */
export function hashOpaqueToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Compares two hex-encoded digests without leaking, through timing, the position of the first
 * differing byte (SP4 §6.5, L4). Uses `crypto.timingSafeEqual` over equal-length buffers; a length
 * mismatch, an empty input, or non-hex input returns `false` without ever calling the primitive.
 */
export function constantTimeEqualsHex(a: string, b: string): boolean {
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }

  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");

  if (left.length === 0 || left.length !== right.length) {
    return false;
  }

  return timingSafeEqual(left, right);
}
```

**3b.** In `src/modules/identity/application/auth-service.ts`, change the import on line 26 from

```ts
import { hashOpaqueToken } from "@/src/modules/identity/domain/auth-hash";
```

to

```ts
import { constantTimeEqualsHex, hashOpaqueToken } from "@/src/modules/identity/domain/auth-hash";
```

**3c.** Replace each of the four digest comparisons.

Line 520 (in `confirmLoginStepUp`):

```ts
  const codeMatches = constantTimeEqualsHex(record?.codeHash ?? "", hashOpaqueToken(parsed.code));
```

Line 752 (in `refreshSession`):

```ts
  if (!constantTimeEqualsHex(session.refreshTokenHash, hashOpaqueToken(refreshToken))) {
    console.warn(`[security] refresh_hash_mismatch session=${session.id}`);
    throw new AuthError("Refresh token is invalid.", "AUTH_TOKEN_INVALID", 401);
  }
```

Line 866 (in `verifyEmail`):

```ts
  const codeMatches = constantTimeEqualsHex(record?.codeHash ?? "", hashOpaqueToken(parsed.code));
```

Line 958 (in `verifyPhone`):

```ts
  const codeMatches = constantTimeEqualsHex(record?.codeHash ?? "", hashOpaqueToken(parsed.code));
```

Leave line 1057 (`getVerificationCodeByHash(hashOpaqueToken(parsed.token), "password_reset")`) as it
is — it is a repository **lookup**, not a comparison.

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/auth-hash.test.ts tests/unit/auth-service.test.ts tests/unit/security.test.ts
```

Expected: green — the new helper's cases pass, and the login step-up, refresh, verify-email, and
phone-verify flows still accept the correct code and reject a wrong one.

### Step 5 — Commit

```bash
git add src/modules/identity/domain/auth-hash.ts src/modules/identity/application/auth-service.ts tests/unit/auth-hash.test.ts
git commit -m "feat(identity): compare credential hashes in constant time (SP4 L4)"
```

---

## Task 3 — Identity: drop the XFF fallback (L3)

Owner: `code-implementer`. Files: `src/modules/identity/api/auth-http.ts`;
`tests/unit/auth-http.test.ts`.

Depends on: nothing.

### Step 1 — Write the failing test

Append to `tests/unit/auth-http.test.ts`. First, extend the existing import block (currently lines
1–17) so it also imports `NextRequest` and `getClientIdentifier`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { vi } from "vitest";

import {
  ACCESS_TOKEN_COOKIE,
  DEVICE_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  STEPUP_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import {
  clearAuthCookies,
  clearDeviceCookie,
  clearStepUpCookie,
  getClientIdentifier,
  setAuthCookies,
  setDeviceCookie,
  setStepUpCookie,
} from "@/src/modules/identity/api/auth-http";
```

Then add a new describe block at the end of the file:

```ts
describe("getClientIdentifier", () => {
  it("prefers cf-connecting-ip, then x-real-ip, then the unknown sentinel", () => {
    expect(
      getClientIdentifier(
        new NextRequest("http://localhost/", {
          headers: { "cf-connecting-ip": "203.0.113.7", "x-real-ip": "198.51.100.9" },
        }),
      ),
    ).toBe("203.0.113.7");

    expect(
      getClientIdentifier(
        new NextRequest("http://localhost/", { headers: { "x-real-ip": "198.51.100.9" } }),
      ),
    ).toBe("198.51.100.9");

    expect(getClientIdentifier(new NextRequest("http://localhost/"))).toBe("unknown");
  });

  it("never trusts the client-controllable x-forwarded-for header", () => {
    const request = new NextRequest("http://localhost/", {
      headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" },
    });

    expect(getClientIdentifier(request)).toBe("unknown");
  });
});
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/auth-http.test.ts
```

Expected: the second case fails — the current `getClientIdentifier` still returns the rightmost
`x-forwarded-for` hop (`"10.0.0.1"`).

### Step 3 — Implement

Replace `getClientIdentifier` in `src/modules/identity/api/auth-http.ts` (currently lines 108–139):

```ts
/**
 * Derives a stable identifier for abuse controls from the request. Reads only the edge-injected
 * headers (`cf-connecting-ip`, then `x-real-ip`); it never trusts the client-controllable
 * `x-forwarded-for` (SP4 §6.4, D-6). Returns the `"unknown"` sentinel in dev/test, where the
 * middleware has not already rejected the edge-less case.
 */
export function getClientIdentifier(request: NextRequest) {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) {
    return cfIp;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  return "unknown";
}
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/auth-http.test.ts
```

Expected: green — the cookie cases are unchanged, the identifier prefers the edge headers, and
`x-forwarded-for` is ignored.

### Step 5 — Commit

```bash
git add src/modules/identity/api/auth-http.ts tests/unit/auth-http.test.ts
git commit -m "feat(identity): stop trusting x-forwarded-for for the client identifier (SP4 L3)"
```

---

## Task 4 — Episodes: zod on the publisher route (L8)

Owner: `code-implementer`. Files: `src/modules/episodes/domain/episode-schemas.ts`,
`src/modules/episodes/application/episode-service.ts`, `app/api/episodes/publishers/route.ts`;
`tests/unit/episodes.test.ts`.

Depends on: nothing.

### Step 1 — Write the failing test

In `tests/unit/episodes.test.ts`, update the two `grantPublishingPermission` calls (currently lines
197 and 202) to pass an object, and add a rejection case. Replace the test body (currently lines
196–213) with:

```ts
  it("grants publishing permission, after which a granted learner may approve", async () => {
    await expect(grantPublishingPermission(EDITOR, { userId: "learner-1" })).rejects.toMatchObject({
      code: "EPISODE_FORBIDDEN",
      status: 403,
    });

    await grantPublishingPermission(PUBLISHER, { userId: "learner-1" });

    const granted: EpisodeActor = { id: "learner-1", roles: ["learner"], canPublish: true };

    await getMemoryEpisodeRepository().saveEpisode(submitReadyEpisode());
    const published = await reviewEpisode(granted, "ep-1", {
      status: "published",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(published.approvedBy).toBe("learner-1");
  });

  it("rejects a publisher grant whose body carries no usable userId", async () => {
    await expect(grantPublishingPermission(PUBLISHER, {})).rejects.toMatchObject({
      code: "EPISODE_VALIDATION_FAILED",
      status: 400,
    });

    await expect(grantPublishingPermission(PUBLISHER, "learner-1")).rejects.toMatchObject({
      code: "EPISODE_VALIDATION_FAILED",
      status: 400,
    });
  });
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/episodes.test.ts
```

Expected: TypeScript rejects the object argument at the call sites (the service still takes a
`string`), so the test file fails to run until the service signature lands; once the signature is
changed but the schema is not, the `{}` case returns `EPISODE_FORBIDDEN` instead of
`EPISODE_VALIDATION_FAILED`.

### Step 3 — Implement

**3a.** In `src/modules/episodes/domain/episode-schemas.ts`, add the schema after `reviewEpisodeSchema`
(currently ending at line 95) and before the `export type` block at line 97:

```ts
/** The publisher-grant payload. Administrators only; the route passes the raw body here. */
export const grantPublishingPermissionSchema = z.object({
  userId: z.string().trim().min(1, "A userId is required.").max(200, "The userId is too long."),
});
```

Add the inferred type beside the others (after line 99):

```ts
export type GrantPublishingPermissionPayload = z.infer<typeof grantPublishingPermissionSchema>;
```

**3b.** In `src/modules/episodes/application/episode-service.ts`, extend the schema import on line 12:

```ts
import {
  createEpisodeSchema,
  grantPublishingPermissionSchema,
  reviewEpisodeSchema,
  updateEpisodeSchema,
} from "@/src/modules/episodes/domain/episode-schemas";
```

**3c.** Replace `grantPublishingPermission` (currently lines 395–408):

```ts
/**
 * Grants explicit publishing permission to a user, recording who granted it. Only an `admin` may
 * grant — this is how the platform owner bootstraps the first publisher. The raw body is validated
 * here, uniformly with the other episode routes (SP4 §6.6, L8).
 */
export async function grantPublishingPermission(
  actor: EpisodeActor,
  input: unknown,
): Promise<void> {
  const parsed = parseEpisodeSchema(grantPublishingPermissionSchema, input);

  if (!actor.roles.includes("admin")) {
    throw new EpisodeError(
      "Only an administrator can grant publishing permission.",
      "EPISODE_FORBIDDEN",
      403,
    );
  }

  await getEpisodeRepository().grantPublisher(parsed.userId, actor.id);
}
```

**3d.** Replace the body of `POST` in `app/api/episodes/publishers/route.ts` (currently lines 13–35):

```ts
/** Grant explicit publishing permission to a user. Administrators only. */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveEpisodeActor(request);
    const body = (await request.json()) as unknown;

    await grantPublishingPermission(actor, body);

    return episodeJson({ granted: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error);
    }

    return episodeErrorResponse(error);
  }
}
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/episodes.test.ts tests/integration/episodes.test.ts
```

Expected: green — a non-admin grant is still `EPISODE_FORBIDDEN`, a valid grant records the
publisher, and a missing/non-string `userId` surfaces as `EPISODE_VALIDATION_FAILED` (400). (If
`tests/integration/episodes.test.ts` does not exist, run only the unit file.)

### Step 5 — Commit

```bash
git add src/modules/episodes/domain/episode-schemas.ts src/modules/episodes/application/episode-service.ts app/api/episodes/publishers/route.ts tests/unit/episodes.test.ts
git commit -m "feat(episodes): validate the publisher-grant body with zod (SP4 L8)"
```

---

## Task 5 — Content & media: tag length cap (L9)

Owner: `code-implementer`. Files: `src/modules/content/domain/content-schemas.ts`,
`src/modules/media/domain/media-schemas.ts`; `tests/unit/content-authoring.test.ts`,
`tests/unit/media.test.ts`.

Depends on: nothing.

### Step 1 — Write the failing test

Add to the `describe("content input schemas")` block in `tests/unit/content-authoring.test.ts`
(ends at line 63):

```ts
  it("caps each tag at 50 characters and the count at 20", () => {
    const base = { title: "T", abstract: "A", summaryBn: "S" };

    expect(createItemSchema.safeParse({ ...base, tags: ["x".repeat(50)] }).success).toBe(true);
    expect(createItemSchema.safeParse({ ...base, tags: ["x".repeat(51)] }).success).toBe(false);
    expect(
      createItemSchema.safeParse({ ...base, tags: Array.from({ length: 21 }, () => "t") }).success,
    ).toBe(false);
  });
```

Add to the `describe("media schemas")` block in `tests/unit/media.test.ts` (ends at line 124):

```ts
  it("caps each tag at 50 characters", () => {
    expect(updateAssetSchema.safeParse({ tags: ["x".repeat(50)] }).success).toBe(true);
    expect(updateAssetSchema.safeParse({ tags: ["x".repeat(51)] }).success).toBe(false);
  });
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/content-authoring.test.ts tests/unit/media.test.ts
```

Expected: both new cases fail — a 51-character tag is currently accepted.

### Step 3 — Implement

**3a.** In `src/modules/content/domain/content-schemas.ts`, replace the `tagsSchema` on line 11:

```ts
const tagsSchema = z
  .array(z.string().trim().min(1).max(50, "A tag is too long."))
  .max(20, "Too many tags.");
```

**3b.** In `src/modules/media/domain/media-schemas.ts`, replace the `tagsSchema` on line 8:

```ts
const tagsSchema = z
  .array(z.string().trim().min(1).max(50, "A tag is too long."))
  .max(20, "Too many tags.");
```

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/content-authoring.test.ts tests/unit/media.test.ts
```

Expected: green — a 50-character tag is accepted, a 51-character tag and a 21-tag list are rejected,
and every existing content/media case still passes.

### Step 5 — Commit

```bash
git add src/modules/content/domain/content-schemas.ts src/modules/media/domain/media-schemas.ts tests/unit/content-authoring.test.ts tests/unit/media.test.ts
git commit -m "feat(content): cap each tag at 50 characters in the content and media schemas (SP4 L9)"
```

---

## Task 6 — Media: sign the content disposition (L11, server)

Owner: `code-implementer`. Files: `src/modules/media/domain/media-types.ts`,
`src/modules/media/domain/media-state.ts`, `src/modules/media/infrastructure/sigv4.ts`,
`src/modules/media/infrastructure/r2-object-store.ts`,
`src/modules/media/application/media-service.ts`; `tests/unit/media.test.ts`.

Depends on: nothing.

### Step 1 — Write the failing test

In `tests/unit/media.test.ts`, add a case to `describe("sigv4 presigning")` (ends at line 243):

```ts
  it("signs content-type and content-disposition when they are supplied", () => {
    const url = presignS3Url({
      ...input,
      contentType: "video/mp4",
      contentDisposition: 'inline; filename="clip.mp4"',
    });

    expect(url).toContain("X-Amz-SignedHeaders=content-disposition%3Bcontent-type%3Bhost");
  });
```

Add a case to `describe("media service")` after the ticket test (currently ends at line 275):

```ts
  it("binds a signature-scoped content disposition onto each upload ticket", async () => {
    const result = await createBatch(admin, {
      files: [
        { filename: "clip.mp4", contentType: "video/mp4", sizeBytes: 1024 },
        { filename: "paper.pdf", contentType: "application/pdf", sizeBytes: 2048 },
      ],
    });

    expect(result.uploads[0].contentDisposition).toBe('inline; filename="clip.mp4"');
    expect(result.uploads[1].contentDisposition).toBe('attachment; filename="paper.pdf"');
  });
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/media.test.ts
```

Expected: the sigv4 case fails — with no disposition support the signed-header set is
`content-type%3Bhost`; the ticket case fails — `contentDisposition` is `undefined`.

### Step 3 — Implement

**3a.** In `src/modules/media/domain/media-types.ts`, add `contentDisposition` to `MediaUploadTicket`
(currently lines 103–109):

```ts
/** The per-asset presigned upload instruction handed back to the browser. */
export type MediaUploadTicket = {
  assetId: string;
  objectKey: string;
  uploadUrl: string;
  expiresIn: number;
  /** The exact `Content-Disposition` the browser must send with the `PUT` (signature-bound). */
  contentDisposition: string;
};
```

Add the optional field to `PresignedUploadInput` (currently lines 117–122):

```ts
/** The object-storage port (`ADR-003`). Implemented by the memory and R2 drivers. */
export type PresignedUploadInput = {
  key: string;
  contentType: string;
  /** The `Content-Disposition` to sign into the `PUT`, when one should be stored on the object. */
  contentDisposition?: string;
  expiresInSeconds: number;
};
```

**3b.** In `src/modules/media/domain/media-state.ts`, replace `buildObjectKey` (currently lines
56–70) with a shared sanitizer plus the disposition helper:

```ts
/** The filename suffix used both in the object key and in the stored `Content-Disposition`. */
function sanitizeFilename(filename: string): string {
  const sanitized = filename
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 120);

  return !sanitized || sanitized === "." || sanitized === ".." ? "file" : sanitized;
}

/**
 * Builds the object key for an asset. The key is opaque and collision-free (batch + asset id); the
 * original filename is preserved as a readable, sanitized suffix so the stored object is
 * recognizable in the bucket.
 */
export function buildObjectKey(batchId: string, assetId: string, filename: string): string {
  return `media/${batchId}/${assetId}/${sanitizeFilename(filename)}`;
}

/**
 * The `Content-Disposition` an object is delivered with: `inline` for kinds a browser may safely
 * render (image/video), `attachment` for everything else, so a mislabelled document cannot execute
 * in the media origin (SP4 §6.8, D-7).
 */
export function contentDispositionFor(kind: MediaAssetKind, filename: string): string {
  const disposition = kind === "image" || kind === "video" ? "inline" : "attachment";

  return `${disposition}; filename="${sanitizeFilename(filename)}"`;
}
```

**3c.** In `src/modules/media/infrastructure/sigv4.ts`, add the optional input field to
`PresignS3Input` (after `contentType` on line 25):

```ts
  /** Optional Content-Disposition to bind into SigV4 signed headers alongside `content-type`. */
  contentDisposition?: string;
```

Update the header doc comment (currently lines 9–12) to:

```ts
 * The signed-header set is always `host`, plus `content-type` and/or `content-disposition` when the
 * caller supplies them; the payload hash is `UNSIGNED-PAYLOAD`, which is the standard presigned-URL
 * form: the client that later performs the request must send exactly the signed headers.
```

Replace the signed-header construction (currently lines 80–84):

```ts
  const normalizedContentType = input.contentType?.trim();
  const normalizedDisposition = input.contentDisposition?.trim();

  const signedHeaderPairs: [string, string][] = [["host", host]];
  if (normalizedContentType) {
    signedHeaderPairs.push(["content-type", normalizedContentType]);
  }
  if (normalizedDisposition) {
    signedHeaderPairs.push(["content-disposition", normalizedDisposition]);
  }
  signedHeaderPairs.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));

  const signedHeaders = signedHeaderPairs.map(([name]) => name).join(";");
  const canonicalHeaders = signedHeaderPairs.map(([name, value]) => `${name}:${value}\n`).join("");
```

**3d.** In `src/modules/media/infrastructure/r2-object-store.ts`, thread the disposition through
`presign` (currently lines 20–37):

```ts
  function presign(
    method: "GET" | "PUT" | "HEAD" | "DELETE",
    key: string,
    expiresInSeconds: number,
    contentType?: string,
    contentDisposition?: string,
  ): string {
    return presignS3Url({
      method,
      endpoint,
      bucket: config.bucket,
      key,
      region: R2_REGION,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      expiresInSeconds,
      contentType,
      contentDisposition,
    });
  }
```

and `presignPut` (currently lines 40–45):

```ts
    async presignPut(input: PresignedUploadInput): Promise<PresignedUrl> {
      return {
        url: presign(
          "PUT",
          input.key,
          input.expiresInSeconds,
          input.contentType,
          input.contentDisposition,
        ),
        expiresIn: input.expiresInSeconds,
      };
    },
```

**3e.** In `src/modules/media/application/media-service.ts`, add the import beside the other
`media-state` imports and replace `issueUploadTicket` (currently lines 75–84):

```ts
/** Issues the presigned `PUT` instruction for one asset, binding its stored disposition. */
async function issueUploadTicket(asset: MediaAsset): Promise<MediaUploadTicket> {
  const contentDisposition = contentDispositionFor(asset.kind, asset.filename);
  const { url, expiresIn } = await getObjectStore().presignPut({
    key: asset.objectKey,
    contentType: asset.contentType,
    contentDisposition,
    expiresInSeconds: resolveMediaUploadUrlTtlSeconds(),
  });

  return {
    assetId: asset.id,
    objectKey: asset.objectKey,
    uploadUrl: url,
    expiresIn,
    contentDisposition,
  };
}
```

If `media-service.ts` does not already import from `media-state`, add:

```ts
import { contentDispositionFor } from "@/src/modules/media/domain/media-state";
```

The `memory-object-store` driver needs no change: its `presignPut` ignores the extra field.

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/media.test.ts tests/unit/object-store.test.ts tests/integration/media-routes.test.ts
```

Expected: green — the sigv4 case shows the sorted disposition/content-type/host signed set, each
ticket carries the right disposition, and the existing ticket/round-trip/media-route cases still
pass (the memory ticket gains a `contentDisposition` the existing assertions do not read).

### Step 5 — Commit

```bash
git add src/modules/media/domain/media-types.ts src/modules/media/domain/media-state.ts src/modules/media/infrastructure/sigv4.ts src/modules/media/infrastructure/r2-object-store.ts src/modules/media/application/media-service.ts tests/unit/media.test.ts
git commit -m "feat(media): sign a Content-Disposition into the presigned upload (SP4 L11)"
```

---

## Task 7 — Media: send the signed headers from the workbench (L11, client)

Owner: `code-implementer`. Files: `src/modules/media/ui/bulk-upload-workbench.tsx`.

Depends on: 6.

### Step 1 — Write the failing test

There is no unit harness for the workbench island; its behaviour is covered by the ticket shape
(Task 6) and the manual upload flow. Record the requirement as a code-level check instead: after the
edit, the two `PUT` calls must send exactly the headers the URL was signed for. Verify by inspection
in Step 4.

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/unit/media.test.ts
```

Expected: green (Task 6 landed). This step is a no-op for the island; it confirms the server contract
the island must match.

### Step 3 — Implement

**3a.** In `src/modules/media/ui/bulk-upload-workbench.tsx`, replace the batch-loop `PUT` (currently
line 212):

```ts
        const put = await fetch(ticket.uploadUrl, {
          method: "PUT",
          headers: {
            "content-type": file.type || "application/octet-stream",
            "content-disposition": ticket.contentDisposition,
          },
          body: file,
        });
```

**3b.** Replace the retry `PUT` (currently line 382):

```ts
        const put = await fetch(body.upload.uploadUrl, {
          method: "PUT",
          headers: {
            "content-type": file.type || "application/octet-stream",
            "content-disposition": body.upload.contentDisposition,
          },
          body: file,
        });
```

The `content-type` value matches the declared type the batch was created with (line 265 sends
`file.type || "application/octet-stream"`), so the header reproduces the signed value exactly.

### Step 4 — Run to pass

```bash
npx vitest run tests/unit/media.test.ts tests/integration/media-routes.test.ts
```

Expected: green. Then, by inspection, both `PUT` calls send `content-type` and `content-disposition`,
and each value is taken from the ticket **or** the same file field the ticket was minted from.

### Step 5 — Commit

```bash
git add src/modules/media/ui/bulk-upload-workbench.tsx
git commit -m "feat(media): send the signed content-type and content-disposition on upload (SP4 L11)"
```

---

## Task 8 — Route: the CSP report collector

Owner: `code-implementer`. Files: create `app/api/csp-report/route.ts`; create
`tests/integration/csp-report.test.ts`.

Depends on: nothing.

### Step 1 — Write the failing test

Create `tests/integration/csp-report.test.ts`:

```ts
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/csp-report/route";

function reportRequest(body: string, contentType: string) {
  return new NextRequest("http://localhost/api/csp-report", {
    method: "POST",
    headers: { "content-type": contentType },
    body,
  });
}

describe("CSP report collector", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs a legacy report-uri payload and answers 204", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await POST(
      reportRequest(
        JSON.stringify({
          "csp-report": {
            "document-uri": "https://okkhor.io/",
            "violated-directive": "script-src",
            "blocked-uri": "https://evil.example/x.js",
          },
        }),
        "application/csp-report",
      ),
    );

    expect(response.status).toBe(204);
    expect(warn).toHaveBeenCalledWith("[security] csp_violation", expect.stringContaining("evil.example"));
  });

  it("tolerates the Reporting API array form", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await POST(
      reportRequest(
        JSON.stringify([
          {
            type: "csp-violation",
            body: {
              documentURL: "https://okkhor.io/",
              effectiveDirective: "img-src",
              blockedURL: "https://cdn.example/a.png",
            },
          },
        ]),
        "application/reports+json",
      ),
    );

    expect(response.status).toBe(204);
    expect(warn).toHaveBeenCalledWith("[security] csp_violation", expect.stringContaining("cdn.example"));
  });

  it("answers 204 for a malformed body without throwing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await POST(reportRequest("not-json", "application/csp-report"));

    expect(response.status).toBe(204);
    expect(warn).not.toHaveBeenCalled();
  });
});
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/integration/csp-report.test.ts
```

Expected: the file fails to collect — `app/api/csp-report/route.ts` does not exist.

### Step 3 — Implement

Create `app/api/csp-report/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The largest report body that is ever parsed; anything longer is truncated before `JSON.parse`. */
const MAX_REPORT_BYTES = 16 * 1024;

type NormalizedViolation = {
  documentUri?: string;
  directive?: string;
  blockedUri?: string;
};

function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];

  return typeof value === "string" ? value : undefined;
}

/**
 * Accepts either CSP report shape (SP4 §6.9): the legacy `report-uri` object `{ "csp-report": { … } }`
 * and the Reporting API array `[ { type: "csp-violation", body: { … } } ]`.
 */
function normalizeViolation(payload: unknown): NormalizedViolation | undefined {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const legacy = (payload as Record<string, unknown>)["csp-report"];

    if (legacy && typeof legacy === "object") {
      const record = legacy as Record<string, unknown>;

      return {
        documentUri: readString(record, "document-uri"),
        directive: readString(record, "violated-directive") ?? readString(record, "effective-directive"),
        blockedUri: readString(record, "blocked-uri"),
      };
    }
  }

  if (Array.isArray(payload)) {
    const first = payload.find(
      (entry) => entry && typeof entry === "object" && "body" in (entry as Record<string, unknown>),
    );

    if (first) {
      const record = (first as { body?: unknown }).body;

      if (record && typeof record === "object") {
        const body = record as Record<string, unknown>;

        return {
          documentUri: readString(body, "documentURL"),
          directive: readString(body, "effectiveDirective"),
          blockedUri: readString(body, "blockedURL"),
        };
      }
    }
  }

  return undefined;
}

/**
 * The CSP violation collector (SP4 §6.9): reads a bounded body, writes one structured log line, and
 * always answers `204`. It never throws — a broken report must not page anyone, and a reporting
 * endpoint must never feed back into an error the browser would report again.
 */
export async function POST(request: NextRequest) {
  try {
    const raw = await request.text();
    const bounded = raw.length > MAX_REPORT_BYTES ? raw.slice(0, MAX_REPORT_BYTES) : raw;

    let parsed: unknown;
    try {
      parsed = JSON.parse(bounded);
    } catch {
      parsed = undefined;
    }

    const violation = normalizeViolation(parsed);
    if (violation) {
      console.warn("[security] csp_violation", JSON.stringify(violation));
    }
  } catch {
    // Intentionally swallowed: the collector is log-only and must always answer 204.
  }

  return new NextResponse(null, { status: 204 });
}
```

### Step 4 — Run to pass

```bash
npx vitest run tests/integration/csp-report.test.ts
```

Expected: green — the legacy and Reporting-API shapes each log once and return 204, and the malformed
body returns 204 without logging.

### Step 5 — Commit

```bash
git add app/api/csp-report/route.ts tests/integration/csp-report.test.ts
git commit -m "feat(platform): add the CSP violation collector route (SP4 L1)"
```

---

## Task 9 — Middleware restructure (L1 + L3 + L2 spine)

Owner: `code-implementer`. Files: `middleware.ts`; `tests/integration/auth-middleware.test.ts`,
`tests/integration/auth-bounce.test.ts`.

Depends on: 1, 8.

### Step 1 — Update the failing tests

**1a.** In `tests/integration/auth-middleware.test.ts`, change the import on line 26 from

```ts
import { middleware, config } from "@/middleware";
```

to

```ts
import { middleware } from "@/middleware";
```

**1b.** In the same file, delete the literal matcher assertion on line 61
(`expect(config.matcher).toContain("/categories/:path*");`) and on line 90
(`expect(config.matcher).toContain("/auth/verify");`). The behaviour assertions that immediately
follow each already cover the routes; the matcher is no longer an enumerable list.

**1c.** Append these three describe blocks to the end of `tests/integration/auth-middleware.test.ts`:

```ts
describe("edge-IP gate (L3)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects an edge-less request in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await middleware(new NextRequest("http://localhost/community"));

    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("EDGE_UNTRUSTED");
  });

  it("exempts the health probes", async () => {
    vi.stubEnv("NODE_ENV", "production");

    expect((await middleware(new NextRequest("http://localhost/api/health"))).status).toBe(200);
    expect((await middleware(new NextRequest("http://localhost/api/health/ready"))).status).toBe(200);
  });

  it("admits a request carrying the edge IP", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const request = new NextRequest("http://localhost/community", {
      headers: { "cf-connecting-ip": "203.0.113.7" },
    });

    expect((await middleware(request)).status).toBe(307);
  });
});

describe("CSRF deny-by-default (L2)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects a provenance-less POST in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const request = new NextRequest("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "cf-connecting-ip": "203.0.113.7" },
    });
    const response = await middleware(request);

    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("CSRF_FORBIDDEN");
  });

  it("allow-lists the payment webhook and the CSP report collector", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const edge = { "cf-connecting-ip": "203.0.113.7" };

    const webhook = await middleware(
      new NextRequest("http://localhost/api/payments/webhooks/stripe", { method: "POST", headers: edge }),
    );
    expect(webhook.status).toBe(200);

    const report = await middleware(
      new NextRequest("http://localhost/api/csp-report", { method: "POST", headers: edge }),
    );
    expect(report.status).toBe(200);
  });

  it("stays permissive outside production", async () => {
    const request = new NextRequest("http://localhost/api/auth/login", { method: "POST" });

    expect((await middleware(request)).status).toBe(200);
  });
});

describe("CSP header (L1)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("attaches a report-only CSP with a nonce to a document response", async () => {
    const response = await middleware(new NextRequest("http://localhost/"));
    const csp = response.headers.get("content-security-policy-report-only");

    expect(csp).toContain("script-src 'self' 'nonce-");
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toContain("report-uri /api/csp-report");
    expect(csp).not.toBeNull();
  });

  it("uses the enforcing header name when CSP_MODE=enforce", async () => {
    vi.stubEnv("CSP_MODE", "enforce");

    const response = await middleware(new NextRequest("http://localhost/"));

    expect(response.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(response.headers.get("content-security-policy-report-only")).toBeNull();
  });

  it("emits nothing when CSP_MODE=off", async () => {
    vi.stubEnv("CSP_MODE", "off");

    const response = await middleware(new NextRequest("http://localhost/"));

    expect(response.headers.get("content-security-policy")).toBeNull();
    expect(response.headers.get("content-security-policy-report-only")).toBeNull();
  });
});
```

**1d.** In `tests/integration/auth-bounce.test.ts`, replace the first test (currently lines 28–31)
with a behaviour assertion that keeps `config` used:

```ts
  it("uses a single catch-all matcher and passes the bounce route through as unprotected", async () => {
    expect(config.matcher).toHaveLength(1);

    const response = await middleware(new NextRequest("http://localhost/auth/bounce"));

    expect(response.status).toBe(200);
  });
```

### Step 2 — Run and watch it fail

```bash
npx vitest run tests/integration/auth-middleware.test.ts tests/integration/auth-bounce.test.ts
```

Expected: failures — the middleware has no edge-IP gate, no provenance-less deny rule, and emits no
CSP header, so the new cases fail; and the widened matcher (`config.matcher` has more than one entry)
fails the bounce case.

### Step 3 — Implement

Replace the whole of `middleware.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";

import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { verifyAccessTokenEdge } from "@/src/modules/identity/domain/auth-jwt";
import {
  buildContentSecurityPolicy,
  contentSecurityPolicyHeaderName,
  resolveCspMode,
} from "@/src/modules/platform/domain/content-security-policy";

const SAFE_HTTP_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The sections behind the access-token → email-verified → admin gates (SP4 §6.1, D-9). This is the
 * old matcher minus `/api/:path*`; it is a handler constant now because the matcher itself is a
 * catch-all (the middleware must see every document route to attach the CSP).
 */
const PROTECTED_PATH_PREFIXES = [
  "/home",
  "/inbox",
  "/search",
  "/community",
  "/sessions",
  "/categories",
  "/scholar-verify",
  "/studio",
  "/admin",
  "/admin-console",
  "/library",
  "/notifications",
  "/profile",
  "/settings",
  "/feedback",
  "/scholar-os",
];

/** Health probes must reach the app even without an edge IP (SP4 §6.4, D-5). */
const HEALTH_PATHS = new Set(["/api/health", "/api/health/ready"]);

/** Endpoints that legitimately POST without browser provenance (SP4 §6.3, D-4). */
const CSRF_EXEMPT_PREFIXES = ["/api/payments/webhooks/"];
const CSRF_EXEMPT_EXACT = new Set(["/api/csp-report"]);

function isProtectedPath(pathname: string): boolean {
  if (pathname === "/auth/verify" || pathname.startsWith("/auth/verify/")) {
    return true;
  }

  return PROTECTED_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function isCsrfExempt(pathname: string): boolean {
  return (
    CSRF_EXEMPT_EXACT.has(pathname) ||
    CSRF_EXEMPT_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );
}

function resolveExpectedHost(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (forwardedHost) {
    return forwardedHost.toLowerCase();
  }

  const hostHeader = request.headers.get("host")?.trim();
  if (hostHeader) {
    return hostHeader.toLowerCase();
  }

  return request.nextUrl.host.toLowerCase();
}

/** The edge-injected client IP; empty when the request never traversed the trusted edge (SP4 §6.4). */
function edgeClientIp(request: NextRequest): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) {
    return cfIp;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  return "";
}

function csrfForbidden(message: string): NextResponse {
  return NextResponse.json(
    { error: { code: "CSRF_FORBIDDEN", message } },
    { status: 403 },
  );
}

function validateCsrf(request: NextRequest, pathname: string): NextResponse | null {
  if (SAFE_HTTP_METHODS.has(request.method.toUpperCase())) {
    return null;
  }

  if (isCsrfExempt(pathname)) {
    return null;
  }

  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite === "cross-site") {
    return csrfForbidden("Cross-site state-changing requests are not allowed.");
  }

  const originOrReferer =
    request.headers.get("origin")?.trim() || request.headers.get("referer")?.trim();

  if (originOrReferer) {
    try {
      const sourceHost = new URL(originOrReferer).host.toLowerCase();

      if (sourceHost !== resolveExpectedHost(request)) {
        return csrfForbidden("Origin mismatch on state-changing request.");
      }
    } catch {
      return csrfForbidden("Invalid origin header on state-changing request.");
    }
  } else if (process.env.NODE_ENV === "production" && (!secFetchSite || secFetchSite === "none")) {
    // L2 (SP4 §6.3, D-3): production denies a state-changing request with no browser provenance at
    // all. The provenance-less, allow-listed endpoints returned above.
    return csrfForbidden("Missing request provenance on state-changing request.");
  }

  return null;
}

function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const nonce = createNonce();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);

  const passThrough = () => NextResponse.next({ request: { headers: requestHeaders } });

  let response: NextResponse;

  if (
    process.env.NODE_ENV === "production" &&
    !HEALTH_PATHS.has(pathname) &&
    !edgeClientIp(request)
  ) {
    // L3 (SP4 §6.4, D-5): production sits behind Cloudflare, which always sets an edge IP; a request
    // without one did not traverse the edge. Health probes are exempt.
    response = NextResponse.json(
      {
        error: {
          code: "EDGE_UNTRUSTED",
          message: "Request did not arrive through the trusted edge.",
        },
      },
      { status: 403 },
    );
  } else if (pathname.startsWith("/api/")) {
    response = validateCsrf(request, pathname) ?? passThrough();
  } else if (isProtectedPath(pathname)) {
    response = await runAuthGate(request, passThrough);
  } else {
    response = passThrough();
  }

  const mode = resolveCspMode();

  if (mode !== "off") {
    response.headers.set(contentSecurityPolicyHeaderName(mode), buildContentSecurityPolicy(nonce));
  }

  return response;
}

async function runAuthGate(
  request: NextRequest,
  passThrough: () => NextResponse,
): Promise<NextResponse> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return redirectToAuth(request);
  }

  try {
    const claims = await verifyAccessTokenEdge(accessToken);
    const { pathname } = request.nextUrl;
    const isVerifyArea = pathname === "/auth/verify" || pathname.startsWith("/auth/verify/");

    // The gate: an unproven email is confined to the verify screen. The verify screen itself is
    // exempt, so the redirect cannot loop (2b §6.5).
    if (!claims.emailVerified && !isVerifyArea) {
      return redirectToVerify(request);
    }

    // The edge sees the JWT only — no revocation check. A token minted before a role grant lacks
    // `admin` for up to the 15-minute access-token TTL; the server-side gate stays authoritative.
    const isAdminArea =
      pathname === "/admin" ||
      pathname.startsWith("/admin/") ||
      pathname === "/admin-console" ||
      pathname.startsWith("/admin-console/");

    if (isAdminArea && !claims.roles.includes("admin")) {
      return redirectToAuth(request);
    }

    return passThrough();
  } catch {
    return redirectToAuth(request);
  }
}

/** A top-level navigation that arrived from another site (2d §6.6) — its Strict cookies are absent. */
function isCrossSiteNavigation(request: NextRequest): boolean {
  return request.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site";
}

function redirectToAuth(request: NextRequest) {
  const url = request.nextUrl.clone();
  const next = `${url.pathname}${url.search}`;

  // With `SameSite=Strict` on every auth cookie, a top-level cross-site deep link arrives without
  // them. Route it through the same-site bounce hop so the follow-up navigation presents the cookie;
  // `/auth/bounce` is not a protected path, so the catch-all matcher passes it through and it cannot
  // loop (2d §6.6, SP4 §6.1).
  if (isCrossSiteNavigation(request)) {
    const bounceUrl = new URL("/auth/bounce", url.origin);
    bounceUrl.searchParams.set("next", next);
    return NextResponse.redirect(bounceUrl);
  }

  const authUrl = new URL("/auth", url.origin);
  authUrl.searchParams.set("next", next);

  return NextResponse.redirect(authUrl);
}

function redirectToVerify(request: NextRequest) {
  const url = request.nextUrl.clone();
  const verifyUrl = new URL("/auth/verify", url.origin);

  verifyUrl.searchParams.set("next", `${url.pathname}${url.search}`);

  return NextResponse.redirect(verifyUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|map|txt|woff|woff2)$).*)",
  ],
};
```

`app/layout.tsx` is **not** changed — see the recorded clarification at the top of this plan.

### Step 4 — Run to pass

```bash
npx vitest run tests/integration/auth-middleware.test.ts tests/integration/auth-bounce.test.ts tests/integration/post-merge-stabilization.test.tsx
```

Expected: green — the auth gate and bounce hops behave as before; the new edge-IP, CSRF, and CSP
cases pass; and the `post-merge-stabilization` CSRF harness (running under `NODE_ENV=test`, so the
production-gated rules stay inert) still returns 403/403/200.

### Step 5 — Commit

```bash
git add middleware.ts tests/integration/auth-middleware.test.ts tests/integration/auth-bounce.test.ts
git commit -m "feat(platform): restructure the middleware into CSP + edge-IP + CSRF layers (SP4 L1/L2/L3)"
```

---

## Task 10 — Docs & env: CSP_MODE, media-host contract

Owner: `code-implementer`. Files: `.env.example`, `docs/configuration.md`; create
`docs/security/media-delivery-hardening.md`.

Depends on: nothing (documents Tasks 1 and 9).

### Step 1 — Write the failing test

There is no automated test for docs or `.env.example`; `scripts/check-env-parity.mjs` is run manually
with the Doppler CLI. The verifiable outcome is recorded in Step 4.

### Step 2 — Run and watch it fail

```bash
npm run env:check -- dev
```

Expected (without a Doppler login this fails on access, which is fine): after Step 3 the `.env.example`
key `CSP_MODE` is present, so a Doppler config missing it is reported as `missing CSP_MODE`. Skip this
step if the Doppler CLI is unavailable.

### Step 3 — Implement

**3a.** In `.env.example`, insert after the `NEXT_PUBLIC_CDN_BASE_URL=` line (currently line 83):

```bash
# Content-Security-Policy posture for the edge middleware: off | report-only | enforce.
# Defaults to report-only (observe violations, block nothing); promote to enforce once
# POST /api/csp-report logs a clean report for the full navigation set.
CSP_MODE=report-only
```

**3b.** In `docs/configuration.md`, insert a new section after `### R2_PUBLIC_BASE_URL` (currently
ending at line 262) and before `### MEMBERSHIP_PAYMENT_PROVIDER`:

```markdown
### `CSP_MODE`

- controls the Content-Security-Policy the edge middleware attaches to every document response:
  `off` (emit nothing), `report-only` (emit `Content-Security-Policy-Report-Only`, block nothing), or
  `enforce` (emit `Content-Security-Policy`, block violations)
- default: `report-only`; any other value falls back to `report-only`
- the policy is nonce-based (`script-src 'self' 'nonce-…' 'strict-dynamic'`) and reports violations
  to `POST /api/csp-report`
- the media origins in the policy come from `R2_PUBLIC_BASE_URL` (plus the QA media host
  `https://media-qa.okkhor.io`) and the R2 S3 endpoint from `R2_ACCOUNT_ID`
- promote to `enforce` only after `/api/csp-report` shows a clean report for the full navigation set
```

**3c.** Create `docs/security/media-delivery-hardening.md`:

```markdown
# Media delivery hardening (operator contract)

`ADR-003` keeps the application out of the byte path: media bytes go browser ↔ object storage through
presigned URLs, and the application only signs URLs and verifies object metadata. Delivery of an
uploaded object is therefore governed by the object store and the CDN in front of it, not by the
application. This document records the response-header contract the Okkhor media host must be
configured with so a mislabelled upload cannot execute in the media origin (SP4 §6.8, L11).

## What the application already does (code)

- **`Content-Disposition` per object.** `contentDispositionFor(kind, filename)` in
  `src/modules/media/domain/media-state.ts` returns `inline; filename="…"` for `image`/`video` and
  `attachment; filename="…"` for `document`/`archive`/`other`. The value is bound into the
  SigV4-signed `PUT` (`content-disposition` joins the signed-header set), so the browser uploads it
  and the stored object carries it. A browser that fetches the object directly is therefore told to
  download a document/archive rather than render it.
- **Declared-type blocklist.** `createBatch` refuses `text/html`, `application/xhtml+xml`,
  `image/svg+xml`, `application/javascript`, and `text/javascript` (and the matching extensions) at
  ingestion, and the declared `Content-Type` is stored with the object.

## What the operator must configure (infrastructure)

The media host (`R2_PUBLIC_BASE_URL`, e.g. `https://media.okkhor.io`) is fronted by Cloudflare. On
that host, set these response headers so the browser never sniffs or renders active content:

- `X-Content-Type-Options: nosniff` — forbid MIME sniffing, so a mislabelled `Content-Type` cannot be
  reinterpreted as HTML/JS.
- `Content-Security-Policy: default-src 'none'; sandbox` — a maximally restrictive policy for the
  media origin: nothing loads, and `sandbox` places any accidentally-rendered document in an opaque
  origin with no scripting, forms, popups, or same-origin access.

`nosniff` is the media-host counterpart of the header the application's own document responses
already carry (`next.config.ts`). `Content-Disposition` is **not** set by the CDN; it is the object's
stored metadata, written through the presigned upload.

## Why not verify bytes in the application

Verifying magic bytes on completion would re-introduce the application into the upload byte path
that `ADR-003` deliberately keeps out (and was explicitly deferred — SP4 §3). Delivery hardening plus
the declared-type blocklist close the practical risk for an admin-only ingestion surface.
```

### Step 4 — Run to pass

```bash
git diff --stat .env.example docs/configuration.md docs/security/media-delivery-hardening.md
```

Expected: `.env.example` shows the added `CSP_MODE=report-only` line, `docs/configuration.md` shows
the new `### CSP_MODE` section, and the new security doc is present. Confirm `CSP_MODE` appears in
`.env.example` with a non-blank default so `check-env-parity` reports it as a key to set.

### Step 5 — Commit

```bash
git add .env.example docs/configuration.md docs/security/media-delivery-hardening.md
git commit -m "docs(security): document CSP_MODE and the media-host delivery contract (SP4)"
```

---

## Task 11 — Final verification gate

Owner: `code-implementer`. Files: none.

Depends on: all.

### Step 1 — Full static + unit gate

```bash
npm run typecheck && npm run lint && npm test
```

Expected: `tsc --noEmit` clean, `eslint .` clean, and the full vitest suite green — including the new
`tests/unit/content-security-policy.test.ts`, `tests/unit/auth-hash.test.ts` and
`tests/integration/csp-report.test.ts`; the extended `tests/unit/auth-http.test.ts`,
`tests/unit/content-authoring.test.ts`, `tests/unit/media.test.ts`, `tests/unit/episodes.test.ts`,
`tests/integration/auth-middleware.test.ts` and `tests/integration/auth-bounce.test.ts`; and the
unchanged `tests/integration/post-merge-stabilization.test.tsx` and
`tests/integration/media-routes.test.ts`.

### Step 2 — The Postgres suite

SP4 adds no migration and no repository change, so this is a regression check:

```bash
npm run test:postgres
```

Expected: green where `DATABASE_URL` is set; the suite auto-skips when it is not.

### Step 3 — Resolve residues

If Steps 1–2 surface failures, fix them and re-run the focused file list from the owning task before
re-running the full gate. Commit any residue fix as a follow-up of the task that owned the file.

### Step 4 — Grep checks

Confirm the surface is complete and nothing leaked out of scope:

```bash
grep -rn "CSP_MODE\|content-security-policy" src app middleware.ts .env.example docs/configuration.md | sort
grep -rn "contentDisposition\|content-disposition" src app | sort
grep -rn "constantTimeEqualsHex\|timingSafeEqual" src | sort
grep -rn "grantPublishingPermissionSchema\|grantPublishingPermission" src app | sort
grep -rn "x-forwarded-for" src middleware.ts | sort
grep -rni "TBD\|TODO\|FIXME" docs/plans/2026-12-04-input-transport-hardening.md
```

Expected:
- `CSP_MODE` / `content-security-policy` appear in `content-security-policy.ts`, `middleware.ts`,
  `.env.example`, and `docs/configuration.md` — and nowhere else.
- `contentDisposition` / `content-disposition` appear in `media-types.ts`, `media-state.ts`,
  `sigv4.ts`, `r2-object-store.ts`, `media-service.ts`, and `bulk-upload-workbench.tsx`.
- `constantTimeEqualsHex` appears only in `auth-hash.ts` and `auth-service.ts`;
  `timingSafeEqual` only in `auth-hash.ts`.
- `grantPublishingPermission` is defined in `episode-service.ts` and referenced by the route and the
  unit test; `grantPublishingPermissionSchema` only in `episode-schemas.ts` and `episode-service.ts`.
- `x-forwarded-for` no longer appears in `src/` or `middleware.ts`.
- The placeholder grep prints nothing.

### Step 5 — Commit

```bash
git commit --allow-empty -m "chore: finish identity-hardening sub-phase SP4 (input & transport hardening)"
```

---

## Acceptance criteria (EARS)

- Every document response carries a restrictive CSP: when `CSP_MODE` is unset it emits
  `Content-Security-Policy-Report-Only`; when set to `enforce` it emits `Content-Security-Policy`;
  when `off` it emits neither. *(Task 1, 9)*
- The policy is nonce-bound (`script-src 'self' 'nonce-…' 'strict-dynamic'`), refuses `object-src`,
  pins `base-uri`/`frame-ancestors`/`form-action` to `'self'`, and reports to `/api/csp-report`.
  *(Task 1, 9)*
- The media CDN origins and the R2 S3 endpoint are added to the policy only when their environment
  variables are set, and are de-duplicated. *(Task 1)*
- When CSP reporting is on, a violation POST to `/api/csp-report` is accepted in either the legacy
  `{ "csp-report": … }` or the Reporting-API array shape, logged once, and always answered `204`,
  even for a malformed or oversized body. *(Task 8)*
- While `NODE_ENV=production`, a state-changing `/api/*` request with no `Origin`, no `Referer`, and
  a missing/`none` `Sec-Fetch-Site` is rejected `403 CSRF_FORBIDDEN`, except `POST` to
  `/api/payments/webhooks/*` and `/api/csp-report`. *(Task 9)*
- The pre-existing cross-site and host-mismatch CSRF checks stay active in every environment.
  *(Task 9)*
- While `NODE_ENV=production`, a request that reaches the app without `cf-connecting-ip` or
  `x-real-ip` is rejected `403 EDGE_UNTRUSTED`, except `GET /api/health` and
  `GET /api/health/ready`. *(Task 9)*
- `getClientIdentifier` returns `cf-connecting-ip`, then `x-real-ip`, then `"unknown"`, and never
  reads `x-forwarded-for`. *(Task 3)*
- The middleware matches every non-static route (a single catch-all, excluding `_next/static`,
  `_next/image`, `favicon.ico`, and the static-file extensions), while the access-token →
  email-verified → admin gates apply only to the protected-path list; public documents and
  `/auth/bounce` pass through. *(Task 9)*
- Every credential-digest comparison (refresh token and the three verification codes) uses
  `constantTimeEqualsHex`; the password-reset lookup is unchanged. *(Task 2)*
- When the episode publisher route receives a body without a usable `userId`, the service rejects it
  with `EPISODE_VALIDATION_FAILED` (400); a valid grant is still `EPISODE_FORBIDDEN` (403) for a
  non-admin and records the publisher for an admin. *(Task 4)*
- Each tag is capped at 50 characters and the tag list at 20 in both the content and the media
  schemas. *(Task 5)*
- Each upload ticket carries a `Content-Disposition` that is `inline` for image/video and
  `attachment` for document/archive/other; the value is bound into the SigV4 signed headers and sent
  by the workbench on the `PUT`, alongside the signed `content-type`. *(Task 6, 7)*
- `docs/security/media-delivery-hardening.md` records the media host's required `nosniff` and
  `default-src 'none'; sandbox` headers, `CSP_MODE` is documented in `docs/configuration.md`, and it
  is present in `.env.example`. *(Task 10)*
- The full gate — `npm run typecheck && npm run lint && npm test`, plus `npm run test:postgres` —
  passes on the completed slice. *(Task 11)*

## Out-of-scope follow-ups (separate plans)

- **Deferred within SP4** — magic-byte/content sniffing of uploaded media; a CSRF token /
  double-submit scheme; CSP enforcement by default; a violation dashboard or metrics pipeline;
  per-request nonces for `_next/*` static assets.
- **Deferred, unassigned** — **L5** (rate-limiter fail-open), **L12** (password policy), **L10**
  (contact-ownership verification), **L6/L7** (RLS predicates).
- **Parent-spec follow-ups** — discipline catalog (**SP3**).
