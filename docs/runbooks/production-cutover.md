# Production Cutover & `v0.1.0` Release Runbook

This runbook covers deploying Okkhor with **PostgreSQL 17**, **Redis 7**, and **Cloudflare R2**, and tagging the initial `v0.1.0` release on `main`.

## 1. Required Production Secrets

Start from the template and fill in every value marked REQUIRED:

```bash
cp infrastructure/.env.production.example .env.production
```

Populate these environment variables in your deployment platform (or `.env.production` for Docker
Compose). The `app` service **fails to boot** in production when a hard-required value is missing:

| Variable | Requirement |
|---|---|
| `POSTGRES_PASSWORD` | Password for the in-stack PostgreSQL 17 (compose default database) |
| `AUTH_JWT_SECRET` | Cryptographically random string, `>= 32` chars (boot fails otherwise) |
| `NEXT_PUBLIC_SITE_URL` | Canonical HTTPS origin (e.g. `https://okkhor.io`). Inlined at **build time** — set before `up --build` |
| `DATABASE_URL` | Managed PostgreSQL 17 connection string (`DB_SSL=true` in managed cloud). Leave blank to use the in-stack database |
| `MIGRATION_DATABASE_URL` | Owner-role connection string for migrations and `pg_dump` (e.g. `postgres.<ref>`). `DATABASE_URL` carries the least-privilege `okkhor_app` role (ADR-011). Falls back to `DATABASE_URL` when unset |
| `REDIS_URL` | Redis 7 connection string (`EPHEMERAL_STORAGE_DRIVER=redis`). Leave blank to use the in-stack Redis |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_BASE_URL` | Cloudflare R2 bucket + SigV4 credentials (`MEDIA_OBJECT_DRIVER=r2` — boot fails when incomplete) |
| `NOTIFICATION_EMAIL_WEBHOOK_URL` and/or `NOTIFICATION_SMS_WEBHOOK_URL` | Real delivery gateway; **at least one is required** or the server refuses to boot (`§4.7`). Pair with `NOTIFICATION_EMAIL_FROM` / `NOTIFICATION_SMS_SENDER` |
| `MEMBERSHIP_PAYMENT_PROVIDER` + credentials | Membership checkout (`§4.1`/`§4.2`). `bkash` (default) needs `BKASH_USERNAME`, `BKASH_PASSWORD`, `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_BASE_URL=https://tokenized.pay.bka.sh/v1.2.0-beta`; `sslcommerz` needs `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`; `stripe` needs `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` |
| `NEXT_PUBLIC_CDN_BASE_URL` *(recommended)* | Public CDN origin fronting the R2 bucket for cover art (`§4.5`). Inlined at **build time** |
| `BOOTSTRAP_ADMIN_PHONE`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_NAME` | Initial administrator account (run once; script is idempotent) |
| `GEMINI_API_KEY` *(optional)* | Enables AI Bangla auto-summarization (`AI_SUMMARY_DRIVER=auto`) |

## 2. Database Migration & Admin Bootstrap

Run migrations **before** routing traffic to the new container:

```bash
# Option A — directly from CI/release runner
npm run db:migrate
npm run db:verify:postgres
npm run db:bootstrap-admin

# Option B — run the image's dedicated `migrate` stage (entrypoint: scripts/db-migrate.mjs,
# which applies `supabase/migrations` with `supabase db push --remote=$MIGRATION_DATABASE_URL`)
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production build migrate
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production run --rm migrate
```

Then sync the CDN assets (`public/images` + `public/brand`) into the R2 bucket that fronts
`NEXT_PUBLIC_CDN_BASE_URL`. The app resolves `/images/…` and `/brand/…` against the CDN origin, so a
cover that is not in the bucket renders as a 404 in production. The script is idempotent:

```bash
doppler run --config prd -- npm run assets:sync:r2 -- --dry-run   # preview the 21 objects
doppler run --config prd -- npm run assets:sync:r2                # upload
```

Re-run it whenever a cover or brand asset is added under `public/`.

## 3. Launch Production Stack

The stack starts Caddy (TLS edge on 80/443), a one-shot `migrate` service, `app`, `postgres`, and
`redis`. The `app` service runs a single replica because the ADR-008 scheduler is in-process.

```bash
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production up -d --build
```

The `app` service waits on `migrate` completing successfully, so migrations always precede traffic.

## 4. Cutover Health Verification

```bash
curl -fsS https://okkhor.io/api/health/ready
# Expected: {"status":"ready","database":"connected","delivery":"ok","checkedAt":"..."}
# `delivery` is advisory: `degraded` (the R2 sentinel probe failed) does NOT fail readiness.

curl -fsSI https://okkhor.io/robots.txt
curl -fsSI https://okkhor.io/sitemap.xml
curl -fsSI https://okkhor.io/manifest.webmanifest
curl -fsSI https://okkhor.io/favicon.ico
```

## 5. Promote & Tag `v0.1.0`

After PRs merge to `development` and the promotion PR merges to `main`:

```bash
git checkout main
git pull --ff-only origin main
git tag -a v0.1.0 -m "Release v0.1.0 — Okkhor Bilingual Research Archive, Scholar OS & Admin Console"
git push origin v0.1.0
gh release create v0.1.0 --generate-notes --title "v0.1.0 — Okkhor Launch Release"
```

## 6. Rollback

If a release regresses after launch:

```bash
docker compose -f infrastructure/docker-compose.prod.yml down
git checkout v0.1.0
docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production up -d --build
```

Migrations are forward-only, with no `down`. If the rollback crosses a migration boundary, restore
the pre-deploy dump first (see `backup-restore.md`).
