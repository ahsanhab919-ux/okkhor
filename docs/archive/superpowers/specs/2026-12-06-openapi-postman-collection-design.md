# OpenAPI → Postman Collection — Design

**Date:** 2026-12-06
**Status:** Implemented (collection generated, lint-clean, verified against local dev + QA)
**Guiding skills:** `brainstorming`, `postman/skills/api-engineer`, `postman/skills/api-documentation`
**Related:** [docs/architecture/api-contracts.md](../architecture/api-contracts.md), [ADR-011](../adr/ADR-011-adopt-application-layer-authorization.md)

## 1. Context

The request was to use OpenAPI specifications from the backend repository to generate a comprehensive
Postman collection so every endpoint, request parameter, and expected response schema is accurately
mapped for local verification.

Reconnaissance found **no OpenAPI specification anywhere in the repository** (`postman/specs/` was
empty; no `openapi.*` / `swagger.*` files). The API is a Next.js App Router modular monolith of
**~95 route files / 122 HTTP handlers**. Routes are thin — `resolveActor(request) → parse JSON →
application service → xxxJson(payload)` — and only 2 of ~95 route files use Zod at the edge
(`content/items/summarize-on-submit.ts`, `admin/users/[id]/roles/route.ts`). Input/output types live
in module domains (`RegistrationInput`, `CreateSessionInput`, `UpdateSessionInput`, …).

Because the contract does not exist as a machine-readable artifact, the work cannot be a pure
"import spec → Postman". The spec must be **authored from the source of truth** (route handlers +
domain types), then the collection generated from it.

