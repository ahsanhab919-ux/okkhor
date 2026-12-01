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
