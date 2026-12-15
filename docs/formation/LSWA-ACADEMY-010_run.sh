#!/usr/bin/env bash
# LSWA-ACADEMY-010 — full database acceptance run on a DISPOSABLE PostgreSQL 17.
#
# Default: creates a private cluster in a temporary directory (Unix socket only,
# no TCP port), runs every test and deletes the cluster on exit.
#   bash docs/formation/LSWA-ACADEMY-010_run.sh
#
# CI / external server: set LSWA_FORMATION_PGHOST (and LSWA_FORMATION_PGPORT).
# The server must be disposable, with superuser "postgres" and no existing
# database named lswa_formation_test. Nothing is ever dropped.
#
# Optional: LSWA_FORMATION_MUTATION=<file.sql> is applied after the schema to
# prove that the tests detect a regression (expected outcome: failure).
set -euo pipefail
export LC_ALL="${LC_ALL:-en_US.UTF-8}"
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
BIN="${PG_BIN:-$(dirname "$(command -v pg_ctl)")}"

if [[ -z "${LSWA_FORMATION_PGHOST:-}" ]]; then
  TMP="$(mktemp -d)"
  trap '"$BIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
  "$BIN/initdb" -D "$TMP/data" -U postgres --auth=trust --encoding=UTF8 --locale=C >/dev/null
  "$BIN/pg_ctl" -D "$TMP/data" -l "$TMP/server.log" -w \
    -o "-c listen_addresses='' -c unix_socket_directories='$TMP' -c port=54917" start >/dev/null
  export LSWA_FORMATION_PGHOST="$TMP" LSWA_FORMATION_PGPORT=54917
fi
export PGHOST="$LSWA_FORMATION_PGHOST" PGPORT="${LSWA_FORMATION_PGPORT:-5432}" PGUSER=postgres

echo "== server: $(psql -X -At -d postgres -c 'show server_version')"
[[ "$(psql -X -At -d postgres -c 'show server_version_num')" -ge 170000 ]] || { echo "PostgreSQL 17 required"; exit 1; }
createdb lswa_formation_test
cd "$HERE"
psql -X -q -d lswa_formation_test -f LSWA-ACADEMY-010_supabase-bootstrap.sql
psql -X -q -d lswa_formation_test -f LSWA-ACADEMY-008_intake-test.sql
if [[ -n "${LSWA_FORMATION_MUTATION:-}" ]]; then
  echo "== applying mutation: $LSWA_FORMATION_MUTATION"
  psql -X -q -v ON_ERROR_STOP=1 -d lswa_formation_test -f "$LSWA_FORMATION_MUTATION"
fi
psql -X -q -d lswa_formation_test -f LSWA-ACADEMY-010_acceptance.sql
cd "$ROOT"
node --test tests/formationDb.integration.mjs
echo "== LSWA-ACADEMY-010: all database acceptance tests passed"
