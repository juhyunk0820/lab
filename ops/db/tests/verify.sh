#!/bin/sh
set -eu
export PGDATABASE=lab
psql -X -q -U postgres -v ON_ERROR_STOP=1 -f /opt/lab-db/tests/admin.sql
PGPASSWORD="$(cat /run/secrets/db_public_password)" psql -X -q -h 127.0.0.1 -U lab_public -v ON_ERROR_STOP=1 -f /opt/lab-db/tests/public.sql
PGPASSWORD="$(cat /run/secrets/db_editor_password)" psql -X -q -h 127.0.0.1 -U lab_editor -v ON_ERROR_STOP=1 -f /opt/lab-db/tests/editor.sql
printf 'PASS: actual TCP logins, published snapshots, denied draft/DDL/writes, FK/unique/check, owner and publish/unpublish.\n'
