-- Additive: markdown bodies, note editing, the service registry and editable home content.
-- v0.7.2 keeps working on this schema; no stored project, note or photo is rewritten.

ALTER TABLE content.project_drafts DROP CONSTRAINT project_drafts_body_check,
  ADD CONSTRAINT project_drafts_body_check CHECK (jsonb_typeof(body)='object' AND octet_length(body::text)<=131072);
ALTER TABLE content.project_publications DROP CONSTRAINT project_publications_body_check,
  ADD CONSTRAINT project_publications_body_check CHECK (jsonb_typeof(body)='object' AND octet_length(body::text)<=131072);

CREATE TABLE content.note_drafts (
  post_id uuid PRIMARY KEY REFERENCES content.posts(id),
  body jsonb NOT NULL CHECK (jsonb_typeof(body)='object' AND octet_length(body::text)<=131072),
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE content.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES content.projects(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '' CHECK (length(description)<=200),
  public_url text CHECK (public_url ~ '^https://' AND length(public_url)<=512),
  health_url text CHECK (health_url ~ '^https?://' AND length(health_url)<=512),
  position smallint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 99),
  visible boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0)
);
CREATE TABLE content.site_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  body jsonb NOT NULL CHECK (jsonb_typeof(body)='object' AND octet_length(body::text)<=16384),
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0)
);
-- One idempotency and audit ledger for the three editors above.
CREATE TABLE content.content_commands (
  actor_id uuid NOT NULL,
  command_id uuid NOT NULL,
  action text NOT NULL,
  request_digest text NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (actor_id,command_id)
);

