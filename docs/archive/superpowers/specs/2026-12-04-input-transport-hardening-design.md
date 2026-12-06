# Okkhor Identity Hardening (SP2) — Sub-phase SP4 Design: Input & Transport Hardening

- **Date:** 2026-12-04
- **Status:** Proposed — awaiting user review
- **Author:** brainstorming session (user-directed)
- **Scope:** sub-phase **SP4** of **SP2** — the transport/input hardening follow-ups the security
  audit flagged outside the primary authentication surface: **L1** (Content-Security-Policy), **L2**
  (strict CSRF), **L3** (trusted client IP), **L4** (constant-time hash compare), **L8** (zod on the
  publisher route), **L9** (tag length cap), and **L11** (media delivery hardening). Code changes are
  **not** part of this document; it is the design the SP4 implementation plan will follow.

> Parent spec: `docs/superpowers/specs/2026-12-04-identity-hardening-design.md` (§12 follow-ups)
> Predecessor sub-phase: `docs/superpowers/specs/2026-12-04-identity-hardening-2d-design.md` (2d — new-device step-up + session/token hardening; shipped)
> Source report: `docs/security/2026-12-04-security-audit-report.md` (findings **L1, L2, L3, L4, L8, L9, L11**)
> Model reference: OWASP Secure Headers / CSP (nonce + `strict-dynamic`), OWASP CSRF defence-in-depth, RFC 6265bis `Sec-Fetch-*`

## 1. Problem

Five low-severity findings sit in the request-input and response-transport layers. None is an
authentication bypass, but each is a defence-in-depth gap that the audit asks to close, and three of
them share one surface — the edge middleware:

