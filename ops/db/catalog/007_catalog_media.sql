CREATE TABLE content.catalog_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES content.projects,
  digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
  alt text NOT NULL CHECK (length(btrim(alt)) BETWEEN 1 AND 160),
  width integer NOT NULL CHECK (width BETWEEN 1 AND 1800),
  height integer NOT NULL CHECK (height BETWEEN 1 AND 1800),
  bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 4194304),
  ready boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (project_id, id),
  UNIQUE (project_id, digest, alt)
);
CREATE TABLE content.catalog_media_draft (
  project_id uuid NOT NULL,
  slot smallint NOT NULL CHECK (slot BETWEEN 0 AND 8),
  asset_id uuid NOT NULL,
  PRIMARY KEY (project_id,slot),
  UNIQUE (project_id,asset_id),
  FOREIGN KEY (project_id,asset_id) REFERENCES content.catalog_assets(project_id,id)
);
CREATE TABLE content.catalog_media_publication (
  project_id uuid NOT NULL,
  revision integer NOT NULL,
  slot smallint NOT NULL CHECK (slot BETWEEN 0 AND 8),
  asset_id uuid NOT NULL,
  PRIMARY KEY (project_id,revision,slot),
  FOREIGN KEY (project_id,revision) REFERENCES content.project_publications(project_id,revision),
  FOREIGN KEY (project_id,asset_id) REFERENCES content.catalog_assets(project_id,id)
);
CREATE INDEX catalog_media_public_asset ON content.catalog_media_publication (asset_id);

CREATE FUNCTION content.catalog_snapshot_media() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO content.catalog_media_publication (project_id,revision,slot,asset_id)
    SELECT d.project_id,NEW.revision,d.slot,d.asset_id FROM content.catalog_media_draft d
    JOIN content.catalog_assets a ON (a.project_id,a.id)=(d.project_id,d.asset_id)
    WHERE d.project_id=NEW.project_id AND a.ready;
  RETURN NEW;
END $$;
CREATE TRIGGER catalog_snapshot_media AFTER INSERT ON content.project_publications
FOR EACH ROW EXECUTE FUNCTION content.catalog_snapshot_media();

CREATE FUNCTION content.catalog_register_asset(target uuid, sha text, description text, w integer, h integer, size_bytes integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE asset uuid;
BEGIN
  PERFORM 1 FROM content.projects WHERE id=target AND catalog_key IS NOT NULL AND NOT catalog_archived FOR UPDATE;
  IF NOT FOUND THEN RETURN '{"error":"missing"}'; END IF;
  SELECT id INTO asset FROM content.catalog_assets WHERE project_id=target AND digest=sha AND alt=description;
  IF FOUND THEN RETURN jsonb_build_object('id',asset); END IF;
  IF (SELECT count(*) FROM content.catalog_assets WHERE project_id=target)>=48 THEN RETURN '{"error":"capacity"}'; END IF;
  INSERT INTO content.catalog_assets(project_id,digest,alt,width,height,bytes) VALUES (target,sha,description,w,h,size_bytes) RETURNING id INTO asset;
  RETURN jsonb_build_object('id',asset);
END $$;

CREATE FUNCTION content.catalog_confirm_asset(target uuid, asset uuid, sha text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH updated AS (
    UPDATE content.catalog_assets SET ready=true WHERE project_id=target AND id=asset AND digest=sha RETURNING id
  ) SELECT EXISTS (SELECT 1 FROM updated)
$$;

CREATE FUNCTION content.catalog_configure_media(actor uuid, command uuid, target uuid, expected integer, cover uuid, gallery uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  project content.projects%ROWTYPE;
  previous content.catalog_commands%ROWTYPE;
  chosen uuid[] := array_remove(array_prepend(cover,gallery),NULL);
  fingerprint text := encode(sha256(convert_to(jsonb_build_array('media',target,expected,cover,gallery)::text,'UTF8')), 'hex');
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || command::text, 0));
  SELECT * INTO previous FROM content.catalog_commands WHERE actor_id=actor AND command_id=command;
  IF FOUND THEN
    IF previous.request_digest<>fingerprint THEN RETURN '{"error":"conflict"}'; END IF;
    RETURN jsonb_build_object('id',previous.project_id,'revision',previous.new_revision);
  END IF;
  SELECT * INTO project FROM content.projects WHERE id=target AND catalog_key IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN '{"error":"missing"}'; END IF;
  IF project.catalog_archived OR project.catalog_revision IS DISTINCT FROM expected THEN RETURN '{"error":"conflict"}'; END IF;
  IF gallery IS NULL OR cardinality(gallery)>8 OR array_position(gallery,NULL) IS NOT NULL OR
    (SELECT count(*) FROM content.catalog_assets WHERE project_id=target AND id=ANY(chosen) AND ready)<>cardinality(chosen)
  THEN RETURN '{"error":"invalid"}'; END IF;

  DELETE FROM content.catalog_media_draft WHERE project_id=target;
  IF cover IS NOT NULL THEN INSERT INTO content.catalog_media_draft VALUES(target,0,cover); END IF;
  INSERT INTO content.catalog_media_draft (project_id,slot,asset_id)
    SELECT target,i,asset FROM unnest(gallery) WITH ORDINALITY AS g(asset,i);
  UPDATE content.projects SET catalog_revision=expected+1 WHERE id=target;
  INSERT INTO content.catalog_commands(actor_id,command_id,project_id,action,old_revision,new_revision,request_digest)
    VALUES(actor,command,target,'media',expected,expected+1,fingerprint);
  RETURN jsonb_build_object('id',target,'revision',expected+1);
END $$;

CREATE VIEW published.catalog_project_media WITH (security_barrier = true) AS
SELECT p.id AS project_id, m.slot, a.id, a.alt, a.width, a.height
FROM published.catalog_projects p JOIN content.projects j ON j.id=p.id
JOIN content.catalog_media_publication m ON (m.project_id,m.revision)=(p.id,j.publication_revision)
JOIN content.catalog_assets a ON (a.project_id,a.id)=(m.project_id,m.asset_id)
WHERE a.ready;
CREATE VIEW published.catalog_media_files WITH (security_barrier = true) AS
SELECT a.id,a.digest,a.bytes FROM content.catalog_assets a
WHERE a.ready AND EXISTS(SELECT 1 FROM published.catalog_project_media m WHERE m.id=a.id);

REVOKE ALL ON FUNCTION content.catalog_snapshot_media(),content.catalog_register_asset(uuid,text,text,integer,integer,integer),
  content.catalog_confirm_asset(uuid,uuid,text),content.catalog_configure_media(uuid,uuid,uuid,integer,uuid,uuid[]) FROM PUBLIC;
GRANT SELECT ON content.catalog_assets,content.catalog_media_draft TO lab_catalog_editor;
GRANT EXECUTE ON FUNCTION content.catalog_register_asset(uuid,text,text,integer,integer,integer),
  content.catalog_confirm_asset(uuid,uuid,text),content.catalog_configure_media(uuid,uuid,uuid,integer,uuid,uuid[]) TO lab_catalog_editor;
GRANT SELECT ON published.catalog_project_media,published.catalog_media_files TO lab_public;
