# Plan: Self-Hosted Production Go-Live — HA Multi-Node

Source: `docs/superpowers/specs/2026-12-02-ha-multi-node-production-design.md`
Supersedes: the single-VPS parts of `docs/superpowers/specs/2026-12-02-selfhost-production-go-live-design.md`
Created: 2026-12-02
Status: draft

## Summary

Take Okkhor from its current repository state to a live, verified, **redundant** production
deployment: two app nodes (Singapore + Mumbai) running the same standalone image active/active,
reachable only through **Cloudflare Tunnel + Load Balancer**, backed by **Neon Postgres** (point-in-
time recovery) and **Upstash Redis** (global auth rate limiting). Each node runs a trimmed Compose
with `cloudflared` + `app` and an optional OTel collector, and accepts no inbound traffic but SSH.
Migrations run exactly once per release in CI before any node serves new code; a release rolls the two
nodes with a Cloudflare pool swap. Secrets come from a secrets manager; metrics, traces, errors, and
uptime go to Grafana Cloud, Sentry, and an external monitor.

The plan is file-disjoint and its order is strict: hygiene → provision nodes → provision managed
services → provision edge → build the node stack → instrument the app → wire CI and secrets → first
deploy → verify → document. The single application-code change is the scheduler advisory-lock leader
plus OTel/Sentry initialization (`instrumentation.ts`, the recurring-job runner, and one new platform
module). Every other task is infrastructure, CI, configuration, or documentation.

## Operator decisions (fixed for this plan)

The design spec left several items open. This plan fixes them so no task contains a placeholder; the
operator may swap any of them without changing the task structure.

- **VPS:** 2 vCPU / 4 GB / Ubuntu 24.04 LTS per node, any provider. Hostnames `node-sg` and `node-in`.
- **Neon region:** `aws-ap-southeast-1` (Singapore), pooled endpoint, TLS required.
- **Secrets manager:** Doppler (`okkhor` project, `prd` config) holds the shared runtime secrets
  (`DATABASE_URL`, `REDIS_URL`, `SENTRY_DSN`, `GRAFANA_OTLP_*`, `R2_*`). Infisical is a drop-in
  substitution — replace the `doppler secrets download` calls with `infisical export`.
- **Tunnel tokens:** the two tunnels have two distinct tokens, so they are GitHub Actions secrets
  (`CF_TUNNEL_TOKEN_SG`, `CF_TUNNEL_TOKEN_IN`), not entries in the single shared Doppler config; the
  release pipeline appends the right one to each node's `.env.node`.
- **Observability backend:** Grafana Cloud (free tier) for traces/metrics, Sentry (free tier) for
  errors, a Cloudflare/uptime probe for public availability.
- **Cloudflare plan:** the Load Balancing add-on is required, must be active before Task 4, and is
  billable (usage-priced above a small free allotment — roughly $5/month plus per-origin and
  per-health-check charges).
- **Data cutover:** the HA stack starts on a **fresh** Neon database. If the legacy single-VPS stack
  already holds production data, Task 3's Step 2b exports and restores it **before** Task 5 orphans
  the in-stack volume; otherwise the cutover is greenfield and that step records the decision.
- **Legacy host:** the old single-VPS stack is decommissioned after Task 12 (see
  `ha-operations.md`). The HA cutover is one-way for its infrastructure layer — it overwrites the
  only prod Compose and deletes `infrastructure/Caddyfile` — so keep the pre-cutover ref for a
  revert.

## Files (whole-plan)

- Create:
  - `infrastructure/otel-collector.yaml`
  - `.github/workflows/release.yml`
  - `src/modules/platform/infrastructure/scheduler-leader.ts`
  - `src/modules/platform/infrastructure/observability.ts`
  - `docs/runbooks/observability.md`
  - `docs/runbooks/ha-operations.md`
- Modify:
  - `infrastructure/docker-compose.prod.yml`
  - `Dockerfile`
  - `instrumentation.ts`
  - `app/scheduler/recurring-job-runner.ts`
  - `tests/unit/recurring-job-runner.test.ts`
  - `package.json`, `package-lock.json`
  - `scripts/backup-postgres.sh`
  - `docs/runbooks/backup-restore.md`
  - `docs/runbooks/production-cutover.md`
  - `docs/configuration.md`
  - `next.config.ts`
- Delete:
  - `infrastructure/Caddyfile`
  - `debug-frontend-console-noise.md`
- Commit-only (staged, unchanged content):
  - none — the seven a11y files already landed in `59260e0`
- Test:
  - `tests/unit/recurring-job-runner.test.ts` (extended in Task 6; run via `npm run test:ci`)

---

## Task 1: Repo hygiene — verify the a11y set landed (already complete)

Owner: maintainer
Estimated: 5 min

### Files

- Create: none
- Modify: none
- Delete: none
- Commit-only: none — the a11y fix and the debug-artifact removal already landed in `59260e0`
  (`fix(ui): make the auth and directory screens keyboard- and screen-reader-friendly`)

### Step 1: Preconditions

The working tree must be clean and `development` a strict superset of `main`. This task has **no
work left**: the **seven** a11y files were committed in `59260e0` (not ten, and not
`consumer-shell.tsx` / `watch-title-screen.tsx`, which were never modified), and
`debug-frontend-console-noise.md` was deleted alongside them. The task remains as an honest no-op
that confirms the baseline before the infrastructure tasks begin.

### Step 2: Command — verify the baseline

```bash
git status --porcelain
git merge-base --is-ancestor main development && echo "development superset: yes"
git log --oneline -1
```

### Step 3: Expected output

`git status --porcelain` prints nothing; the superset check prints `development superset: yes`; HEAD
is `59260e0` or a later commit.

### Step 4: Verify

```bash
Test-Path debug-frontend-console-noise.md
git log --oneline --all -- src/modules/identity/ui/credential-auth-panel.tsx | Select-String "keyboard- and screen-reader"
```

Expect `False` for the artifact (already removed) and one match for the landed a11y commit.

### Step 5: Commit

Message: none — already committed in `59260e0`.

---

## Task 2: Provision the two app nodes (Singapore + Mumbai)

Owner: maintainer
Estimated: 5 min

### Files

- Create: none (host state only)
- Modify: none
- Delete: none

### Step 1: Preconditions

Two VPS instances exist, each with a public IPv4, an SSH key, and a sudo-capable login. Record both
public IPv4 addresses; the Cloudflare step (Task 4) and the CI secrets refer to them. The nodes take
**no inbound traffic except SSH** — no `80`/`443` are opened.

### Step 2: Command — base host setup on each node

Run on both nodes, substituting the node's timezone.

```bash
ssh root@NODE_PUBLIC_IP
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh && cp ~/.ssh/authorized_keys /home/deploy/.ssh/ && chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys
apt-get update && apt-get install -y ca-certificates curl git ufw
curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy
ufw allow 22/tcp && ufw --force enable
timedatectl set-timezone Asia/Singapore
git clone https://github.com/ahsannahab919-ux/okkhor.git /opt/okkhor
```

Set `timedatectl set-timezone Asia/Kolkata` on `node-in`. Node time affects only shell logs; the app
and every timestamp it emits are UTC.

### Step 3: Expected output

`ufw status verbose` reports `Status: active` with a single `22/tcp` rule and no `80`/`443` rule.
`docker --version` prints a `Docker version` line. `/opt/okkhor` exists with the cloned tree.

### Step 4: Verify

```bash
ssh deploy@NODE_PUBLIC_IP 'docker run --rm hello-world | head -n 3; sudo ufw status verbose'
```

Expect a `Hello from Docker!` banner and a `Status: active` block listing only `22/tcp`.

### Step 5: Commit

Message: none — host state, no repository change.

Files staged: none.

---

## Task 3: Provision managed services — Neon, Upstash, and observability accounts

Owner: maintainer
Estimated: 5 min

### Files

- Create: none (managed-service state and secrets-manager entries)
- Modify: none
- Delete: none

### Step 1: Preconditions

The Neon, Upstash, Grafana Cloud, and Sentry accounts exist and are reachable. The secrets manager
will hold every resulting credential, so nothing is written to a repository file.

