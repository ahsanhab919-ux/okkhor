# Backup & Restore

This runbook covers **two stacks**. The Supabase procedures are the live path; the self-hosted
procedures are retained only until the decommission completes.

- **Supabase (managed) — current.** `okkhor-prod` (ref `djpvihxvjbcyxyomfvmi`) and `okkhor-qa`
  (ref `qkvbgrtfjaeaulkaupck`), PostgreSQL 17, ap-south-1. Resilience rests on **PITR**, a **read
  replica**, and a **daily off-site logical dump** to the Cloudflare R2 bucket `okkhor-db-dr`.
- **Self-hosted (legacy, being decommissioned).** The docker-compose Postgres stack (see the last
  section).

Recovery targets for `okkhor-prod`: **RPO ≤ 5 min**, **RTO ≤ 1 h** (Tier-1).

---

## Backup (Supabase)

Continuity is provided by **two independent media**, so a Supabase-side failure cannot take both down:

1. **PITR** — continuous WAL archiving, retention ≥ 7 days, restore granularity ≤ 5 minutes
   (this is the RPO ≤ 5 min control). Enabled per project in the dashboard.
2. **Daily off-site logical dump** — `npm run db:backup` runs `pg_dump -Fc` over an **owner**
   connection and uploads to `s3://okkhor-db-dr/db-backups/<database>/<YYYY>/<MM>/<database>-<stamp>.dump`.
   Scheduled daily at **03:00 UTC** by a **systemd timer on the VPS**; the `okkhor-db-dr` bucket should
   carry a **35-day** lifecycle rule (an R2 bucket setting).

Implementation: `scripts/backup-supabase-to-r2.ts` (uses the repo SigV4 signer — no AWS SDK).
The job exits non-zero on any failure so the scheduler surfaces it.

### Scheduling (VPS systemd timer)

The dump **must** run from an allow-listed egress. `okkhor-prod` enforces a network allow-list
(dashboard → *Database → Network restrictions*), so a GitHub-hosted runner cannot reach the pooler —
its egress spans thousands of dynamic CIDRs — and the former `.github/workflows/db-backup.yml` was
retired for exactly that reason. The VPS is allow-listed, so the job runs there:

    # on the VPS, as root, from the production checkout
    bash infrastructure/install-backup-timer.sh          # defaults to /opt/okkhor

The installer builds the `backup` image, writes `/etc/systemd/system/okkhor-backup.{service,timer}`
(`OnCalendar=*-*-* 03:00:00 UTC`, `Persistent=true`), and enables the timer. It resolves the compose
and env files from the checkout; override with `OKKHOR_DIR`, `OKKHOR_ENV_FILE`, or
`OKKHOR_BACKUP_CALENDAR`. Trigger one now with `systemctl start okkhor-backup.service` and follow it
with `journalctl -u okkhor-backup.service -f`.

If the host's egress IP changes, or the allow-list is tightened, the backup starts failing with
`EADDRNOTALLOWED` — update the network allow-list in the Supabase dashboard.

Notes:

- The dump **must** use an owner connection (`MIGRATION_DATABASE_URL`); an app-role connection would
  have rows hidden by RLS.
- `--schema=public` is applied: Supabase owns `auth`, `graphql`, `pgbouncer`, etc., and dumping them
  collides under `--clean` on any restore target.
- `R2_DR_BUCKET` overrides the default bucket `okkhor-db-dr` (used to rehearse against a scratch bucket).

---

## Restore — procedure A: PITR (preferred)

Use when data was lost or corrupted and Supabase itself is healthy.

1. Dashboard → target project → *Database → Backups → Point in Time Recovery*.
2. Choose the target timestamp **just before** the incident (must be ≥ the earliest-restorable `T0`).
3. Restore into a **new / scratch project** first — never overwrite `okkhor-prod` in place.
4. Run the validation block below.
5. Re-point `DATABASE_URL` (Doppler `prd`) at the restored instance and redeploy.

## Restore — procedure B: replica failover

Use when the primary `okkhor-prod` instance is unavailable.

1. Dashboard → *Database → Replicas* → promote the read replica.
2. Confirm the promoted instance accepts writes.
3. Re-point `DATABASE_URL` (Doppler `prd`) at the promoted instance and redeploy.
4. Run the validation block below, then re-establish replication (new replica) if the promoted one
   is now primary.

## Restore — procedure C: off-site logical restore

Use when both Supabase media are unavailable (full disaster). This also proves the dump is restorable.

1. Download the newest object from `okkhor-db-dr` (Cloudflare dashboard, or any S3-compatible client
   pointed at the R2 endpoint — bucket `okkhor-db-dr`).
2. Restore into a **scratch database**:
   ```
   pg_restore --clean --if-exists --no-owner -d "$TARGET_URL" <dump-file>
   ```
3. Run the validation block below.
4. Re-point `DATABASE_URL` at the restored instance and redeploy.

## Validation block (run after every restore)

- Procedure C: `pg_restore` completes with **exit 0**.
- `SELECT count(*) FROM supabase_migrations.schema_migrations;` equals the source ledger count.
- **Row-count + md5 checksum parity per table.** For each table, the source and the restored target
  must return the same row count and checksum:

  ```sql
  SELECT count(*),
         md5(string_agg(row_to_json(t)::text, E'\n' ORDER BY row_to_json(t)::text))
  FROM public.<table> t;
  ```

- **App smoke:** `GET /` → 200; login round-trip → 200.

---

## Rehearsal

Quarterly (and after any DR change), exercise **each** procedure into a scratch target and record
the measured **RPO** (age of the newest recoverable write) and **RTO** (time to service restore).
Drills run **off-hours** and **never** destructively against `okkhor-prod`. Archive the validation
output and timings under `docs/archive/reports/`.

---

## Legacy: self-hosted stack (being decommissioned)

### Backup

Backed up by `scripts/backup-postgres.sh`, which runs `pg_dump -Fc` inside the `postgres` container
and writes a dated dump to `/var/backups/okkhor`, deleting dumps older than 14 days.

Daily job on the host:

    0 3 * * * cd /opt/okkhor && /usr/bin/bash scripts/backup-postgres.sh >> /var/log/okkhor-backup.log 2>&1

Redis holds cache and ephemeral state only (ADR-005) and is intentionally not backed up.

### Restore

    1. Stop the app so no writes race the restore:
       docker compose -f infrastructure/docker-compose.prod.yml stop app caddy
    2. Restore the newest dump:
       docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production \
         exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' \
         < /var/backups/okkhor/okkhor-YYYYMMDDTHHMMSSZ.dump
    3. Restart:
       docker compose -f infrastructure/docker-compose.prod.yml --env-file .env.production up -d

### Rehearsal

Quarterly, restore the newest dump into a scratch database (`okkhor_restore_test`) and run
`SELECT count(*) FROM supabase_migrations.schema_migrations;` to confirm the migration ledger is populated.