CREATE OR REPLACE FUNCTION content.catalog_edit(actor uuid, command uuid, action text, target uuid, expected integer,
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
      draft IS NULL OR jsonb_typeof(draft) <> 'object' OR octet_length(draft::text) > 130000
      OR coalesce(length(btrim(draft->>'title')),0) NOT BETWEEN 1 AND 200
      OR coalesce(length(btrim(draft->>'summary')),0) NOT BETWEEN 1 AND 2000
      OR draft - ARRAY['title','summary','cardSummary','progress','kind','tags','art','updatedAt','sections','role','organization',
        'engagement','period','outcome','sourceUrl','links','clientOwnedCode','sourceVisibility','bodyMarkdown','repository'] <> '{}'::jsonb
      OR coalesce(jsonb_typeof(draft->'sections'),'') <> 'array' OR coalesce(jsonb_typeof(draft->'tags'),'') <> 'array'
      OR (draft ? 'bodyMarkdown' AND jsonb_typeof(draft->'bodyMarkdown') <> 'string')
      OR (draft ? 'repository' AND (jsonb_typeof(draft->'repository') <> 'object' OR draft->'clientOwnedCode' = 'true'::jsonb
        OR draft->>'sourceVisibility' = 'private'))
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

-- A note without a draft row yet is one seeded before this migration; its publication is the draft.
CREATE FUNCTION content.note_edit(actor uuid, command uuid, action text, target uuid, expected integer,
  slug_value text, draft jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  post content.posts%ROWTYPE;
  previous content.content_commands%ROWTYPE;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array('note',action,target,expected,slug_value,draft)::text,'UTF8')), 'hex');
  current_revision integer := 1;
  relation uuid;
  result jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || command::text, 0));
  SELECT * INTO previous FROM content.content_commands WHERE actor_id=actor AND command_id=command;
  IF FOUND THEN
    IF previous.request_digest <> fingerprint THEN RETURN '{"error":"conflict"}'; END IF;
    RETURN previous.result;
  END IF;
  IF action NOT IN ('create','save','publish','withdraw') THEN RETURN '{"error":"invalid"}'; END IF;
  IF action IN ('create','save') THEN
    IF draft IS NULL OR jsonb_typeof(draft) <> 'object' OR octet_length(draft::text) > 130000
      OR coalesce(length(btrim(draft->>'title')),0) NOT BETWEEN 1 AND 200
      OR coalesce(length(btrim(draft->>'summary')),0) NOT BETWEEN 1 AND 2000
      OR draft - ARRAY['title','summary','publishedAt','projectId','category','sections','bodyMarkdown'] <> '{}'::jsonb
      OR coalesce(draft->>'category','') NOT IN ('development','story')
      OR coalesce(draft->>'publishedAt','') !~ '^\d{4}-\d{2}-\d{2}$'
      OR coalesce(jsonb_typeof(draft->'sections'),'') <> 'array' OR coalesce(jsonb_typeof(draft->'bodyMarkdown'),'') <> 'string'
      OR (draft->>'projectId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM content.projects WHERE catalog_key=draft->>'projectId'))
    THEN RETURN '{"error":"invalid"}'; END IF;
  END IF;
  IF action='create' THEN
    PERFORM pg_advisory_xact_lock(790122004);
    IF (SELECT count(*) FROM content.posts WHERE catalog_key IS NOT NULL) >= 100 THEN RETURN '{"error":"capacity"}'; END IF;
    IF slug_value IS NULL OR length(slug_value)>64 OR slug_value !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN RETURN '{"error":"invalid"}'; END IF;
    INSERT INTO content.posts (slug,catalog_key) VALUES (slug_value,'note-' || gen_random_uuid()) RETURNING * INTO post;
    INSERT INTO content.note_drafts (post_id,body) VALUES (post.id,draft);
  ELSE
    SELECT * INTO post FROM content.posts WHERE id=target AND catalog_key IS NOT NULL FOR UPDATE;
    IF NOT FOUND THEN RETURN '{"error":"missing"}'; END IF;
    INSERT INTO content.note_drafts (post_id,body)
      SELECT target,catalog_body - ARRAY['id','slug','publication'] FROM content.publications
      WHERE post_id=target AND catalog_body IS NOT NULL ON CONFLICT DO NOTHING;
    SELECT revision INTO current_revision FROM content.note_drafts WHERE post_id=target FOR UPDATE;
    IF NOT FOUND OR current_revision IS DISTINCT FROM expected THEN RETURN '{"error":"conflict"}'; END IF;
    current_revision := current_revision+1;
    IF action='save' THEN
      UPDATE content.note_drafts SET body=draft WHERE post_id=target;
    ELSIF action='publish' THEN
      SELECT body INTO STRICT draft FROM content.note_drafts WHERE post_id=target;
      IF draft->>'projectId' IS NOT NULL THEN
        SELECT id INTO relation FROM content.projects WHERE catalog_key=draft->>'projectId';
        IF NOT FOUND THEN RETURN '{"error":"invalid"}'; END IF;
      END IF;
      UPDATE content.posts SET project_id=relation WHERE id=target;
      INSERT INTO content.publications AS p (post_id,title,summary,body_markdown,revision,published_at,catalog_body)
        VALUES (target,draft->>'title',draft->>'summary',coalesce(draft->>'bodyMarkdown',''),current_revision,(draft->>'publishedAt')::date,
          draft || jsonb_build_object('id',post.catalog_key,'slug',post.slug,'publication','published'))
        ON CONFLICT (post_id) DO UPDATE SET title=EXCLUDED.title,summary=EXCLUDED.summary,body_markdown=EXCLUDED.body_markdown,
          revision=EXCLUDED.revision,published_at=EXCLUDED.published_at,catalog_body=EXCLUDED.catalog_body;
    ELSE
      DELETE FROM content.publications WHERE post_id=target;
    END IF;
    UPDATE content.note_drafts SET revision=current_revision,updated_at=clock_timestamp() WHERE post_id=target;
  END IF;
  result := jsonb_build_object('id',post.id,'revision',current_revision);
  INSERT INTO content.content_commands (actor_id,command_id,action,request_digest,result)
    VALUES (actor,command,'note.' || action,fingerprint,result);
  RETURN result;
EXCEPTION
  WHEN unique_violation THEN RETURN '{"error":"conflict"}';
  WHEN datetime_field_overflow THEN RETURN '{"error":"invalid"}';
END $$;

CREATE FUNCTION content.service_edit(actor uuid, command uuid, action text, target uuid, expected integer, input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  previous content.content_commands%ROWTYPE;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array('service',action,target,expected,input)::text,'UTF8')), 'hex');
  saved content.services%ROWTYPE;
  relation uuid;
  result jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || command::text, 0));
  SELECT * INTO previous FROM content.content_commands WHERE actor_id=actor AND command_id=command;
  IF FOUND THEN
    IF previous.request_digest <> fingerprint THEN RETURN '{"error":"conflict"}'; END IF;
    RETURN previous.result;
  END IF;
  IF action NOT IN ('create','save','remove') THEN RETURN '{"error":"invalid"}'; END IF;
  IF action <> 'remove' AND input->>'projectId' IS NOT NULL THEN
    SELECT id INTO relation FROM content.projects WHERE catalog_key=input->>'projectId';
    IF NOT FOUND THEN RETURN '{"error":"invalid"}'; END IF;
  END IF;
  IF action='create' THEN
    PERFORM pg_advisory_xact_lock(790122005);
    IF (SELECT count(*) FROM content.services) >= 20 THEN RETURN '{"error":"capacity"}'; END IF;
    INSERT INTO content.services (project_id,name,description,public_url,health_url,position,visible)
      VALUES (relation,input->>'name',coalesce(input->>'description',''),input->>'publicUrl',input->>'healthUrl',
        coalesce((input->>'position')::smallint,0),coalesce((input->>'visible')::boolean,false)) RETURNING * INTO saved;
  ELSE
    SELECT * INTO saved FROM content.services WHERE id=target FOR UPDATE;
    IF NOT FOUND THEN RETURN '{"error":"missing"}'; END IF;
    IF saved.revision IS DISTINCT FROM expected THEN RETURN '{"error":"conflict"}'; END IF;
    IF action='remove' THEN
      DELETE FROM content.services WHERE id=target;
    ELSE
      UPDATE content.services SET project_id=relation,name=input->>'name',description=coalesce(input->>'description',''),
        public_url=input->>'publicUrl',health_url=input->>'healthUrl',position=coalesce((input->>'position')::smallint,0),
        visible=coalesce((input->>'visible')::boolean,false),revision=revision+1 WHERE id=target RETURNING * INTO saved;
    END IF;
  END IF;
  result := jsonb_build_object('id',saved.id,'revision',saved.revision);
  INSERT INTO content.content_commands (actor_id,command_id,action,request_digest,result)
    VALUES (actor,command,'service.' || action,fingerprint,result);
  RETURN result;
