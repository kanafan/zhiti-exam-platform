#!/usr/bin/env bash
set -euo pipefail
# Run from the project directory. Keep copies outside the server separately.
stamp="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
docker compose exec -T app node scripts/backup.js "/app/backups/$stamp"
printf 'Backup saved in app_backups volume: %s\n' "$stamp"