### Step 2: Command — create the managed services and record every credential

**Neon:** create project `okkhor` in region `aws-ap-southeast-1` (Singapore), database `okkhor`. Copy
the **pooled** connection string (the host contains `-pooler`) and confirm it ends with
`?sslmode=require`.

**Upstash:** create a Redis database in `ap-southeast-1`, enable TLS, and copy the `rediss://` URL.

**Grafana Cloud:** create a stack, then copy its OTLP gateway endpoint and a write token.
**Sentry:** create the `okkhor` project and copy its DSN.
**Uptime monitor:** add one HTTPS check on `https://okkhor.org/api/health/ready` expecting `200`.

Record every credential in the secrets manager. These five are the ones the HA topology introduces:

```bash
doppler secrets set DATABASE_URL="postgresql://USER:PASSWORD@ep-XXXX-pooler.ap-southeast-1.aws.neon.tech/okkhor?sslmode=require" --project okkhor --config prd
doppler secrets set REDIS_URL="rediss://default:PASSWORD@XXXX.upstash.io:6379" --project okkhor --config prd
doppler secrets set SENTRY_DSN="https://PUBLIC_KEY@oXXXX.ingest.sentry.io/PROJECT_ID" --project okkhor --config prd
doppler secrets set GRAFANA_OTLP_ENDPOINT="https://otlp-gateway-prod-ap-southeast-1.grafana.net/otlp" --project okkhor --config prd
doppler secrets set GRAFANA_OTLP_AUTH="Basic BASE64_INSTANCE_AND_TOKEN" --project okkhor --config prd
```

`OTEL_EXPORTER_OTLP_ENDPOINT` is deliberately **not** set here: the node Compose fixes it to
`http://otel-collector:4318` (Task 5), so a secrets-manager value would be shadowed and misleading.

**The `prd` config must also carry every other runtime variable the app reads.** The node stack drops
every in-compose default, so `.env.node` (downloaded from Doppler in Task 7) is the *only* source of
the app's runtime environment. Omitting these crash-loops the first deploy (Task 11) or silently
disables delivery. Carry them over from `infrastructure/.env.production.example`, minus
`POSTGRES_PASSWORD` (there is no in-stack Postgres):

| Key | Why it must be present |
|---|---|
| `AUTH_JWT_SECRET` | Boot fails without it (`>= 32` chars; `auth-config.ts`) |
| `NEXT_PUBLIC_SITE_URL` | Canonical origin; also a build arg (Task 7) |
| `APP_BASE_URL` | Optional metadata fallback |
| `NEXT_PUBLIC_CDN_BASE_URL` | Cover-art CDN origin; also a build arg (Task 7) |
| `DB_SSL`, `DB_SSL_REJECT_UNAUTHORIZED` | Managed-Postgres TLS (`true` for Neon) |
| `DB_POOL_MAX` | Neon connection budget (the node Compose also pins `5`) |
| `EPHEMERAL_STORAGE_DRIVER`, `EVENT_STREAM_DRIVER` | Both `redis` (Upstash) |
| `MEDIA_OBJECT_DRIVER` + `R2_*` | Boot fails when `r2` is incomplete (`object-store.ts`) |
| `AI_SUMMARY_DRIVER`, `GEMINI_API_KEY` | Optional Bangla auto-summary |
| `NOTIFICATION_CHANNEL_DRIVER` + `NOTIFICATION_*` | Boot fails with no gateway (`assertNotificationDeliveryConfigured`) |
| `MEMBERSHIP_PAYMENT_PROVIDER` + `SSLCOMMERZ_*` / `STRIPE_*` | Membership checkout |
| `BOOTSTRAP_ADMIN_PHONE`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_NAME` | Task 11 admin bootstrap |
| `OPERATIONAL_SCHEDULER_ENABLED` | `true` on both nodes |

Set the whole set in one pass, not only the five above.

### Step 2b: Data cutover — only if the legacy stack already holds data

The HA stack starts against a **fresh** Neon database; nothing copies the in-stack
`okkhor-prod-postgres` volume into it, and Task 5 orphans that volume when it rewrites the Compose.
Decide explicitly, before Task 5:

- **Greenfield (no production data yet):** record that decision here and skip the rest of this step.
- **The legacy single-VPS stack holds data:** export it and load it into Neon now. From the legacy
  host running the single-VPS stack:

```bash
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production \
  exec -T postgres pg_dump -U okkhor -Fc okkhor > okkhor-cutover.dump
psql "$(doppler secrets get DATABASE_URL --plain --project okkhor --config prd)" -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
pg_restore --no-owner --no-acl -d "$(doppler secrets get DATABASE_URL --plain --project okkhor --config prd)" okkhor-cutover.dump
```

Then run `npm run db:migrate` against Neon so the ledger matches, and confirm the row counts of
`users`, `content_items`, and `schema_migrations` match the source before decommissioning the legacy
host (Task 12). Do **not** `down -v` the legacy stack until this is verified.

### Step 3: Expected output

`doppler secrets get DATABASE_URL --plain --project okkhor --config prd` prints the Neon pooled URL
with `-pooler` in the host and `sslmode=require` in the query; `doppler secrets get REDIS_URL --plain`
prints a `rediss://` URL; `doppler secrets --only-names` also lists `SENTRY_DSN`,
`GRAFANA_OTLP_ENDPOINT`, and `GRAFANA_OTLP_AUTH`. Neon's console shows the project active in
`aws-ap-southeast-1`.

### Step 4: Verify

```bash
psql "$(doppler secrets get DATABASE_URL --plain --project okkhor --config prd)" -c "SELECT 1;"
redis-cli -u "$(doppler secrets get REDIS_URL --plain --project okkhor --config prd)" PING
doppler secrets --only-names --project okkhor --config prd | Select-String "SENTRY_DSN|GRAFANA_OTLP"
```

Expect `1` from Postgres, `PONG` from Redis, and both observability secret names listed. (Use the Neon
and Upstash consoles instead of the local clients if `psql`/`redis-cli` are not installed.)

### Step 5: Commit

Message: none — managed-service state, no repository change.

Files staged: none.

---

## Task 4: Provision Cloudflare — zone, R2 bucket, two tunnels, Load Balancer

Owner: maintainer
Estimated: 5 min

### Files

- Create: none (Cloudflare account state)
- Modify: none
- Delete: none

### Step 1: Preconditions

Cloudflare's official `cf` CLI (beta) is installed and authenticated to the account that will own the
zone (`cf auth whoami` reports `tokenValid: true`). If `cf` is unavailable or lacks the `zones`/`r2`
subcommands used below, perform the same steps in the Cloudflare dashboard or with `wrangler` — the
task does not depend on `cf` specifically. The domain `okkhor.org` is registered and its nameservers
can be repointed to Cloudflare. **R2 is not enabled on the account yet** — until it is, the API
answers every bucket call with `[10042] Please enable R2 through the Cloudflare Dashboard.` The Load
Balancing add-on is active.

### Step 2: Command — enable R2, create the bucket and zone, then the tunnels and LB

In the Cloudflare Dashboard, open R2 and click **Enable R2** (one-time). Then:

```bash
cf auth whoami
cf r2 buckets create okkhor-media
cf zones create --name okkhor.org --account-id CF_ACCOUNT_ID
```

Replace `CF_ACCOUNT_ID` with the account id printed by `cf auth whoami`. `cf zones create` leaves the
zone in `pending`; copy the two Cloudflare nameservers it returns into the registrar for `okkhor.org`
and wait for propagation.

In the dashboard, under **Zero Trust → Networks → Tunnels**, create two named tunnels. Each tunnel has
its own one-time token; store them as GitHub Actions repository secrets (`CF_TUNNEL_TOKEN_SG`,
`CF_TUNNEL_TOKEN_IN`), because the single shared Doppler `prd` config cannot hold two different
tokens. `release.yml` appends the right one to each node's `.env.node` (Task 7).

- `okkhor-sg` — public hostname `sg.origin.okkhor.org` → `http://app:3000`
- `okkhor-in` — public hostname `in.origin.okkhor.org` → `http://app:3000`

