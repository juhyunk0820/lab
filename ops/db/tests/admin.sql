BEGIN;
DO $$ BEGIN
  IF (SELECT count(*) FROM lab_meta.schema_migrations) <> 1 THEN RAISE EXCEPTION 'Migration count changed'; END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname IN ('lab_public','lab_editor') AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN RAISE EXCEPTION 'Privileged app role'; END IF;
  IF pg_has_role('lab_public','lab_owner','MEMBER') OR pg_has_role('lab_editor','lab_owner','MEMBER') THEN RAISE EXCEPTION 'Owner membership leaked'; END IF;
  IF (SELECT count(*) FROM content.projects) <> 2 OR (SELECT count(*) FROM content.posts) <> 3 OR (SELECT count(*) FROM content.publications) <> 2 THEN RAISE EXCEPTION 'Fixture row counts changed'; END IF;
  IF EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('content','published','lab_meta') AND c.relowner <> (SELECT oid FROM pg_roles WHERE rolname='lab_owner')) THEN RAISE EXCEPTION 'Ownership changed'; END IF;
  BEGIN INSERT INTO content.posts(project_id,slug) VALUES('99999999-9999-4999-8999-999999999999','invalid-project'); RAISE EXCEPTION 'FK missing'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  BEGIN INSERT INTO content.posts(slug) VALUES('synthetic-published'); RAISE EXCEPTION 'Unique slug missing'; EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN INSERT INTO content.posts(slug) VALUES('Invalid Slug'); RAISE EXCEPTION 'Slug check missing'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
ROLLBACK;
