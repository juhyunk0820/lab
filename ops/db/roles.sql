\set ECHO none
\set QUIET on
\getenv public_password LAB_PUBLIC_PASSWORD
\getenv editor_password LAB_EDITOR_PASSWORD
BEGIN;
SELECT pg_advisory_xact_lock(790122001);
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'lab_owner') THEN CREATE ROLE lab_owner NOLOGIN; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'lab_public') THEN CREATE ROLE lab_public LOGIN; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'lab_editor') THEN CREATE ROLE lab_editor LOGIN; END IF;
END $$;
ALTER ROLE lab_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE lab_public LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 10;
ALTER ROLE lab_editor LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;
SELECT format('ALTER ROLE lab_public PASSWORD %L', :'public_password') \gexec
SELECT format('ALTER ROLE lab_editor PASSWORD %L', :'editor_password') \gexec
REVOKE ALL ON DATABASE lab FROM PUBLIC;
GRANT CONNECT ON DATABASE lab TO lab_public, lab_editor;
GRANT CONNECT, CREATE ON DATABASE lab TO lab_owner;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER ROLE lab_public SET statement_timeout = '5s';
ALTER ROLE lab_editor SET statement_timeout = '10s';
ALTER ROLE lab_public SET search_path = pg_catalog, published;
ALTER ROLE lab_editor SET search_path = pg_catalog, content;
ALTER ROLE lab_editor SET idle_in_transaction_session_timeout = '15s';
COMMIT;
