#!/bin/sh
# Roles belong to the cluster, so a dump names them without creating them. Run after apply.sh --roles-only
# and before pg_restore: every role that the dump grants to or owns with, and that is missing here, becomes a
# NOLOGIN role. Logins and passwords are never created from a dump.
set -eu
schema=$(mktemp)
trap 'rm -f "$schema"' EXIT
# Written to a file first: in a pipe, an unreadable dump would look like a dump without roles.
pg_restore --schema-only --file="$schema" "$1"
sed -nE 's/^(ALTER|GRANT|REVOKE|CREATE POLICY) .* (TO|FROM|ROLE) (lab_[a-z_]+)( .*)?;$/\3/p' "$schema" | sort -u |
    while read -r role; do
        psql -X -q -v ON_ERROR_STOP=1 -v role="$role" --no-password -U postgres -d lab <<'SQL'
SELECT format('CREATE ROLE %I NOLOGIN', :'role')
WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = :'role') \gexec
SQL
    done
