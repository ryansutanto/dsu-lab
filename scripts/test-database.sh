#!/usr/bin/env bash
# Isolated disposable PostgreSQL; no host port, production URL or credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
image='postgres:17@sha256:b8faeff7712663c2773a190181e1246e37e364b887611c04658c28b44e2408fe'
container="labpc-db-test-${RANDOM}-$$"
cleanup() { docker rm -f "$container" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker run -d --name "$container" --network none \
  -e POSTGRES_HOST_AUTH_METHOD=trust "$image" >/dev/null
ready=0
for _ in {1..60}; do
  # The image briefly starts a socket-only bootstrap server, then restarts it.
  # Wait for the final TCP listener to avoid migrating during that restart.
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 0.5
done
if [[ "$ready" != 1 ]]; then
  docker logs "$container"
  exit 1
fi
run_sql() { docker exec -i "$container" psql -X -U postgres -v ON_ERROR_STOP=1 < "$1"; }
run_sql supabase/tests/bootstrap.sql
for migration in supabase/migrations/*.sql; do run_sql "$migration"; done
run_sql supabase/seed.sql
run_sql supabase/seed.sql
python3 supabase/tests/run.py "$container"
