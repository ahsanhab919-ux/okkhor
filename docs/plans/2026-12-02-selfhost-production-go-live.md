# Plan: Self-Hosted Production Go-Live

Source: `docs/superpowers/specs/2026-12-02-selfhost-production-go-live-design.md`
Created: 2026-12-02
Status: draft

## Summary

Take the Okkhor modular monolith from its current repository state to a live, verified self-hosted
Docker Compose deployment on a single VPS, behind Caddy with automatic TLS, with enforced
migrations, retained Postgres backups, hardened containers, and a tagged `v0.1.0` release. The
plan is deliberately file-disjoint: only the Compose stack, the edge config, a backup script, the
runbooks, and the git state change. No application feature code is touched. Deployment order is
strict — provision host and Cloudflare → stand up edge → harden stack → load data → launch →
verify → document.

## Files (whole-plan)

- Create:
  - `infrastructure/Caddyfile`
  - `scripts/backup-postgres.sh`
  - `docs/runbooks/backup-restore.md`
- Modify:
  - `infrastructure/docker-compose.prod.yml`
  - `next.config.ts`
  - `docs/runbooks/production-cutover.md`
  - `docs/configuration.md`
- Delete:
  - `debug-frontend-console-noise.md`
- Commit-only (staged, unchanged content):
  - the ten a11y files committed in Task 1
- Test:
  - none (deployment/config slice; every task verifies through shell commands and live probes)

---

## Task 1: Repo hygiene, promotion, and the `v0.1.0` tag

Owner: maintainer
Estimated: 5 min

### Files

- Create: none
- Modify: none
- Delete: `debug-frontend-console-noise.md`
- Commit-only: the ten modified a11y files under `src/modules/experience/ui/**` and
  `src/modules/identity/ui/**`

### Step 1: Preconditions

Confirm the working tree carries exactly the ten approved a11y files plus the debug artifact, and
that `development` is a strict superset of `main`.

```bash
git status --porcelain
git merge-base --is-ancestor main development && echo "development superset: yes"
```

### Step 2: Command — commit the a11y set, drop the debug artifact, promote, tag

```bash
git rm --cached debug-frontend-console-noise.md
Remove-Item debug-frontend-console-noise.md
git add src/modules/experience/ui/admin-console/admin-console-shell.tsx src/modules/experience/ui/consumer/archive-landing-screen.tsx src/modules/experience/ui/consumer/consumer-shell.tsx src/modules/experience/ui/consumer/global-search-overlay.tsx src/modules/experience/ui/consumer/home-screen.tsx src/modules/experience/ui/consumer/scholars-directory-screen.tsx src/modules/experience/ui/consumer/watch-title-screen.tsx src/modules/experience/ui/scholar-os/scholar-os-shell.tsx src/modules/identity/ui/credential-auth-panel.tsx src/modules/identity/ui/phone-auth-flow.tsx
git commit -m "fix(a11y): label controls, wrap auth in forms, wire quick logout"
git push origin development
gh pr create --base main --head development --title "promote: self-hosted production go-live readiness" --body-file .github/pull_request_template.md
gh pr checks --watch
gh pr merge --squash --delete-branch=false
git checkout development
git fetch origin
git merge origin/main --no-edit
git push origin development
git checkout main
git pull --ff-only origin main
git tag -a v0.1.0 -m "Release v0.1.0 — Okkhor Bilingual Research Archive, Scholar OS & Admin Console"
git push origin v0.1.0
```

### Step 3: Expected output

The PR checks finish green (`repository-standards`, `static-analysis`, `tests`,
`postgres-integration`, `build`, `dependency-audit`); the squash commit on `main` reads
`promote: self-hosted production go-live readiness (#N)`; the tag push prints
`* [new tag]  v0.1.0 -> v0.1.0`.

### Step 4: Verify

```bash
git rev-list --left-right --count origin/main...origin/development
git ls-remote --tags origin v0.1.0
```

Expect `0  0` for the branch count and one `refs/tags/v0.1.0` line.

### Step 5: Commit

Message: no new commit — the promotion squash commit is created on the remote.

Files staged: none after step 2.

---

## Task 2: Provision the host

Owner: maintainer
Estimated: 5 min

### Files

- Create: none (host state only)
- Modify: none
- Delete: none

