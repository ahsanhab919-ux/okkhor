# Self-Hosted Production Go-Live — Docker Compose readiness

- **Date:** 2026-12-02
- **Status:** Approved — 2026-12-02
- **Author:** brainstorming session (user-directed)
- **Scope:** taking the Okkhor modular monolith from its current repository state to a live,
  verified **self-hosted Docker Compose** production deployment. Feature/quality gaps (localization,
  design system, legacy-route migration, guest-401 contract) are explicitly deferred (§3).

## 1. Problem

The repository ships a credible self-host deployment path but stops short of a runnable, hardened
production environment:

- [`infrastructure/docker-compose.prod.yml`](../../../infrastructure/docker-compose.prod.yml) defines
  Postgres 17, Redis 7, and the app with healthchecks and named volumes, but **no reverse proxy and
  no TLS**: the app binds `${PORT:-3000}` directly to the host.
- [`docs/runbooks/production-cutover.md`](../../../docs/runbooks/production-cutover.md) documents the
  correct order (migrate → verify → bootstrap admin → launch), but the step is **manual and
  unenforced**; nothing prevents the app starting against an unmigrated database.
- There is **no automated Postgres backup**, **no log rotation**, and **no resource limits**.
- The recurring-job runner is an in-process `setInterval`
  ([`recurring-job-runner.ts`](../../../app/scheduler/recurring-job-runner.ts)) started from
  [`instrumentation.ts`](../../../instrumentation.ts); it is correct only while **exactly one app
  replica** runs, an assumption nothing in the stack states or enforces.
- The working tree is dirty (10 modified accessibility files + 1 untracked debug document), and
  `development` is ahead of `main` with `v0.1.0` untagged.

The result is a base that *can* be deployed by a careful operator following the runbook, but not one
that is *ready* — the hardening, enforcement, and operational safeguards are missing.

## 2. Goals

1. A single VPS runs the full stack from one compose file, behind valid HTTPS, with stack launch
   reduced to one `docker compose up` (the release runner's migrate → verify → bootstrap sequence
   precedes it).
2. Migrations and admin bootstrap are **enforced before traffic**, never skipped.
3. Postgres has an automated, retained backup; Redis stays ephemeral by design (`ADR-005`).
4. The stack is hardened: log rotation, resource bounds, non-root app, secrets with strict file
   permissions.
5. A new operator can execute go-live from the runbook alone and verify it against a fixed checklist.
6. The release is tagged `v0.1.0` on `main`.
7. No application feature is added or changed beyond operational/config edits.

## 3. Non-goals

- **Localization** — server-side `t(locale, …)` catalog population (~1,275 hard-coded strings) and
  the locale/route leaks found in the earlier frontend audit. Deferred.
- **Design-system unification** — migrating the 10 legacy top-level routes that do not set
  `.okhor-shell`. Deferred.
- **Guest-401 contract change** — guests continue to receive `401` from the session probe. Deferred
  (product decision).
- **Vercel / managed-PaaS deployment.** Considered and explicitly rejected during brainstorming; the
  self-hosted Compose path is the single target.
- Multi-replica / HA topology, Kubernetes, zero-downtime blue-green.
- CI publishing a prebuilt image registry (release builds on the host for this slice).

## 4. Decisions log

| # | Decision | Chosen |
|---|---|---|
| 1 | Production target | **Self-hosted Docker Compose on a single VPS** (`infrastructure/docker-compose.prod.yml`) |
| 2 | Managed vs self-hosted services | **Self-hosted Postgres + Redis in-stack**; **Cloudflare R2** for media bytes (`ADR-003`) |
| 3 | TLS / reverse proxy | **Caddy service inside the Compose stack** — automatic Let's Encrypt |
| 4 | Migration enforcement | **One-shot `migrate` service** in the stack, gated before `app` starts |
| 5 | Scheduler | **In-process runner retained**; **`replicas=1` documented and enforced** |
| 6 | Backups | **Scheduled `pg_dump` with retention** (host cron or sidecar) |
| 7 | Secrets | **Plaintext `.env.production` with `chmod 600`**, never committed; rotation documented |
| 8 | Scope | Go-live readiness only; feature gaps deferred (§3) |

## 5. Current-state audit (findings)

Present and reusable:

- Prod compose: postgres/redis/app, healthchecks, `depends_on: service_healthy`, named volumes
  (`okkhor-prod-postgres`, `okkhor-prod-redis`).
- [`Dockerfile`](../../../Dockerfile): 5 stages, `node:22-alpine`, non-root `nextjs` (uid 1001),
  `HEALTHCHECK` on `/api/health/ready`, `CMD ["node","server.js"]`.
- [`next.config.ts`](../../../next.config.ts): `output: "standalone"`, 5 security headers including
  HSTS.
- Per-module storage drivers (`AUTH_STORAGE_DRIVER` … `OPERATIONAL_CALENDAR_STORAGE_DRIVER`,
  `TASKS_STORAGE_DRIVER`) with `auto → postgres`; object bytes via `MEDIA_OBJECT_DRIVER=r2`;
  ephemeral state via `EPHEMERAL_STORAGE_DRIVER=redis`; AI via `AI_SUMMARY_DRIVER`;
  notifications via `NOTIFICATION_CHANNEL_DRIVER`.
- [`app/api/health/ready/route.ts`](../../../app/api/health/ready/route.ts): `runtime="nodejs"`,
  `force-dynamic`, `SELECT 1` readiness with `503` on failure.
- CI (`.github/workflows/ci.yml`): six jobs including a live-Postgres `postgres-integration` job that
  already exercises `db:migrate` → `db:redo` → `db:verify:postgres` → idempotent admin bootstrap.
- [`.env.example`](../../../.env.example) documents the full variable surface.

Missing (the work of this slice): reverse proxy/TLS, enforced migration step, Postgres backups,
resource limits, log rotation, single-replica statement, observability, and repo hygiene.

## 6. Production deployment map

```
DNS (A/AAAA → VPS IP)
   │
   ▼
VPS :80/:443
   └── caddy (reverse proxy + automatic TLS, HSTS)
         └── app:3000  (node server.js · non-root nextjs:1001 · HEALTHCHECK /api/health/ready)
               ├── postgres:5432   volume okkhor-prod-postgres   (source of truth · ADR-004)
               ├── redis:6379      volume okkhor-prod-redis      (cache + ephemeral · ADR-005)
               └── Cloudflare R2   (media bytes via S3 SigV4 · ADR-003)

Release runner (host):
   node-pg-migrate up → db:verify:postgres → db:bootstrap-admin
   → docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production up -d --build
```

Request path: browser → Caddy (TLS, HSTS, proxied) → `app` → middleware (edge-parity CSRF +
route guard) → node handlers → Postgres/Redis/R2.

## 7. Required changes

1. **Edge service (Caddy).** Add a `caddy` service to `infrastructure/docker-compose.prod.yml`
   binding `80`/`443`, reverse-proxying to `app:3000`, with an automatic-HTTPS site for
   `NEXT_PUBLIC_SITE_URL`'s host. Move the public port off `app`; keep `app` internal. Add a
   `Caddyfile`.
2. **Enforced migration gate.** Add a one-shot `migrate` service using the same image, running
   `node ./node_modules/node-pg-migrate/bin/node-pg-migrate.js up --config-file node-pg-migrate.config.cjs`,
   with `depends_on: postgres: service_healthy` and `restart: "no"`; `app` gains
   `depends_on: migrate: service_completed_successfully`.
3. **Backups.** A retained `pg_dump` job (host cron or a small sidecar/script) writing to a host
   directory or R2; retention policy and restore procedure documented.
4. **Hardening.** `logging` (json-file `max-size`/`max-file`) and `deploy.resources`
   (memory/CPU) limits on every service; document `replicas=1` for the scheduler on `app`.
5. **Secrets hygiene.** `.env.production` with `chmod 600`, ownership to the ops user, rotation notes;
   confirm `.dockerignore`/`.gitignore` exclude it (already do).
6. **Docs.** Extend `production-cutover.md` with the proxy/TLS, migrate-gate, backup, and rollback
   sections; add a `docs/runbooks/backup-restore.md`.

No application source file outside infrastructure/docs/config is edited by this slice.

## 8. Configuration (env matrix — production)

