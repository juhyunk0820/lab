
RESET ROLE;
INSERT INTO lab_meta.schema_migrations(version, sha256) VALUES (:'migration_version', :'migration_sha');
\endif
COMMIT;
