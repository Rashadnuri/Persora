#!/usr/bin/env bash
# Prepares the local test database for the TypeScript API integration tests (run AFTER test.sh):
#  - commits the DEMO fixture data (supabase/tests/harness/fixtures.sql) into $DB_TEST_NAME
#  - gives the presora_app role a LOCAL-ONLY password so the API connects exactly as in
#    production: as presora_app (no BYPASSRLS), switching to authenticated/anon per request.
# Never run against a real Supabase project. Password comes from env (local default below).
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${DB_TEST_NAME:-presora_test}"
PW="${PRESORA_APP_TEST_PASSWORD:-local-test-only}"
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/harness/fixtures.sql >/dev/null
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "alter role presora_app with login password '$PW'" >/dev/null
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -c "grant connect on database \"$DB\" to presora_app" >/dev/null
echo "api test fixtures loaded into $DB"