| Variable | Production value | Notes |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://<domain>` | Drives canonical URLs + Caddy site |
| `AUTH_JWT_SECRET` | random ≥ 32 chars | Required; compose fails without it |
| `POSTGRES_PASSWORD` | random | Required by compose |
| `DATABASE_URL` | `postgres://okkhor:<pw>@postgres:5432/okkhor` | Internal network; `DB_SSL=false` |
| `REDIS_URL` | `redis://redis:6379` | Internal; `EPHEMERAL_STORAGE_DRIVER=redis` |
| `R2_ACCOUNT_ID`/`_ACCESS_KEY_ID`/`_SECRET_ACCESS_KEY`/`_BUCKET`/`_PUBLIC_BASE_URL` | R2 credentials | `MEDIA_OBJECT_DRIVER=r2` |
| `AI_SUMMARY_DRIVER` / `GEMINI_API_KEY` | `gemini` + key, or `fake` | Optional |
| `NOTIFICATION_CHANNEL_DRIVER` + webhooks | `sms+email` + creds, or `log` | Optional |
| `OPERATIONAL_SCHEDULER_ENABLED` | `true` | Single replica only |
| `BOOTSTRAP_ADMIN_PHONE`/`_PASSWORD`/`_NAME` | initial admin | Run once; idempotent |

Per-module `*_STORAGE_DRIVER` default to `auto → postgres` and need no override once `DATABASE_URL`
is set.

## 9. Gap register (must close before go-live)

Repo hygiene (working tree, promote `development`→`main`) · host provisioning + firewall · DNS ·
TLS/reverse proxy · enforced migrations · admin bootstrap + content/demo seed on prod DB · R2 bucket +
access policy · Postgres backups · secrets hygiene · resource/log limits · observability/uptime ·
single-replica statement · `v0.1.0` tag.

## 10. Work plan (waves — decomposed into tasks by `writing-plans`)

- **W0 — Repo hygiene.** Resolve the working tree (commit or discard the a11y fixes; remove the debug
  artifact), promote `development`→`main` via the existing plan, tag `v0.1.0`.
- **W1 — Host provisioning.** VPS, ops user, Docker + Compose install, firewall (22/80/443), swap,
  timezone.
- **W2 — Edge.** DNS records; `caddy` service + `Caddyfile`; TLS issuance verification.
- **W3 — Stack hardening.** `migrate` gate, backups, resource limits, log rotation, secrets file.
- **W4 — Data setup.** Migrate, `db:verify:postgres`, bootstrap admin, R2 bucket/policy, seed.
- **W5 — Deploy + verify.** Launch stack; run the §11 acceptance checklist.
- **W6 — Operate.** Runbook updates, backup/restore rehearsal, rollback rehearsal, monitoring/uptime.

## 11. Acceptance (verification checklist)

1. `curl -fsS https://<domain>/api/health/ready` → `{"status":"ready","database":"connected",…}`.
2. TLS certificate valid; HTTP redirects to HTTPS; HSTS present.
3. `curl -fsSI https://<domain>/{robots.txt,sitemap.xml,manifest.webmanifest,favicon.ico}` → `200`.
4. Sign-in with the bootstrap admin succeeds; archive loads with images; watch surface plays.
5. `schema_migrations` reflects the latest migration; admin bootstrap is idempotent on re-run.
6. A backup artifact is produced and a restore into a scratch database succeeds.
7. Rollback to the previous image/tag is rehearsed and documented.

## 12. Risks & rollback

- **Forward-only migrations.** Rollback stance: restore from the pre-deploy backup, or ship a
  corrective forward migration — never `db:migrate:down` in production without a backup.
- **Single-replica scheduler.** Scaling `app` > 1 double-runs weekly-roundups; mitigated by the
  documented constraint (producer idempotency is the correctness backstop per `weekly-roundups-slice.md`).
- **TLS/domain misconfig** blocks all traffic; verified in W2 before data setup.
- **R2 credential/scope errors** surface only on media writes; verified in W4.

## 13. Open questions / dependencies

- Exact VPS provider, region, and sizing — operator decision (W1).
- Domain name and DNS registrar access — operator-provided.
- Whether content/demo seeds run in production or only the bootstrap admin — operator decision (W4).
- R2 public bucket vs signed-URL-only access mode — depends on `NEXT_PUBLIC_CDN_BASE_URL` usage.
