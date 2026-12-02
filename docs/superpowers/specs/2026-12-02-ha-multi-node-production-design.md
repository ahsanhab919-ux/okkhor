# HA Multi-Node Production — Cloudflare Tunnel + Load Balancer

- **Date:** 2026-12-02
- **Status:** Draft — awaiting user review
- **Author:** brainstorming session (user-directed)
- **Scope:** upgrading the Okkhor production target from a single all-in-one VPS to a redundant,
  active/active **app tier** backed by managed data services. This **supersedes** parts of
  `docs/superpowers/specs/2026-12-02-selfhost-production-go-live-design.md` (§3 non-goals now
  include what this spec delivers; §4 decisions 1–7 are revisited below). Feature/quality gaps
  (localization, design system, legacy-route migration, guest-401 contract) remain deferred.

## 1. Problem

The decided go-live target is a **single** VPS running `postgres` + `redis` + `app` (one replica) +
`caddy` in one Compose file. That is correct, cheap, and simple — but it has a single point of
failure at every layer: the host, the database, and the cache all die together. Loss of the host is
total loss of service until a restore completes.

The user has chosen to **remove that single point of failure for the app tier**, which is a deliberate
reversal of the earlier "multi-replica / HA topology is out of scope" decision.

Going from one node to two is not a config toggle. The current stack assumes **exactly one** app
process, and that assumption is load-bearing in three places:

- **Migrations** run as a one-shot `migrate` service inside the stack
  ([`infrastructure/docker-compose.prod.yml`](../../../infrastructure/docker-compose.prod.yml)); two
  nodes would each try to migrate.
- **The recurring-job scheduler** is an in-process `setInterval` started per server boot
  ([`instrumentation.ts`](../../../instrumentation.ts) → [`recurring-job-runner.ts`](../../../app/scheduler/recurring-job-runner.ts)).
  It is explicitly "in-memory … a cadence aid, never a correctness guarantee" and has **no distributed
  lock**, so two nodes double-run every job.
- **Ephemeral state** (auth rate limiting) is held in Redis
  ([`ephemeral-store.ts`](../../../src/modules/platform/infrastructure/ephemeral-store.ts)); with one
  Redis per node, the rate limits would be split per node instead of global.

Each of these is addressed below.

## 2. Goals

1. Two app nodes in different regions run the same image and serve traffic **active/active** behind a
   single public hostname.
2. Losing **one node** (host, region, or its tunnel) causes **no downtime** — traffic fails over
   automatically.
3. The database is a **managed, backed-up, point-in-time-recoverable** service, not a container on the
   app host.
4. Login/OTP **rate limiting stays global and correct** across both nodes.
5. Migrations run **exactly once per release**, before any node serves the new code, and every
   migration is **backward-compatible** so a rolling update never has to stop the world.
6. Releases are **zero-downtime** and **reversible**.
7. Secrets have a **single source of truth** and reach both nodes without hand-editing files.
8. The system is **observable**: node death, app errors, and the cross-region DB path are all visible.

## 3. Non-goals

- **Multi-region database writes.** Neon remains a single-region primary; a region outage of that
  region still stops writes. Only the app tier gains region redundancy. (Accepted explicitly.)
- **Kubernetes / service mesh / autoscaling.** Two fixed nodes; no orchestrator.
- **Zero-downtime schema changes of any shape.** Only expand/contract (backward-compatible)
  migrations are in scope; destructive migrations are out.
- **Localization, design-system unification, legacy-route migration, guest-401 contract** —
  unchanged, still deferred (see the go-live spec §3).
- **Vercel / managed-PaaS.** Still rejected; the app process model (persistent `pg` pool) rules it out.

## 4. Decisions log

| # | Decision | Chosen |
|---|---|---|
| 1 | Redundancy target | **App tier only** — 2 nodes, active/active |
| 2 | Failover mechanism | **Cloudflare Tunnel (outbound-only) + Cloudflare Load Balancer** |
| 3 | Managed Postgres | **Neon** (single-region primary; PITR + branching) |
| 4 | Shared ephemeral state | **Managed Redis** (Upstash / Redis Cloud, TLS) |
| 5 | Node regions | **Singapore + Mumbai** (geo-steering BD→SG, IN→Mumbai) |
| 6 | Release model | **CI `migrate up` + rolling Cloudflare-pool swap**, backward-compatible migrations |
| 7 | Secrets | **Secrets manager (Doppler / Infisical) + CI injection** |
| 8 | Observability | **Full metrics + traces** (OTel → Grafana Cloud), plus Sentry and uptime alerts |
| 9 | Scheduler under HA | **Postgres advisory-lock leader** (see §6.3) |

