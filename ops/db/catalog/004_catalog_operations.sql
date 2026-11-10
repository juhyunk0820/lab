-- Explicitly applied after 002 and 003. The public function can read only
-- the columns needed to determine the fixed public badge vocabulary.
RESET ROLE;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='lab_catalog_status') THEN CREATE ROLE lab_catalog_status NOLOGIN; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='lab_catalog_sampler') THEN CREATE ROLE lab_catalog_sampler NOLOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA ops TO lab_owner, lab_catalog_status;
GRANT SELECT (id,name,key,state), UPDATE (revision) ON ops.projects TO lab_owner;
GRANT SELECT (id,project_id,key,label,kind) ON ops.environments TO lab_owner;
GRANT SELECT (id,project_id,environment_id,key,label) ON ops.services TO lab_owner;
GRANT SELECT (id,project_id,environment_id,service_id,key,kind) ON ops.sources TO lab_owner;
GRANT SELECT (id,source_id,generation,state) ON ops.source_bindings TO lab_owner;
GRANT SELECT (binding_id, event_kind, event_code, event_at, payload) ON ops.events TO lab_owner;
GRANT REFERENCES ON ops.projects, ops.environments, ops.sources, ops.source_bindings, ops.instances TO lab_owner;
SET LOCAL ROLE lab_owner;
CREATE INDEX catalog_batches_by_observation ON ops.ingest_batches (binding_id, collected_at DESC, received_at DESC, id DESC);
CREATE INDEX catalog_docker_by_observation ON ops.events (binding_id, event_at DESC, id DESC);

CREATE TABLE content.catalog_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES content.projects,
  ops_project_id uuid NOT NULL REFERENCES ops.projects,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ended_at timestamptz,
  UNIQUE (id, ops_project_id)
);
CREATE UNIQUE INDEX catalog_current_link ON content.catalog_links(project_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX catalog_current_target ON content.catalog_links(ops_project_id) WHERE ended_at IS NULL;
CREATE FUNCTION content.catalog_end_archived_link() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE content.catalog_links SET ended_at=clock_timestamp() WHERE project_id=NEW.id AND ended_at IS NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER catalog_archive_link AFTER UPDATE OF catalog_archived ON content.projects
  FOR EACH ROW WHEN (NEW.catalog_archived AND NOT OLD.catalog_archived) EXECUTE FUNCTION content.catalog_end_archived_link();
CREATE TABLE content.catalog_checks (
  link_id uuid NOT NULL,
  ops_project_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  service_id uuid NOT NULL,
  source_id uuid NOT NULL,
  binding_id uuid NOT NULL,
  docker_source_id uuid,
  docker_binding_id uuid,
  code text NOT NULL CHECK (code IN ('http.ready','http.live','db.ready')),
  check_key text NOT NULL CHECK (check_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(check_key)<=48),
  PRIMARY KEY (link_id,binding_id),
  FOREIGN KEY (link_id,ops_project_id) REFERENCES content.catalog_links(id,ops_project_id),
  FOREIGN KEY (ops_project_id,environment_id,service_id,source_id) REFERENCES ops.sources(project_id,environment_id,service_id,id),
  FOREIGN KEY (source_id,binding_id) REFERENCES ops.source_bindings(source_id,id),
  FOREIGN KEY (ops_project_id,environment_id,service_id,docker_source_id) REFERENCES ops.sources(project_id,environment_id,service_id,id),
  FOREIGN KEY (docker_source_id,docker_binding_id) REFERENCES ops.source_bindings(source_id,id),
  CHECK ((docker_source_id IS NULL) = (docker_binding_id IS NULL))
);
CREATE TABLE content.catalog_runtime_samples (
  binding_id uuid PRIMARY KEY REFERENCES ops.source_bindings,
  service_id uuid NOT NULL,
  instance_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('running','stopped','unhealthy')),
  observed_at timestamptz NOT NULL,
  FOREIGN KEY (service_id,instance_id) REFERENCES ops.instances(service_id,id)
);