Under **Traffic → Load Balancing**, create one monitor and two pools, then the load balancer. The
monitor is defined by **path**, not an absolute URL, so it is resolved against each pool's own origin:

- monitor `okkhor-ready` — type HTTPS, path `/api/health/ready`, expected `200`
- pool `node-sg` — origin `sg.origin.okkhor.org:443`, monitor `okkhor-ready`
- pool `node-in` — origin `in.origin.okkhor.org:443`, monitor `okkhor-ready`
- load balancer `okkhor-edge` — pools `node-sg` + `node-in`, **Geo steering** `BD → node-sg`,
  `IN → node-in`, default `node-sg`
- apex `okkhor.org` — a proxied DNS record pointing at the `okkhor-edge` load balancer

### Step 3: Expected output

`cf r2 buckets list` includes `okkhor-media`. `cf zones list` includes `okkhor.org` with
`status: active` after propagation. The dashboard shows both tunnels healthy, both pools with one
origin each, and the load balancer serving the apex.

### Step 4: Verify

```bash
cf r2 buckets list
cf zones list | Select-String "okkhor.org"
curl -fsS https://okkhor.org/api/health/ready
```

Expect `okkhor-media` listed, `okkhor.org` present with `active` status, and a JSON readiness body
once at least one node is running (the tunnel endpoints answer only after Task 11).

### Step 5: Commit

Message: none — Cloudflare account state, no repository change.

Files staged: none.

---

## Task 5: Trimmed per-node Compose — `cloudflared` + `app` + collector; delete the Caddy edge

Owner: infra implementer
Estimated: 5 min

### Files

- Create: `infrastructure/otel-collector.yaml`
- Modify: `infrastructure/docker-compose.prod.yml`
- Delete: `infrastructure/Caddyfile`

### Step 1: Write the artifacts

File: `infrastructure/otel-collector.yaml`

```yaml
receivers:
  otlp:
    protocols:
      http:
        endpoint: 0.0.0.0:4318

processors:
  batch: {}

exporters:
  otlphttp:
    endpoint: ${env:GRAFANA_OTLP_ENDPOINT}
    headers:
      authorization: ${env:GRAFANA_OTLP_AUTH}

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [batch]
      exporters: [otlphttp]
```

File: `infrastructure/docker-compose.prod.yml`

```yaml
services:
  cloudflared:
    image: cloudflare/cloudflared:latest
    restart: unless-stopped
    command: ["tunnel", "--no-autoupdate", "run", "--token", "${CLOUDFLARE_TUNNEL_TOKEN:?Set CLOUDFLARE_TUNNEL_TOKEN}"]
    depends_on:
      app:
        condition: service_healthy
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "5"
    deploy:
      resources:
        limits:
          memory: 256m
          cpus: "0.25"

  app:
    image: ${IMAGE_REF:?Set IMAGE_REF to the published GHCR image}
    restart: unless-stopped
    env_file:
      - .env.node
    environment:
      NODE_ENV: production
      PORT: "3000"
      HOSTNAME: "0.0.0.0"
      DB_SSL: "require"
      DB_POOL_MAX: "5"
      EPHEMERAL_STORAGE_DRIVER: "redis"
      OPERATIONAL_SCHEDULER_ENABLED: "true"
      OTEL_SERVICE_NAME: "okkhor-app"
      OTEL_EXPORTER_OTLP_ENDPOINT: "http://otel-collector:4318"
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "5"
    deploy:
      replicas: 1
      resources:
        limits:
          memory: 1g
          cpus: "1.0"

  otel-collector:
    image: otel/opentelemetry-collector-contrib:latest
    restart: unless-stopped
    command: ["--config=/etc/otelcol-contrib/config.yaml"]
    volumes:
      - ./otel-collector.yaml:/etc/otelcol-contrib/config.yaml:ro
    env_file:
      - .env.node
    depends_on:
      app:
        condition: service_started
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "5"
    deploy:
      resources:
        limits:
          memory: 256m
          cpus: "0.25"
```

The stack has **no `postgres`, `redis`, `caddy`, or `migrate` service and publishes no host port**.
`postgres` and `redis` are Neon and Upstash (Task 3); the Caddy edge is replaced by Cloudflare TLS at
the edge, with the security headers already emitted by `next.config.ts`; the one-shot `migrate` moved
into CI (Task 7). `cloudflared` reaches `app:3000` over the Compose network via its remotely-managed
ingress. `DB_POOL_MAX=5` keeps two nodes × 5 connections inside Neon's budget, and
`CLOUDFLARE_TUNNEL_TOKEN` is supplied by the per-node `.env.node` that `release.yml` writes (Task 7).
The three resource limits sum to ~1.5 GB of the 2 vCPU / 4 GB node, leaving headroom for the image
and Docker; raise the `app` limit only if the OTel sidecar shows sustained memory pressure.

**This is a one-way infrastructure cutover.** Task 5 overwrites the only committed production Compose
and deletes `infrastructure/Caddyfile`; the app-image rollback in Task 13 cannot undo either. Record
the pre-cutover ref (`git rev-parse HEAD`) before committing so a return to the single-VPS stack is a
known `git revert` plus volume recreate, and document it in `ha-operations.md` (Task 13). Compose
never deletes volumes on `up`, so the legacy `okkhor-prod-postgres` / `-redis` / `-caddy-*` volumes
survive this change; do not `down -v` the legacy stack until Task 3's Step 2b cutover decision is
settled and the old host is decommissioned (Task 12).

### Step 2: Validate

Command: `docker compose -f infrastructure/docker-compose.prod.yml config --quiet`

### Step 3: Expected output

No output, exit code `0`. This requires `IMAGE_REF` and `CLOUDFLARE_TUNNEL_TOKEN` to be set in the
environment; export throwaway values (`$env:IMAGE_REF="ghcr.io/ahsannahab919-ux/okkhor:local"; $env:CLOUDFLARE_TUNNEL_TOKEN="dry-run"`)
before validating locally.

### Step 4: Verify

```bash
docker compose -f infrastructure/docker-compose.prod.yml config | Select-String -Pattern "cloudflared|otel-collector|ports:"
```

Expect `cloudflared` and `otel-collector` service lines and **no `ports:` entry** — the node exposes
nothing. Confirm `infrastructure/Caddyfile` no longer exists.

### Step 5: Commit

Message:

```
feat(infra): replace the Caddy edge with a trimmed cloudflared + app node stack
```

Files staged: `infrastructure/otel-collector.yaml`, `infrastructure/docker-compose.prod.yml`,
`infrastructure/Caddyfile` (deleted).

---

## Task 6: Scheduler advisory-lock leader and OTel/Sentry instrumentation

Owner: code implementer
Estimated: 5 min

### Files

- Create: `src/modules/platform/infrastructure/scheduler-leader.ts`,
  `src/modules/platform/infrastructure/observability.ts`
- Modify: `instrumentation.ts`, `app/scheduler/recurring-job-runner.ts`,
  `tests/unit/recurring-job-runner.test.ts`, `package.json`, `package-lock.json`
- Delete: none

### Step 1: Write the artifacts and the failing test

Install the observability dependencies (npm resolves current versions; nothing is pinned by hand):

```bash
npm install @sentry/node @opentelemetry/sdk-node @opentelemetry/auto-instrumentations-node @opentelemetry/exporter-trace-otlp-http
```

File: `src/modules/platform/infrastructure/scheduler-leader.ts`

```ts
/**
 * Cross-node leadership for the in-process `ADR-008` scheduler.
 *
 * The recurring-job runner is deliberately in-memory, so with two app nodes every job would run
 * twice. This module hands out a **single** lease per tick using a Postgres session advisory lock:
 * the node that wins `pg_try_advisory_lock` runs the tick's jobs, every other node skips the tick.
 * If the leader's node dies, Postgres releases the lock with the connection and the surviving node
 * acquires it on its next tick — the scheduler stays HA without a second system.
 */
import { getSharedPostgresPool } from "./postgres-config";

/** A fixed 64-bit key identifying the scheduler leadership lock. */
export const SCHEDULER_LEADER_LOCK_KEY = 8_462_026_001;

/** Releases the leadership lease: unlocks and returns the client to the pool. */
export type SchedulerLease = () => Promise<void>;

/**
 * Tries to become the tick's scheduler leader. Returns a `release` function when this node holds the
 * lock, or `null` when another node leads. Callers MUST await the returned release in a `finally`.
 */
export async function acquireSchedulerLeadership(): Promise<SchedulerLease | null> {
  const client = await getSharedPostgresPool().connect();

  try {
    const { rows } = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1) AS locked",
      [SCHEDULER_LEADER_LOCK_KEY],
    );

    if (!rows[0]?.locked) {
      client.release();
      return null;
    }
  } catch (error) {
    client.release();
    throw error;
  }

  return async () => {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [SCHEDULER_LEADER_LOCK_KEY]);
    } finally {
      client.release();
    }
  };
}
```

