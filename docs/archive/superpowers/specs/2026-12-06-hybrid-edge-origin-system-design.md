# Hybrid Edge–Origin System — Cloudflare Worker + R2 Edge, VPS Origin

**Date:** 2026-12-06
**Status:** Proposed (design) — pending review
**Author:** brainstorming session (user-directed)
**Related:** [2026-12-02-ha-multi-node-production-design.md](./2026-12-02-ha-multi-node-production-design.md) (extends), [2026-12-06-outbound-resilience-command-design.md](./2026-12-06-outbound-resilience-command-design.md) (consumes), ADR-001 (modular monolith), ADR-003 (R2 for assets), ADR-004 (PostgreSQL), ADR-005 (Redis cache/ephemeral only), ADR-011 (application-layer authorization is authoritative)
**Scope:** define the public edge (a Cloudflare **Worker**) in front of a vertically-sized VPS **origin** that runs the existing Next.js app, with static assets and routing at the edge, and explicit requirements for authentication, REST vs GraphQL, payment integration, two-layer rate limiting, and database security — sized for **5,000–10,000 concurrent users** at low cost. This **extends** the HA spec (which owns the multi-node/tunnel/LB/managed-data decisions) rather than replacing it.

## 1. Problem

Today the public surface is terminated **inside** the VPS: `compose.yaml` runs `caddy` as the in-stack reverse proxy, and `middleware.ts` runs on the same box it is meant to protect. Consequences at scale:

- **Static bytes are served by the origin.** Every JS/CSS/font/image request burns origin CPU, sockets, and bandwidth that an edge should absorb for free.
- **Unauthenticated and abusive traffic reaches the origin.** The JWT gate and CSRF check in `middleware.ts` run *on the VPS*, so a bot flood or an expired-token storm still consumes origin capacity before being rejected.
- **The origin is a single point of failure** with no in-front filter, and the current stack assumes **exactly one** app process (see HA spec §1).
- **Rate limiting is auth-only.** `AUTH_RATE_LIMITS` in `src/modules/identity/application/auth-rate-limit.ts` covers login/register/refresh/etc., but there is **no general per-route limiter** — an authenticated client can hammer any read endpoint freely.

The goal is **low-cost, production-grade, and horizontally scalable to 5,000–10,000 concurrent users** without paying managed-PaaS prices or re-architecting the modular monolith.

## 2. Goals

1. A **Cloudflare Worker** is the public edge: it serves static assets (free), routes dynamic traffic to the origin, applies a coarse throttle, and rejects unauthorized requests early.
2. **Static assets never touch the origin** and never incur Worker request billing.
3. The **origin runs the existing Next.js app unchanged** (Node runtime) on a vertically-sized VPS, **horizontally expandable to N stateless replicas**.
4. **Authentication** is verified at the edge *and* authoritatively at the origin (ADR-011); the edge is a fast filter, not the authority.
5. **Rate limiting is two-layer**: coarse per-IP at the edge, fine per-user/per-route at the origin.
6. **REST is the sole public contract at launch**; GraphQL is deferred to a single narrow internal adapter.
7. **Payments terminate at the origin only**, idempotent, never retried.
8. **Database security** = application-layer authorization (ADR-011) + RLS defence-in-depth + transaction pooler + read replica.
9. **Cost scales sub-linearly** relative to the load and never requires the origin to serve static bytes.

## 3. Non-goals

- **Multi-region database writes** — unchanged from the HA spec; the managed primary is single-region.
- **A general GraphQL gateway** at launch (see §6.5) — one narrow adapter only, and only when a real view overfetches.
- **Replacing Cloudflare Tunnel + Load Balancer** — the HA spec owns connector/failover; this spec sits *in front* of it.
- **Cloudflare Mesh (ex-WARP Connector) in the request path** — it is a private/ops-plane connector, not a public-app edge (see §13).
- **Kubernetes / service mesh / autoscaling**, and **managed-PaaS (Vercel)** — still rejected (HA spec §3).
- **Redis-backed breaker/limit state at the edge** — the `redis` package is Node-only and Edge-runtime middleware cannot use it (§6.6); ADR-005 also forbids Redis as a source of truth.

## 4. Decisions log

