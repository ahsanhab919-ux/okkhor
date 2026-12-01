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