### Step 1: Preconditions

A VPS with a public IPv4 address, an SSH key, and a sudo-capable login. Record the public IPv4;
every later DNS and firewall step refers to it.

### Step 2: Command — base host setup

```bash
ssh root@VPS_PUBLIC_IP
adduser --disabled-password --gecos "" deploy
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh && cp ~/.ssh/authorized_keys /home/deploy/.ssh/ && chown -R deploy:deploy /home/deploy/.ssh && chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys
apt-get update && apt-get install -y ca-certificates curl git ufw
curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
timedatectl set-timezone Asia/Dhaka
git clone https://github.com/ahsannahab919-ux/okkhor.git /opt/okkhor
```

Replace `VPS_PUBLIC_IP` with the host's public IPv4 before running.

### Step 3: Expected output

`ufw status verbose` reports `Status: active` with rules for `22/tcp`, `80/tcp`, `443/tcp`.
`docker --version` prints a `Docker version` line. `/opt/okkhor` exists with the committed tree at
tag `v0.1.0`.

### Step 4: Verify

```bash
ssh deploy@VPS_PUBLIC_IP 'docker run --rm hello-world | head -n 3; sudo ufw status | head -n 1'
```

Expect a `Hello from Docker!` banner and `Status: active`.

### Step 5: Commit

Message: none — host state, no repository change.

Files staged: none.

---

## Task 3: Provision Cloudflare — enable R2, create the bucket, add the zone

Owner: maintainer
Estimated: 5 min

### Files

- Create: none (Cloudflare account state)
- Modify: none
- Delete: none

### Step 1: Preconditions

`cf` is authenticated to the account that will own the zone (`cf auth whoami` reports
`tokenValid: true`). The domain `okkhor.org` is registered and its nameservers can be repointed to
Cloudflare. **R2 is not enabled on the account yet** — until it is, the API answers every bucket
call with `[10042] Please enable R2 through the Cloudflare Dashboard.`, and `okkhor.org` is not yet
a zone on the account, so Tasks 6 and 10 have unmet prerequisites.

### Step 2: Command — enable R2, create the bucket, add the zone

In the Cloudflare Dashboard, open R2 and click **Enable R2** (one-time). Then:

```bash
cf auth whoami
cf r2 buckets create okkhor-media
cf zones create --name okkhor.org --account-id CF_ACCOUNT_ID
```

Replace `CF_ACCOUNT_ID` with the account id printed by `cf auth whoami`. `cf zones create` leaves
the zone in `pending`; copy the two Cloudflare nameservers it returns into the registrar for
`okkhor.org` and wait for propagation.

### Step 3: Expected output

`cf r2 buckets list` includes `okkhor-media`. `cf zones list` includes `okkhor.org` with
`status: active` after propagation. Record the account id for `R2_ACCOUNT_ID` and the bucket name
for `R2_BUCKET` in Task 6.

### Step 4: Verify

```bash
cf r2 buckets list
cf zones list | Select-String "okkhor.org"
```

Expect `okkhor-media` listed and `okkhor.org` present with `active` status.

### Step 5: Commit

Message: none — Cloudflare account state, no repository change.

Files staged: none.

---

## Task 4: Edge + migration gate + container hardening in the Compose stack

Owner: infra implementer
Estimated: 5 min

### Files

- Create: `infrastructure/Caddyfile`
- Modify: `infrastructure/docker-compose.prod.yml`
- Delete: none

### Step 1: Write the artifacts

File: `infrastructure/Caddyfile`

```caddyfile
{
	email admin@okkhor.org
}

okkhor.org {
	encode zstd gzip
	reverse_proxy app:3000
	log {
		output stdout
		format json
	}
}
```

File: `infrastructure/docker-compose.prod.yml`

