
BEGIN;
SELECT pg_advisory_xact_lock(790122001);
SELECT NOT EXISTS (SELECT FROM lab_meta.schema_migrations WHERE version = :'migration_version') AS apply_migration \gset
SELECT EXISTS (SELECT FROM lab_meta.schema_migrations WHERE version = :'migration_version' AND sha256 <> :'migration_sha') AS checksum_mismatch \gset
\if :checksum_mismatch
  DO $$ BEGIN RAISE EXCEPTION 'Applied migration checksum changed; create a new migration instead.'; END $$;
\endif
\if :apply_migration
SET LOCAL ROLE lab_owner;
