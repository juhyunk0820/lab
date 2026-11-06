BEGIN;
SELECT pg_advisory_xact_lock(790122001);
CREATE SCHEMA IF NOT EXISTS lab_meta AUTHORIZATION lab_owner;
REVOKE ALL ON SCHEMA lab_meta FROM PUBLIC;
CREATE TABLE IF NOT EXISTS lab_meta.schema_migrations (
  version text PRIMARY KEY,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE lab_meta.schema_migrations OWNER TO lab_owner;
COMMIT;