```yaml
services:
  postgres:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-okkhor}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD}
      POSTGRES_DB: ${POSTGRES_DB:-okkhor}
    volumes:
      - okkhor-prod-postgres:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-okkhor} -d ${POSTGRES_DB:-okkhor}"]
      interval: 10s
      timeout: 5s
      retries: 5
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "5"
    deploy:
      resources:
        limits:
          memory: 1g
          cpus: "1.0"

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    command: ["redis-server", "--appendonly", "yes"]
    volumes:
      - okkhor-prod-redis:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "5"
    deploy:
      resources:
        limits:
          memory: 256m
          cpus: "0.5"

  migrate:
    build:
      context: ..
      dockerfile: Dockerfile
    restart: "no"
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      NODE_ENV: production
      DATABASE_URL: ${DATABASE_URL:-postgres://okkhor:${POSTGRES_PASSWORD}@postgres:5432/okkhor}
    command: ["node", "./node_modules/node-pg-migrate/bin/node-pg-migrate.js", "up", "--config-file", "node-pg-migrate.config.cjs"]
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "5"

  app:
    build:
      context: ..
      dockerfile: Dockerfile
    restart: unless-stopped
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
      migrate:
        condition: service_completed_successfully
    environment:
      NODE_ENV: production
      PORT: "3000"
      HOSTNAME: "0.0.0.0"
      NEXT_PUBLIC_SITE_URL: ${NEXT_PUBLIC_SITE_URL:-https://okkhor.org}
      AUTH_JWT_SECRET: ${AUTH_JWT_SECRET:?Set AUTH_JWT_SECRET (>=32 chars)}
      DATABASE_URL: ${DATABASE_URL:-postgres://okkhor:${POSTGRES_PASSWORD}@postgres:5432/okkhor}
      REDIS_URL: ${REDIS_URL:-redis://redis:6379}
      EPHEMERAL_STORAGE_DRIVER: ${EPHEMERAL_STORAGE_DRIVER:-redis}
      MEDIA_OBJECT_DRIVER: ${MEDIA_OBJECT_DRIVER:-r2}
      R2_ACCOUNT_ID: ${R2_ACCOUNT_ID:-}
      R2_ACCESS_KEY_ID: ${R2_ACCESS_KEY_ID:-}
      R2_SECRET_ACCESS_KEY: ${R2_SECRET_ACCESS_KEY:-}
      R2_BUCKET: ${R2_BUCKET:-}
      R2_PUBLIC_BASE_URL: ${R2_PUBLIC_BASE_URL:-}
      AI_SUMMARY_DRIVER: ${AI_SUMMARY_DRIVER:-auto}
      GEMINI_API_KEY: ${GEMINI_API_KEY:-}
      NOTIFICATION_CHANNEL_DRIVER: ${NOTIFICATION_CHANNEL_DRIVER:-auto}
      NOTIFICATION_SMS_WEBHOOK_URL: ${NOTIFICATION_SMS_WEBHOOK_URL:-}
      NOTIFICATION_SMS_API_KEY: ${NOTIFICATION_SMS_API_KEY:-}
      NOTIFICATION_EMAIL_WEBHOOK_URL: ${NOTIFICATION_EMAIL_WEBHOOK_URL:-}
      NOTIFICATION_EMAIL_API_KEY: ${NOTIFICATION_EMAIL_API_KEY:-}
      OPERATIONAL_SCHEDULER_ENABLED: ${OPERATIONAL_SCHEDULER_ENABLED:-true}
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

  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    depends_on:
      app:
        condition: service_started
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - okkhor-prod-caddy-data:/data
      - okkhor-prod-caddy-config:/config
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "5"
    deploy:
      resources:
        limits:
          memory: 256m
          cpus: "0.5"

volumes:
  okkhor-prod-postgres:
  okkhor-prod-redis:
  okkhor-prod-caddy-data:
  okkhor-prod-caddy-config:
```

The `app` service no longer publishes a host port — only `caddy` binds `80`/`443` and reaches
`app:3000` over the Compose network. `deploy.replicas: 1` records the single-replica scheduler
constraint required by the in-process runner.

### Step 2: Validate

Command: `docker compose -f infrastructure/docker-compose.prod.yml config --quiet`

### Step 3: Expected output

No output, exit code `0`. A non-zero exit prints the offending YAML line.

### Step 4: Verify

```bash
docker compose -f infrastructure/docker-compose.prod.yml config | Select-String -Pattern "caddy|migrate|service_completed_successfully"
```

Expect lines for the `caddy` and `migrate` services and the `service_completed_successfully`
dependency.

### Step 5: Commit

Message:
```
feat(infra): add Caddy edge, migrate gate, and container limits to prod stack
```

Files staged: `infrastructure/Caddyfile`, `infrastructure/docker-compose.prod.yml`