| # | Decision | Chosen | Rationale |
|---|---|---|---|
| D1 | Edge compute | **Cloudflare Worker** in front of the origin | Absorbs static, filters bad traffic, routes — without a managed-PaaS bill |
| D2 | Edge auth | **Verify the session JWT at the Worker** — requires **HS256 → EdDSA** (asymmetric) | A Worker cannot verify an HMAC token without holding the signing secret; asymmetric lets it hold only a public key |
| D3 | Authority | **Origin stays authoritative** (ADR-011); the Worker is a filter | The edge is a fast path; every protected action is re-checked in the application layer |
| D4 | Origin topology | **N stateless replicas from day one**, vertically-sized VPS to start | Horizontal expandability without a rewrite; aligns with HA spec §6 |
| D5 | API contract | **REST for public + webhooks**; **GraphQL deferred** to one narrow internal adapter | A second contract adds a second auth path, limiter, and cache story for an unmeasured win |
| D6 | Static delivery | **Workers static assets (free)** for build output; **R2 custom domain** for media, **bypassing the Worker** | R2-through-Worker is a billed request; Assets is free and unlimited |
| D7 | Rate limiting | **Two-layer**: Worker/CF-Rate-Limit-Rules per-IP (coarse) + origin Redis per-user/route (fine) | Native edge rules are cheap; fine limits need Redis, which is origin-only |
| D8 | Payments | **Origin-only, idempotent, never retried** | Replaying a charge is a correctness bug; webhooks are CSRF-exempt and signature-verified |
| D9 | Database | **Transaction pooler** + **RLS via `SET LOCAL`** + **read replica** | Session state must survive pooling; RLS is defence-in-depth behind app auth |
| D10 | Cost posture | **Smart edge**, Workers Caching on, static free — edge JWT CPU ≈ $0 | Cost is a near-tie with "lite edge"; smart edge also protects the origin |

## 5. Current-state audit — what already helps, what blocks

**Already helps (reuse as-is):**

- **Stateless auth.** Sessions are JWT cookies verified with `jose` (`app/settings-session.ts`, `src/modules/identity/domain/auth-jwt.ts`); no server-side session store, so replicas share nothing for sessions.
- **Edge middleware already exists.** `middleware.ts` runs on the Edge runtime, verifies the access token for document routes (`runAuthGate` → `verifyAccessTokenEdge`), mints `x-request-id` + `x-nonce`, enforces CSRF (`validateCsrf`), and rejects non-edge traffic in production with `EDGE_UNTRUSTED` when `cf-connecting-ip`/`x-real-ip` is absent (health paths exempt). The logic is portable to a Worker.
- **Object storage is already external.** Media bytes live in R2 (`MEDIA_OBJECT_DRIVER=r2`, `src/modules/media/infrastructure/r2-object-store.ts`); no node needs a shared volume.
- **Health endpoint exists.** `app/api/health/ready/route.ts` returns `200`/`503` with a real `SELECT 1` — usable as the LB probe.
- **Uniform error envelope.** `{ error: { code, message, details?, requestId } }` with `REQUEST_ID_HEADER = "x-request-id"` — the Worker can mint and echo the same header.
- **Auth-scoped limiter exists.** `AUTH_RATE_LIMITS` (login/register/refresh/step-up/reset/verify/admin-TOTP) is Redis-backed with `onStoreFailure: "fail-closed"` — the pattern to generalize.

**Blocks the edge (must change):**

- **The token is symmetric (HS256).** `auth-jwt.ts` signs/verifies with the shared secret (`getAuthSecretKey()`); a Worker cannot verify without the secret. **EdDSA migration is required (D2).**
- **No general limiter.** Only auth scopes exist; there is no per-route/per-user limiter for the rest of the API.
- **`redis` is Node-only.** Fine-grained limits must live in route handlers / server code, **not** in Edge-runtime `middleware.ts`.
- **Static is served by the app.** No Workers Assets or R2 custom-domain delivery exists yet; `next.config.ts` emits security headers but static bytes still come from the origin.
- **`caddy` is in the stack.** The in-stack reverse proxy is redundant once Cloudflare + a Worker own the edge.

## 6. Target design

### 6.1 Topology

