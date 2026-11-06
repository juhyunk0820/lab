#!/bin/sh
set -eu
# Use the same assembled stdin path as apply.sh; an invalid history must stop before the body.
set +e
output=$({
    printf "\\set migration_version '001_content'\n\\set migration_sha '0000000000000000000000000000000000000000000000000000000000000000'\n"
    cat /opt/lab-db/migration-start.sql
    printf 'SELECT 1/0;\n'
    cat /opt/lab-db/migration-end.sql
} | psql -X -q -U postgres -d lab -v ON_ERROR_STOP=1 2>&1)
status=$?
set -e
if [ "$status" -ne 3 ]; then printf 'Unexpected mismatch exit code: %s\n' "$status" >&2; exit 1; fi
case "$output" in
    *'division by zero'*) printf 'Migration body ran after mismatch.\n' >&2; exit 1 ;;
    *'Applied migration checksum changed'*) printf 'PASS: changed checksum rejected before migration body, transaction rolled back.\n' ;;
    *) printf 'Unexpected migration failure: %s\n' "$output" >&2; exit 1 ;;
esac