---

## Task 5: Retained Postgres backups

Owner: infra implementer
Estimated: 5 min

### Files

- Create: `scripts/backup-postgres.sh`, `docs/runbooks/backup-restore.md`
- Modify: none
- Delete: none

### Step 1: Write the artifacts

File: `scripts/backup-postgres.sh`

```bash
#!/usr/bin/env bash
set -euo pipefail

# Retained Postgres backup for the self-hosted production stack.
# Run from the repository root on the host: bash scripts/backup-postgres.sh
BACKUP_DIR="${BACKUP_DIR:-/var/backups/okkhor}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET="${BACKUP_DIR}/okkhor-${STAMP}.dump"

mkdir -p "${BACKUP_DIR}"

docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production \
  exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "${TARGET}"

find "${BACKUP_DIR}" -name 'okkhor-*.dump' -type f -mtime "+${RETENTION_DAYS}" -delete

echo "Backup written: ${TARGET}"
```

File: `docs/runbooks/backup-restore.md`

```markdown
# Backup & Restore

## Backup

The stack is backed up by `scripts/backup-postgres.sh`, which runs `pg_dump -Fc` inside the
`postgres` container and writes a dated dump to `/var/backups/okkhor`, deleting dumps older than
14 days.

Install the daily job on the host:

    0 3 * * * cd /opt/okkhor && /usr/bin/bash scripts/backup-postgres.sh >> /var/log/okkhor-backup.log 2>&1

Redis holds cache and ephemeral state only (ADR-005) and is intentionally not backed up.

## Restore

    1. Stop the app so no writes race the restore:
       docker compose -f infrastructure/docker-compose.prod.yml stop app caddy
    2. Restore the newest dump:
       docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production \
         exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' \
         < /var/backups/okkhor/okkhor-YYYYMMDDTHHMMSSZ.dump
    3. Restart:
       docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production up -d

## Rehearsal

Quarterly, restore the newest dump into a scratch database (`okkhor_restore_test`) and run
`SELECT count(*) FROM schema_migrations;` to confirm the migration ledger is populated.
```

### Step 2: Validate

Command: `bash -n scripts/backup-postgres.sh`

### Step 3: Expected output

No output, exit code `0` (syntax valid).

### Step 4: Verify

```bash
Get-ChildItem docs/runbooks/backup-restore.md, scripts/backup-postgres.sh | Select-Object Name
```

Expect both file names listed.

### Step 5: Commit

Message:
```
feat(infra): add retained Postgres backup script and restore runbook
```

Files staged: `scripts/backup-postgres.sh`, `docs/runbooks/backup-restore.md`

---

## Task 6: Production secrets and environment file

Owner: maintainer
Estimated: 5 min

### Files

- Create: `/opt/okkhor/.env.production` on the host (never committed)
- Modify: none
- Delete: none

### Step 1: Preconditions

The Cloudflare prerequisites (Task 3) are done and the VPS host from Task 2 holds the cloned repo. All
secrets are generated on the host, never on a developer laptop.

### Step 2: Command — generate secrets and write `.env.production`

```bash
cd /opt/okkhor
AUTH_JWT_SECRET="$(openssl rand -hex 32)"
POSTGRES_PASSWORD="$(openssl rand -hex 24)"
umask 077
cat > .env.production <<EOF
NEXT_PUBLIC_SITE_URL=https://okkhor.org
AUTH_JWT_SECRET=${AUTH_JWT_SECRET}
POSTGRES_USER=okkhor
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
POSTGRES_DB=okkhor
DATABASE_URL=postgres://okkhor:${POSTGRES_PASSWORD}@postgres:5432/okkhor
REDIS_URL=redis://redis:6379
EPHEMERAL_STORAGE_DRIVER=redis
MEDIA_OBJECT_DRIVER=r2
R2_ACCOUNT_ID=REPLACE_WITH_R2_ACCOUNT_ID
R2_ACCESS_KEY_ID=REPLACE_WITH_R2_ACCESS_KEY_ID
R2_SECRET_ACCESS_KEY=REPLACE_WITH_R2_SECRET_ACCESS_KEY
R2_BUCKET=okkhor-media
R2_PUBLIC_BASE_URL=REPLACE_WITH_R2_PUBLIC_BASE_URL
AI_SUMMARY_DRIVER=auto
GEMINI_API_KEY=
NOTIFICATION_CHANNEL_DRIVER=log
OPERATIONAL_SCHEDULER_ENABLED=true
BOOTSTRAP_ADMIN_PHONE=REPLACE_WITH_ADMIN_PHONE
BOOTSTRAP_ADMIN_PASSWORD=REPLACE_WITH_ADMIN_PASSWORD
BOOTSTRAP_ADMIN_NAME=Okkhor Administrator
EOF
chmod 600 .env.production
```

