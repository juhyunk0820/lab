-- The runtime endpoint updates one sample per binding. New instance rows
-- enter via bounded Docker lifecycle ingest, not point-in-time sampling.
ALTER FUNCTION ops.catalog_runtime_command(jsonb) RENAME TO catalog_runtime_store;
REVOKE EXECUTE ON FUNCTION ops.catalog_runtime_store(jsonb) FROM lab_ops_receiver;

CREATE FUNCTION ops.catalog_runtime_command(input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF coalesce(input->>'containerId','') !~ '^[a-f0-9]{64}$'
    OR coalesce(input->>'bindingId','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
  THEN RETURN '{"ok":false,"status":400,"code":"INVALID_INPUT"}'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM ops.source_bindings b JOIN ops.sources s ON s.id=b.source_id
    JOIN ops.instances i ON i.service_id=s.service_id AND i.runtime_ref=b.host_key || ':docker:' || (input->>'containerId')
    WHERE b.id=(input->>'bindingId')::uuid AND s.kind='docker'
  ) THEN RETURN '{"ok":false,"status":409,"code":"RUNTIME_INSTANCE_NOT_REGISTERED"}'; END IF;

  RETURN ops.catalog_runtime_store(input);
END $$;
REVOKE ALL ON FUNCTION ops.catalog_runtime_command(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ops.catalog_runtime_command(jsonb) TO lab_ops_receiver;
