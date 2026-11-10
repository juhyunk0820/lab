CREATE FUNCTION content.catalog_restore(actor uuid, command uuid, target uuid, expected integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  project content.projects%ROWTYPE;
  previous content.catalog_commands%ROWTYPE;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array('restore',target,expected)::text,'UTF8')), 'hex');
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || command::text, 0));
  SELECT * INTO previous FROM content.catalog_commands WHERE actor_id=actor AND command_id=command;
  IF FOUND THEN
    IF previous.request_digest<>fingerprint THEN RETURN '{"error":"conflict"}'; END IF;
    RETURN jsonb_build_object('id',previous.project_id,'revision',previous.new_revision);
  END IF;

  -- Share the active-project capacity lock with catalog_edit('create').
  PERFORM pg_advisory_xact_lock(790122003);
  SELECT * INTO project FROM content.projects WHERE id=target AND catalog_key IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN '{"error":"missing"}'; END IF;
  IF NOT project.catalog_archived OR project.catalog_revision IS DISTINCT FROM expected THEN
    RETURN '{"error":"conflict"}';
  END IF;
  IF (SELECT count(*) FROM content.projects WHERE NOT catalog_archived)>=100 THEN RETURN '{"error":"capacity"}'; END IF;

  UPDATE content.projects
  SET catalog_archived=false,is_public=false,publication_revision=NULL,show_status=false,catalog_revision=expected+1
  WHERE id=target;
  INSERT INTO content.catalog_commands(actor_id,command_id,project_id,action,old_revision,new_revision,request_digest)
  VALUES(actor,command,target,'restore',expected,expected+1,fingerprint);
  RETURN jsonb_build_object('id',target,'revision',expected+1);
END $$;

REVOKE ALL ON FUNCTION content.catalog_restore(uuid,uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION content.catalog_restore(uuid,uuid,uuid,integer) TO lab_catalog_editor;
