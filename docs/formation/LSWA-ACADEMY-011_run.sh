#!/usr/bin/env bash
# LSWA-ACADEMY-011 — database acceptance on a DISPOSABLE PostgreSQL 17.
# Runs the full 010 suite first (pre-011 contract), then applies the 011
# migration, its acceptance tests, the rollback, a re-application and the
# Node integration tests. Same cluster rules as LSWA-ACADEMY-010_run.sh.
#   bash docs/formation/LSWA-ACADEMY-011_run.sh
# Optional: LSWA_FORMATION_MUTATION=<file.sql> is applied after the 011
# migration to prove that the 011 tests detect a regression (expected: failure).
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
DB=lswa_formation_test
run() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1"; }

echo "== server: $(psql -X -At -d postgres -c 'show server_version')"
[[ "$(psql -X -At -d postgres -c 'show server_version_num')" -ge 170000 ]] || { echo "PostgreSQL 17 required"; exit 1; }
createdb "$DB"
cd "$HERE"
run LSWA-ACADEMY-010_supabase-bootstrap.sql
run LSWA-ACADEMY-008_intake-test.sql
run LSWA-ACADEMY-010_acceptance.sql
echo "== applying 011 migration"
run LSWA-ACADEMY-011_crm-migration.sql
if [[ -n "${LSWA_FORMATION_MUTATION:-}" ]]; then
  echo "== applying mutation: $LSWA_FORMATION_MUTATION"
  run "$LSWA_FORMATION_MUTATION"
fi
run LSWA-ACADEMY-011_acceptance.sql
echo "== rollback 011"
run LSWA-ACADEMY-011_rollback.sql
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" <<'SQL'
DO $restored$
BEGIN
  IF to_regclass('public.formation_intake_events') IS NOT NULL
     OR to_regprocedure('public.formation_intake_purge()') IS NOT NULL
     OR EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'formation_intake' AND column_name = 'admin_note')
     OR has_any_column_privilege('service_role', 'public.formation_intake', 'UPDATE')
     THEN
    RAISE EXCEPTION '011 rollback incomplete';
  END IF;
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'formation_intake_status_check') NOT LIKE '%reviewed%' THEN
    RAISE EXCEPTION '007 status contract not restored';
  END IF;
  RAISE NOTICE 'PASS 011-06: rollback restores the 007 contract (no 011 objects, no UPDATE for service_role)';
END
$restored$;
SQL
echo "== re-applying 011 after rollback"
run LSWA-ACADEMY-011_crm-migration.sql
echo "== 015 post-migration check (the read-only query used in Production)"
CHECK="$(psql -X -At -F '|' -v ON_ERROR_STOP=1 -d "$DB" -f LSWA-ACADEMY-015_post-migration-check.sql)"
echo "$CHECK"
if grep -q '|f$' <<<"$CHECK" || [[ "$(grep -c '|t$' <<<"$CHECK")" -ne 11 ]]; then
  echo "FAIL 015: post-migration check"; exit 4
fi
cd "$ROOT"
node --test tests/formationDb.integration.mjs
echo "== LSWA-ACADEMY-011: all database acceptance tests passed"
