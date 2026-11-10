-- Applied explicitly after 001 in an isolated catalog environment.
RESET ROLE;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='lab_catalog_editor') THEN CREATE ROLE lab_catalog_editor NOLOGIN; END IF;
END $$;
SET LOCAL ROLE lab_owner;

ALTER TABLE content.projects
  ADD COLUMN catalog_key text UNIQUE CHECK (catalog_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD COLUMN catalog_revision integer NOT NULL DEFAULT 1 CHECK (catalog_revision > 0),
  ADD COLUMN publication_revision integer,
  ADD COLUMN first_published_at timestamptz,
  ADD COLUMN seed_order integer UNIQUE,
  ADD COLUMN catalog_archived boolean NOT NULL DEFAULT false,
  ADD COLUMN hosting text NOT NULL DEFAULT 'unspecified' CHECK (hosting IN ('unspecified','local','external','none')),
  ADD COLUMN show_hosting boolean NOT NULL DEFAULT false,
  ADD COLUMN show_status boolean NOT NULL DEFAULT false;

CREATE TABLE content.project_drafts (
  project_id uuid PRIMARY KEY REFERENCES content.projects,
  body jsonb NOT NULL CHECK (jsonb_typeof(body) = 'object' AND octet_length(body::text) <= 16384)
);
CREATE TABLE content.project_publications (
  project_id uuid NOT NULL REFERENCES content.projects,
  revision integer NOT NULL,
  body jsonb NOT NULL CHECK (jsonb_typeof(body) = 'object' AND octet_length(body::text) <= 16384),
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (project_id, revision)
);
ALTER TABLE content.projects ADD FOREIGN KEY (id, publication_revision)
  REFERENCES content.project_publications (project_id, revision);
ALTER TABLE content.posts ADD COLUMN catalog_key text UNIQUE;
ALTER TABLE content.publications ADD COLUMN catalog_body jsonb;

CREATE TABLE content.catalog_commands (
  actor_id uuid NOT NULL,
  command_id uuid NOT NULL,
  project_id uuid NOT NULL REFERENCES content.projects,
  action text NOT NULL,
  old_revision integer,
  new_revision integer NOT NULL,
  request_digest text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (actor_id, command_id)
);
CREATE TABLE content.catalog_seed (singleton boolean PRIMARY KEY CHECK (singleton), digest text NOT NULL);

REVOKE INSERT, UPDATE, DELETE ON content.projects, content.posts FROM lab_editor;

CREATE VIEW published.catalog_projects WITH (security_barrier = true) AS
SELECT p.id, p.slug, p.first_published_at, p.seed_order, r.body
FROM content.projects p JOIN content.project_publications r
  ON (p.id, p.publication_revision) = (r.project_id, r.revision)
WHERE p.is_public AND NOT p.catalog_archived;

CREATE VIEW published.catalog_notes WITH (security_barrier = true) AS
SELECT r.catalog_body AS body
FROM content.posts p JOIN content.publications r ON r.post_id = p.id
LEFT JOIN content.projects j ON j.id = p.project_id
WHERE r.catalog_body IS NOT NULL AND (p.project_id IS NULL OR (j.is_public AND j.publication_revision IS NOT NULL AND NOT j.catalog_archived));

GRANT SELECT ON published.catalog_projects, published.catalog_notes TO lab_public;

CREATE FUNCTION content.seed_catalog(seed jsonb) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  fingerprint text := encode(sha256(convert_to(seed::text, 'UTF8')), 'hex');
  existing text;
  item jsonb;
  target uuid;
  relation uuid;
  rank integer := 0;
BEGIN
  LOCK TABLE content.catalog_seed IN EXCLUSIVE MODE;
  SELECT digest INTO existing FROM content.catalog_seed WHERE singleton;
  IF FOUND THEN
    IF existing <> fingerprint THEN RAISE EXCEPTION 'Catalog seed differs'; END IF;
    RETURN;
  END IF;
  IF jsonb_array_length(seed->'projects') > 100 OR jsonb_array_length(seed->'notes') > 100 THEN
    RAISE EXCEPTION 'Catalog seed exceeds bounds';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(seed->'projects') LOOP
    item := item - 'evidence';
    target := NULL;
    SELECT id INTO target FROM content.projects WHERE slug = item->>'slug'
      AND catalog_key IS NULL AND title = item->>'title' AND summary = item->>'summary' AND is_public FOR UPDATE;
    IF target IS NULL THEN
      INSERT INTO content.projects (slug, title, summary, is_public)
        VALUES (item->>'slug', item->>'title', item->>'summary', true) RETURNING id INTO target;
    END IF;
    INSERT INTO content.project_drafts VALUES (target, item - ARRAY['id','slug','publication']);
    INSERT INTO content.project_publications (project_id, revision, body) VALUES (target, 1, item);
    UPDATE content.projects SET catalog_key=item->>'id', publication_revision=1, seed_order=rank,
      first_published_at='2000-01-01T00:00:00Z' WHERE id=target;
    rank := rank+1;
  END LOOP;
  FOR item IN SELECT value FROM jsonb_array_elements(seed->'notes') LOOP
    item := item - 'evidence';
    relation := NULL;
    IF item->>'projectId' IS NOT NULL THEN
      SELECT id INTO STRICT relation FROM content.projects WHERE catalog_key=item->>'projectId';
    END IF;
    target := NULL;
    SELECT p.id INTO target FROM content.posts p JOIN content.publications r ON r.post_id=p.id
      WHERE p.slug=item->>'slug' AND p.catalog_key IS NULL AND p.project_id IS NOT DISTINCT FROM relation
        AND r.title=item->>'title' AND r.summary=item->>'summary'
        AND r.body_markdown='' AND NOT EXISTS (SELECT 1 FROM content.drafts d WHERE d.post_id=p.id) FOR UPDATE OF p;
    IF target IS NULL THEN
      INSERT INTO content.posts (project_id,slug) VALUES (relation,item->>'slug') RETURNING id INTO target;
      INSERT INTO content.publications (post_id,title,summary,body_markdown,revision,published_at)
        VALUES (target,item->>'title',item->>'summary','',1,(item->>'publishedAt')::date);
    END IF;
    UPDATE content.posts SET catalog_key=item->>'id' WHERE id=target;
    UPDATE content.publications SET catalog_body=item WHERE post_id=target;
  END LOOP;
  INSERT INTO content.catalog_seed VALUES (true, fingerprint);
END $$;

CREATE FUNCTION content.catalog_edit(actor uuid, command uuid, action text, target uuid, expected integer,
  slug_value text, draft jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  project content.projects%ROWTYPE;
  previous content.catalog_commands%ROWTYPE;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array(action,target,expected,slug_value,draft)::text,'UTF8')), 'hex');
  old_revision integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || command::text, 0));
  SELECT * INTO previous FROM content.catalog_commands WHERE actor_id=actor AND command_id=command;
  IF FOUND THEN
    IF previous.request_digest <> fingerprint THEN RETURN '{"error":"conflict"}'; END IF;
    RETURN jsonb_build_object('id',previous.project_id,'revision',previous.new_revision);
  END IF;
  IF action IN ('create','save') AND (
      draft IS NULL OR jsonb_typeof(draft) <> 'object' OR octet_length(draft::text) > 16384
      OR coalesce(length(btrim(draft->>'title')),0) NOT BETWEEN 1 AND 200
      OR coalesce(length(btrim(draft->>'summary')),0) NOT BETWEEN 1 AND 2000
      OR draft - ARRAY['title','summary','cardSummary','progress','kind','tags','art','updatedAt','sections','role','organization',
        'engagement','period','outcome','sourceUrl','links','clientOwnedCode','sourceVisibility'] <> '{}'::jsonb
      OR coalesce(jsonb_typeof(draft->'sections'),'') <> 'array' OR coalesce(jsonb_typeof(draft->'tags'),'') <> 'array'
    ) THEN RETURN '{"error":"invalid"}'; END IF;
  IF action='create' THEN
    PERFORM pg_advisory_xact_lock(790122003);
    IF (SELECT count(*) FROM content.projects WHERE NOT catalog_archived) >= 100 THEN RETURN '{"error":"capacity"}'; END IF;
    IF slug_value IS NULL OR length(slug_value)>64 OR slug_value !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN RETURN '{"error":"invalid"}'; END IF;
    INSERT INTO content.projects (catalog_key,slug,title,summary)
      VALUES ('catalog-' || gen_random_uuid(),slug_value,draft->>'title',draft->>'summary') RETURNING * INTO project;
    INSERT INTO content.project_drafts VALUES (project.id,draft);
  ELSE
    SELECT * INTO project FROM content.projects WHERE id=target AND catalog_key IS NOT NULL FOR UPDATE;
    IF NOT FOUND THEN RETURN '{"error":"missing"}'; END IF;
    IF project.catalog_archived OR expected IS DISTINCT FROM project.catalog_revision THEN RETURN '{"error":"conflict"}'; END IF;
    old_revision := project.catalog_revision;
    IF action='save' THEN
      UPDATE content.project_drafts SET body=draft WHERE project_id=target;
    ELSIF action='publish' THEN
      SELECT body INTO STRICT draft FROM content.project_drafts WHERE project_id=target;
      INSERT INTO content.project_publications (project_id,revision,body)
        VALUES (target,old_revision+1,draft || jsonb_build_object('id',project.catalog_key,'slug',project.slug,'publication','published'));
      UPDATE content.projects SET publication_revision=old_revision+1, is_public=true, title=draft->>'title',
        summary=draft->>'summary', first_published_at=coalesce(first_published_at,clock_timestamp()) WHERE id=target;
    ELSIF action IN ('withdraw','archive') THEN
      UPDATE content.projects SET is_public=false, publication_revision=NULL, show_status=false,
        catalog_archived=action='archive' WHERE id=target;
    ELSE RETURN '{"error":"invalid"}';
    END IF;
    UPDATE content.projects SET catalog_revision=catalog_revision+1 WHERE id=target RETURNING * INTO project;
  END IF;
  INSERT INTO content.catalog_commands (actor_id,command_id,project_id,action,old_revision,new_revision,request_digest)
    VALUES (actor,command,project.id,action,old_revision,project.catalog_revision,fingerprint);
  RETURN jsonb_build_object('id',project.id,'revision',project.catalog_revision);
EXCEPTION WHEN unique_violation THEN RETURN '{"error":"conflict"}';
END $$;

REVOKE ALL ON FUNCTION content.seed_catalog(jsonb), content.catalog_edit(uuid,uuid,text,uuid,integer,text,jsonb) FROM PUBLIC;
CREATE FUNCTION content.catalog_note_count(target uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*)::integer FROM content.posts p JOIN content.publications r ON r.post_id=p.id
  WHERE p.project_id=target AND r.catalog_body IS NOT NULL
$$;
REVOKE ALL ON FUNCTION content.catalog_note_count(uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA content TO lab_catalog_editor;
GRANT EXECUTE ON FUNCTION content.catalog_edit(uuid,uuid,text,uuid,integer,text,jsonb),content.catalog_note_count(uuid) TO lab_catalog_editor;
GRANT SELECT ON content.projects, content.project_drafts, content.project_publications TO lab_catalog_editor;
RESET ROLE;