## 5. Current-state audit — what already helps, what blocks

**Already helps (reuse as-is):**

- **Stateless auth.** Access is a JWT cookie verified with `jose`
  ([`settings-session.ts`](../../../app/settings-session.ts)); no server-side session store, so nodes
  share nothing for sessions.
- **Object storage is already external.** Media bytes live in R2 (`MEDIA_OBJECT_DRIVER=r2`), so no
  node needs a shared filesystem or volume for uploads.
- **Health endpoint exists.** [`app/api/health/ready/route.ts`](../../../app/api/health/ready/route.ts)
  returns `200`/`503` with a real `SELECT 1` — usable directly as a load-balancer health probe.
- **CI exists.** [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml) already runs lint,
  typecheck, tests, and a live-Postgres `postgres-integration` job that exercises
  `db:migrate` → `db:redo` → `db:verify:postgres` → admin bootstrap. The release pipeline extends this.
- **Image is standalone.** [`Dockerfile`](../../../Dockerfile) builds `output: "standalone"`, runs
  non-root, and has a container `HEALTHCHECK`.
- **Producers are idempotent.** The weekly-roundups producer guarantees at most one digest per member
  per ISO week, independent of the runner.

**Blocks HA (must change):**

- `postgres`, `redis`, `caddy`, and the one-shot `migrate` service are all inside the app's Compose
  stack — incompatible with 2 independent nodes and a managed data layer.
- The scheduler has no distributed lock (§6.3).
- Secrets are a single hand-edited `.env.production` on one host (§6.4).
- No metrics, traces, or error tracking exist in the repo today ([`package.json`](../../../package.json)
  has no Sentry/OTel dependency).

## 6. Target design

### 6.1 Topology

```
                         okkhor.org   (Cloudflare proxied · WAF · geo-steering)
                              │
               Cloudflare Load Balancer ── health checks · automatic failover
                  │                                            │
          pool: node-sg                                pool: node-in
                  │                                            │
        cloudflared (outbound tunnel)              cloudflared (outbound tunnel)
                  │                                            │
            app :3000  [SG VPS]                        app :3000  [Mumbai VPS]
                  └───────────────────┬────────────────────────┘
                                      │
        Neon Postgres (SG primary, PITR)  ── optional Mumbai read replica
        Upstash Redis (rediss:// TLS)     ← global auth rate limiting
        Doppler / Infisical               ← secrets source of truth
        OTel Collector → Grafana Cloud    · Sentry · uptime monitor
```

No node accepts inbound traffic except SSH. The public surface is Cloudflare only, reached through
outbound tunnels (origin IPs never exposed).

### 6.2 Per-node runtime

Each VPS runs a trimmed Compose with exactly two services:

- **`cloudflared`** — outbound tunnel (token-based), routing the public hostname to `app:3000`.
- **`app`** — the existing standalone image, identical on both nodes, env injected from the secrets
  manager, `HEALTHCHECK` on `/api/health/ready`, `DB_POOL_MAX≈5` (two nodes × 5 ≪ Neon's connection
  budget).
- *(optional)* **`otel-collector`** — receives OTLP from `app` and forwards to Grafana Cloud.

**Removed from the prod stack:** `postgres`, `redis`, `caddy`, `migrate`.
The Caddy edge is replaced by Cloudflare (TLS terminates at the edge; [`next.config.ts`](../../../next.config.ts)
already emits the security headers). The `migrate` one-shot moves to CI (§7).

### 6.3 Scheduler under HA (leadership)

The in-process runner must not execute on both nodes. Two viable approaches:

- **Recommended — Postgres advisory-lock leader.** Before a tick's jobs run, the runner takes a
  session-level Postgres advisory lock (`pg_try_advisory_lock`). Exactly one node holds it and runs
  the jobs; if that node dies, the lock releases with its connection and the other node acquires it on
  its next tick. This keeps the scheduler alive across a node failure — true HA for jobs — at the cost
  of a small change to the runner's guard. Producer idempotency remains the second line of defence.
