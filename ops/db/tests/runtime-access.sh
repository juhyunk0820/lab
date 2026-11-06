#!/bin/sh
set -eu
export PGDATABASE=lab
# These assertions work on existing data and never publish, migrate or reset passwords.
PGPASSWORD="$(cat /run/secrets/db_admin_password)" psql -X -q -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 <<'SQL'
DO $$ BEGIN
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Expected admin TCP login'; END IF;
  IF (SELECT count(*) FROM lab_meta.schema_migrations WHERE version='001_content') <> 1 THEN RAISE EXCEPTION 'Initial migration missing'; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname IN ('lab_public','lab_editor') AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN RAISE EXCEPTION 'Privileged app role'; END IF;
END $$;
SQL
PGPASSWORD="$(cat /run/secrets/db_public_password)" psql -X -q -h 127.0.0.1 -U lab_public -v ON_ERROR_STOP=1 <<'SQL'
DO $$ BEGIN
  IF current_user <> 'lab_public' THEN RAISE EXCEPTION 'Expected public TCP login'; END IF;
  PERFORM 1 FROM published.posts LIMIT 1;
  BEGIN PERFORM 1 FROM content.drafts; RAISE EXCEPTION 'Public can read drafts'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE published.projects SET title='unauthorized'; RAISE EXCEPTION 'Public can write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN EXECUTE 'SET ROLE lab_owner'; RAISE EXCEPTION 'Public can become owner'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SQL
PGPASSWORD="$(cat /run/secrets/db_editor_password)" psql -X -q -h 127.0.0.1 -U lab_editor -v ON_ERROR_STOP=1 <<'SQL'
DO $$ BEGIN
  IF current_user <> 'lab_editor' THEN RAISE EXCEPTION 'Expected editor TCP login'; END IF;
  PERFORM 1 FROM content.drafts LIMIT 1;
  BEGIN EXECUTE 'CREATE TABLE content.forbidden_path_probe(id integer)'; RAISE EXCEPTION 'Editor can DDL'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE content.publications SET title='unauthorized'; RAISE EXCEPTION 'Editor can bypass publish'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SQL
printf 'PASS: existing admin/public/editor passwords authenticate via TCP; public/editor boundaries preserved.\n'