Replace every `REPLACE_WITH_*` value with the real credential before continuing; leave
`AI_SUMMARY_DRIVER=auto`, `GEMINI_API_KEY=`, and `NOTIFICATION_CHANNEL_DRIVER=log` for a first
launch, then raise them when the Gemini key and notification webhooks are available.

### Step 3: Expected output

`.env.production` exists with mode `600`; `AUTH_JWT_SECRET` is 64 hex characters.

### Step 4: Verify

```bash
cd /opt/okkhor && stat -c '%a %n' .env.production && grep -c REPLACE_WITH .env.production
```

Expect `600 .env.production` and a count of `0` once every value is replaced.

### Step 5: Commit

Message: none — `.env.production` is host state and is git-ignored
(`.gitignore` → `.env.*`).

Files staged: none.

---

## Task 7: Data setup — migrate, verify, bootstrap admin

Owner: maintainer
Estimated: 5 min

### Files

- Create: none
- Modify: none
- Delete: none

### Step 1: Preconditions

`.env.production` is complete (Task 6) and the postgres service is up on the host.

### Step 2: Command — bring up Postgres, migrate, verify, bootstrap

```bash
cd /opt/okkhor
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production up -d postgres
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production run --rm migrate
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production run --rm \
  app node ./node_modules/node-pg-migrate/bin/node-pg-migrate.js --help
npm ci
set -a; . ./.env.production; set +a
npm run db:verify:postgres
npm run db:bootstrap-admin
```

### Step 3: Expected output

The `migrate` run prints `Migrating files:` and each migration name wrapped in `### MIGRATION` /
`###` markers with no error; `db:verify:postgres` prints its check list ending in a success
summary;
`db:bootstrap-admin` prints a created-or-existing admin line and is safe to re-run.

### Step 4: Verify

```bash
cd /opt/okkhor
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production exec -T postgres \
  psql -U okkhor -d okkhor -c "SELECT count(*) FROM schema_migrations;"
```

Expect a count equal to the number of files in `migrations/` (26 at this revision).

### Step 5: Commit

Message: none — database state, no repository change.

Files staged: none.

---

## Task 8: Launch and verify against the acceptance checklist

Owner: verifier
Estimated: 5 min

### Files

- Create: none
- Modify: none
- Delete: none

### Step 1: Preconditions

DNS `A` record for `okkhor.org` points at the VPS public IPv4 from Task 2; ports `80`/`443` are
open. Migrations and admin bootstrap are complete (Task 7).

### Step 2: Command — launch the full stack

```bash
cd /opt/okkhor
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f infrastructure/docker-compose.prod.yml ps
curl -fsS https://okkhor.org/api/health/ready
curl -fsSI https://okkhor.org/robots.txt
curl -fsSI https://okkhor.org/sitemap.xml
curl -fsSI https://okkhor.org/manifest.webmanifest
curl -fsSI https://okkhor.org/favicon.ico
curl -fsSI http://okkhor.org/ | Select-String -Pattern "301|308|location"
```

### Step 3: Expected output

`docker compose ps` lists `postgres`, `redis`, `app`, `caddy` as `running`/`healthy`, and `migrate`
as `exited (0)`. Health returns `{"status":"ready","database":"connected","checkedAt":"2026-12-02T10:00:00.000Z"}`. Each
asset probe returns `HTTP/2 200`. The HTTP probe returns a `301`/`308` to `https://okkhor.org/`.

### Step 4: Verify

Sign in at `https://okkhor.org/auth` with the Task 6 bootstrap admin phone and password; confirm the
archive loads with cover images and the watch surface plays; confirm the browser padlock shows a
valid Let's Encrypt certificate and the `strict-transport-security` header is present.