- **Fallback — pin the scheduler to one node.** Set `OPERATIONAL_SCHEDULER_ENABLED=true` on node-sg
  and `false` on node-in. Zero code change, but if SG is down the jobs pause until it returns. Because
  the only job is weekly and its producer is idempotent, this is an acceptable degradation, not data
  loss.

The spec adopts the **advisory-lock leader** as the target and keeps the pin as the documented
fallback.

### 6.4 Data layer

- **Neon Postgres (SG primary).** `DATABASE_URL` points at Neon's **pooled** endpoint with TLS. Neon
  owns backups and PITR. A Mumbai **read replica** is optional and, if enabled, used only for the IN
  node's reads — writes always go to the SG primary.
- **Upstash Redis (TLS).** `REDIS_URL=rediss://…`; `EPHEMERAL_STORAGE_DRIVER=redis` is unchanged. The
  client in [`ephemeral-store.ts`](../../../src/modules/platform/infrastructure/ephemeral-store.ts)
  already accepts a URL, so no code change. This keeps auth rate limiting global across nodes.

### 6.5 Edge & failover

- One **Cloudflare Tunnel** per node (outbound-only).
- One **Load Balancer** with a pool per node; origins are the tunnel hostnames.
- Health probe = `GET /api/health/ready` (expect `200`). Unhealthy origins are removed automatically.
- **Geo-steering**: Bangladesh → SG pool, India → Mumbai pool.
- `ufw` allows **SSH only**; no 80/443 inbound.

### 6.6 Secrets

- **Doppler / Infisical** is the single source of truth per environment.
- CI pulls secrets and injects the container env on each node at deploy (no secret written to a
  long-lived file on disk beyond what the runtime needs).
- Rotation is done in the manager, then a redeploy picks it up. Replaces the single
  `.env.production` (go-live plan Task 6).

## 7. Release pipeline

A new `.github/workflows/release.yml` (the existing `ci.yml` stays as the PR gate):

1. **Build & test** — reuse the `ci.yml` jobs.
2. **Migrate** — run `node-pg-migrate … up` against Neon **once**, gated. Migrations must be
   backward-compatible (expand/contract): add columns/tables nullable, backfill, switch reads, then
   remove in a later release.
3. **Publish** — build the image and push to GHCR, tagged by commit SHA.
4. **Roll out node-sg** — disable the SG pool in Cloudflare, wait for connections to drain, pull the
   new image, restart `app`, wait for `/api/health/ready`, re-enable the pool.
5. **Roll out node-in** — repeat for Mumbai.
6. **Verify** — run the §11 acceptance probes against the public hostname.

**Rollback:** redeploy the previous image SHA. Safe because migrations are backward-compatible and
never destructive within the same release, so the previous app version still runs on the new schema.

## 8. Configuration (env matrix — deltas vs the single-VPS spec)

| Variable | New production value | Notes |
|---|---|---|
| `DATABASE_URL` | Neon pooled `postgres://…?sslmode=require` | Replaces in-stack Postgres |
| `DB_SSL` | `require` | Neon requires TLS |
| `DB_POOL_MAX` | `5` | Per node; 2 nodes × 5 stays within Neon's budget |
| `REDIS_URL` | `rediss://…` (Upstash) | TLS; replaces in-stack Redis |
| `EPHEMERAL_STORAGE_DRIVER` | `redis` | Unchanged |
| `CLOUDFLARE_TUNNEL_TOKEN` | tunnel token per node | One tunnel per node |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | collector / Grafana Cloud OTLP | New |
| `SENTRY_DSN` | Sentry project DSN | New |
| `OPERATIONAL_SCHEDULER_ENABLED` | `true` both nodes (advisory-lock leader) | Or `true`/`false` for the pin fallback |
| `NEXT_PUBLIC_SITE_URL` | `https://okkhor.org` | Unchanged |

**Removed:** `POSTGRES_PASSWORD`, `POSTGRES_USER`, `POSTGRES_DB` (Neon-managed).

**Code change required:** add Next.js `instrumentation.ts` OTel/Sentry initialization and the
scheduler advisory-lock guard. This is the only application-code change in the slice; everything else
is infrastructure, CI, or configuration.

## 9. Observability

