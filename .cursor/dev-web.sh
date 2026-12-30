#!/usr/bin/env bash
set -euo pipefail
[ ! -d '/agent/repos/ResolveAI' ] || cd '/agent/repos/ResolveAI' || exit $?

for _ in $(seq 1 120); do
  if curl -sf http://127.0.0.1:3000 >/dev/null 2>&1; then
    echo "Web already running on :3000"
    exec sleep infinity
  fi
  if curl -sf http://127.0.0.1:4000/health >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

exec pnpm --filter @resolveai/web dev
