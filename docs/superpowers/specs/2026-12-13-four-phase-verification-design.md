# Okkhor — Four-Phase Verification & Gap-Closure

**Date:** 2026-12-13
**Status:** Draft for review
**Author:** brainstorming session (user-directed)
**Related:** [ROADMAP.md](../../ROADMAP.md), [SECURITY_REMEDIATION_REPORT.md](../../../SECURITY_REMEDIATION_REPORT.md), [ADR_IMPLEMENTATION_GAP_AUDIT.md](../../../ADR_IMPLEMENTATION_GAP_AUDIT.md), [media-delivery-hardening.md](../../security/media-delivery-hardening.md), [ADR-011](../../adr/ADR-011-adopt-application-layer-authorization.md), [user-stories-design.md](2026-12-12-user-stories-design.md)
**Scope:** A sequential, phase-gated programme that (1) finalizes and validates authentication, (2) verifies complete admin CRUD, (3) audits and closes the database-layer debt, and (4) validates the CDN edge — each phase confirmed before the next begins.

---

## 1. Context

The governing request is a four-phase roadmap: finalize auth → implement/test admin CRUD → implement/optimize/document the DB layer → integrate/configure/test the CDN, "for each phase, conduct comprehensive unit testing, integration testing, and end-to-end testing, document all implementation details, and confirm successful completion of each milestone before advancing."

Context exploration (step 1 of brainstorming) establishes a material fact: the four areas are **already implemented and largely tested**. [ROADMAP.md](../../ROADMAP.md) states the product is *"code complete for phase-one paid launch — remaining work is configuration, one merchant account, and the production deploy."* Concretely:

| Phase | Implementation in tree | Tests in tree |
|---|---|---|
| Auth | `src/modules/identity/**`; member/admin/owner portals; step-up; device trust; staff scopes | ~50 `tests/unit/auth-*` + `tests/integration/auth-*` (login, stepup, owner-routes, reset, refresh-reuse, jwt-audience, session-rotation, staff-contract) |
| Admin CRUD | 17 console modules; `app/api/admin/**`, `app/api/content/**`, `app/api/episodes/**` | `admin-*-page.test.tsx`, `admin-*-routes.test.ts`, `content-authoring-routes`, `episode-routes`, `content-audit-route` |
| DB layer | two-role model (ADR-011); 14 on-disk migrations; advisory locks; append-only audit tables | `tests/postgres/*` (rls-access-control, api-gate-matrix, membership-activation-concurrency, outbox, leader-lock, content-audit-immutability) |
| CDN | **`workers/media-edge` already implements the token + viewer-binding + token-free-cache-key Worker**; `workers/page-edge`; HLS broker; `scripts/sync-public-assets-to-r2.ts` | `tests/unit/platform/*`, `media-viewer-binding.test.ts`, `hls-*` |

**Therefore the correct posture is verify-first, close only proven gaps, and stand up the in-repo CDN Worker locally — not a rebuild.** This was confirmed with the user (answer: **"Hybrid"**, CDN depth: **"Local verify + build Worker in-repo"**).

### 1.1 Governing constraints (carried in force)

- **Tree stays green.** `npm run typecheck`, `npm run lint`, `npm test` must pass at every milestone. *"A task that leaves the tree red is not finished."*
- **No migrations authored without explicit instruction.** The `### Files` list governs any diff. The `20261205120000` identity-timestamp fix (D1) is **deploy-time** (L4), not a code task here.
- **Sequential gate.** Each phase's milestone is confirmed before the next phase starts (the user's explicit requirement).
- **No live infrastructure.** CDN work is local-only (wrangler dev / miniflare); no live Cloudflare provisioning or deploy.
- **E2E surface.** Live probes run through the `trae-remote-official:chrome-devtools` MCP against the dockerized Supabase stack (`http://localhost:3000`).

---

## 2. Decision log