- **Metrics** — OTel SDK in `app` → collector → Grafana Cloud (Prometheus).
- **Traces** — OTel spans, with the SG↔Mumbai DB hop visible, to Grafana Tempo.
- **Errors** — Sentry.
- **Logs** — container `json-file` logs shipped to one place (Grafana Loki / Better Stack).
- **Uptime & failover** — Cloudflare LB health checks drive failover; an external uptime monitor
  alerts on public outage.

## 10. Work plan (waves — decomposed into tasks by `writing-plans`)

- **W0 — Managed services.** Neon project (SG) + pooled endpoint; Upstash Redis; Cloudflare account
  with zone, two tunnels, and a Load Balancer.
- **W1 — Node provisioning.** Two VPS (SG, Mumbai), ops user, Docker, `ufw` (SSH only), timezone.
- **W2 — Node Compose.** Trimmed prod Compose (`cloudflared` + `app`), tunnel tokens, health checks.
- **W3 — Code changes.** `instrumentation.ts` OTel/Sentry init; scheduler advisory-lock leader.
- **W4 — Release pipeline.** `release.yml` (migrate → publish → rolling pool swap → verify); secrets
  manager wiring.
- **W5 — Observability.** Collector, Grafana Cloud, Sentry, uptime monitor.
- **W6 — Verify & operate.** Acceptance checklist; failover drill; rollback drill; runbook updates.

## 11. Acceptance (verification checklist)

1. `curl -fsS https://okkhor.org/api/health/ready` → `{"status":"ready","database":"connected",…}`.
2. Both nodes are healthy origins in the Cloudflare LB; traffic reaches both (verified per-node via
   headers or logs).
3. **Failover drill:** disable one pool; the site stays up with no user-visible error; re-enable
   restores both origins.
4. **Global rate limit:** exceed the login limit against the public host and confirm it is enforced
   across nodes (not reset by hitting the other node).
5. **Migration gate:** a release runs `migrate up` exactly once; `schema_migrations` reflects it; no
   node migrates independently.
6. **Rolling update:** a release completes with zero failed requests; rollback to the previous SHA
   succeeds.
7. **Scheduler:** exactly one node runs a job tick (advisory lock observed); no duplicate digests.
8. TLS valid; security headers present; HTTP redirects to HTTPS.

## 12. Risks & rollback

- **Single-region Neon.** Writes stop during a Neon-region outage. Accepted; a multi-region write
  topology is explicitly out of scope. Mitigation: Neon PITR + a fast restore path.
- **Cross-region DB latency.** The Mumbai node pays SG round-trip latency on writes. Mitigation: a
  Mumbai read replica for reads, geo-steering to prefer the near node, and a small pool.
- **Expanding migration discipline.** Rolling updates require backward-compatible migrations
  permanently; a destructive migration would break the in-flight old code. Enforced by review.
- **More moving parts.** Two nodes, a load balancer, four managed services, and a CI release path —
  strictly more to operate than one box. Accepted as the cost of the redundancy goal.
- **Rollback.** Redeploy the previous image SHA (safe on the new schema). If a migration is itself
  faulty, restore from a Neon PITR point before the release.

## 13. Open questions / dependencies

- **VPS provider and sizing** for SG and Mumbai — operator decision (W1). 2 vCPU / 4 GB is the
  starting point per node.
- **Neon region confirmation** and whether the Mumbai read replica is enabled now or later.
- **Secrets manager choice** (Doppler vs Infisical) — both meet the requirement; pick one (W4).
- **Metrics/traces backend** — Grafana Cloud assumed; confirm the free/paid tier is sufficient.
- **Cloudflare plan** — Load Balancing is a paid add-on; confirm the plan before W0.

## 14. Relationship to the existing go-live plan

This spec **supersedes these parts** of `docs/plans/2026-12-02-selfhost-production-go-live.md`:

- **Task 4 (edge + hardening):** `caddy` and the in-stack `migrate` are removed; public ports are
  gone (tunnels only).
- **Task 5 (backups):** Neon owns backups; the local `pg_dump` script downgrades to an optional
  portability export.
- **Task 6 (secrets):** the `.env.production` file is replaced by the secrets manager.
- **Task 7 (data setup):** targets Neon instead of an in-stack Postgres.
- **Tasks 3 & 10 (Cloudflare):** grow from "enable R2 + a zone + a media custom domain" into
  "zone + two tunnels + a Load Balancer" (R2 media delivery is unchanged).

The two plans should be **merged into one** during `writing-plans`, so there is a single executable
path with no contradictory tasks.