```
                         okkhor.io   (Cloudflare DNS · WAF · cache · Rate Limiting Rules)
                              │
                    ┌─────────▼──────────┐
                    │  Cloudflare Worker  │  ← public edge
                    │  · static assets    │    (Workers Assets = free, unlimited)
                    │  · JWKS verify      │    (EdDSA public key)
                    │  · coarse per-IP    │    (CF Rate Limiting Rules)
                    │  · routing          │
                    └───────┬──────┬─────┘
        static build output │      │ dynamic API + documents
        (Workers Assets)    │      │
                    ┌───────▼──┐   │
                    │   R2     │   │   media via R2 **custom domain** (bypasses the Worker)
                    └──────────┘   │
                                   │  Cloudflare Tunnel + Load Balancer (HA spec §6.5)
                                   │
                    ┌──────────────▼───────────────┐
                    │   VPS ORIGIN (vertically sized) │
                    │   N stateless Next.js replicas  │   Node runtime · HEALTHCHECK /api/health/ready
                    └───────┬──────────────┬─────────┘
                            │              │
            Postgres (pooler, RLS,  ·  Redis (rediss:// TLS)
            read replica)            ·  cache + ephemeral state (ADR-005)
```

The Worker is a **filter and offload**, not a second application. Every dynamic request still reaches the origin, where `middleware.ts` and the application layer re-enforce auth (ADR-011).

### 6.2 Edge — Cloudflare Worker

The Worker does exactly four things, in order:

1. **Serve static** — if the request matches the build-output asset map, serve from **Workers Assets** (free, unlimited; never billed as a Worker request).
2. **Verify the session JWT** — for routes carrying the access-token cookie, verify the **EdDSA** signature against the origin's published **JWKS** (public key only; cached in the Worker). On failure, return the standard error envelope (`401`, `UNAUTHORIZED` / `TOKEN_EXPIRED`) **without** touching the origin.
3. **Coarse throttle** — Cloudflare **Rate Limiting Rules** per IP (and per ASN) as the cheap first line; the Worker may add a small in-isolate counter for hot paths.
4. **Route** — forward dynamic traffic to the origin through the existing **Tunnel + Load Balancer**.

**Invariants:**

- The Worker **never** holds the signing secret — only the public JWKS.
- The Worker **never** is the authority: it does not read the database, does not make authorization decisions beyond "is this token well-formed and unexpired", and does not bypass the origin's `middleware.ts`.
- The Worker **mints or forwards** `x-request-id` so logs correlate end-to-end with the origin's envelope.

### 6.3 Static assets — Workers Assets + R2

| Asset class | Where it lives | Served by | Billing |
|---|---|---|---|
| Front-end build output (JS/CSS/fonts/HTML shells) | **Workers Assets** | The Worker's `assets` binding | **Free, unlimited** |
| Media / user uploads / large binaries | **R2** (`MEDIA_OBJECT_DRIVER=r2`) | **R2 custom domain** (Cloudflare cache in front) | R2 storage + $0 egress; **no Worker request** |
| Dynamic API responses (cacheable GETs) | Origin | Worker → origin, with **Workers Caching** | Billed request; cache hits cost **no CPU** |

**Why this ordering matters:** if media is served from R2 *through* the Worker (`env.BUCKET.get()`), every byte is a **billed Worker request**. At 10k concurrent (~907M monthly requests, 70% static) that is ~635M extra billed requests ≈ **+$190/mo** — nearly **3×** the whole edge bill. The rule is: **static and media never traverse the Worker.**

### 6.4 Authentication flows

**Algorithm migration (the load-bearing change).** Today `auth-jwt.ts` uses **HS256** (symmetric). To let the Worker verify while the secret stays at the origin:

1. **Sign with EdDSA (Ed25519)** at the origin using a private key; keep the current session cookie (`ACCESS_TOKEN_COOKIE`) and the 15-minute access-token TTL unchanged.
2. **Publish a JWKS** (`https://okkhor.io/.well-known/jwks.json`) containing the **public** key. Rotate by publishing two keys during overlap, then retiring the old one.
3. The **Worker verifies** the signature from **JWKS only** and checks `exp`/`nbf`/issuer/audience.
4. The **origin `middleware.ts` remains the second, authoritative gate** (ADR-011): a Worker-verified token is re-checked in the application layer for every protected action. `verifyAccessTokenEdge` is updated to the same EdDSA path.

**Flow summary:**

| Flow | Edge (Worker) | Origin |
|---|---|---|
| Public document (marketing, auth pages) | static or pass-through | renders |
| Protected document (`/home`, `/studio`, `/admin`, …) | JWT **verified** from JWKS; reject early on failure | `runAuthGate` re-checks; role assertions in the app layer |
| Auth endpoints (`/api/auth/*`) | **not** JWT-gated (no session yet); coarse per-IP throttle | `enforceAuthRateLimit(scope, identifier)` |
| Payments webhooks | **exempt** from CSRF; signature verified at origin | idempotent, origin-only (D8) |
| Everything else (`/api/*`) | coarse per-IP throttle; JWT verify when a cookie is present | fine limiter + app authorization |

