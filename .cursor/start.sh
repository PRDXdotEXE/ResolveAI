#!/usr/bin/env bash
# Per-boot: Postgres, schema, seed. Safe to rerun if a forked agent still has services up.
set -euo pipefail
[ ! -d '/agent/repos/ResolveAI' ] || cd '/agent/repos/ResolveAI' || exit $?

if [ ! -f .env ]; then
  cp .env.example .env
fi

rm -f /tmp/resolveai-start.ready
bash .cursor/ensure-postgres.sh
pnpm db:deploy
pnpm db:seed
touch /tmp/resolveai-start.ready
