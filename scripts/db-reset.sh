#!/usr/bin/env bash
# Recreate the local schema and seed demo data. Works with Docker Postgres or native Postgres.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ ! -f .env ]; then
  cp .env.example .env
fi

if ! pg_isready -q; then
  if command -v docker >/dev/null 2>&1 && [ -f docker-compose.yml ]; then
    docker compose up -d
  else
    bash .cursor/ensure-postgres.sh
  fi
fi

pnpm --filter @resolveai/api exec prisma migrate reset --force