### Step 5: Commit

Message: none — deployment state, no repository change.

Files staged: none.

---

## Task 9: Document the hardened path

Owner: docs writer
Estimated: 5 min

### Files

- Create: none
- Modify: `docs/runbooks/production-cutover.md`, `docs/configuration.md`
- Delete: none

### Step 1: Preconditions

Tasks 4, 5, and 8 are complete, so the documented commands match the shipped stack.

### Step 2: Command — apply the doc edits

In `docs/runbooks/production-cutover.md`, replace section 3 "Launch Production Stack" with:

```markdown
## 3. Launch Production Stack

The stack starts Caddy (TLS edge on 80/443), a one-shot `migrate` service, `app`, `postgres`, and
`redis`. The `app` service runs a single replica because the ADR-008 scheduler is in-process.

```bash
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production up -d --build
```

The `app` service waits on `migrate` completing successfully, so migrations always precede traffic.
```

Append a new section to `docs/runbooks/production-cutover.md`:

```markdown
## 6. Rollback

If a release regresses after launch:

```bash
docker compose -f infrastructure/docker-compose.prod.yml down
git checkout v0.1.0
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production up -d --build
```

Migrations are forward-only. If the rollback crosses a migration boundary, restore the pre-deploy
dump first (see `backup-restore.md`) rather than running `node-pg-migrate down` in production.
```

In `docs/configuration.md`, add a production subsection:

```markdown
## Production (Docker Compose)

Production runs `infrastructure/docker-compose.prod.yml` with `.env.production` (mode 600, never
committed). The app runs a single replica because `OPERATIONAL_SCHEDULER_ENABLED=true` starts the
in-process ADR-008 scheduler. Caddy terminates TLS and reaches `app:3000` over the Compose network;
`app` publishes no host port. Backups run daily via `scripts/backup-postgres.sh` (see
`docs/runbooks/backup-restore.md`).
```

### Step 3: Expected output

Both files save with the new sections present and no broken heading order.

### Step 4: Verify

```bash
Select-String -Path docs/runbooks/production-cutover.md -Pattern "^## 6. Rollback"
Select-String -Path docs/configuration.md -Pattern "^## Production"
```

Expect one match in each file.

### Step 5: Commit

Message:
```
docs(runbooks): document the hardened Compose go-live, rollback, and production env
```

Files staged: `docs/runbooks/production-cutover.md`, `docs/configuration.md`

---

## Task 10: Media CDN — Cloudflare custom domain in front of R2

Owner: infra implementer
Estimated: 5 min

### Files

- Create: none (Cloudflare dashboard state and host `.env.production` state)
- Modify: `next.config.ts`
- Delete: none

### Step 1: Preconditions

The R2 bucket `okkhor-media` exists with SigV4 credentials (Task 6), the `okkhor.org` zone is
active on Cloudflare (Task 3), and DNS for the apex already points at the VPS (Task 2/Task 8). Local
development keeps `MEDIA_OBJECT_DRIVER=auto`, which degrades to the in-memory object store when R2
is unconfigured — the CDN is a production-only concern and needs nothing locally.

### Step 2: Command — attach the custom domain, then allow-list it in `next.config.ts`

In the Cloudflare dashboard, open R2 → `okkhor-media` → Settings → Custom Domains → Connect Domain,
enter `media.okkhor.org`, and let Cloudflare create the proxied CNAME. This fronts the bucket with
the Cloudflare edge (cache + TLS, zero egress). Then in the production env file on the host:

```bash
cd /opt/okkhor
sed -i 's|^R2_PUBLIC_BASE_URL=.*|R2_PUBLIC_BASE_URL=https://media.okkhor.org|' .env.production
```

File: `next.config.ts` — the `images` block must allow-list the media host, or `next/image` throws
for any cover served from the custom domain:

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

Expect an `HTTP/2` response with a `cf-cache-status` header (the edge is serving the host) and a
clean `tsc` run. Then load the archive and confirm a cover renders from `media.okkhor.org`; request
the same cover with an unlisted host to confirm `next/image` still rejects it.

### Step 5: Commit

Message:
```
feat(media): allow-list the Cloudflare-fronted R2 media host for next/image
```

Files staged: `next.config.ts`

---

<!-- END OF PLAN -->
