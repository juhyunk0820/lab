BEGIN;
DO $$ BEGIN
  IF current_user <> 'lab_editor' THEN RAISE EXCEPTION 'Expected actual editor login'; END IF;
  IF (SELECT count(*) FROM content.drafts) <> 3 THEN RAISE EXCEPTION 'Draft count changed'; END IF;
  BEGIN EXECUTE 'CREATE TABLE content.forbidden(id integer)'; RAISE EXCEPTION 'Editor can DDL'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE content.publications SET title='unauthorized'; RAISE EXCEPTION 'Editor can bypass publish'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM content.publish_post('00000000-0000-4000-8000-000000000011', 1); RAISE EXCEPTION 'Stale revision accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
  PERFORM content.publish_post('00000000-0000-4000-8000-000000000011', 2);
  IF (SELECT title FROM published.posts) <> 'NEW DRAFT NOT PUBLISHED' THEN RAISE EXCEPTION 'Explicit publish failed'; END IF;
  PERFORM content.unpublish_post('00000000-0000-4000-8000-000000000011');
  IF (SELECT count(*) FROM published.posts) <> 0 THEN RAISE EXCEPTION 'Unpublish failed'; END IF;
END $$;
ROLLBACK;