- **L1 — no `Content-Security-Policy`.** `next.config.ts` emits `X-Content-Type-Options`,
  `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and HSTS, but **no CSP**
  (`next.config.ts:3-9`). React escapes by default and the platform renders community threads and
  research content, so CSP is the backstop against a future XSS sink.
- **L2 — CSRF allows requests with no provenance.** `middleware.ts` `validateSameOriginCsrf` rejects
  `Sec-Fetch-Site: cross-site` and rejects an `Origin`/`Referer` that mismatches the host, but when
  **both** are absent it returns `null` (allow). A browser cannot exploit this today
  (`SameSite=Strict` cookies + `Sec-Fetch-Site`), but it is a gap for non-browser clients
  (`middleware.ts:22-73`).
- **L3 — client identifier falls back to a spoofable hop.** `getClientIdentifier` prefers
  `cf-connecting-ip` then `x-real-ip`, otherwise takes the **rightmost** `x-forwarded-for` entry
  (`auth-http.ts:113-139`). Behind Cloudflare in production the edge header is trustworthy; the
  fallback is only as strong as the fronting proxy.
- **L4 — non-constant-time comparison of the refresh-token hash.** `session.refreshTokenHash !==
  hashOpaqueToken(refreshToken)` uses `!==` (`auth-service.ts:752`; the audit cites `:365` from before
  2d shifted the file). The same pattern is used for the three verification-code compares
  (`:520`, `:866`, `:958`). The values are SHA-256 digests of high-entropy tokens, so timing leakage
  is not practically exploitable — this is defence-in-depth.
- **L8 — the publisher route validates input manually.** `app/api/episodes/publishers/route.ts`
  hand-coerces `body.userId` to a trimmed string, while every other episode route passes the raw body
  to a service that parses it with a zod schema. Authorization is correctly enforced downstream, so
  this is a consistency/robustness gap.
- **L9 — tags have no per-tag length cap.** `tagsSchema = z.array(z.string().trim().min(1)).max(20)`
  bounds the **count** but not the length of each tag (`content-schemas.ts:11`, and independently
  `media-schemas.ts:8`). Every other string field in those modules is length-capped.
- **L11 — media `Content-Type` is client-declared and delivery is not hardened.** `createBatch`
  filters the **declared** type/filename against a blocklist and `completeAssetUpload` HEAD-verifies
  **size only**; object bytes are never inspected, and objects are delivered with whatever
  `Content-Disposition`/CSP the CDN applies by default (`media-service.ts:86-136,228`). Ingestion is
  admin-only (`canManageMedia`), so this is a hardening item — but the delivery path should be safe
  before media is ever writable by lower-privileged roles.

## 2. Goals

1. **L1 — CSP:** every document response carries a restrictive, nonce-based CSP. The policy is
   **report-only by default** (`CSP_MODE=report-only`), promoted to enforced (`CSP_MODE=enforce`) by
   an environment gate; violations are collected at `POST /api/csp-report`.
2. **L2 — strict CSRF:** in production, a state-changing `/api/*` request with **no** `Origin`, **no**
   `Referer`, and a missing/`none` `Sec-Fetch-Site` is **rejected** — deny-by-default — with an
   explicit allow-list for the endpoints that legitimately arrive without browser provenance.
3. **L3 — trusted client IP:** in production, a request that reaches the app without an
   edge-injected client IP (`cf-connecting-ip` / `x-real-ip`) is **rejected**; health probes are
   exempt, and `getClientIdentifier` drops the spoofable `x-forwarded-for` fallback.
4. **L4 — constant-time compare:** every hash comparison that guards a credential (refresh token,
   verification codes) uses `crypto.timingSafeEqual` over equal-length buffers.
5. **L8 — zod on the publisher route:** the route validates its body with a zod schema consistent
   with the other episode routes.
6. **L9 — tag length cap:** each tag is capped at 50 characters, in both the content and media
   schemas.
7. **L11 — media delivery hardening:** the declared content type is bound into the upload as object
   metadata, the stored object is given a **`Content-Disposition`** that is `inline` for
   image/video and `attachment` for everything else, and the required CDN/object-store response
   headers (`nosniff` + a restrictive CSP) are documented.

## 3. Non-goals (deferred)

- **Magic-byte / content sniffing of uploaded media.** The audit offers it as an option; the owner
  chose **delivery hardening only** ("Harden delivery only"). Reading bytes back to sniff them
  re-introduces the application into the upload path that `ADR-003` deliberately keeps out.
- **A CSRF token / double-submit cookie scheme.** L2's remediation offers "or require a CSRF token";
  `SameSite=Strict` on every auth cookie plus deny-by-default is sufficient here.
- **CSP enforcement on day one.** Report-only first; enforcement is a separate, env-gated flip after
  the collector shows a clean report.
- **A violation dashboard / metrics pipeline.** A structured log line and a counter answer every
  question this app will ask.
- **Per-request nonce for static assets.** Static `_next/*` output is excluded from the matcher.
- **L5 (rate-limiter fail-open), L12 (password policy), L10 (contact verification), L6/L7, SP3
  discipline catalog** — separate follow-ups, untouched here.

## 4. SP4 decisions log

| # | Decision | Rationale |
|---|----------|-----------|
| D-1 | **Nonce CSP, report-only first** (`CSP_MODE=report-only` default; `enforce` opt-in) | Owner-approved. Report-only lets the real policy be observed against a live app before anything can break; a nonce defeats `unsafe-inline` where hashes cannot enumerate the App Router's bootstrap scripts. |
| D-2 | **Env gate + report collector:** `CSP_MODE` ∈ `off \| report-only \| enforce`, and a new `POST /api/csp-report` route | Owner-approved. One switch flips the posture; the collector turns report-only into an actionable feed instead of a blind rollout. |
| D-3 | **Deny-by-default + allow-list for CSRF** | Owner-approved. Production-only, so local tooling and tests are unaffected; the allow-list names the two endpoints that must accept unauthenticated, provenance-less POSTs (see D-4). |
| D-4 | The allow-list is **`POST /api/payments/webhooks/*`** and **`POST /api/csp-report`** | The payment webhook is server-to-server, signature-verified, and carries no `Origin`; the CSP report is posted by the browser with `Content-Type: application/csp-report` (a CORS-"simple" type) and no `Origin`. A naive strict rule would 403 the payment callback. |
| D-5 | **Reject requests without an edge IP** in production; **health-exempt**; scope **middleware, global** | Owner-approved. Production sits behind Cloudflare, which always sets `cf-connecting-ip`; the only legitimate caller without it is a local/orchestrator health probe. |
| D-6 | `getClientIdentifier` **drops the XFF fallback** and returns the fixed sentinel `"unknown"` | If the middleware already rejects edge-less requests in production, the fallback is dead there anyway; removing it keeps a single trust decision (in the middleware) rather than two. |
| D-7 | **Harden delivery only** for L11 — bind the declared content type into the upload and set `Content-Disposition`; document the CDN headers | Owner-approved. No magic-byte verification (see §3); the app stays out of the byte path. |
| D-8 | `ContentDisposition` is **signature-bound** into the presigned `PUT` (a new signed header), and the browser must send it | The presigned URL already signs `content-type`; signing `content-disposition` too means the stored metadata cannot be tampered after the URL is minted. |
| D-9 | The middleware is **restructured once** into layers (edge-IP → CSRF → auth gate → CSP), and the **matcher is widened** to all non-static routes with an explicit **protected-path list** | L1 needs the middleware to see document routes it does not currently match; doing it as one restructure (rather than three disjoint edits) keeps the middleware readable and testable. Public pages stay public because the auth gate is scoped to the protected list, not the matcher. |
| D-10 | L4 and L8 are **in-scope edits**, not deferred | Both are small, self-contained, and were explicitly listed in the audit's SP4 set; folding them in closes the set in one reviewable gate. |

## 5. Threat model (SP4 scope)

- **XSS sink in rendered content (L1):** a nonce + `strict-dynamic` CSP blocks inline and third-party
  script injection that today would execute; `object-src 'none'`, `base-uri 'self'`, and
  `frame-ancestors 'self'` close the usual escalation gadgets.
- **Cross-site state change from a non-browser client (L2):** a crafted `POST /api/*` with no
  provenance is refused in production; the two server-to-server/collector endpoints are the only
  allow-listed exceptions and are individually safe (signature-verified / log-only).
- **IP-header spoofing to evade rate limits (L3):** a request that never traversed the edge is
  rejected, and the remaining identifier is read only from edge-injected headers, so a client cannot
  choose its own rate-limit key by padding `x-forwarded-for`.
- **Timing oracle on a credential digest (L4):** comparison time no longer varies with the position of
  the first differing byte.
- **Malformed publisher input (L8) / oversized tags (L9):** rejected at the boundary with a readable
  message, uniformly with the rest of the module.
- **Stored active content served from the CDN (L11):** a document/archive is served as an attachment,
  not rendered inline, and the CDN is configured to `nosniff` and to sandbox media responses, so a
  mislabelled object cannot execute in the media origin.
- **Recorded, not addressed:** a valid-but-remote request that *does* traverse the edge (Cloudflare is
  trusted by design); a compromised admin uploader (admin-only is the stated boundary); a CDN
  misconfiguration that drops the headers (documented as an operator contract, not code-enforced).

## 6. Design

### 6.1 Middleware restructure (the spine of L1 + L3, and touches L2)

The current `middleware.ts` has two disjoint branches and a 20-entry matcher that only covers the
protected app sections, `/api/:path*`, and `/auth/verify`. L1 needs the middleware to run on **every
non-static route** (to attach CSP to public documents), while the auth gate must stay scoped to the
protected sections. The matcher widens, and the branches are replaced by an ordered layer chain:

```
mint nonce
  → L3 edge-IP gate      (production, non-health: reject if no cf-connecting-ip / x-real-ip)
  → /api/*  ? L2 CSRF gate → pass through
  → protected path ? access-token gate → email-verified gate → admin gate → pass through
  → otherwise            → pass through
apply CSP header (per CSP_MODE) to whatever response was produced
```

- **Matcher (new):** a single negative-lookahead entry covering all pages and `/api/*`, excluding
  `_next/static`, `_next/image`, `favicon.ico`, and the static-file extensions
  (`.svg .png .jpg .jpeg .gif .webp .avif .ico .css .js .map .txt .woff .woff2`).
- **Protected-path list (new, module-level constant):** the current matcher entries **minus**
  `/api/:path*` — i.e. `/home /inbox /search /community /sessions /categories /scholar-verify
  /studio /admin /admin-console /library /notifications /profile /settings /feedback /scholar-os`,
  plus the exact `/auth/verify`. The access-token → email-verified → admin gates apply **only** to
  these; every other document route (the marketing/landing surface, `/auth`, `/auth/bounce`, `/`) is
  passed through with CSP attached.
- **Nonce plumbing:** the pass-through response is built with `NextResponse.next({ request: { headers:
  requestHeaders } })` where `requestHeaders` carries `x-nonce`; the root layout reads it via
  `headers()` and applies it to the scripts it renders, and Next.js propagates the nonce to its own
  bootstrap scripts. Reading `headers()` makes a route render **dynamically** — the documented
  trade-off of nonce-based CSP, accepted and mitigated by shipping in report-only first (§10).
- **Environment reads happen inside the handler**, not at module load, so a test can toggle
  `NODE_ENV`/`CSP_MODE`.

### 6.2 L1 — Content-Security-Policy (nonce, report-only first)

New `src/modules/platform/domain/content-security-policy.ts` owns the policy:

- `resolveCspMode(): "off" | "report-only" | "enforce"` — from `CSP_MODE`, defaulting to
  `report-only` (`off` disables emission entirely).
- `resolveCspOrigins()` — the media origins (`R2_PUBLIC_BASE_URL` and the QA host already allow-listed
  in `next.config.ts`) and the R2 S3 endpoint (`https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`),
  returned as a de-duplicated list; empty when unset.
- `buildContentSecurityPolicy(nonce: string): string` — the policy below, single-spaced.
- `contentSecurityPolicyHeaderName(mode)` — `Content-Security-Policy` (enforce) or
  `Content-Security-Policy-Report-Only` (report-only).

```
default-src 'self';
base-uri 'self';
object-src 'none';
frame-ancestors 'self';
form-action 'self';
script-src 'self' 'nonce-<nonce>' 'strict-dynamic';
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: <media-origins>;
media-src 'self' blob: <media-origins>;
worker-src 'self' blob:;
font-src 'self' data:;
connect-src 'self' <r2-s3-endpoint> <media-origins>;
frame-src 'self';
report-uri /api/csp-report
```

Notes:
- `'strict-dynamic'` lets the nonce'd Next.js bootstrap load the app's chunks; older browsers that
  ignore it fall back to `'self'`.
- `style-src 'unsafe-inline'` is a deliberate pragmatic allowance (Next/Tailwind can emit inline
  styles); report-only will show whether it can be tightened to a style nonce.
- `connect-src` must include the **R2 S3 endpoint** because the ingestion workbench `PUT`s bytes
  straight to the presigned storage URL (`bulk-upload-workbench.tsx`), and the **media CDN origin**
  for `next/image`/video reads.
- The `x-nonce` request header is set on every pass-through response; the policy is attached to
  **every** matched response (inert on non-document responses).

### 6.3 L2 — CSRF deny-by-default + allow-list

`validateCsrf(request)` keeps the two existing checks always-on (reject `Sec-Fetch-Site: cross-site`;
reject an `Origin`/`Referer` whose host does not match the resolved host) and adds, **in production
only**:

```
if method is safe (GET/HEAD/OPTIONS)                          → allow
if path is CSRF-exempt (allow-list)                           → allow
... existing cross-site + host-mismatch checks ...
if neither Origin nor Referer is present
   and (Sec-Fetch-Site is absent or "none")                   → 403 CSRF_FORBIDDEN
```

- **Allow-list (by prefix / exact):** `POST /api/payments/webhooks/` (prefix) and
  `/api/csp-report` (exact). These are checked **before** the deny rule so a signature-verified
  webhook or a browser violation report is never refused.
- **Dev/staging:** the new deny rule is inert (production-gated), so local tools, curl, and the
  existing tests keep working; the pre-existing cross-site and host-mismatch checks are unchanged.

### 6.4 L3 — trusted client IP

- A shared `edgeClientIp(request)` helper returns `cf-connecting-ip` → `x-real-ip` → `""`.
- **Middleware gate (production, global, health-exempt):** when the path is not `/api/health` or
  `/api/health/ready` and `edgeClientIp` is empty, respond `403` with code `EDGE_UNTRUSTED`. This runs
  before the CSRF and auth gates.
- **`getClientIdentifier` (`auth-http.ts`)** drops the `x-forwarded-for` branch: it returns
  `cf-connecting-ip` → `x-real-ip` → the fixed sentinel `"unknown"`. The middleware has already
  rejected the edge-less case in production, so the sentinel only ever surfaces in dev/test.
- This is the one behavioural change that could take a deployment offline if the edge header name is
  wrong; §10 makes the proxy contract explicit.

### 6.5 L4 — constant-time hash comparison

- Extend `src/modules/identity/domain/auth-hash.ts` with:

  ```
  constantTimeEqualsHex(a: string, b: string): boolean
    // decode both hex digests, reject on unequal length or empty, else crypto.timingSafeEqual
  ```

- Replace the four `===` / `!==` digest comparisons in `auth-service.ts`:
  - `:752` `session.refreshTokenHash` (the audit's L4),
  - `:520`, `:866`, `:958` the verification-code `record.codeHash` compares.
- `:1057` is a **lookup** (`getVerificationCodeByHash`) — a hash-map lookup, not a comparison; left
  as is.
- The helper stays in the node-runtime identity domain (imported only by `auth-service.ts`), matching
  the existing `hashOpaqueToken` convention; `stripe-provider.ts:90` already establishes the
  `timingSafeEqual` precedent in this codebase.

### 6.6 L8 — zod validation on the publisher route

- Add to `src/modules/episodes/domain/episode-schemas.ts`:
  `grantPublishingPermissionSchema = z.object({ userId: z.string().trim().min(1, "A userId is
  required.").max(200) })`.
- `grantPublishingPermission(actor, input: unknown)` parses `input` with
  `parseEpisodeSchema(grantPublishingPermissionSchema, input)` before its existing admin check — the
  same "route passes the raw body, the service validates" shape as `createEpisode` / `reviewEpisode`.
- `app/api/episodes/publishers/route.ts` drops the manual coercion and passes `await request.json()`
  straight through; a schema failure surfaces as the module's standard `EPISODE_VALIDATION_FAILED`
  400.
- `tests/unit/episodes.test.ts` calls at `:197` / `:202` change from a bare string to
  `{ userId: "learner-1" }`.

### 6.7 L9 — tag length cap

- `content-schemas.ts:11` and `media-schemas.ts:8` both become
  `z.array(z.string().trim().min(1).max(50, "A tag is too long.")).max(20, "Too many tags.")`.
- The two copies stay independent (they are module-local, matching the existing per-module schema
  style); no shared tag helper is introduced for one line each.

### 6.8 L11 — media delivery hardening

- **Port.** `PresignedUploadInput` (`media-types.ts`) and `PresignS3Input` (`sigv4.ts`) each gain an
  optional `contentDisposition?: string`. `presignS3Url` adds `content-disposition` to the canonical
  headers and to the `X-Amz-SignedHeaders` list when present (the signed-header set becomes
  `host`, `content-type;host`, `content-disposition;host`, or both).
- **Disposition rule (new, `media-state.ts`).** `contentDispositionFor(kind): string` returns
  `inline; filename="<safe>"` for `image` and `video`, and `attachment; filename="<safe>"` for
  `document`, `archive`, and `other`, reusing the existing filename sanitisation.
- **Service.** `issueUploadTicket` passes `contentDisposition: contentDispositionFor(asset.kind)`;
  `MediaUploadTicket` gains `contentDisposition` so the browser can send the **exact** signed header.
- **Client.** `bulk-upload-workbench.tsx` sends
  `fetch(ticket.uploadUrl, { method: "PUT", headers: { "content-disposition": ticket.contentDisposition,
  "content-type": file.type }, body: file })` — the request must carry precisely the headers the URL
  was signed for, or R2 rejects it.
- **Drivers.** The memory object store ignores the new field (it stores metadata only); the R2 store
  forwards it through `presign`.
- **Operator contract (new doc).** `docs/security/media-delivery-hardening.md` records the required
  Cloudflare/R2 bucket configuration for user-uploaded media: `X-Content-Type-Options: nosniff` and a
  restrictive `Content-Security-Policy: default-src 'none'; sandbox` on the media host, plus the note
  that the object's stored `Content-Disposition` (set by this change) governs inline-vs-download.

### 6.9 CSP report collector

New `app/api/csp-report/route.ts` (`runtime = "nodejs"`, `dynamic = "force-dynamic"`):

- Accepts `application/csp-report` (legacy `report-uri`, body `{ "csp-report": { … } }`) and
  `application/reports+json` (Reporting API, body is an array), tolerating either.
- Reads a **bounded** body (cap the raw length before parsing), extracts a small normalised subset
  (`document-uri`, `violated-directive` / `effective-directive`, `blocked-uri`), and writes one
  `console.warn("[security] csp_violation …")` line.
- Always answers `204`, never throws — a broken report must not page anyone, and CSP reporting must
  never feed back into an error the browser reports again.
- Exempt from L2 (it arrives with no `Origin`); still subject to L3 (it is posted by the browser
  through the edge).

### 6.10 Environment & config

| Variable | Values | Default | Effect |
|---|---|---|---|
| `CSP_MODE` | `off` \| `report-only` \| `enforce` | `report-only` | Policy emission; header name; report-only never blocks |
| `R2_PUBLIC_BASE_URL` | URL | — | Media CDN origin added to `img/media/connect-src` |
| `R2_ACCOUNT_ID` | string | — | Derives the R2 S3 endpoint for `connect-src` |

`process.env.NODE_ENV === "production"` gates L2's deny rule and L3's edge-IP gate. No new dependency
is added.

## 7. Failure & abuse matrix

| Endpoint / gate | Behaviour when its precondition is missing | Rationale |
|---|---|---|
| CSP (report-only) | policy emitted, nothing blocked | The collector is the signal; enforcement is a separate flip |
| CSP (enforce) | inline/3p script blocked; page still renders | nonce'd Next scripts always pass; report shows the gap first |
| L2 CSRF deny rule | production + no provenance → 403 | server-to-server endpoints allow-listed (D-4) |
| L3 edge-IP gate | production + no edge IP → 403, **health `/api/health`+`/ready` exempt** | orchestrator probes must reach the app |
| `/api/csp-report` | always 204; body length-capped | a report flood cannot wedge the app |
| `/api/payments/webhooks/*` | CSRF-exempt; signature still verified by the adapter | a naive strict rule would 403 the payment callback |
| `getClientIdentifier` | `"unknown"` when no edge header | the middleware already rejected that case in production |

There is **no new store** and **no new availability coupling**: every gate is a pure function of the
request headers, so nothing here can fail open due to a dependency outage.

## 8. Interfaces & file map

| Area | File | Change |
|------|------|--------|
| Middleware | `middleware.ts` | **restructure** into layers; widened negative-lookahead matcher; protected-path list; nonce + CSP emission; L2 deny rule + allow-list; L3 edge-IP gate |
| Platform | `src/modules/platform/domain/content-security-policy.ts` | **new** — CSP mode, origins, policy builder, header name |
| Route | `app/api/csp-report/route.ts` | **new** — CSP violation collector (204, log-only) |
| Identity | `src/modules/identity/api/auth-http.ts` | `getClientIdentifier` drops the XFF fallback |
| Identity | `src/modules/identity/domain/auth-hash.ts` | add `constantTimeEqualsHex` |
| Identity | `src/modules/identity/application/auth-service.ts` | constant-time compare at `:520 :752 :866 :958` |
| Episodes | `src/modules/episodes/domain/episode-schemas.ts` | add `grantPublishingPermissionSchema` |
| Episodes | `src/modules/episodes/application/episode-service.ts` | `grantPublishingPermission` parses its input |
| Episodes | `app/api/episodes/publishers/route.ts` | drop manual coercion; pass raw body |
| Content | `src/modules/content/domain/content-schemas.ts` | tag length `.max(50)` |
| Media | `src/modules/media/domain/media-schemas.ts` | tag length `.max(50)` |
| Media | `src/modules/media/domain/media-types.ts` | `PresignedUploadInput.contentDisposition?`; `MediaUploadTicket.contentDisposition` |
| Media | `src/modules/media/domain/media-state.ts` | `contentDispositionFor(kind)` |
| Media | `src/modules/media/infrastructure/sigv4.ts` | sign `content-disposition` when present |
| Media | `src/modules/media/infrastructure/r2-object-store.ts` | forward `contentDisposition` through `presign`/`presignPut` |
| Media | `src/modules/media/application/media-service.ts` | `issueUploadTicket` sets the disposition |
| Media | `src/modules/media/ui/bulk-upload-workbench.tsx` | send the signed `content-disposition` + `content-type` on the `PUT` |
| Layout | `app/layout.tsx` | read `x-nonce` and apply it to rendered scripts |
| Docs | `docs/security/media-delivery-hardening.md` | **new** — CDN/object-store response-header contract |
| Docs | `docs/configuration.md` | document `CSP_MODE` (+ the two R2 vars already listed) |
| Tests | `tests/integration/auth-middleware.test.ts` | update matcher assertions; add edge-IP + CSRF + CSP cases |

**Unchanged:** the auth gate logic itself (only its scoping condition moves to the protected list),
the cookie helpers, the notification channels, the R2 public-URL construction, `next.config.ts`'s
static headers (CSP is emitted by the middleware, not duplicated there).

## 9. Testing & verification

- `tests/unit/content-security-policy.test.ts` — **new**: `resolveCspMode` defaults to `report-only`;
  the policy contains the nonce, `'strict-dynamic'`, `object-src 'none'`, `base-uri 'self'`, the
  media/R2 origins when set, and `report-uri /api/csp-report`; the header **name** follows the mode.
- `tests/integration/auth-middleware.test.ts` — extend: the matcher covers `/`, `/auth`, `/api/*`, and
  the protected sections (assert **behaviour**, not the removed literal matcher strings); in
  production `NODE_ENV`, a provenance-less `POST /api/auth/login` is **403** while
  `POST /api/payments/webhooks/stripe` and `POST /api/csp-report` pass; a request with no edge IP in
  production is **403** except `/api/health` and `/api/health/ready`; a normal page response carries
  the report-only CSP header with a nonce; dev/test stays permissive.
- `tests/integration/csp-report.test.ts` — **new**: a `application/csp-report` body logs and returns
  **204**; an oversized body is bounded; a malformed body still returns 204.
- `tests/unit/auth-hash.test.ts` — **new**: `constantTimeEqualsHex` is `true` for equal digests,
  `false` for a differing digest, `false` for length mismatch, and `false` for an empty input.
- `tests/unit/auth-http.test.ts` — extend: `getClientIdentifier` returns `cf-connecting-ip` →
  `x-real-ip` → `"unknown"`, and **never** reads `x-forwarded-for`.
- `tests/unit/episodes.test.ts` — update the `grantPublishingPermission` calls at `:197`/`:202` to
  `{ userId: "learner-1" }`; add a case asserting a non-object / empty body →
  `EPISODE_VALIDATION_FAILED`.
- `tests/unit/content-authoring.test.ts` (content schema) and `tests/unit/media.test.ts` (media
  schema) — a 51-character tag is rejected; a 50-character tag is accepted.
- `tests/unit/object-store.test.ts` — the `sigv4` case asserts `content-disposition` joins the signed
  headers when present; `tests/unit/media.test.ts` — `issueUploadTicket` carries `inline` for
  image/video and `attachment` for document/archive/other.
- **Gate:** `npm run typecheck && npm run lint && npm test` all green. (`vitest` does not typecheck;
  `tsc --noEmit` is the real gate.)

## 10. Risks & rollout

- **L3 availability:** a wrong edge-header assumption 403s every production request. Mitigation:
  the header names are the ones Cloudflare already sets (`cf-connecting-ip`) and the values are
  currently *read* by `getClientIdentifier`, so they are known-good in production; the gate is
  health-exempt and is verified on staging before promotion. Recorded in the proxy contract.
- **CSP enforcement:** enforcing too early could block legitimate inline/third-party assets. Mitigation:
  **report-only is the default**; enforcement is an explicit `CSP_MODE=enforce` flip only after the
  collector shows a clean report for the full navigation set.
- **Dynamic rendering:** reading `x-nonce` in the root layout opts nonce'd routes out of static
  caching — the documented nonce-CSP trade-off. Accepted for this app's page set; if a hot public page
  regresses, it can be scoped out of the nonce path (a static route that carries CSP without a nonce
  is itself a later refinement).
- **L11 signed headers:** if the browser does not send exactly the signed `content-type` +
  `content-disposition`, R2 rejects the `PUT`. Mitigation: the ticket returns the disposition and the
  workbench sends both headers; covered by the upload-flow test.
- **Compensating assumption:** the change is internal, pre-launch, with no external consumers; ship
  directly on `development`. `CSP_MODE` is the only new rollout lever, and it defaults to the
  non-breaking value.

## 11. Deviations from the parent spec (recorded)

- **Parent §12 lists SP4 as "CSP, CSRF strictness, XFF, timing-safe compare, zod on the publisher
  route, tag length, media content-type (L1–L4, L8, L9, L11)."** Kept exactly; no widening.
- **The audit's L1 remediation suggests "nonces/hashes".** This design chooses **nonces** (D-1); the
  App Router's bootstrap scripts cannot be hash-enumerated practically.
- **The audit's L2 remediation offers "or require a CSRF token".** This design chooses deny-by-default
  + allow-list (D-3), sufficient given `SameSite=Strict` everywhere.
- **The audit's L11 remediation offers "verify magic bytes on completion".** This design does
  **delivery hardening only** (D-7, owner-approved), deliberately keeping the app out of the byte path.

## 12. Out of scope (next sub-phases / deferred)

- **SP3 — discipline catalog (I1):** the episodes `discipline` free-text field and its entity; separate
  sub-phase.
- **L12 — password policy:** min-8 → 12 and/or a breached-password (k-anonymity) check; decision D4,
  separate.
- **L5 — rate-limiter fail-open:** keep fail-open for reads, with an in-memory fallback or an alert;
  separate.
- **L10 — contact-ownership verification hardening** and **L6/L7 RLS predicates:** separate.
- **CSP enforcement by default / a violation dashboard:** follow-ups once the report-only collector
  has run in production.