**Fallback if the migration proves disruptive:** ship the Worker **without** JWT verification ("lite edge") and let the origin keep verifying. Cost and value are a near-tie (§7), so this is a safe degradation, not a compromise of security — the origin remains authoritative either way.

### 6.5 API contract — REST vs GraphQL

**Decision (D5): REST only at launch. GraphQL deferred.**

- **Public + third-party + webhooks → REST.** Stateless, natively cacheable at the edge, and already the contract (`docs/architecture/api-contracts.md`, OpenAPI/Postman collection). Payment webhooks and every integration stay REST.
- **GraphQL → deferred.** A GraphQL endpoint is a **second contract** with its own auth path, its own rate-limit surface, and a cache story the edge cannot reuse as easily. Okkhor's overfetching is bounded by server components; adopt GraphQL **only** when a specific internal view (e.g. a Scholar OS dashboard) demonstrably overfetches, and then as **one narrow adapter** — not a general gateway.

Rationale: at the current cost/scale target, REST + server-first rendering (ADR-002) already minimizes payloads; GraphQL's benefit is unmeasured while its cost is known. Revisit post-launch with data.

### 6.6 Rate limiting — two layers

| Layer | Where | Key | Mechanism | On store failure |
|---|---|---|---|---|
| **Coarse** | Cloudflare (Rate Limiting Rules + Worker) | IP / ASN | Native CF rules; tiny in-isolate counter for hot paths | Edge allows (Cloudflare native) |
| **Fine** | Origin route handlers / server code | user id, route, scope | **Redis** (ADR-005), mirroring `enforceAuthRateLimit` | **fail-closed** (matches `AUTH_RATE_LIMITS`) |

**Constraint:** the `redis` npm package is **Node-only**. Fine limits therefore live in `app/**` route handlers / server code using the existing `ephemeral-store.ts` client — **never** in Edge-runtime `middleware.ts`. Existing auth scopes (`AUTH_RATE_LIMITS`) stay as-is; a **general limiter** (per-user, per-route, per-plan) is added for the rest of the API.

### 6.7 Payment integration

- **Origin-only.** All three providers (`stripe`, `sslcommerz`, `bkash` via `payment-provider-selector.ts`) and their webhook handlers run at the origin; the Worker never processes a charge.
- **Webhooks are CSRF-exempt** (`middleware.ts` exempts `/api/payments/webhooks/`) and **signature-verified** (Stripe uses `createHmac`/`timingSafeEqual` over the webhook secret); add the equivalent check for SSLCommerz/bKash before any state change.
- **Idempotent, never retried** (D8). Provider calls are wrapped by the resilience command ([resilience spec](./2026-12-06-outbound-resilience-command-design.md)) to **fail fast** on a dead provider — the breaker's job is to stop hammering, **not** to replay a charge.
- On failure the user gets a **structured error**, never a silent degrade.

### 6.8 Origin tier — VPS + replicas

- **Vertically sized VPS** runs the existing standalone image (`output: "standalone"`, non-root, container `HEALTHCHECK`). Starting point: **4 vCPU / 8 GB**, sized to the measured concurrency.
- **N stateless replicas from day one** (D4). The app holds **no local session state** (JWT is stateless; Redis is external), so replicas are interchangeable. Scale by adding replicas up to VPS capacity, then by adding nodes (HA spec §6.2).
- The **recurring scheduler** must not double-run: adopt the HA spec's **Postgres advisory-lock leader** (HA spec §6.3); producer idempotency remains the second line of defence.
- The in-stack **`caddy`** is removed once Cloudflare + the Worker own the edge (TLS terminates at the edge; `next.config.ts` already emits the security headers).

### 6.9 Database security

- **Transaction pooler.** The runtime connects through a **transaction-mode** pooler (PgBouncer/Neon pooled endpoint). Because transaction pooling multiplexes sessions, **session-level state is forbidden**: RLS context must be set with **`SET LOCAL`** inside the transaction, never `SET` at session scope.
- **RLS is defence-in-depth, not the authority (ADR-011).** The application layer authorizes every action; RLS exists only to constrain the DB role the app connects as (the `okkhor_app` role — see `docs/configuration.md` §56 and `docs/runbooks/database-roles-and-rls.md`).
- **Read replica.** Reads that tolerate staleness (catalog, discovery, analytics) route to a read replica; **writes always go to the primary**. Replica use is opt-in per repository, never ambient.
- **Connection budget.** `DB_POOL_MAX ≈ 5` per replica (HA spec §8); N replicas × 5 must stay within the pooler's connection budget.