File: `src/modules/platform/infrastructure/observability.ts`

```ts
/**
 * Optional runtime observability — Sentry for errors, OpenTelemetry for traces.
 *
 * Both initializations are skipped when their environment variables are unset, so local development,
 * CI, and a bare node need no configuration; production turns them on through the secrets manager.
 * The OTel service name is read from `OTEL_SERVICE_NAME`.
 */
export async function initObservability(): Promise<void> {
  const sentryDsn = process.env.SENTRY_DSN?.trim();

  if (sentryDsn) {
    const Sentry = await import("@sentry/node");

    Sentry.init({
      dsn: sentryDsn,
      environment: process.env.NODE_ENV,
      tracesSampleRate: 0.1,
    });
  }

  const otlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();

  if (otlpEndpoint) {
    const [{ NodeSDK }, { getNodeAutoInstrumentations }, { OTLPTraceExporter }] = await Promise.all([
      import("@opentelemetry/sdk-node"),
      import("@opentelemetry/auto-instrumentations-node"),
      import("@opentelemetry/exporter-trace-otlp-http"),
    ]);

    const sdk = new NodeSDK({
      traceExporter: new OTLPTraceExporter({ url: `${otlpEndpoint}/v1/traces` }),
      instrumentations: [getNodeAutoInstrumentations()],
    });

    await sdk.start();
  }
}
```

Modify `app/scheduler/recurring-job-runner.ts` — add the optional leadership guard (the docstring and
the existing behaviour are unchanged when the guard is absent):

```ts
/** Releases a leadership lease returned by `acquireLeadership`. */
export type LeadershipRelease = () => Promise<void>;

export type StartRecurringJobsOptions = {
  jobs: RecurringJob[];
  /** How often the runner wakes to check for due jobs. Defaults to one minute. */
  tickMs?: number;
  /** Injectable clock, so a run's due-check is deterministic in tests. */
  now?: () => Date;
  /**
   * Optional cross-process leadership guard. When provided, a tick runs only while this node holds
   * the lease; the lease's release is awaited in a `finally` after the tick.
   */
  acquireLeadership?: () => Promise<LeadershipRelease | null>;
};
```

and add `acquireLeadership` to the destructuring in the function signature line:

```ts
export function startRecurringJobs({
  jobs,
  tickMs = DEFAULT_TICK_MS,
  now = () => new Date(),
  acquireLeadership,
}: StartRecurringJobsOptions): RecurringJobRunner {
```

and gate `tick()` — replace the existing `tick` body with:

```ts
  async function tick(): Promise<void> {
    if (stopped) {
      return;
    }

    let release: LeadershipRelease | null = null;

    if (acquireLeadership) {
      release = await acquireLeadership();

      if (!release) {
        // Another node leads this tick.
        return;
      }
    }

    try {
      const atMs = now().getTime();

      await Promise.all(
        jobs.map((job) => {
          const last = lastAttemptAt.get(job.name);

          if (last !== undefined && atMs - last < job.intervalMs) {
            return Promise.resolve();
          }

          return attempt(job, atMs);
        }),
      );
    } finally {
      if (release) {
        await release();
      }
    }
  }
```

and make the timer catch a rejected tick — replace the `setInterval` line with:

```ts
  const handle =
    jobs.length > 0
      ? setInterval(() => {
          void tick().catch((error) => console.error("[scheduler] Tick failed.", error));
        }, tickMs)
      : undefined;
```

Add two cases to `tests/unit/recurring-job-runner.test.ts` before the closing `});`:

```ts
  it("skips the tick while this node is not the scheduler leader", async () => {
    const run = vi.fn(async () => "ok");
    const runner = startRecurringJobs({
      jobs: [{ name: "weekly", intervalMs: 0, run }],
      now: () => NOW,
      acquireLeadership: vi.fn(async () => null),
    });

    await runner.tick();

    expect(run).not.toHaveBeenCalled();

    runner.stop();
  });

  it("runs the tick and releases the lease while this node is the scheduler leader", async () => {
    const run = vi.fn(async () => "ok");
    const release = vi.fn(async () => {});
    const runner = startRecurringJobs({
      jobs: [{ name: "weekly", intervalMs: 0, run }],
      now: () => NOW,
      acquireLeadership: vi.fn(async () => release),
    });

    await runner.tick();

    expect(run).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);

    runner.stop();
  });
```

Modify `instrumentation.ts` so `register()` initializes observability, **keeps the production
notification boot guard**, and hands the scheduler the leadership guard (the edge guard and the
build-phase guard are preserved — and the existing `assertNotificationDeliveryConfigured()` block is
**kept**, because the HA stack relies on it to fail loudly when no notification channel is
configured):

```ts
import { initObservability } from "@/src/modules/platform/infrastructure/observability";

const isNodeRuntime = () => process.env.NEXT_RUNTIME === "nodejs";
const isBuildPhase = () => process.env.NEXT_PHASE === "phase-production-build";

export async function register(): Promise<void> {
  if (isNodeRuntime() && !isBuildPhase()) {
    await initObservability();
  }

  if (isNodeRuntime() && !isBuildPhase() && process.env.OPERATIONAL_SCHEDULER_ENABLED !== "false") {
    const [{ startRecurringJobs }, { scheduledJobs }, { acquireSchedulerLeadership }] =
      await Promise.all([
        import("@/app/scheduler/recurring-job-runner"),
        import("@/app/scheduler/scheduled-jobs"),
        import("@/src/modules/platform/infrastructure/scheduler-leader"),
      ]);

    startRecurringJobs({ jobs: scheduledJobs, acquireLeadership: acquireSchedulerLeadership });

    console.info(
      `[scheduler] Started ${scheduledJobs.length} recurring job(s) behind the Postgres advisory-lock leader.`,
    );
  }

  if (isNodeRuntime() && !isBuildPhase()) {
    const { assertNotificationDeliveryConfigured } = await import(
      "@/src/modules/platform/domain/notification-channel-config"
    );

    assertNotificationDeliveryConfigured();
  }
}
```

### Step 2: Run the tests

```bash
npm run test:ci
```

### Step 3: Expected output

All unit and integration tests pass, including the two new scheduler cases. The pre-existing runner
cases still pass because they pass no `acquireLeadership`, so the guard is inert for them.

### Step 4: Verify

```bash
npm run typecheck
npx vitest run tests/unit/recurring-job-runner.test.ts
```

Expect a clean type-check and two more passing tests than before this task.

### Step 5: Commit

Message:

```
feat(scheduler): add Postgres advisory-lock leadership and OTel/Sentry init
```

Files staged: `src/modules/platform/infrastructure/scheduler-leader.ts`,
`src/modules/platform/infrastructure/observability.ts`, `instrumentation.ts`,
`app/scheduler/recurring-job-runner.ts`, `tests/unit/recurring-job-runner.test.ts`, `package.json`,
`package-lock.json`.

---

## Task 7: Release pipeline and secrets-manager wiring

Owner: infra implementer
Estimated: 5 min

### Files

- Create: `.github/workflows/release.yml`
- Modify: `Dockerfile`
- Delete: none

### Step 1: Write the artifacts

`Dockerfile` already bakes **both** public origins at build time (`NEXT_PUBLIC_*` is inlined by
`next build`). Confirm the `builder` stage matches this, and do **not** drop the CDN arg:

```dockerfile
FROM base AS builder
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_CDN_BASE_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_CDN_BASE_URL=$NEXT_PUBLIC_CDN_BASE_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build
```

