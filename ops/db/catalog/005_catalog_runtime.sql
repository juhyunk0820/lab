-- Catalog readiness and exact, point-in-time Docker observations.
CREATE VIEW published.catalog_ready WITH (security_barrier = true) AS
SELECT EXISTS (SELECT 1 FROM content.catalog_seed WHERE singleton) AS ready;
GRANT SELECT ON published.catalog_ready TO lab_public;

CREATE FUNCTION ops.catalog_runtime_command(input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  project uuid;
  service uuid;
  instance uuid;
  binding ops.source_bindings%ROWTYPE;
  observed timestamptz;
  ref text;
BEGIN
  IF NOT ops.allowed_object(input,ARRAY['action','bindingId','bindingGeneration','hostKey','configDigest','containerId','state','observedAt'])
    OR input->>'action' <> 'runtime' OR input->>'state' NOT IN ('running','stopped','unhealthy')
    OR coalesce(input->>'containerId','') !~ '^[a-f0-9]{64}$'
    OR coalesce(input->>'observedAt','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
  THEN RETURN '{"ok":false,"status":400,"code":"INVALID_INPUT"}'; END IF;
  observed := (input->>'observedAt')::timestamptz;
  IF observed > statement_timestamp() OR observed <= statement_timestamp()-interval '2 minutes'
  THEN RETURN '{"ok":false,"status":400,"code":"INVALID_INPUT"}'; END IF;
  SELECT p.id,s.service_id INTO project,service
    FROM ops.source_bindings b JOIN ops.sources s ON s.id=b.source_id JOIN ops.projects p ON p.id=s.project_id
    WHERE b.id=(input->>'bindingId')::uuid AND s.kind='docker' AND p.state='active' FOR UPDATE OF p;
  IF NOT FOUND THEN RETURN '{"ok":false,"status":409,"code":"BINDING_INACTIVE"}'; END IF;
  SELECT * INTO binding FROM ops.source_bindings b WHERE b.id=(input->>'bindingId')::uuid;
  IF binding.state <> 'active' OR binding.generation IS DISTINCT FROM (input->>'bindingGeneration')::integer
  THEN RETURN '{"ok":false,"status":409,"code":"BINDING_INACTIVE"}'; END IF;
  IF binding.host_key IS DISTINCT FROM input->>'hostKey' OR binding.config_digest IS DISTINCT FROM input->>'configDigest'
  THEN RETURN '{"ok":false,"status":403,"code":"BINDING_SCOPE_MISMATCH"}'; END IF;
  ref := binding.host_key || ':docker:' || (input->>'containerId');
  INSERT INTO ops.instances (service_id,runtime_ref,first_seen_at,last_seen_at) VALUES (service,ref,observed,observed)
  ON CONFLICT (service_id,runtime_ref) DO UPDATE SET first_seen_at=least(ops.instances.first_seen_at,EXCLUDED.first_seen_at),
    last_seen_at=greatest(ops.instances.last_seen_at,EXCLUDED.last_seen_at)
  RETURNING id INTO instance;
  PERFORM content.catalog_sample(binding.id,instance,input->>'state',observed);
  RETURN '{"ok":true}';
EXCEPTION WHEN invalid_text_representation OR datetime_field_overflow OR invalid_datetime_format OR not_null_violation
  THEN RETURN '{"ok":false,"status":400,"code":"INVALID_INPUT"}';
END $$;
REVOKE ALL ON FUNCTION ops.catalog_runtime_command(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops.catalog_runtime_command(jsonb) TO lab_ops_receiver;