## 2. Decisions

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | **Spec-first, generated collection** (not collection-first, not runtime instrumentation) | The OpenAPI document is the single reviewable contract; the collection is a deterministic projection of it. Instrumenting handlers to emit a spec was rejected as a much larger, riskier change to production code. |
| D2 | **Author the spec from source**, grounded in real handlers + domain types | No spec exists to import. Every shape is derived from the actual route/service types; nothing is fabricated. |
| D3 | **Per-module fragments + a merge script**, not one 122-operation file | Keeps each domain independently lintable and reviewable; mirrors the repo's module boundaries. |
| D4 | **Commit the fragments, the merged spec, and the generated collection** | api-engineer §6: keep specs/collections/environments in local files for Git so contract + tests + mocks are reviewed together. |
| D5 | **Local dev is the default `baseUrl`** (`http://localhost:3000`) | The stated purpose is local verification; QA is documented as a second server. |
| D6 | **Cookie auth mapped through a `Cookie` header**, via an idempotent post-process step | `postman spec generate collection` maps an `apiKey`/`in: cookie` scheme to Postman API-Key auth with `in: header` (Postman's API-Key auth supports only header/query — never cookies). The backend authenticates from the HttpOnly `okkhor_access` cookie, so the generator's default output would never authenticate. |

## 3. Architecture — the pipeline

```
postman/specs/_fragments/*.yaml          (authored, per-module, independently lintable)
        │  node scripts/build-openapi-spec.mjs
        ▼
postman/specs/okkhor-api.openapi.yaml    (merged OpenAPI 3.1 contract)
        │  postman spec lint --issueType=syntax   → "No issues found."
        │  postman spec generate collection -n "Okkhor API (generated)"
        ▼
postman/collections/Okkhor API (generated)/   (Git-native v3 request files + examples)
        │  node scripts/postprocess-collection.mjs   (cookie-auth fix, idempotent)
        │  postman collection lint                    → "No issues found."
        ▼
local verification:  postman collection run ... -i "api/health"
```

### Fragments (authoring source)

| File | Tags | Paths | Ops | Schemas |
|------|------|------:|----:|--------:|
| `00-shared.yaml` | — (foundation) | 0 | 0 | 1 (`ErrorEnvelope`) |
| `10-health.yaml` | Health | 2 | 2 | 2 |
| `20-auth-account.yaml` | Auth, Account | 24 | 26 | 45 |
| `30-content-media.yaml` | Content, Episodes, Archive, Search, Library, Media, Playback, Stream, Watch | 26 | 34 | 50 |
| `40-community-comms.yaml` | Community, Communications, Notifications, Feedback, Analytics, Institutional, Platform | 20 | 23 | 53 |
| `50-admin-platform.yaml` | Admin, Verification, Sessions, OperationalCalendar, Payments, Curriculum, Video, Membership, Settings | 21 | 37 | 68 |
| **Merged** | 29 tags | **93** | **122** | **219** |

`00-shared.yaml` carries the foundation: `openapi: 3.1.0`, servers, global
`security: [{ accessTokenCookie: [] }]`, all 29 tags, the `accessTokenCookie` security scheme
(`type: apiKey`, `in: cookie`, `name: okkhor_access`), shared `parameters` (`Limit`, `Cursor`,
`PathId`), and the shared error `responses` (`ValidationFailed` 400, `Unauthorized` 401,
`Forbidden` 403, `NotFound` 404, `Conflict` 409, `TooManyRequests` 429, `ServerError` 500) — every
one a `$ref` to `ErrorEnvelope`.

### Contract conventions captured

- **Shared error envelope** `{ "error": { "code": string, "message": string } }` — status from the
  thrown error (`auth-http.ts` → `authErrorResponse`; `SyntaxError` → 400 `AUTH_VALIDATION_FAILED`,
  else 500 `AUTH_UNKNOWN`).
- **Auth cookie** `okkhor_access` (HttpOnly, SameSite=Strict, path `/`); refresh `okkhor_refresh`
  (path `/api/auth`); plus `okkhor_device`, `okkhor_stepup`, `okkhor_admin_totp`.
- **`AuthLoginResponse` is a `oneOf`** discriminated on `status`
  (`authenticated` / `step_up_required` / `totp_required` / `totp_enroll_required`).
- **Non-JSON media types are accurate:** HLS manifests return `application/vnd.apple.mpegurl`
  (200) / `text/plain` (errors); `GET /api/stream/events` returns `text/event-stream`.
- **Public reads use `security: []`:** `GET content/items`, `GET episodes`, archive/search, HLS
  manifests, `POST /api/csp-report` (204), `POST /api/institutional-inquiries` (201),
  `POST /api/analytics/events` (202), `POST /api/payments/webhooks/{provider}` (external callback).
- **`GET /api/payments/webhooks/{provider}`** is documented as a 303 browser redirect (bKash
  `callbackURL`) / 405 — not a hub challenge handshake.
- **Opaque payloads** are the only permissive shapes and are called out explicitly:
  CSP report body, analytics property bag, `application/reports+json` array, provider webhook body,
  `AdminAuditRecord.metadata`, and the plain-string 405 body.

## 4. The auth-mapping fix (D6)

Generator output (wrong for this API):

```yaml
auth:
  - type: apikey
    name: apikey auth
    credentials: { key: okkhor_access, value: "{{apiKey}}", in: header }
```

`scripts/postprocess-collection.mjs` rewrites the collection-level auth block (which every request
inherits) to:

```yaml
auth:
  - type: apikey
    name: Session cookie (okkhor_access)
    credentials: { key: Cookie, value: "okkhor_access={{apiKey}}", in: header }
```

i.e. send `Cookie: okkhor_access=<value>` as a real cookie. The step is idempotent and must run after
each `spec generate collection`. Set the collection variable `apiKey` to a session token, or run the
`Register`/`Sign in` request first and copy the `okkhor_access` value.

## 5. Verification

| Check | Result |
|-------|--------|
| `node scripts/build-openapi-spec.mjs` | `93 paths, 122 operations, 219 schemas` |
| `postman spec lint … --issueType=syntax` | `No issues found.` |
| `postman spec generate collection` | 122 requests written |
| `postman collection lint` | `Scanned: 122 | Errors: 0 | Warnings: 0` |
| Local run `-i "api/health"` (`http://localhost:3000`) | `GET /api/health` → **200** `{status:"ok"}`; `GET /api/health/ready` → **503** `{status:"not_ready",database:"unreachable",delivery:"ok",checkedAt}` (documented shape; local Postgres is not running) |
| QA smoke collection (existing) | 8 requests / 11 assertions / 0 failed against `https://qa.okkhor.io` |
| Gates `lint` / `typecheck` / `test` / `build` | 0 errors / pass / 1470 passed (50 skipped) / success |

The readiness `503` is an environment prerequisite, not a collection defect: `.env.local` sets
`DATABASE_URL` but no reachable PostgreSQL is listening, which is exactly the documented not-ready
response.

## 6. Trade-offs and boundaries

- The merged spec **is committed** even though it is generated; it is the artifact tools consume and
  lets consumers read the contract without running the build. Regeneration is one command.
- The spec is **authored, not runtime-derived**, so it can drift from handlers. Mitigation: it is
  grounded in module domain types, and every fragment is lint-gated. A future enhancement could add a
  CI check that regenerates and diffs.
- The generated collection carries **no test assertions** (the generator emits examples only). The
  hand-authored `postman/collections/Okkhor API/` smoke collection remains the assertion-bearing
  suite; the generated collection is the broad, schema-accurate map.
- Only the shared `ErrorEnvelope` and negative responses are modelled centrally; per-module success
  schemas are named per domain.

## 7. Follow-ups

1. Optionally add a CI step that re-runs `build-openapi-spec.mjs` + `spec lint` to catch drift.
2. Optionally add a `.dataset.yaml` to drive the generated collection with a seeded account for
   authenticated local runs.
3. Extend the smoke collection's `afterResponse` assertions to the newly-documented modules.