| # | Decision | Choice |
|---|---|---|
| D1 | Posture | **Verify-first + gap-closure** ("hybrid") — no rebuild of working, tested code |
| D2 | Phase ordering | Strictly sequential, milestone-gated (auth → CRUD → DB → CDN) |
| D3 | Test depth per phase | Unit + integration + E2E (chrome-devtools against dockerized stack) |
| D4 | CDN scope | Local verification + build/validate the in-repo Worker; **no live Cloudflare** |
| D5 | Migrations | **None authored** without explicit instruction |
| D6 | Documentation | One milestone note per phase + this design doc |
| D7 | Red-tree rule | `typecheck` / `lint` / `test` green at every milestone |

---

## 3. Programme design

Each phase runs the same five-step loop:

1. **Audit** — enumerate the requirement's surfaces and map each to its implementation + test.
2. **Verify** — run the existing suites; add targeted unit/integration probes where a surface has no test.
3. **Close** — fix only gaps *proven* by the audit (no speculative changes).
4. **Document** — append a milestone note recording what was verified, what was closed, and the evidence.
5. **Gate** — confirm the phase's acceptance gate, then advance.

### 3.1 Phase 1 — Authentication (finalize & validate)

**Audit surfaces** (each mapped to its implementation + test):

- Flows: register, email verify, phone verify, login, refresh (rotation + reuse detection), logout, session list/revoke/revoke-all, password reset (request/confirm), login step-up (request/confirm), device trust + capacity, owner portal (login/refresh/logout/TOTP/enroll/recovery), admin TOTP + enroll, staff scope grants, portal isolation.
- Security protocols: JWT audience claim, EdDSA signing + JWKS, HttpOnly cookie contract (`okkhor_access`/`okkhor_refresh`/`okkhor_device`, owner variants), rate limiting, password-reset timing equalization, trusted-client-IP resolution, TOTP bypass gating.
- Access controls: `assertPortal` cross-portal refusal (`AUTH_INVALID_CREDENTIALS` 401), staff scope predicates, owner singleton.

**Verification:** run the existing auth suites; add an integration probe for any flow found without coverage.

**Gap to close (known):** `ADMIN_TOTP_BYPASS=true` is a dev-only affordance gated on `NODE_ENV !== production`. Add a test asserting it is **inert when `NODE_ENV=production`** so the bypass can never weaken production.

**Live E2E (chrome-devtools):** member sign-in, admin sign-in (`portal:"admin"`), owner sign-in, one step-up path, one device-trust path — against the dockerized stack.

**Gate:** every auth flow green in unit + integration + E2E; TOTP-bypass-inert test present; tree green.

### 3.2 Phase 2 — Admin CRUD

**Audit surfaces:** the 17 console nav entities (Overview, Users & Roles, Scholars, Content Review, Community, Episodes, Video Studio, Curriculum, Bulk Upload (R2), Payments Ledger, Membership Payments, Analytics, Communications, AI Summaries, Task Delegation, Permissions & RBAC, System Settings). For each entity that owns a mutating resource, verify **Create / Read / Update / Delete**, and for each mutation:

- **Permission check** — the correct `can*` predicate / scope, 403 on failure, 404 (not 403) for out-of-scope reads where the codebase's contract says so.
- **Input validation** — zod schema rejects malformed input with a 400 envelope.
- **Error handling** — consistent error `code` + HTTP status.
- **Audit logging** — a row in `content_audit_events` / `auth_admin_audit` (or the entity's audit table) for every mutation.

**Verification:** run `admin-*-page.test.tsx`, `admin-*-routes.test.ts`, `content-authoring-routes`, `episode-routes`; add a **CRUD matrix test** per entity where a verb is untested.

**Live E2E (chrome-devtools):** for one representative entity per domain, create → read → update → delete a throwaway record through the console, then clean it up (restoring the seed baseline).

**Gaps to close / record:**

- `correctPublishedNotes` (US-12.7) is an **unwired capability** — no route or UI invokes it. Decide: wire it, or document it as deferred. (Recommend: document as deferred unless wiring is trivial.)
- US-11.6 earnings wallet remains a placeholder — record, not necessarily close.

**Gate:** CRUD matrix green for all listed entities; audit rows written on mutation; tree green.

### 3.3 Phase 3 — Database layer

**Audit surfaces:** schema design; integrity constraints (memberships window check `ends > starts`, FKs, uniqueness); transactions (advisory locks, append-only audit, idempotency keys); connection management (two-role pool `DATABASE_URL`/`MIGRATION_DATABASE_URL`, leader lock); query optimization.

**Verification:** run `tests/postgres/*` with `DATABASE_URL` set; run `npm run db:verify:postgres`; re-audit the unused-index advisory (**D2**).

**Gap to close (real, code-level):** **D7** — seven list reads (`listByStatus`, `listEntries`, `listProductions`, `listUnits`, `listEvents`, `listWeeklyRoundupRecipients`, and the admin branch of `listItems`) stay unbounded because a `COUNT`/`SUM` is computed over them. Add **exact-aggregate repository methods** (`COUNT(*) … GROUP BY`, `SUM(amount) … GROUP BY status`) as their own methods, then bound the display lists on top of them.

**Document (do not author, per D5):** D1 (PRD apply is L4 deploy-time), D2 findings, D4 (`REPLICA_DATABASE_URL` placeholder).

**Gate:** `tests/postgres/*` green with a live DB; D7 closed or explicitly documented with rationale; tree green.

### 3.4 Phase 4 — CDN

**Audit surfaces:** caching rules; edge delivery; cache invalidation; static content (covers/brand via `resolveCdnAssetUrl` + `scripts/sync-public-assets-to-r2.ts`); dynamic content (HLS broker token seam).

**Verification:** `workers/media-edge/src/index.ts` exists and implements the contract — the gap is **direct tests for the `fetch` handler**: token accept/reject, expiry rejection, viewer binding (`M8`), token-free cache-key normalization, single-range handling, CORS with credentials, hardening headers, and 503 when the secret is unset. `media-viewer-binding.test.ts` covers the token helpers; add handler-level tests. Also run `workers/page-edge` routing/fail-open tests and the HLS broker tests.

**Net-new (per user's answer):** build + **locally** run/validate the Worker (wrangler dev / miniflare) proving validate → R2 → cache. **No live Cloudflare.**

**Gate:** Worker builds; handler tests green; broker CDN seam verified inert-by-default (falls back to direct presigned R2 GET when `MEDIA_CDN_BASE_URL`/`MEDIA_CDN_TOKEN_SECRET` are unset); tree green.

---

## 4. Deliverables

- This design doc (`docs/superpowers/specs/2026-12-13-four-phase-verification-design.md`).
- A milestone note per phase recording: surfaces audited, evidence (commands + results), gaps closed, gaps documented as deferred, and the gate result.
- New/extended tests where a surface lacked coverage: TOTP-bypass-inert; admin CRUD matrix entries; `media-edge` handler tests.
- D7 exact-aggregate repository methods + bounded list reads (Phase 3).

---

## 5. Acceptance criteria (programme-level)

1. All four phases executed in order, each gate confirmed before the next.
2. Every auth flow, admin CRUD verb, DB integrity/transaction property, and CDN caching/token behaviour has unit + integration coverage; the E2E critical paths pass via chrome-devtools against the dockerized stack.
3. `npm run typecheck`, `npm run lint`, `npm test` green at the close of every phase.
4. Each phase has a written milestone note; every audit finding is either closed or explicitly recorded as deferred with rationale.
5. No migration authored; no live infrastructure changed.

---

## 6. Out of scope

- Net-new product features beyond gap-closure (mobile/TV apps, phase-two scholar publishing).
- Live Cloudflare provisioning, R2 lifecycle/CORS operator configuration, and the L2/L3/L4 launch items (those are operator actions in [ROADMAP.md](../../ROADMAP.md)).
- Authoring migrations (D1/PRD apply is deploy-time).