CREATE FUNCTION content.catalog_sample(binding uuid, instance uuid, runtime_state text, observed timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE service uuid;
BEGIN
  SELECT s.service_id INTO STRICT service
    FROM ops.source_bindings b JOIN ops.sources s ON s.id=b.source_id JOIN ops.projects p ON p.id=s.project_id
    WHERE b.id=binding AND b.state='active' AND s.kind='docker' AND p.state='active'
    FOR UPDATE OF p;
  IF observed > statement_timestamp() OR observed <= statement_timestamp()-interval '5 minutes' THEN
    RAISE EXCEPTION 'Invalid sample time';
  END IF;
  INSERT INTO content.catalog_runtime_samples VALUES (binding,service,instance,runtime_state,observed)
    ON CONFLICT (binding_id) DO UPDATE SET instance_id=EXCLUDED.instance_id,state=EXCLUDED.state,observed_at=EXCLUDED.observed_at
    WHERE content.catalog_runtime_samples.observed_at < EXCLUDED.observed_at;
END $$;

CREATE FUNCTION content.catalog_targets() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(x ORDER BY x->>'name',x->>'id'), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('id',p.id,'name',p.name,'key',p.key,'checks',coalesce((
      SELECT jsonb_agg(jsonb_build_object('binding',b.id,'label',e.label || ' / ' || v.label || ' / ' || s.key,
        'environment',e.id,'code',fact.event_code,'checkKey',fact.payload->>'checkKey') ORDER BY e.key,v.key,s.key)
      FROM ops.sources s JOIN ops.environments e ON e.id=s.environment_id JOIN ops.services v ON v.id=s.service_id
      JOIN ops.source_bindings b ON b.source_id=s.id AND b.state='active'
      JOIN LATERAL (
        SELECT f.event_code,f.payload FROM ops.events f WHERE f.binding_id=b.id
          AND f.event_code IN ('http.ready','http.live','db.ready') ORDER BY f.event_at DESC LIMIT 1
      ) fact ON true WHERE s.project_id=p.id AND s.kind='probe' AND e.kind='production'
    ), '[]'::jsonb)) AS x FROM ops.projects p WHERE p.state='active'
      AND EXISTS (SELECT 1 FROM ops.sources s JOIN ops.source_bindings b ON b.source_id=s.id AND b.state='active' WHERE s.project_id=p.id)
    ORDER BY p.key LIMIT 100
  ) items
$$;