`Dockerfile` is listed under "Modify" for provenance; if it already matches, no edit is required — but
`release.yml` below **must** pass both args, or cover art ships with an empty CDN base.

File: `.github/workflows/release.yml`

```yaml
name: Release

on:
  push:
    tags:
      - "v*.*.*"

permissions:
  contents: read
  packages: write

concurrency:
  group: release-${{ github.ref }}
  cancel-in-progress: false

env:
  REGISTRY: ghcr.io
  IMAGE_NAME: ${{ github.repository }}

jobs:
  build:
    name: build-and-push
    runs-on: ubuntu-latest
    timeout-minutes: 30
    outputs:
      image: ${{ steps.ref.outputs.image }}
    steps:
      - uses: actions/checkout@v5

      - uses: docker/setup-buildx-action@v3

      - uses: docker/login-action@v3
        with:
          registry: ${{ env.REGISTRY }}
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - id: ref
        run: echo "image=${REGISTRY}/${IMAGE_NAME}:${GITHUB_SHA}" >> "$GITHUB_OUTPUT"

      - uses: docker/build-push-action@v6
        with:
          context: .
          push: true
          tags: ${{ steps.ref.outputs.image }}
          build-args: |
            NEXT_PUBLIC_SITE_URL=https://okkhor.org
            NEXT_PUBLIC_CDN_BASE_URL=https://media.okkhor.org
          cache-from: type=gha
          cache-to: type=gha,mode=max

  migrate:
    name: migrate-once
    needs: build
    runs-on: ubuntu-latest
    timeout-minutes: 20
    environment: production
    steps:
      - uses: actions/checkout@v5

      - uses: actions/setup-node@v5
        with:
          node-version: "22"
          cache: "npm"

      - run: npm ci

      - name: Download production secrets from Doppler
        run: |
          curl -sSLf https://cli.doppler.com/install.sh | sh
          doppler secrets download --no-file --format env --project okkhor --config prd > .env.production
        env:
          DOPPLER_TOKEN: ${{ secrets.DOPPLER_TOKEN }}

      - name: Apply migrations once against Neon
        run: |
          set -a
          . ./.env.production
          set +a
          npm run db:migrate

  roll-node-sg:
    name: roll-node-sg
    needs: migrate
    runs-on: ubuntu-latest
    timeout-minutes: 20
    environment: production
    steps:
      - name: Drain the Singapore pool
        run: |
          curl -sSf -X PATCH \
            "https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/load_balancers/pools/${CF_POOL_SG}" \
            -H "Authorization: Bearer ${CF_API_TOKEN}" \
            -H "Content-Type: application/json" \
            --data '{"enabled":false}'
        env:
          CF_API_TOKEN: ${{ secrets.CF_API_TOKEN }}
          CF_ACCOUNT_ID: ${{ secrets.CF_ACCOUNT_ID }}
          CF_POOL_SG: ${{ secrets.CF_POOL_SG }}

      - name: Deploy the new image to node-sg
        uses: appleboy/ssh-action@v1
        env:
          DOPPLER_TOKEN: ${{ secrets.DOPPLER_TOKEN }}
          IMAGE_REF: ${{ needs.build.outputs.image }}
          RELEASE_TAG: ${{ github.ref_name }}
          CLOUDFLARE_TUNNEL_TOKEN: ${{ secrets.CF_TUNNEL_TOKEN_SG }}
        with:
          host: ${{ secrets.NODE_SG_HOST }}
          username: deploy
          key: ${{ secrets.NODE_SG_SSH_KEY }}
          envs: DOPPLER_TOKEN,IMAGE_REF,RELEASE_TAG,CLOUDFLARE_TUNNEL_TOKEN
          script: |
            set -euo pipefail
            cd /opt/okkhor
            git fetch --tags origin
            git checkout --force "$RELEASE_TAG"
            doppler secrets download --no-file --format env --project okkhor --config prd > .env.node
            printf 'CLOUDFLARE_TUNNEL_TOKEN=%s\n' "$CLOUDFLARE_TUNNEL_TOKEN" >> .env.node
            chmod 600 .env.node
            docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.node pull app
            docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.node up -d --no-deps app
            cid="$(docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.node ps -q app)"
            for attempt in $(seq 1 30); do
              if [ "$(docker inspect --format '{{.State.Health.Status}}' "$cid")" = "healthy" ]; then exit 0; fi
              sleep 2
            done
            exit 1

      - name: Restore the Singapore pool
        run: |
          curl -sSf -X PATCH \
            "https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/load_balancers/pools/${CF_POOL_SG}" \
            -H "Authorization: Bearer ${CF_API_TOKEN}" \
            -H "Content-Type: application/json" \
            --data '{"enabled":true}'
        env:
          CF_API_TOKEN: ${{ secrets.CF_API_TOKEN }}
          CF_ACCOUNT_ID: ${{ secrets.CF_ACCOUNT_ID }}
          CF_POOL_SG: ${{ secrets.CF_POOL_SG }}

  roll-node-in:
    name: roll-node-in
    needs: roll-node-sg
    runs-on: ubuntu-latest
    timeout-minutes: 20
    environment: production
    steps:
      - name: Drain the Mumbai pool
        run: |
          curl -sSf -X PATCH \
            "https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/load_balancers/pools/${CF_POOL_IN}" \
            -H "Authorization: Bearer ${CF_API_TOKEN}" \
            -H "Content-Type: application/json" \
            --data '{"enabled":false}'
        env:
          CF_API_TOKEN: ${{ secrets.CF_API_TOKEN }}
          CF_ACCOUNT_ID: ${{ secrets.CF_ACCOUNT_ID }}
          CF_POOL_IN: ${{ secrets.CF_POOL_IN }}

      - name: Deploy the new image to node-in
        uses: appleboy/ssh-action@v1
        env:
          DOPPLER_TOKEN: ${{ secrets.DOPPLER_TOKEN }}
          IMAGE_REF: ${{ needs.build.outputs.image }}
          RELEASE_TAG: ${{ github.ref_name }}
          CLOUDFLARE_TUNNEL_TOKEN: ${{ secrets.CF_TUNNEL_TOKEN_IN }}
        with:
          host: ${{ secrets.NODE_IN_HOST }}
          username: deploy
          key: ${{ secrets.NODE_IN_SSH_KEY }}
          envs: DOPPLER_TOKEN,IMAGE_REF,RELEASE_TAG,CLOUDFLARE_TUNNEL_TOKEN
          script: |
            set -euo pipefail
            cd /opt/okkhor
            git fetch --tags origin
            git checkout --force "$RELEASE_TAG"
            doppler secrets download --no-file --format env --project okkhor --config prd > .env.node
            printf 'CLOUDFLARE_TUNNEL_TOKEN=%s\n' "$CLOUDFLARE_TUNNEL_TOKEN" >> .env.node
            chmod 600 .env.node
            docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.node pull app
            docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.node up -d --no-deps app
            cid="$(docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.node ps -q app)"
            for attempt in $(seq 1 30); do
              if [ "$(docker inspect --format '{{.State.Health.Status}}' "$cid")" = "healthy" ]; then exit 0; fi
              sleep 2
            done
            exit 1

      - name: Restore the Mumbai pool
        run: |
          curl -sSf -X PATCH \
            "https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/load_balancers/pools/${CF_POOL_IN}" \
            -H "Authorization: Bearer ${CF_API_TOKEN}" \
            -H "Content-Type: application/json" \
            --data '{"enabled":true}'
        env:
          CF_API_TOKEN: ${{ secrets.CF_API_TOKEN }}
          CF_ACCOUNT_ID: ${{ secrets.CF_ACCOUNT_ID }}
          CF_POOL_IN: ${{ secrets.CF_POOL_IN }}

  verify:
    name: verify
    needs:
      - roll-node-sg
      - roll-node-in
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - name: Probe the public hostname
        run: |
          set -euo pipefail
          curl -fsS https://okkhor.org/api/health/ready
          curl -fsSI https://okkhor.org/robots.txt
          curl -fsSI https://okkhor.org/sitemap.xml
          curl -fsSI https://okkhor.org/manifest.webmanifest
          curl -fsSI https://okkhor.org/favicon.ico
```