## 7. Cost model

Assumptions (transparent, **±20%**): peak rps ≈ concurrent × 0.1; ~35% duty cycle → ≈0.9M requests per rps-month; traffic mix **70% static / 30% dynamic**; JWT verify ≈ 0.5 ms CPU; 80% edge-cache hit on dynamic GETs; Workers Standard pricing (**10M requests + 30M CPU-ms included**, then $0.30/M requests and $0.02/M CPU-ms).

**Edge delta (Worker only — origin/DB unchanged):**

| Concurrent (peak rps) | Monthly req | Dynamic (30%) | Worker req cost | Worker CPU cost | **Edge total** |
|---|---|---|---|---|---|
| 500 (50) | 45M | 13.5M | $1.05 | $0 | **~$6** |
| 1,000 (100) | 91M | 27M | $5.10 | $0 | **~$10** |
| 2,500 (250) | 227M | 68M | $17.40 | $0 | **~$22** |
| 5,000 (500) | 454M | 136M | $37.80 | $0 | **~$43** |
| 10,000 (1,000) | 907M | 272M | $78.60 | $0 | **~$84** |
| 25,000 (2,500) | ~2.3B | 681M | $201 | $0.76 | **~$207** |

**Before vs after (totals; the DB dominates and is roughly constant):**

| Concurrent (peak rps) | Monthly req | Before (single box) | After (hybrid edge–origin) |
|---|---|---|---|
| 500 (50) | 45M | ~$35 | ~$45 |
| 1,000 (100) | 91M | ~$55 | ~$70 |
| 2,500 (250) | 227M | ~$95 | ~$115 |
| 5,000 (500) | 454M | ~$180 | ~$205 |
| 10,000 (1,000) | 907M | ~$400 (single-box SPOF) | ~$350 |
| 25,000 (2,500) | ~2.3B | infeasible on one box | ~$640 |

**Three takeaways:**

1. **The database dominates** (55–80% of the bill) and is roughly constant across designs — it is the floor, not the edge.
2. **The edge's real lever is static offload, not JWT.** Serving static free removes the biggest request class.
3. **"Lite edge" ≈ "smart edge" in cost** (edge JWT CPU ≈ $0). The choice is an engineering one (origin protection), not a cost one — hence D10.

## 8. Configuration (env deltas vs the HA spec)

| Variable | New production value | Notes |
|---|---|---|
| `AUTH_JWT_ALG` | `EdDSA` | Replaces `HS256`; signing private key lives only at the origin |
| `AUTH_JWT_PRIVATE_KEY` | Ed25519 private key (origin only) | **Never** shipped to the Worker |
| `AUTH_JWT_JWKS_URL` | `https://okkhor.io/.well-known/jwks.json` | Consumed by the Worker (public key only) |
| Worker binding: `ASSETS` | Workers static `assets` | Free, unlimited |
| R2 media custom domain | `<media>.okkhor.io` | **Bypasses** the Worker |
| Edge Rate Limiting Rules | per-IP coarse | Cloudflare native |
| (origin) general limiter | per-user/route, Redis | New; mirrors `AUTH_RATE_LIMITS` |

Unchanged from the HA spec: `DATABASE_URL` (pooled, TLS), `REDIS_URL` (`rediss://`), `EPHEMERAL_STORAGE_DRIVER=redis`, `CLOUDFLARE_TUNNEL_TOKEN`, observability vars.

## 9. Observability

- **Correlated request IDs.** The Worker forwards/mints `x-request-id`; origin logs and the error envelope carry the same id.
- **Edge metrics.** Worker request/CPU/cache-hit rates; CF Rate Limiting Rule hits; JWKS cache-hit and verify-failure counts.
- **Origin metrics/traces/errors.** Unchanged from the HA spec (OTel → Grafana Cloud, Sentry, uptime monitor).
- **Failover.** Cloudflare LB health checks on `GET /api/health/ready` drive failover; an external monitor alerts on public outage.

## 10. Work plan (waves — to be decomposed into tasks by `write-executable-plan`)