CREATE FUNCTION content.catalog_configure(actor uuid, command uuid, target uuid, expected integer, classification text,
  ops_target uuid, environment uuid, public_hosting boolean, public_status boolean, checks jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  project content.projects%ROWTYPE;
  previous content.catalog_commands%ROWTYPE;
  link content.catalog_links%ROWTYPE;
  old_ops uuid;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array(target,expected,classification,ops_target,environment,public_hosting,public_status,checks)::text,'UTF8')), 'hex');
  choice jsonb;
  selected record;
  docker_source uuid;
  docker_binding uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || command::text, 0));
  SELECT * INTO previous FROM content.catalog_commands WHERE actor_id=actor AND command_id=command;
  IF FOUND THEN
    IF previous.request_digest <> fingerprint THEN RETURN '{"error":"conflict"}'; END IF;
    RETURN jsonb_build_object('id',previous.project_id,'revision',previous.new_revision);
  END IF;
  IF classification NOT IN ('unspecified','local','external','none') OR classification IS NULL
    OR public_hosting IS NULL OR public_status IS NULL OR jsonb_typeof(checks) IS DISTINCT FROM 'array'
    OR jsonb_array_length(checks)>16
    OR (classification='local') <> (ops_target IS NOT NULL)
    OR (classification='unspecified' AND public_hosting)
    OR (public_status AND (classification<>'local' OR NOT public_hosting OR environment IS NULL OR jsonb_array_length(checks)=0))
    OR (NOT public_status AND (environment IS NOT NULL OR jsonb_array_length(checks)<>0))
  THEN RETURN '{"error":"invalid"}'; END IF;
  SELECT ops_project_id INTO old_ops FROM content.catalog_links WHERE project_id=target AND ended_at IS NULL;
  PERFORM id FROM ops.projects WHERE id IN (old_ops,ops_target) ORDER BY id FOR UPDATE;
  SELECT * INTO project FROM content.projects WHERE id=target AND catalog_key IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN '{"error":"missing"}'; END IF;
  SELECT * INTO link FROM content.catalog_links WHERE project_id=target AND ended_at IS NULL;
  IF project.catalog_archived OR project.catalog_revision IS DISTINCT FROM expected OR link.ops_project_id IS DISTINCT FROM old_ops THEN
    RETURN '{"error":"conflict"}';
  END IF;
  IF ops_target IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ops.projects p JOIN ops.sources s ON s.project_id=p.id
    JOIN ops.source_bindings b ON b.source_id=s.id AND b.state='active' WHERE p.id=ops_target AND p.state='active'
  ) THEN RETURN '{"error":"scope"}'; END IF;
  IF public_status AND NOT EXISTS (
    SELECT 1 FROM ops.environments e WHERE e.id=environment AND e.project_id=ops_target AND e.kind='production'
  ) THEN RETURN '{"error":"scope"}'; END IF;
  IF link.ops_project_id IS DISTINCT FROM ops_target THEN
    IF link.id IS NOT NULL THEN
      UPDATE content.catalog_links SET ended_at=clock_timestamp() WHERE id=link.id;
    END IF;
    IF ops_target IS NOT NULL THEN
      INSERT INTO content.catalog_links (project_id,ops_project_id) VALUES (target,ops_target) RETURNING * INTO link;
    ELSE link := NULL;
    END IF;
  END IF;
  IF link.id IS NOT NULL THEN DELETE FROM content.catalog_checks WHERE link_id=link.id; END IF;
  FOR choice IN SELECT value FROM jsonb_array_elements(checks) LOOP
    SELECT s.id,s.service_id,b.id AS binding INTO selected FROM ops.sources s JOIN ops.source_bindings b ON b.source_id=s.id
      WHERE b.id=(choice->>'binding')::uuid AND b.state='active' AND s.kind='probe'
        AND s.project_id=ops_target AND s.environment_id=environment
        AND EXISTS (SELECT 1 FROM ops.events f WHERE f.binding_id=b.id AND f.event_code=choice->>'code'
          AND f.payload->>'checkKey'=choice->>'checkKey');
    IF NOT FOUND THEN RAISE EXCEPTION 'Invalid catalog scope' USING ERRCODE='P0002'; END IF;
    docker_source := NULL;
    docker_binding := NULL;
    SELECT s.id,b.id INTO docker_source,docker_binding FROM ops.sources s JOIN ops.source_bindings b ON b.source_id=s.id
      WHERE s.service_id=selected.service_id AND s.kind='docker' AND b.state='active'
        AND 1=(SELECT count(*) FROM ops.sources d JOIN ops.source_bindings db ON db.source_id=d.id
          WHERE d.service_id=selected.service_id AND d.kind='docker' AND db.state='active');
    INSERT INTO content.catalog_checks VALUES (link.id,ops_target,environment,selected.service_id,selected.id,selected.binding,
      docker_source,docker_binding,choice->>'code',choice->>'checkKey');
  END LOOP;
  UPDATE content.projects SET hosting=classification,show_hosting=public_hosting,show_status=public_status,
    catalog_revision=expected+1 WHERE id=target;
  INSERT INTO content.catalog_commands (actor_id,command_id,project_id,action,old_revision,new_revision,request_digest)
    VALUES (actor,command,target,'hosting',expected,expected+1,fingerprint);
  RETURN jsonb_build_object('id',target,'revision',expected+1);
