#!/usr/bin/env bash
# Start local Postgres 16, create the app role/database, and enable pgvector.
set -euo pipefail

if ! pg_isready -q; then
  if command -v pg_ctlcluster >/dev/null 2>&1; then
    sudo pg_ctlcluster 16 main start
  else
    sudo service postgresql start
  fi
fi

for _ in $(seq 1 30); do
  if pg_isready -q; then
    break
  fi
  sleep 1
done
pg_isready -q

sudo -u postgres psql -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'resolveai') THEN
    CREATE ROLE resolveai LOGIN PASSWORD 'resolveai' SUPERUSER;
  ELSE
    ALTER ROLE resolveai WITH LOGIN PASSWORD 'resolveai' SUPERUSER;
  END IF;
END
$$;
SQL

if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'resolveai'" | grep -q 1; then
  sudo -u postgres createdb -O resolveai resolveai
fi

sudo -u postgres psql -d resolveai -v ON_ERROR_STOP=1 -c 'CREATE EXTENSION IF NOT EXISTS vector;'
