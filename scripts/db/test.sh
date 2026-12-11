#!/usr/bin/env bash
# Applies every migration to a fresh local PostgreSQL database and runs the SQL test suite.
#   scripts/db/test.sh                 # all suites
#   scripts/db/test.sh finance         # only supabase/tests/*finance*.test.sql
# Env: PGHOST/PGPORT/PGUSER (superuser, needed to create the harness roles), DB_TEST_NAME.
# The database is kept afterwards so the TypeScript integration tests can use it
# (TEST_DATABASE_URL=postgres://.../$DB_TEST_NAME).
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${DB_TEST_NAME:-presora_test}"
PSQL=(psql -X -q -v ON_ERROR_STOP=1)

dropdb --force --if-exists "$DB" >/dev/null
# harness roles are cluster-wide: drop leftovers from earlier runs in other databases is not needed;
# create them only if missing.
createdb "$DB"
if psql -X -tAc "select 1 from pg_roles where rolname='authenticated'" -d "$DB" | grep -q 1; then
  sed -e '/^create role /d' supabase/tests/harness/supabase-stub.sql | "${PSQL[@]}" -d "$DB" >/dev/null
else
  "${PSQL[@]}" -d "$DB" -f supabase/tests/harness/supabase-stub.sql >/dev/null
fi

for f in supabase/migrations/*.sql; do
  PGOPTIONS="-c client_min_messages=warning" "${PSQL[@]}" -d "$DB" -f "$f" >/dev/null || { echo "MIGRATION FAILED: $f"; exit 1; }
done
echo "migrations: $(ls supabase/migrations/*.sql | wc -l) applied"

pass=0; fail=0
for t in supabase/tests/*${1:-}*.test.sql; do
  [ -e "$t" ] || continue
  if out=$("${PSQL[@]}" -d "$DB" -f "$t" 2>&1); then
    n=$(grep -c 'PASS:' <<<"$out" || true); pass=$((pass + n))
    echo "ok    $(basename "$t") ($n checks)"
  else
    fail=$((fail + 1))
    echo "FAIL  $(basename "$t")"; grep -E 'FAIL|ERROR' <<<"$out" | head -5
  fi
done
echo "sql checks passed: $pass, failed suites: $fail"
[ "$fail" -eq 0 ]