EXCEPTION WHEN no_data_found THEN RETURN '{"error":"scope"}';
  WHEN unique_violation THEN RETURN '{"error":"conflict"}';
  WHEN invalid_text_representation OR check_violation THEN RETURN '{"error":"invalid"}';
END $$;

REVOKE ALL ON FUNCTION content.catalog_targets(), content.catalog_sample(uuid,uuid,text,timestamptz),
  content.catalog_configure(uuid,uuid,uuid,integer,text,uuid,uuid,boolean,boolean,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION content.catalog_targets(),
  content.catalog_configure(uuid,uuid,uuid,integer,text,uuid,uuid,boolean,boolean,jsonb) TO lab_catalog_editor;
GRANT USAGE ON SCHEMA content TO lab_catalog_sampler, lab_catalog_status;
GRANT EXECUTE ON FUNCTION content.catalog_sample(uuid,uuid,text,timestamptz) TO lab_catalog_sampler;
GRANT SELECT ON content.catalog_links, content.catalog_checks TO lab_catalog_editor;
GRANT SELECT (id,is_public,catalog_archived,publication_revision,hosting,show_hosting,show_status) ON content.projects TO lab_catalog_status;
GRANT SELECT ON content.catalog_links, content.catalog_checks, content.catalog_runtime_samples TO lab_catalog_status;
RESET ROLE;

GRANT SELECT (id,state) ON ops.projects TO lab_catalog_status;
GRANT SELECT (id,project_id) ON ops.sources TO lab_catalog_status;
GRANT SELECT (id,source_id,state) ON ops.source_bindings TO lab_catalog_status;
GRANT SELECT (id,binding_id,collected_at,attempt_result,coverage,received_at) ON ops.ingest_batches TO lab_catalog_status;
GRANT SELECT (id,binding_id,batch_id,event_kind,event_code,instance_id,event_at,observed_at,payload) ON ops.events TO lab_catalog_status;
GRANT USAGE, CREATE ON SCHEMA published TO lab_catalog_status;
SET LOCAL ROLE lab_catalog_status;
CREATE FUNCTION published.catalog_badges(ids uuid[]) RETURNS TABLE(id uuid, hosting text, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH visible AS (
    SELECT p.id,p.hosting,p.show_status,l.id AS link_id
    FROM content.projects p LEFT JOIN content.catalog_links l ON l.project_id=p.id AND l.ended_at IS NULL
    LEFT JOIN ops.projects target ON target.id=l.ops_project_id AND target.state='active'
    WHERE cardinality(ids)<=100 AND p.id=ANY(ids) AND p.is_public AND NOT p.catalog_archived
      AND p.publication_revision IS NOT NULL AND p.show_hosting
      AND (p.hosting IN ('external','none') OR (p.hosting='local' AND EXISTS (
        SELECT 1 FROM ops.sources s JOIN ops.source_bindings b ON b.source_id=s.id AND b.state='active' WHERE s.project_id=target.id)))
  ), checks AS (
    SELECT v.id,c.service_id,b.state='active' AND (d.id IS NULL OR d.state='active') AS current_binding,
      CASE
        WHEN f.id IS NOT NULL AND f.observed_at>statement_timestamp() THEN 'unknown'
        WHEN rt.observed_at>statement_timestamp()-interval '5 minutes' AND rt.observed_at<=statement_timestamp()
          AND (de.event_at IS NULL OR rt.observed_at>=de.event_at)
          AND (de.instance_id IS NULL OR de.instance_id=rt.instance_id)
          AND rt.state='stopped' AND (f.observed_at IS NULL OR rt.observed_at>=f.observed_at) THEN 'stopped'
        WHEN rt.observed_at>statement_timestamp()-interval '5 minutes' AND rt.observed_at<=statement_timestamp()
          AND (de.event_at IS NULL OR rt.observed_at>=de.event_at)
          AND rt.state='unhealthy' THEN 'fail'
        WHEN de.event_at>statement_timestamp()-interval '5 minutes' AND de.event_at<=statement_timestamp()
          AND (rt.observed_at IS NULL OR rt.observed_at<de.event_at)
          AND de.event_code='container.unhealthy' THEN 'fail'
        WHEN f.id IS NULL OR a.attempt_result<>'ok' OR a.coverage<>'verified' THEN 'unknown'
        WHEN EXISTS (SELECT 1 FROM ops.ingest_batches duplicate WHERE duplicate.binding_id=c.binding_id
          AND duplicate.collected_at=a.collected_at AND duplicate.id<>a.id) THEN 'unknown'
        WHEN rt.observed_at>statement_timestamp()-interval '5 minutes' AND rt.observed_at<=statement_timestamp()
          AND (de.event_at IS NULL OR rt.observed_at>=de.event_at)
          AND (rt.state='stopped' OR (rt.state='running' AND rt.observed_at>f.observed_at
            AND rt.instance_id IS DISTINCT FROM prior_instance.instance_id)) THEN 'unknown'
        WHEN de.event_at>=f.observed_at AND de.event_code IN ('container.started','container.stopped','container.exited','container.unhealthy')
          THEN 'unknown'
        WHEN f.observed_at<=statement_timestamp()-interval '5 minutes' THEN 'stale'
        WHEN f.payload->>'result' IN ('pass','fail') THEN f.payload->>'result'
        ELSE 'unknown' END AS result
    FROM visible v JOIN content.catalog_checks c ON c.link_id=v.link_id AND v.show_status
    JOIN ops.source_bindings b ON b.id=c.binding_id LEFT JOIN ops.source_bindings d ON d.id=c.docker_binding_id
    LEFT JOIN content.catalog_runtime_samples rt ON rt.binding_id=c.docker_binding_id
    LEFT JOIN LATERAL (
      SELECT z.id,z.attempt_result,z.coverage,z.collected_at FROM ops.ingest_batches z WHERE z.binding_id=c.binding_id
        AND z.collected_at<=statement_timestamp() ORDER BY z.collected_at DESC,z.received_at DESC,z.id DESC LIMIT 1
    ) a ON true
    LEFT JOIN LATERAL (
      SELECT z.id,z.payload,z.observed_at FROM ops.events z WHERE z.batch_id=a.id AND z.event_code=c.code
        AND z.payload->>'checkKey'=c.check_key ORDER BY z.event_at DESC,z.id DESC LIMIT 1
    ) f ON true
    LEFT JOIN LATERAL (
      SELECT z.event_code,z.event_at,z.instance_id FROM ops.events z WHERE z.binding_id=c.docker_binding_id
        AND z.event_at<=statement_timestamp() ORDER BY z.event_at DESC,z.id DESC LIMIT 1
    ) de ON true
    LEFT JOIN LATERAL (
      SELECT z.instance_id FROM ops.events z WHERE z.binding_id=c.docker_binding_id AND z.event_at<=f.observed_at
        ORDER BY z.event_at DESC,z.id DESC LIMIT 1
    ) prior_instance ON true
  ), aggregate AS (
    SELECT checks.id, CASE WHEN NOT bool_and(current_binding) THEN NULL
      WHEN bool_and(result='pass') THEN 'healthy' WHEN bool_and(result='stopped') THEN 'stopped'
      WHEN bool_or(result IN ('pass','fail','stopped')) THEN 'partial'
      WHEN bool_and(result='stale') THEN 'stale' ELSE 'unknown' END AS status
    FROM checks GROUP BY checks.id
  )
  SELECT v.id,v.hosting,a.status FROM visible v LEFT JOIN aggregate a ON a.id=v.id
$$;
REVOKE ALL ON FUNCTION published.catalog_badges(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION published.catalog_badges(uuid[]) TO lab_public;
RESET ROLE;
REVOKE CREATE ON SCHEMA published FROM lab_catalog_status;
