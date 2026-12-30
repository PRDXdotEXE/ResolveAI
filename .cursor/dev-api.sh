#!/usr/bin/env bash
set -euo pipefail
[ ! -d '/agent/repos/ResolveAI' ] || cd '/agent/repos/ResolveAI' || exit $?

for _ in $(seq 1 90); do
  if [ -f /tmp/resolveai-start.ready ]; then
    break
  fi
  sleep 1
done

if curl -sf http://127.0.0.1:4000/health >/dev/null 2>&1; then
  echo "API already running on :4000"
  exec sleep infinity
fi

exec pnpm --filter @resolveai/api dev