### Step 2: Validate

Command: `docker build --build-arg NEXT_PUBLIC_SITE_URL=https://okkhor.org --build-arg NEXT_PUBLIC_CDN_BASE_URL=https://media.okkhor.org -t okkhor:plan-check .`

### Step 3: Expected output

The build completes through all five stages and tags `okkhor:plan-check` locally, proving the
`ARG`/`ENV` lines (both of them) did not break the build.

### Step 4: Verify

```bash
Get-ChildItem .github/workflows/release.yml | Select-Object Name
Select-String -Path Dockerfile -Pattern "ARG NEXT_PUBLIC_SITE_URL|ARG NEXT_PUBLIC_CDN_BASE_URL"
Select-String -Path .github/workflows/release.yml -Pattern "NEXT_PUBLIC_CDN_BASE_URL|CF_TUNNEL_TOKEN_SG"
```

Expect `release.yml` listed, both `ARG NEXT_PUBLIC_*` lines present in `Dockerfile`, and two
`release.yml` matches (the CDN build arg and the tunnel-token secret). `ci.yml` is unchanged and stays
the pull-request gate.

### Step 5: Commit

Message:

```
ci(release): add the migrate-once, roll-node, and verify release pipeline
```

Files staged: `.github/workflows/release.yml`, `Dockerfile`.

---

## Task 8: Observability alerts and runbook

Owner: maintainer
Estimated: 5 min

### Files

- Create: `docs/runbooks/observability.md`
- Modify: none
- Delete: none

### Step 1: Preconditions

Task 3 created the Grafana Cloud, Sentry, and uptime-monitor accounts and recorded `SENTRY_DSN`,
`GRAFANA_OTLP_ENDPOINT`, and `GRAFANA_OTLP_AUTH`. This task configures their alerts and documents how
the app and the collector (Task 5) point at them.

### Step 2: Command — configure alerts and write the runbook

Configure the alerts the runbook lists (uptime monitor, Cloudflare LB pool health, Sentry issue
threshold). Then write the runbook.

File: `docs/runbooks/observability.md`

```markdown
# Observability

## What emits what

- **Traces** — the app's OpenTelemetry SDK exports OTLP/HTTP to the local `otel-collector` service on
  each node (`OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318`), which forwards to Grafana
  Cloud (`GRAFANA_OTLP_ENDPOINT`, `GRAFANA_OTLP_AUTH`). The Singapore↔app and app→Neon hops appear as
  spans, so cross-region database latency is visible.
- **Errors** — Sentry (`SENTRY_DSN`) captures exceptions from both nodes.
- **Logs** — container `json-file` logs stay on the node; `docker compose logs app` is the first stop.
- **Availability** — the external uptime monitor polls `https://okkhor.org/api/health/ready` and the
  Cloudflare load balancer polls each tunnel origin with the same path.

## Alerts to configure

- Uptime monitor: alert after two consecutive failed probes.
- Cloudflare load balancer: the pool with a down origin is the failover signal; watch it in the LB
  analytics view.
- Sentry: alert on any new issue with more than five events in five minutes.

## Where the credentials live

`SENTRY_DSN`, `GRAFANA_OTLP_ENDPOINT`, and `GRAFANA_OTLP_AUTH` are read from the secrets manager at
deploy time by `release.yml`; `OTEL_EXPORTER_OTLP_ENDPOINT` is fixed to `http://otel-collector:4318`
by the node Compose, not the secret store. Nothing is committed and no node holds a long-lived copy
beyond the runtime `.env.node` (mode 600).
```

### Step 3: Expected output

`docs/runbooks/observability.md` exists; the uptime monitor and the three alert rules are configured;
the uptime monitor shows the endpoint pending until Task 11.

### Step 4: Verify

```bash
Select-String -Path docs/runbooks/observability.md -Pattern "^# Observability"
```

Expect one heading match.

### Step 5: Commit

Message:

```
docs(runbooks): add the observability runbook for traces, errors, and uptime
```

Files staged: `docs/runbooks/observability.md`.

---

## Task 9: Portability export and backup/restore runbook

Owner: infra implementer
Estimated: 5 min

### Files

- Create: none
- Modify: `scripts/backup-postgres.sh`, `docs/runbooks/backup-restore.md`
- Delete: none

### Step 1: Write the artifacts

Neon owns backups and point-in-time recovery, so the in-container `pg_dump` script is no longer the
backup mechanism. It becomes an on-demand **portability export** run against Neon.

File: `scripts/backup-postgres.sh`

```bash
#!/usr/bin/env bash
set -euo pipefail

# Portability export for the HA production stack.
#
# Neon owns backups and point-in-time recovery; this script is NOT the backup mechanism. It writes a
# portable logical dump you can load into any Postgres — for a migration rehearsal or as an off-Neon
# escape hatch. Run it with DATABASE_URL pointing at the Neon pooled endpoint:
#   set -a; . /opt/okkhor/.env.node; set +a; bash scripts/backup-postgres.sh
EXPORT_DIR="${EXPORT_DIR:-/var/backups/okkhor}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET="${EXPORT_DIR}/okkhor-${STAMP}.dump"

: "${DATABASE_URL:?Set DATABASE_URL (Neon pooled endpoint) before running}"

mkdir -p "${EXPORT_DIR}"

docker run --rm -e DATABASE_URL postgres:17-alpine \
  sh -c 'pg_dump "$DATABASE_URL" -Fc' > "${TARGET}"

find "${EXPORT_DIR}" -name 'okkhor-*.dump' -type f -mtime "+${RETENTION_DAYS}" -delete

echo "Portability export written: ${TARGET}"
```

File: `docs/runbooks/backup-restore.md`

```markdown
# Backup, Restore & Portability

## Backups (Neon-owned)

Neon owns production backups and point-in-time recovery. There is no in-stack `pg_dump` cron: the
database is not a container on the app host, and the app nodes never back it up.

- Confirm the retention and PITR window in the Neon console.
- To recover, use Neon **Restore** to branch from a timestamp before the incident, then repoint
  `DATABASE_URL` at the restored branch (or promote it) in the secrets manager and redeploy.

## Portability export

`scripts/backup-postgres.sh` writes a portable `pg_dump -Fc` snapshot of Neon to `/var/backups/okkhor`
with 14-day retention. It exists for migration rehearsal and as an off-Neon escape hatch, not for
routine recovery.

    set -a; . /opt/okkhor/.env.node; set +a
    bash scripts/backup-postgres.sh

## Restore drill

