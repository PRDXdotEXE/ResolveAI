#!/usr/bin/env bash
# Idempotent Cloud Agent install: workspace deps, Prisma client, Playwright Chromium.
set -euo pipefail
[ ! -d '/agent/repos/ResolveAI' ] || cd '/agent/repos/ResolveAI' || exit $?

if [ ! -f .env ]; then
  cp .env.example .env
fi

pnpm install --frozen-lockfile
pnpm --filter @resolveai/api prisma:generate
pnpm exec playwright install --with-deps chromium
