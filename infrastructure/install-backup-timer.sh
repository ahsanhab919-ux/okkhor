#!/usr/bin/env bash
#
# Installs the daily off-site database backup (Phase P3) as a systemd timer on the VPS.
#
# Why the VPS: the managed Postgres (Supabase) enforces a network allow-list, and GitHub-hosted
# runners span thousands of dynamic CIDRs that cannot be allow-listed. The VPS *is* allow-listed, so
# the timer here replaces the retired .github/workflows/db-backup.yml. See docs/runbooks/backup-restore.md.
#
# Usage (on the VPS, as root), from the production checkout:
#   bash infrastructure/install-backup-timer.sh [REPO_DIR]
#
# Overridable via environment:
#   OKKHOR_DIR              repository checkout (default: /opt/okkhor; positional arg wins)
#   OKKHOR_ENV_FILE         env file passed to compose (default: first of .env.production, app.env)
#   OKKHOR_BACKUP_CALENDAR  systemd OnCalendar expression (default: *-*-* 03:00:00 UTC)
set -euo pipefail

REPO_DIR="${1:-${OKKHOR_DIR:-/opt/okkhor}}"
ENV_CANDIDATES=("${OKKHOR_ENV_FILE:-}" ".env.production" "app.env")
BACKUP_CALENDAR="${OKKHOR_BACKUP_CALENDAR:-*-*-* 03:00:00 UTC}"
COMPOSE_REL="infrastructure/docker-compose.prod.yml"
SERVICE_NAME="okkhor-backup"
UNIT_DIR="/etc/systemd/system"

fail() {
  echo "[install-backup-timer] $*" >&2
  exit 1
}

[ "$(id -u)" -eq 0 ] || fail "run as root (systemd units live in ${UNIT_DIR})."

[ -d "${REPO_DIR}" ] || fail "repository dir not found: ${REPO_DIR}"
COMPOSE_FILE="${REPO_DIR}/${COMPOSE_REL}"
[ -f "${COMPOSE_FILE}" ] || fail "compose file not found: ${COMPOSE_FILE}"

DOCKER_BIN="$(command -v docker || true)"
[ -n "${DOCKER_BIN}" ] || fail "docker not found on PATH."

# Resolve the env file: an explicit override wins, else the first candidate that exists in the checkout.
ENV_FILE=""
for candidate in "${ENV_CANDIDATES[@]}"; do
  [ -n "${candidate}" ] || continue
  if [ "${candidate#/}" != "${candidate}" ]; then
    resolved="${candidate}"          # absolute path given
  else
    resolved="${REPO_DIR}/${candidate}"
  fi
  if [ -f "${resolved}" ]; then
    ENV_FILE="${resolved}"
    break
  fi
done
[ -n "${ENV_FILE}" ] || fail "no env file found in ${REPO_DIR} (looked for .env.production, app.env; set OKKHOR_ENV_FILE to override)."

echo "[install-backup-timer] repo:    ${REPO_DIR}"
echo "[install-backup-timer] compose: ${COMPOSE_FILE}"
echo "[install-backup-timer] env:     ${ENV_FILE}"
echo "[install-backup-timer] docker:  ${DOCKER_BIN}"

# Build the dedicated backup image now; the timer only runs it (no per-run build).
echo "[install-backup-timer] building the backup image…"
"${DOCKER_BIN}" compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" --profile backup build backup

cat > "${UNIT_DIR}/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Okkhor off-site database backup (pg_dump -Fc -> Cloudflare R2)
Documentation=file://${REPO_DIR}/docs/runbooks/backup-restore.md
Requires=docker.service
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
WorkingDirectory=${REPO_DIR}
ExecStart=${DOCKER_BIN} compose -f ${COMPOSE_FILE} --env-file ${ENV_FILE} --profile backup run --rm backup
EOF

cat > "${UNIT_DIR}/${SERVICE_NAME}.timer" <<EOF
[Unit]
Description=Daily off-site database backup

[Timer]
OnCalendar=${BACKUP_CALENDAR}
# Fire a missed run (e.g. the host was down at 03:00) shortly after the next boot.
Persistent=true
RandomizedDelaySec=15min

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now "${SERVICE_NAME}.timer"

echo "[install-backup-timer] installed ${UNIT_DIR}/${SERVICE_NAME}.{service,timer}"
systemctl list-timers "${SERVICE_NAME}.timer" --no-pager || true
cat <<EOF

Next steps:
  - Run one backup now:   systemctl start ${SERVICE_NAME}.service
  - Follow its logs:      journalctl -u ${SERVICE_NAME}.service -f
  - Rehearse without uploading: ${DOCKER_BIN} compose -f ${COMPOSE_FILE} --env-file ${ENV_FILE} --profile backup run --rm backup --dry-run
EOF