EXCEPTION WHEN check_violation OR not_null_violation OR invalid_text_representation OR numeric_value_out_of_range
  THEN RETURN '{"error":"invalid"}';
END $$;

-- Revision 0 means that nothing has been saved and the site shows its built-in defaults.
CREATE FUNCTION content.site_edit(actor uuid, command uuid, expected integer, input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  previous content.content_commands%ROWTYPE;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array('site',expected,input)::text,'UTF8')), 'hex');
  current_revision integer;
  result jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || command::text, 0));
  SELECT * INTO previous FROM content.content_commands WHERE actor_id=actor AND command_id=command;
  IF FOUND THEN
    IF previous.request_digest <> fingerprint THEN RETURN '{"error":"conflict"}'; END IF;
    RETURN previous.result;
  END IF;
  IF input IS NULL OR jsonb_typeof(input) <> 'object' OR octet_length(input::text) > 16000
    OR input - ARRAY['featured','stack','career'] <> '{}'::jsonb
    OR coalesce(jsonb_typeof(input->'featured'),'') <> 'array' OR coalesce(jsonb_typeof(input->'stack'),'') <> 'array'
    OR coalesce(jsonb_typeof(input->'career'),'') <> 'array' THEN RETURN '{"error":"invalid"}'; END IF;
  PERFORM pg_advisory_xact_lock(790122006);
  SELECT revision INTO current_revision FROM content.site_settings;
  IF coalesce(current_revision,0) IS DISTINCT FROM expected THEN RETURN '{"error":"conflict"}'; END IF;
  INSERT INTO content.site_settings (body) VALUES (input)
    ON CONFLICT (singleton) DO UPDATE SET body=EXCLUDED.body,revision=content.site_settings.revision+1;
  result := jsonb_build_object('id','site','revision',expected+1);
  INSERT INTO content.content_commands (actor_id,command_id,action,request_digest,result)
    VALUES (actor,command,'site.save',fingerprint,result);
  RETURN result;
END $$;

-- health_url is read by the web server's own checks and never rendered.
CREATE VIEW published.catalog_services WITH (security_barrier = true) AS
SELECT s.id,s.name,s.description,s.public_url,s.health_url,s.position,p.slug AS project_slug
FROM content.services s LEFT JOIN published.catalog_projects p ON p.id=s.project_id WHERE s.visible;
CREATE VIEW published.catalog_site WITH (security_barrier = true) AS SELECT body FROM content.site_settings;

-- A photo is public while a published gallery, project body or note uses it.
CREATE OR REPLACE VIEW published.catalog_media_files WITH (security_barrier = true) AS
SELECT a.id,a.digest,a.bytes FROM content.catalog_assets a
WHERE a.ready AND (EXISTS(SELECT 1 FROM published.catalog_project_media m WHERE m.id=a.id)
  OR EXISTS(SELECT 1 FROM published.catalog_projects p WHERE p.id=a.project_id
    AND strpos(p.body->>'bodyMarkdown','/project-media/' || a.id)>0)
  OR EXISTS(SELECT 1 FROM published.catalog_notes n WHERE strpos(n.body->>'bodyMarkdown','/project-media/' || a.id)>0));

REVOKE ALL ON FUNCTION content.note_edit(uuid,uuid,text,uuid,integer,text,jsonb),
  content.service_edit(uuid,uuid,text,uuid,integer,jsonb),content.site_edit(uuid,uuid,integer,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION content.note_edit(uuid,uuid,text,uuid,integer,text,jsonb),
  content.service_edit(uuid,uuid,text,uuid,integer,jsonb),content.site_edit(uuid,uuid,integer,jsonb) TO lab_catalog_editor;
GRANT SELECT ON content.posts,content.publications,content.note_drafts,content.services,content.site_settings TO lab_catalog_editor;
GRANT SELECT ON published.catalog_services,published.catalog_site TO lab_public;