Quarterly, load the newest export into a scratch database and run
`SELECT count(*) FROM schema_migrations;` to confirm the migration ledger is populated.
```

### Step 2: Validate

Command: `bash -n scripts/backup-postgres.sh`

### Step 3: Expected output

No output, exit code `0` (syntax valid).

### Step 4: Verify

```bash
Get-ChildItem docs/runbooks/backup-restore.md, scripts/backup-postgres.sh | Select-Object Name
Select-String -Path docs/runbooks/backup-restore.md -Pattern "Neon owns backups"
```

Expect both file names listed and one `Neon owns backups` match.

### Step 5: Commit

Message:

```
docs(infra): reframe the Postgres backup script as a Neon portability export
```

Files staged: `scripts/backup-postgres.sh`, `docs/runbooks/backup-restore.md`.

---

## Task 10: Promotion to `main` and the `v0.1.0` tag

Owner: maintainer
Estimated: 5 min

### Files

- Create: none
- Modify: none
- Delete: none

### Step 1: Preconditions

Tasks 1–9 are committed on `development`; `ci.yml` is green on the branch tip. The tag is the release
artifact, so it is cut only after every code and infrastructure change has landed.

### Step 2: Command — promote `development` to `main`, then tag

```bash
git checkout development
git push origin development
gh pr create --base main --head development --title "promote: HA multi-node production go-live" --body-file .github/pull_request_template.md
gh pr checks --watch
gh pr merge --squash --delete-branch=false
git checkout main
git pull --ff-only origin main
git tag -a v0.1.0 -m "Release v0.1.0 — Okkhor Bilingual Research Archive, Scholar OS & Admin Console"
git push origin v0.1.0
gh release create v0.1.0 --generate-notes --title "v0.1.0 — Okkhor Launch Release"
```

### Step 3: Expected output

The PR checks finish green (`repository-standards`, `static-analysis`, `tests`,
`postgres-integration`, `build`, `dependency-audit`); the squash commit on `main` reads
`promote: HA multi-node production go-live (#N)`; the tag push prints
`* [new tag]  v0.1.0 -> v0.1.0`. Pushing the tag **triggers `release.yml`**, which migrates Neon,
publishes the image, and rolls both nodes.

### Step 4: Verify

```bash
git rev-list --left-right --count origin/main...origin/development
git ls-remote --tags origin v0.1.0
gh run list --workflow release.yml --limit 1
```

Expect `0  0` for the branch count, one `refs/tags/v0.1.0` line, and a running or completed `Release`
workflow run.

### Step 5: Commit

Message: none — the promotion squash commit is created on the remote.

Files staged: none.

---

## Task 11: First production deploy and admin bootstrap

Owner: verifier
Estimated: 5 min

### Files

- Create: none
- Modify: none
- Delete: none

### Step 1: Preconditions

`release.yml` has run to completion for `v0.1.0`: its `migrate` job applied every migration to Neon
exactly once, and its `roll-node-sg` and `roll-node-in` jobs brought both nodes to healthy. The
bootstrap admin credentials exist in the secrets manager.

### Step 2: Command — start the full node stack, verify, then bootstrap the admin once

`release.yml` rolls only the `app` service with `--no-deps`, so a **first** deploy has left the tunnel
and collector unstarted. Bring the whole stack up once on each node, then probe all three hostnames:

```bash
for host in NODE_SG_HOST NODE_IN_HOST; do
  ssh deploy@"$host" 'cd /opt/okkhor && docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.node up -d'
done
curl -fsS https://okkhor.org/api/health/ready
curl -fsS https://sg.origin.okkhor.org/api/health/ready
curl -fsS https://in.origin.okkhor.org/api/health/ready
```

Then run the idempotent admin bootstrap once against Neon from a machine with the project's secrets:

```bash
curl -sSLf https://cli.doppler.com/install.sh | sh
doppler secrets download --no-file --format env --project okkhor --config prd > .env.production
npm ci
set -a; . ./.env.production; set +a
npm run db:verify:postgres
npm run db:bootstrap-admin
```

### Step 3: Expected output

All three readiness probes return
`{"status":"ready","database":"connected","checkedAt":"..."}`. `db:verify:postgres` prints its check
list ending in a success summary. `db:bootstrap-admin` prints a created-or-existing admin line and is
safe to re-run.

### Step 4: Verify

```bash
psql "$(doppler secrets get DATABASE_URL --plain --project okkhor --config prd)" -c "SELECT count(*) FROM schema_migrations;"
ssh deploy@NODE_SG_HOST 'cd /opt/okkhor && docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.node ps'
```

Expect the migration count to equal the number of files in `migrations/` (33 at this revision —
verify with `(Get-ChildItem migrations/*.cjs).Count` rather than trusting the number), and — on each
node — `cloudflared`, `app`, and `otel-collector` all `running`/`healthy`.

### Step 5: Commit

Message: none — deployment and database state, no repository change.

Files staged: none.

---

## Task 12: Acceptance and failover drill

Owner: verifier
Estimated: 5 min

### Files

- Create: none
- Modify: none
- Delete: none

### Step 1: Preconditions

Both nodes serve traffic (Task 11) and the Cloudflare load balancer has two healthy pools.

### Step 2: Command — run the acceptance checklist and the failover drill

```bash
curl -fsS https://okkhor.org/api/health/ready
curl -fsSI https://okkhor.org/robots.txt
curl -fsSI http://okkhor.org/ | Select-String -Pattern "301|308|location"
curl -fsSI https://okkhor.org/ | Select-String -Pattern "strict-transport-security"
curl -fsSI https://media.okkhor.org/ | Select-String -Pattern "HTTP/|cf-cache-status"
```

Then, in the Cloudflare dashboard, **disable the `node-sg` pool** and confirm the public host stays up;
re-enable it and confirm both origins return. Finally, exceed the login limit against the public host,
then repeat the attempt through the other node's origin to confirm the limit is global.

### Step 3: Expected output

Readiness returns `{"status":"ready",...}`; each asset probe returns `HTTP/2 200`; the HTTP probe
returns a `301`/`308` to `https://okkhor.org/`; the HTTPS response carries
`strict-transport-security`; the media host answers with a `cf-cache-status` header. During the drill
the site returns no user-visible error, and the login limit is enforced regardless of which node
answers.

### Step 4: Verify

- **Failover:** with one pool disabled, `curl -fsS https://okkhor.org/api/health/ready` still returns
  `ready`, and the load-balancer analytics show traffic on the surviving pool only.
- **Migration gate:** exactly one `Release` run applied the migrations; `schema_migrations` shows the
  current count; neither node ran `node-pg-migrate` (the node stack has no `migrate` service).
- **Scheduler:** `docker compose logs app` on both nodes shows at most one
  `[scheduler] Ran job` line per interval — the advisory-lock leader held the tick.

### Step 4b: Decommission the legacy single-VPS stack

Only after the drill passes **and** the Neon copy is verified (Task 3 Step 2b): stop the old host's
stack. Leave its volumes in place for now (see `ha-operations.md` → Decommissioning); remove them
(`down -v`) only once you are confident, so the pre-cutover database stays recoverable.

```bash
ssh root@LEGACY_HOST 'cd /opt/okkhor && docker compose -f infrastructure/docker-compose.prod.yml down'
```

### Step 5: Commit

Message: none — verification only, no repository change.

Files staged: none.

---

## Task 13: HA operations runbook and production configuration reference

Owner: docs writer
Estimated: 5 min

### Files

- Create: `docs/runbooks/ha-operations.md`
- Modify: `docs/runbooks/production-cutover.md`, `docs/configuration.md`,
  `docs/superpowers/specs/2026-12-02-selfhost-production-go-live-design.md`
- Delete: none

### Step 1: Preconditions

Tasks 5 through 12 are complete, so the documented commands match the shipped topology.

### Step 2: Command — write the HA runbook and correct the two existing documents

File: `docs/runbooks/ha-operations.md`

```markdown
# HA Operations

## Topology

Two app nodes (`node-sg`, `node-in`) run the same standalone image, reachable only through
outbound Cloudflare Tunnels. A Cloudflare Load Balancer with one pool per node serves
`okkhor.org`, polls `GET /api/health/ready`, and fails traffic over automatically. Data lives in
Neon Postgres (Singapore) and Upstash Redis. No node accepts inbound traffic except SSH.

## Failover drill

1. In **Traffic → Load Balancing**, disable the pool you want to drain.
2. Confirm `curl -fsS https://okkhor.org/api/health/ready` still returns `ready`.
3. Re-enable the pool and confirm both origins report healthy.

## Release and rollback

A release is a tag push. `release.yml` migrates Neon once, publishes the image, then rolls
`node-sg` followed by `node-in`, draining each pool while its node restarts. Migrations must be
**expand/contract** (add nullable, backfill, switch reads, drop later) so the previous image still
runs on the new schema.

- **Rollback:** redeploy the previous image by re-running `Release` for the earlier tag. Because
  migrations are backward-compatible, no database restore is needed within the same release.
- **Faulty migration:** restore from a Neon PITR point before the release, then redeploy.

## Node operations

    cd /opt/okkhor
    docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.node ps
    docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.node logs -f app

Shared secrets are pulled from the secrets manager on every deploy and the node's Cloudflare tunnel
token is appended from a GitHub Actions secret; `.env.node` (mode 600) is regenerated by `release.yml`
and is never edited by hand.

## Infra rollback (return to the single-VPS stack)

The HA cutover is one-way for its **infrastructure** layer: Task 5 overwrote
`infrastructure/docker-compose.prod.yml` and deleted `infrastructure/Caddyfile`, and re-running
`Release` for an earlier tag only swaps the app image — it does not revert either. To return to the
legacy single-VPS topology, revert the infra commit on the legacy host and rebuild:

    git revert <HA-cutover-commit>          # restores the Compose and the Caddyfile
    docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production up -d --build

The legacy named volumes (`okkhor-prod-postgres`, `okkhor-prod-redis`, `okkhor-prod-caddy-*`) are
never deleted by `up`; they survive until an explicit `down -v`. Do not run `down -v` on the legacy
stack until Task 3's Step 2b cutover decision is settled.

## Decommissioning the legacy stack

After Task 12 passes (both nodes serve and failover is confirmed) and the Neon copy is verified, stop
the old single-VPS stack — and only then, once confident, remove its volumes:

    docker compose -f infrastructure/docker-compose.prod.yml down
    # later, once confident:  docker compose -f infrastructure/docker-compose.prod.yml down -v
```

Replace sections 1, 3, and 6 of `docs/runbooks/production-cutover.md` with:

```markdown
## 1. Required Production Secrets

Secrets live in the secrets manager (`okkhor` / `prd`), not in a repository file. Populate the full
runtime set from `infrastructure/.env.production.example` — minus `POSTGRES_PASSWORD`, since there is
no in-stack Postgres. The `app` service **fails to boot** in production when a hard-required value is
missing:

| Variable | Requirement |
|---|---|
| `AUTH_JWT_SECRET` | Cryptographically random string, `>= 32` chars (boot fails otherwise) |
| `NEXT_PUBLIC_SITE_URL` | Canonical HTTPS origin (e.g. `https://okkhor.org`). Inlined at **build time** |
| `DATABASE_URL` | Neon pooled PostgreSQL 17 connection string (`DB_SSL=require`) |
| `REDIS_URL` | Upstash Redis URL (`rediss://`; `EPHEMERAL_STORAGE_DRIVER=redis`) |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL` | Cloudflare R2 bucket + SigV4 credentials (`MEDIA_OBJECT_DRIVER=r2` — boot fails when incomplete) |
| `NOTIFICATION_EMAIL_WEBHOOK_URL` and/or `NOTIFICATION_SMS_WEBHOOK_URL` | Real delivery gateway; **at least one is required** or the server refuses to boot (`§4.7`) |
| `MEMBERSHIP_PAYMENT_PROVIDER` + credentials | Membership checkout (`§4.1`/`§4.2`) |
| `NEXT_PUBLIC_CDN_BASE_URL` *(recommended)* | Public CDN origin fronting R2 for cover art (`§4.5`). Inlined at **build time** |
| `BOOTSTRAP_ADMIN_PHONE`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_NAME` | Initial administrator (run once; idempotent) |
| `GEMINI_API_KEY` *(optional)* | Enables AI Bangla auto-summarization (`AI_SUMMARY_DRIVER=auto`) |

## 3. Launch Production Stack

Each node runs `infrastructure/docker-compose.prod.yml`: `cloudflared` (outbound tunnel), `app`, and
`otel-collector`. There is no `postgres`, `redis`, `caddy`, or `migrate` service and no published
host port — the database is Neon, the cache is Upstash, and TLS terminates at the Cloudflare edge.

```bash
export IMAGE_REF=ghcr.io/ahsannahab919-ux/okkhor:RELEASE_SHA
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.node up -d
```

Migrations run once in CI (`release.yml`), never on a node.

## 6. Rollback

Re-run the `Release` workflow for the previous tag. The pipeline redeploys the older image to both
nodes; because migrations are backward-compatible, the older image runs on the current schema. If a
migration itself is faulty, restore a Neon PITR branch first (see `backup-restore.md`).
```

Replace the `## Production (Docker Compose)` section of `docs/configuration.md` with:

```markdown
## Production (Docker Compose)

Production runs two app nodes, each starting `infrastructure/docker-compose.prod.yml` with a
per-node `.env.node` (mode 600, regenerated from the secrets manager on every deploy). The node
stack is `cloudflared` + `app` + `otel-collector`; there is no in-stack Postgres, Redis, Caddy, or
migrate. `DATABASE_URL` points at the Neon pooled endpoint (`DB_SSL=require`, `DB_POOL_MAX=5`), and
`REDIS_URL` at Upstash (`rediss://`). `OPERATIONAL_SCHEDULER_ENABLED=true` on both nodes; the
current leader is chosen by a Postgres advisory lock. Migrations run once in CI, and Neon owns
backups — see `docs/runbooks/backup-restore.md`.
```

Finally, prepend a superseded banner to
`docs/superpowers/specs/2026-12-02-selfhost-production-go-live-design.md` so the single-VPS design is
no longer read as current:

```markdown
> **Superseded.** The HA multi-node design
> (`docs/superpowers/specs/2026-12-02-ha-multi-node-production-design.md`) replaces the single-VPS
> topology in this document. The live plan is
> `docs/plans/2026-12-02-selfhost-production-go-live.md`.
```

### Step 3: Expected output

All four files save with the new or replaced sections and no broken heading order.

### Step 4: Verify

```bash
Select-String -Path docs/runbooks/ha-operations.md -Pattern "^# HA Operations"
Select-String -Path docs/runbooks/production-cutover.md -Pattern "^## 1. Required Production Secrets|^## 6. Rollback"
Select-String -Path docs/configuration.md -Pattern "^## Production"
Select-String -Path docs/superpowers/specs/2026-12-02-selfhost-production-go-live-design.md -Pattern "Superseded"
```

Expect one match in each file (the runbook check counts the two headings it has).

### Step 5: Commit

Message:

```
docs(runbooks): document the HA multi-node topology, failover drill, and production env
```

Files staged: `docs/runbooks/ha-operations.md`, `docs/runbooks/production-cutover.md`,
`docs/configuration.md`, `docs/superpowers/specs/2026-12-02-selfhost-production-go-live-design.md`.

---

## Task 14: Media CDN — Cloudflare custom domain in front of R2

Owner: infra implementer
Estimated: 5 min

### Files

- Create: none (Cloudflare dashboard state and secrets-manager state)
- Modify: `next.config.ts`
- Delete: none

### Step 1: Preconditions

The R2 bucket `okkhor-media` exists with SigV4 credentials (Task 4), and the `okkhor.org` zone is
active on Cloudflare. Local development keeps `MEDIA_OBJECT_DRIVER=auto`, which degrades to the
in-memory object store when R2 is unconfigured — the CDN is a production-only concern.

### Step 2: Command — attach the custom domain, then allow-list it in `next.config.ts`

In the Cloudflare dashboard, open R2 → `okkhor-media` → Settings → Custom Domains → Connect Domain,
enter `media.okkhor.org`, and let Cloudflare create the proxied CNAME. Then set the public base URL in
the secrets manager:

```bash
doppler secrets set R2_PUBLIC_BASE_URL="https://media.okkhor.org" --project okkhor --config prd
```

File: `next.config.ts` — the `images` block already allow-lists the media host (committed on
`development`), so this task only corrects the stale breadcrumb comment that still points at the old
single-VPS plan's task number (`Task 10`) and confirms the block matches:

```ts
images: {
  formats: ["image/avif", "image/webp"],
  deviceSizes: [384, 490, 640, 828, 1080, 1376],
  remotePatterns: [
    { protocol: "https", hostname: "media.okkhor.org", pathname: "/**" },
  ],
},
```

### Step 3: Expected output

Cloudflare shows `media.okkhor.org` as an active custom domain on the `okkhor-media` bucket with a
proxied (orange-cloud) CNAME. `R2_PUBLIC_BASE_URL` reads `https://media.okkhor.org`.

### Step 4: Verify

```bash
curl -fsSI https://media.okkhor.org/ | Select-String -Pattern "HTTP/|cf-cache-status|server"
npx tsc --noEmit
```

Expect an `HTTP/2` response with a `cf-cache-status` header and a clean `tsc` run. Then load the
archive and confirm a cover renders from `media.okkhor.org`; request the same cover with an unlisted
host to confirm `next/image` still rejects it.

### Step 5: Commit

Message:

```
chore(media): align the next/image media-host allow-list comment with the HA plan
```

Files staged: `next.config.ts`.

---

<!-- END OF PLAN -->
