DO $$ BEGIN
  IF current_user <> 'lab_public' THEN RAISE EXCEPTION 'Expected actual public login'; END IF;
  IF (SELECT count(*) FROM published.projects) <> 1 THEN RAISE EXCEPTION 'Private project leaked'; END IF;
  IF (SELECT count(*) FROM published.posts) <> 1 THEN RAISE EXCEPTION 'Draft or private project leaked'; END IF;
  IF (SELECT title FROM published.posts) <> 'Published synthetic' THEN RAISE EXCEPTION 'Draft overwrote public snapshot'; END IF;
  BEGIN PERFORM 1 FROM content.drafts; RAISE EXCEPTION 'Public can read drafts'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE published.projects SET title='unauthorized'; RAISE EXCEPTION 'Public can write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM content.publish_post('00000000-0000-4000-8000-000000000011', 2); RAISE EXCEPTION 'Public can publish'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN EXECUTE 'SET ROLE lab_owner'; RAISE EXCEPTION 'Public can become owner'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