- **W0 — Close known gaps (edge-independent).** Execute the [resilience plan](../../plans/2026-12-06-outbound-resilience-command.md); add the **general origin rate limiter**; stand up the **transaction pooler** + `SET LOCAL` RLS discipline + **read replica**.
- **W1 — Edge scaffold (reversible).** Cloudflare Worker: routing + **static from Workers Assets** + CF Rate Limiting Rules; move build output to Assets and media to an **R2 custom domain** (bypass Worker).
- **W2 — Edge auth (highest effort/risk).** **HS256 → EdDSA**; publish **JWKS**; Worker verifies; update `verifyAccessTokenEdge`; origin remains the authoritative gate. Fallback: lite edge.
- **W3 — Origin scale-out.** N stateless replicas; Tunnel-per-node + Load Balancer; health probe; scheduler advisory-lock leader.
- **W4 — API surface (deferred).** REST stays; adopt a **single narrow GraphQL adapter** only if a real internal view overfetches.
- **W5 — Payments invariant.** Lock "origin-only, idempotent, never retried" into the spec + tests (mostly already true).

## 11. Acceptance (verification checklist)

1. **Static is free.** Front-end build output is served with `cf-cache-status`/Workers-Assets headers and generates **zero** Worker requests; media resolves via the R2 custom domain with no Worker in the path.
2. **Edge rejects unauthenticated early.** A request with a bad/expired token is `401` **without** reaching the origin (verified by origin logs showing no such request).
3. **JWKS works and rotates.** The Worker verifies from `.well-known/jwks.json`; a rotated key is honoured during overlap.
4. **Origin stays authoritative.** Bypassing the Worker (direct origin through the tunnel) still enforces auth and CSRF (ADR-011).
5. **Two-layer limits.** Per-IP limits trip at the edge; per-user/route limits trip at the origin and are **global across replicas**.
6. **Payments.** Webhooks are signature-verified, idempotent under replay, and never retried on provider failure.
7. **DB security.** RLS context is set with `SET LOCAL` inside a transaction; authorization decisions are made in the application layer; read replica is used only for read-eligible queries.
8. **Cost.** The edge delta matches §7 within ±20% at the measured traffic mix.
9. **Four gates.** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` all pass for any code change this spec implies.

## 12. Risks & rollback

- **EdDSA migration (highest).** Every in-flight HS256 token becomes invalid at cutover. Mitigation: dual-accept during overlap (verify both algorithms) until the 15-minute TTL drains, then drop HS256. Rollback = re-enable HS256 signing.
- **Two auth paths drift.** Edge and origin could disagree. Mitigation: the origin is authoritative (ADR-011); the edge is a pure filter; shared `verifyAccessTokenEdge` code path.
- **Static/media classification error.** Serving media through the Worker silently triples the edge bill (D6). Mitigation: the R2 custom domain is enforced by routing, not convention.
- **GraphQL creep.** A "narrow adapter" becoming a gateway. Mitigation: explicitly out of scope until a named view proves overfetching.
- **Zero-downtime schema changes.** Unchanged from the HA spec: expand/contract only.
- **Rollback.** The Worker is additive and reversible (remove the route → traffic returns to the origin). The EdDSA migration is the only irreversible-ish step and is protected by dual-accept.

## 13. Open questions / dependencies

- **Cloudflare plan** — Load Balancing and Rate Limiting Rules tiers; confirm before W1.
- **JWKS hosting** — `.well-known` on the origin vs a Worker-served static route; pick one (W2).
- **VPS sizing** — confirm the 4 vCPU / 8 GB starting point against measured concurrency (W3).
- **Cloudflare Mesh** — **not used in the request path**; recorded as a *deferred ops-plane option* only (portless SSH/DB-admin, private inter-node), gated on Cloudflare One plan cost.
- **GraphQL trigger** — name the specific view that would justify the adapter; until then it stays deferred.

## 14. Relationship to existing specs & plans

This spec **extends** [2026-12-02-ha-multi-node-production-design.md](./2026-12-02-ha-multi-node-production-design.md) (Tunnel + LB + managed data + scheduler leadership are inherited unchanged) and **consumes** [2026-12-06-outbound-resilience-command-design.md](./2026-12-06-outbound-resilience-command-design.md) (the payment/AI/email/SMS/R2 wrappers). It adds the **edge layer the HA spec did not specify**: the Worker, the Workers-Assets/R2 static split, the EdDSA edge-auth path, the two-layer rate limit, and the REST-vs-GraphQL decision.

During `write-executable-plan`, this spec, the HA spec, and the resilience plan should be reconciled into a **single executable path** with no contradictory tasks (the HA spec's §14 already asks for this merge).
