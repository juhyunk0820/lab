#!/bin/sh
set -eu
# Never enable xtrace. Secrets travel only through this process environment and stdin.
export LAB_PUBLIC_PASSWORD="$(cat /run/secrets/db_public_password)"
export LAB_EDITOR_PASSWORD="$(cat /run/secrets/db_editor_password)"
export PGDATABASE=lab PGUSER=postgres
psql -X -q -v ON_ERROR_STOP=1 -f /opt/lab-db/roles.sql
unset LAB_PUBLIC_PASSWORD LAB_EDITOR_PASSWORD
if [ "${1:-}" = '--roles-only' ]; then
    printf 'DB roles ready (schema intentionally untouched).\n'
    exit 0
fi
psql -X -q -v ON_ERROR_STOP=1 -f /opt/lab-db/metadata.sql
for migration in /opt/lab-db/migrations/*.sql; do
    version=$(basename "$migration" .sql)
    checksum=$(sha256sum "$migration" | cut -d ' ' -f 1)
    {
        printf "\\set migration_version '%s'\n\\set migration_sha '%s'\n" "$version" "$checksum"
        cat /opt/lab-db/migration-start.sql
        cat "$migration"
        cat /opt/lab-db/migration-end.sql
    } | psql -X -q -v ON_ERROR_STOP=1
done
printf 'DB roles and checked migrations are ready.\n'
