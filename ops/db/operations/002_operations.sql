-- The migration runner starts as lab_owner. Only role provisioning needs the bootstrap identity.
RESET ROLE;
DO $$
DECLARE
  group_name text;
BEGIN
  FOREACH group_name IN ARRAY ARRAY['lab_ops_reader', 'lab_ops_registrar', 'lab_ops_receiver', 'lab_ops_retention']
  LOOP
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = group_name) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', group_name);
    END IF;
    EXECUTE format(
      'ALTER ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS',
      group_name
    );
  END LOOP;
END;
$$;

SET LOCAL ROLE lab_owner;

CREATE SCHEMA ops AUTHORIZATION lab_owner;
REVOKE ALL ON SCHEMA ops FROM PUBLIC;

CREATE DOMAIN ops.scope_key AS text COLLATE "C"
  CHECK (length(VALUE) BETWEEN 1 AND 48 AND VALUE ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
CREATE DOMAIN ops.display_label AS text
  CHECK (length(btrim(VALUE)) BETWEEN 1 AND 120 AND length(VALUE) <= 120 AND VALUE !~ '[[:cntrl:]]');
CREATE DOMAIN ops.digest AS text COLLATE "C"
  CHECK (VALUE ~ '^[0-9a-f]{64}$');
CREATE DOMAIN ops.reference AS text COLLATE "C"
  CHECK (VALUE ~ '^[A-Za-z0-9][A-Za-z0-9:._-]{0,159}$');

CREATE TABLE ops.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key ops.scope_key NOT NULL UNIQUE,
  name ops.display_label NOT NULL,
  description text NOT NULL CHECK (length(description) <= 2000),
  portfolio_ref ops.scope_key,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'active', 'archived')),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision >= 1),
  archived_at timestamptz,
  last_ingest_seq bigint NOT NULL DEFAULT 0 CHECK (last_ingest_seq >= 0),
  retention_epoch bigint NOT NULL DEFAULT 0 CHECK (retention_epoch >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((state = 'archived') = (archived_at IS NOT NULL))
);

CREATE TABLE ops.environments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES ops.projects ON DELETE RESTRICT,
  key ops.scope_key NOT NULL,
  label ops.display_label NOT NULL,
  kind text NOT NULL CHECK (kind IN ('development', 'production')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (project_id, id),
  UNIQUE (project_id, key)
);

CREATE TABLE ops.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  key ops.scope_key NOT NULL,
  label ops.display_label NOT NULL,
  kind text NOT NULL CHECK (kind IN ('web', 'api', 'worker', 'db', 'other')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (project_id, environment_id) REFERENCES ops.environments (project_id, id) ON DELETE RESTRICT,
  UNIQUE (project_id, environment_id, id),
  UNIQUE (environment_id, key)
);

CREATE TABLE ops.sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  service_id uuid NOT NULL,
  key ops.scope_key NOT NULL,
  kind text NOT NULL CHECK (kind IN ('docker', 'probe', 'deploy', 'app')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (project_id, environment_id, service_id)
    REFERENCES ops.services (project_id, environment_id, id) ON DELETE RESTRICT,
  UNIQUE (project_id, environment_id, service_id, id),
  UNIQUE (service_id, key)
);

CREATE TABLE ops.source_bindings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES ops.sources ON DELETE RESTRICT,
  generation integer NOT NULL CHECK (generation > 0),
  host_key ops.scope_key NOT NULL,
  selector_ref ops.reference NOT NULL,
  target_key ops.reference NOT NULL,
  config_digest ops.digest NOT NULL,
  state text NOT NULL DEFAULT 'candidate' CHECK (state IN ('candidate', 'active', 'retired')),
  verified_at timestamptz,
  verified_digest ops.digest,
  verified_by ops.scope_key,
  activated_at timestamptz,
  retired_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((state = 'retired') = (retired_at IS NOT NULL)),
  CHECK (state <> 'candidate' OR activated_at IS NULL),
  CHECK (state <> 'active' OR activated_at IS NOT NULL),
  CHECK (state <> 'active' OR (
    verified_at IS NOT NULL AND verified_digest IS NOT DISTINCT FROM config_digest
    AND verified_by IS NOT DISTINCT FROM host_key
  )),
  UNIQUE (source_id, generation),
  UNIQUE (source_id, id)
);
CREATE UNIQUE INDEX source_bindings_active_source ON ops.source_bindings (source_id) WHERE state = 'active';
CREATE UNIQUE INDEX source_bindings_active_target ON ops.source_bindings (host_key, target_key) WHERE state = 'active';

CREATE TABLE ops.instances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES ops.services ON DELETE RESTRICT,
  runtime_ref ops.reference NOT NULL,
  first_seen_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL CHECK (last_seen_at >= first_seen_at),
  UNIQUE (service_id, id),
  UNIQUE (service_id, runtime_ref)
);

CREATE TABLE ops.ingest_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL,
  binding_id uuid NOT NULL,
  batch_key uuid NOT NULL,
  request_digest ops.digest NOT NULL,
  collected_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL,
  window_from timestamptz NOT NULL,
  window_to timestamptz NOT NULL,
  attempt_result text NOT NULL,
  coverage text NOT NULL,
  gap_reason text CHECK (gap_reason IN (
    'SOURCE_UNAVAILABLE','SOURCE_CHANGED','SOURCE_TRUNCATED','INVALID_SOURCE_DATA',
    'QUEUE_FULL','QUEUE_EXPIRED','BATCH_REJECTED','MISSED_POLL','STORAGE_LIMIT'
  )),
  inserted_count integer NOT NULL DEFAULT 0,
  deduped_count integer NOT NULL DEFAULT 0,
  CHECK (window_from < window_to AND window_to <= collected_at),
  CHECK (inserted_count >= 0 AND deduped_count >= 0 AND inserted_count + deduped_count <= 100),
  CHECK (
    (attempt_result = 'ok' AND coverage IN ('verified', 'best_effort') AND gap_reason IS NULL)
    OR (attempt_result = 'partial' AND coverage = 'partial' AND gap_reason IS NOT NULL)
    OR (attempt_result = 'failed' AND coverage = 'unknown' AND gap_reason IS NOT NULL
        AND inserted_count = 0 AND deduped_count = 0)
  ),
  FOREIGN KEY (source_id, binding_id) REFERENCES ops.source_bindings (source_id, id) ON DELETE RESTRICT,
  UNIQUE (binding_id, batch_key),
  UNIQUE (source_id, binding_id, id)
);
CREATE INDEX ingest_batches_binding_received ON ops.ingest_batches (binding_id, received_at DESC);

CREATE TABLE ops.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  service_id uuid NOT NULL,
  source_id uuid NOT NULL,
  binding_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  instance_id uuid,
  schema_version smallint NOT NULL CHECK (schema_version = 1),
  occurrence_key ops.reference NOT NULL,
  fact_digest ops.digest NOT NULL,
  event_kind text NOT NULL,
  event_code text NOT NULL,
  occurred_at timestamptz,
  observed_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL,
  event_at timestamptz NOT NULL CHECK (event_at = coalesce(occurred_at, observed_at)),
  ingest_seq bigint NOT NULL CHECK (ingest_seq > 0),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  FOREIGN KEY (project_id, environment_id, service_id, source_id)
    REFERENCES ops.sources (project_id, environment_id, service_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (source_id, binding_id)
    REFERENCES ops.source_bindings (source_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (source_id, binding_id, batch_id)
    REFERENCES ops.ingest_batches (source_id, binding_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (service_id, instance_id)
    REFERENCES ops.instances (service_id, id) ON DELETE RESTRICT,
  UNIQUE (source_id, occurrence_key),
  UNIQUE (project_id, ingest_seq)
);
CREATE INDEX events_environment_time ON ops.events (project_id, environment_id, event_at DESC, id DESC);
CREATE INDEX events_service_time ON ops.events (project_id, environment_id, service_id, event_at DESC, id DESC);
CREATE INDEX events_retention_time ON ops.events (project_id, event_at);
CREATE INDEX events_batch ON ops.events (batch_id);

CREATE TABLE ops.registration_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES ops.projects ON DELETE RESTRICT,
  revision bigint NOT NULL CHECK (revision > 0),
  action text NOT NULL CHECK (action IN ('create', 'edit', 'activate', 'archive')),
  actor_id text NOT NULL CHECK (actor_id COLLATE "C" ~ '^[A-Za-z0-9_.-]{3,64}$'),
  changed_at timestamptz NOT NULL,
  diff jsonb NOT NULL CHECK (jsonb_typeof(diff) = 'object'),
  UNIQUE (project_id, revision)
);

-- An application rejection aborts all changes made by the enclosing command.
CREATE FUNCTION ops.reject(status integer, code text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION USING ERRCODE = 'LX' || status::text, MESSAGE = code;
END;
$$;

CREATE FUNCTION ops.allowed_object(value jsonb, required text[], optional text[] DEFAULT '{}') RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN jsonb_typeof(value) = 'object' THEN
    value ?& required AND NOT EXISTS (
      SELECT FROM jsonb_object_keys(value) AS keys(key) WHERE key <> ALL(required || optional)
    )
  ELSE false END;
$$;

CREATE FUNCTION ops.has_types(value jsonb, expected text, keys text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT EXISTS (
    SELECT FROM unnest(keys) AS fields(key)
    WHERE value ? key AND jsonb_typeof(value -> key) <> expected
  );
$$;

CREATE FUNCTION ops.utc_time(value text) RETURNS timestamptz
LANGUAGE plpgsql STABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF value COLLATE "C" !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\.[0-9]{1,9})?Z$' THEN
    PERFORM ops.reject(400, 'INVALID_BATCH');
  END IF;
  -- PostgreSQL rounds to microseconds by default. Truncate so an event
  -- immediately before a collector's window boundary stays in its window.
  RETURN (CASE WHEN length(value) > 27 THEN left(value, 26) || 'Z' ELSE value END)::timestamptz;
END;
$$;

CREATE FUNCTION ops.registration_command(input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone = 'UTC' AS $$
DECLARE
  action text := input->>'action';
  actor_id text := input->>'actorId';
  project ops.projects%ROWTYPE;
  environment ops.environments%ROWTYPE;
  service ops.services%ROWTYPE;
  binding ops.source_bindings%ROWTYPE;
  expected_revision bigint;
  changed_at timestamptz;
  change_set jsonb := '{}';
  conflict_name text;
BEGIN
  CASE action
    WHEN 'create' THEN
      IF NOT ops.allowed_object(input, ARRAY[
        'action','actorId','projectKey','name','description','environmentKey','environmentLabel',
        'environmentKind','serviceKey','serviceLabel','serviceKind'
      ], ARRAY['portfolioRef']) THEN
        PERFORM ops.reject(400, 'INVALID_INPUT');
      END IF;
    WHEN 'edit' THEN
      IF NOT ops.allowed_object(input, ARRAY['action','actorId','projectId','expectedRevision'], ARRAY[
        'name','description','portfolioRef','environmentKey','environmentLabel','environmentKind',
        'serviceKey','serviceLabel','serviceKind'
      ]) OR input - ARRAY['action','actorId','projectId','expectedRevision'] = '{}' THEN
        PERFORM ops.reject(400, 'INVALID_INPUT');
      END IF;
    WHEN 'activate' THEN
      IF NOT ops.allowed_object(input, ARRAY['action','actorId','projectId','expectedRevision','bindingId']) THEN
        PERFORM ops.reject(400, 'INVALID_INPUT');
      END IF;
    WHEN 'archive' THEN
      IF NOT ops.allowed_object(input, ARRAY['action','actorId','projectId','expectedRevision']) THEN
        PERFORM ops.reject(400, 'INVALID_INPUT');
      END IF;
    ELSE
      PERFORM ops.reject(400, 'INVALID_INPUT');
  END CASE;
  IF NOT ops.has_types(input, 'string', ARRAY[
    'action','actorId','projectKey','projectId','bindingId','name','description','environmentKey','environmentLabel',
    'environmentKind','serviceKey','serviceLabel','serviceKind'
  ]) OR actor_id COLLATE "C" !~ '^[A-Za-z0-9_.-]{3,64}$'
     OR (input ? 'portfolioRef' AND jsonb_typeof(input->'portfolioRef') NOT IN ('string','null'))
     OR (input ? 'expectedRevision' AND (
       jsonb_typeof(input->'expectedRevision') NOT IN ('number','string')
       OR input->>'expectedRevision' COLLATE "C" !~ '^[1-9][0-9]{0,18}$'
     )) THEN
    PERFORM ops.reject(400, 'INVALID_INPUT');
  END IF;
  IF action = 'create' THEN
    INSERT INTO ops.projects (key, name, description, portfolio_ref)
      VALUES (lower(btrim(input->>'projectKey') COLLATE "C"), input->>'name',
              input->>'description', input->>'portfolioRef') RETURNING * INTO project;
    INSERT INTO ops.environments (project_id, key, label, kind)
      VALUES (project.id, lower(btrim(input->>'environmentKey') COLLATE "C"),
              input->>'environmentLabel', input->>'environmentKind') RETURNING * INTO environment;
    INSERT INTO ops.services (project_id, environment_id, key, label, kind)
      VALUES (project.id, environment.id, lower(btrim(input->>'serviceKey') COLLATE "C"),
              input->>'serviceLabel', input->>'serviceKind') RETURNING * INTO service;
    change_set := jsonb_build_object('environmentId', environment.id, 'serviceId', service.id);
    changed_at := clock_timestamp();
  ELSE
    SELECT p.* INTO project FROM ops.projects AS p WHERE p.id = (input->>'projectId')::uuid FOR UPDATE;
    IF NOT FOUND THEN PERFORM ops.reject(404, 'PROJECT_NOT_FOUND'); END IF;
    IF project.state = 'archived' THEN
      IF action = 'archive' THEN
        RETURN jsonb_build_object('ok', true, 'projectId', project.id, 'state', project.state,
                                  'revision', project.revision, 'archivedAt', project.archived_at);
      END IF;
      PERFORM ops.reject(409, 'PROJECT_ARCHIVED');
    END IF;
    expected_revision := (input->>'expectedRevision')::bigint;
    IF project.revision <> expected_revision THEN PERFORM ops.reject(409, 'REVISION_CONFLICT'); END IF;
    changed_at := clock_timestamp();

    CASE action
      WHEN 'edit' THEN
        IF (input ?| ARRAY['environmentLabel','environmentKind','serviceKey','serviceLabel','serviceKind']
            AND NOT input ? 'environmentKey')
           OR (input ?| ARRAY['serviceLabel','serviceKind'] AND NOT input ? 'serviceKey')
           OR (input ? 'serviceKey' AND NOT input ? 'serviceLabel')
           OR (input ? 'environmentKey' AND NOT input ?| ARRAY['environmentLabel','serviceKey']) THEN
          PERFORM ops.reject(400, 'INVALID_INPUT');
        END IF;
        IF input ? 'environmentKey' THEN
          SELECT e.* INTO environment FROM ops.environments AS e
            WHERE e.project_id = project.id AND e.key = lower(btrim(input->>'environmentKey') COLLATE "C");
          IF NOT FOUND THEN
            INSERT INTO ops.environments (project_id, key, label, kind)
              VALUES (project.id, lower(btrim(input->>'environmentKey') COLLATE "C"),
                      input->>'environmentLabel', input->>'environmentKind') RETURNING * INTO environment;
          ELSIF input ? 'environmentKind' AND input->>'environmentKind' <> environment.kind THEN
            PERFORM ops.reject(400, 'INVALID_INPUT');
          ELSIF input ? 'environmentLabel' THEN
            UPDATE ops.environments SET label = input->>'environmentLabel', updated_at = changed_at
              WHERE id = environment.id;
          END IF;
          IF input ? 'serviceKey' THEN
            SELECT s.* INTO service FROM ops.services AS s
              WHERE s.environment_id = environment.id AND s.key = lower(btrim(input->>'serviceKey') COLLATE "C");
            IF NOT FOUND THEN
              INSERT INTO ops.services (project_id, environment_id, key, label, kind)
                VALUES (project.id, environment.id, lower(btrim(input->>'serviceKey') COLLATE "C"),
                        input->>'serviceLabel', input->>'serviceKind') RETURNING * INTO service;
            ELSIF input ? 'serviceKind' AND input->>'serviceKind' <> service.kind THEN
              PERFORM ops.reject(400, 'INVALID_INPUT');
            ELSE
              UPDATE ops.services SET label = input->>'serviceLabel', updated_at = changed_at WHERE id = service.id;
            END IF;
          END IF;
        END IF;
        change_set := jsonb_strip_nulls(jsonb_build_object(
          'fields', to_jsonb(ARRAY(
            SELECT key FROM jsonb_object_keys(input) AS fields(key)
            WHERE key IN ('name','description','portfolioRef','environmentLabel','environmentKind','serviceLabel','serviceKind')
            ORDER BY key
          )),
          'environmentId', environment.id, 'serviceId', service.id
        ));
      WHEN 'activate' THEN
        SELECT b.* INTO binding
          FROM ops.source_bindings AS b JOIN ops.sources AS s ON s.id = b.source_id
          WHERE b.id = (input->>'bindingId')::uuid AND s.project_id = project.id;
        IF NOT FOUND THEN PERFORM ops.reject(404, 'BINDING_NOT_FOUND'); END IF;
        IF binding.state <> 'candidate' OR binding.verified_digest IS DISTINCT FROM binding.config_digest
           OR binding.verified_by IS DISTINCT FROM binding.host_key OR binding.verified_at IS NULL
           OR binding.verified_at NOT BETWEEN changed_at - interval '15 minutes' AND changed_at THEN
          PERFORM ops.reject(409, 'VERIFICATION_REQUIRED');
        END IF;
        UPDATE ops.source_bindings SET state = 'retired', retired_at = changed_at, updated_at = changed_at
          WHERE source_id = binding.source_id AND generation < binding.generation AND state <> 'retired';
        UPDATE ops.source_bindings SET state = 'active', activated_at = changed_at, updated_at = changed_at
          WHERE id = binding.id;
        change_set := jsonb_build_object('bindingId', binding.id, 'sourceId', binding.source_id,
                                        'generation', binding.generation);
      WHEN 'archive' THEN
        UPDATE ops.source_bindings SET state = 'retired', retired_at = changed_at, updated_at = changed_at
          WHERE state <> 'retired' AND source_id IN (SELECT id FROM ops.sources WHERE project_id = project.id);
        change_set := jsonb_build_object('archivedAt', changed_at);
    END CASE;

    UPDATE ops.projects SET
      name = coalesce(input->>'name', name),
      description = coalesce(input->>'description', description),
      portfolio_ref = CASE WHEN input ? 'portfolioRef' THEN input->>'portfolioRef' ELSE portfolio_ref END,
      state = CASE action WHEN 'activate' THEN 'active' WHEN 'archive' THEN 'archived' ELSE state END,
      archived_at = CASE WHEN action = 'archive' THEN changed_at END,
      revision = revision + 1,
      updated_at = changed_at
      WHERE id = project.id RETURNING * INTO project;
  END IF;
  INSERT INTO ops.registration_changes (project_id, revision, action, actor_id, changed_at, diff)
    VALUES (project.id, project.revision, action, actor_id, changed_at, change_set);

  RETURN jsonb_strip_nulls(jsonb_build_object(
    'ok', true, 'projectId', project.id, 'revision', project.revision, 'state', project.state,
    'environmentId', environment.id, 'serviceId', service.id, 'bindingId', binding.id,
    'archivedAt', project.archived_at
  ));
EXCEPTION
  WHEN SQLSTATE 'LX400' OR SQLSTATE 'LX404' OR SQLSTATE 'LX409' THEN
    RETURN jsonb_build_object('ok', false, 'status', substring(SQLSTATE FROM 3)::integer, 'code', SQLERRM);
  WHEN invalid_text_representation OR numeric_value_out_of_range OR check_violation OR not_null_violation THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'INVALID_INPUT');
  WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS conflict_name = CONSTRAINT_NAME;
    CASE conflict_name
      WHEN 'projects_key_key' THEN RETURN '{"ok":false,"status":409,"code":"PROJECT_KEY_CONFLICT"}';
      WHEN 'source_bindings_active_target' THEN RETURN '{"ok":false,"status":409,"code":"TARGET_IN_USE"}';
      ELSE RAISE;
    END CASE;
END;
$$;

CREATE FUNCTION ops.event_payload(source_kind text, host_key text, event_kind text, event_code text, payload jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  CASE source_kind
    WHEN 'docker' THEN
      IF event_kind = 'docker.lifecycle'
         AND event_code IN ('container.started','container.stopped','container.exited','container.healthy','container.unhealthy')
         AND ops.allowed_object(payload, ARRAY['instanceRef'], ARRAY['exitCode'])
         AND ops.has_types(payload, 'string', ARRAY['instanceRef'])
         AND starts_with(payload->>'instanceRef', host_key || ':docker:')
         AND substring(payload->>'instanceRef' FROM length(host_key) + 9) COLLATE "C" ~ '^[0-9a-f]{64}$'
         AND ops.has_types(payload, 'number', ARRAY['exitCode'])
         AND (NOT payload ? 'exitCode' OR (event_code = 'container.exited'
           AND payload->>'exitCode' COLLATE "C" ~ '^(0|[1-9][0-9]{0,2})$'
           AND (payload->>'exitCode')::numeric <= 255)) THEN
        RETURN jsonb_strip_nulls(jsonb_build_object(
          'instanceRef', (payload->>'instanceRef')::ops.reference, 'exitCode', payload->'exitCode'
        ));
      END IF;
    WHEN 'probe' THEN
      IF event_kind = 'probe.result'
         AND event_code IN ('http.live','http.ready','db.ready','https.public')
         AND ops.allowed_object(payload, ARRAY['checkKey','result'], ARRAY['statusCode','latencyMs','reasonCode'])
         AND ops.has_types(payload, 'string', ARRAY['checkKey','result','reasonCode'])
         AND ops.has_types(payload, 'number', ARRAY['statusCode','latencyMs'])
         AND payload->>'result' IN ('pass','fail','unknown')
         AND (NOT payload ? 'statusCode' OR payload->>'statusCode' COLLATE "C" ~ '^[1-5][0-9]{2}$')
         AND (NOT payload ? 'latencyMs' OR (payload->>'latencyMs' COLLATE "C" ~ '^(0|[1-9][0-9]{0,4})$'
           AND (payload->>'latencyMs')::numeric <= 60000))
         AND (NOT payload ? 'reasonCode' OR payload->>'reasonCode' IN ('UNEXPECTED_STATUS','TIMEOUT','NETWORK_ERROR')) THEN
        RETURN jsonb_strip_nulls(jsonb_build_object(
          'checkKey', (payload->>'checkKey')::ops.scope_key, 'result', payload->'result',
          'statusCode', payload->'statusCode', 'latencyMs', payload->'latencyMs',
          'reasonCode', payload->'reasonCode'
        ));
      END IF;
    WHEN 'deploy' THEN
      IF event_kind = 'deploy.result'
         AND event_code IN ('deploy.succeeded','deploy.failed','deploy.rolled_back')
         AND ops.allowed_object(payload, ARRAY['deploymentRef','revision'], ARRAY['imageDigest','releaseVersion','restoredRevision'])
         AND ops.has_types(payload, 'string', ARRAY['deploymentRef','revision','imageDigest','releaseVersion','restoredRevision'])
         AND payload->>'revision' COLLATE "C" ~ '^[0-9a-f]{40}$'
         AND (NOT payload ? 'imageDigest' OR payload->>'imageDigest' COLLATE "C" ~ '^sha256:[0-9a-f]{64}$')
         AND (NOT payload ? 'releaseVersion'
           OR payload->>'releaseVersion' COLLATE "C" ~ '^(0|[1-9][0-9]{0,8})(\.(0|[1-9][0-9]{0,8})){2}$')
         AND (CASE WHEN event_code = 'deploy.rolled_back' THEN payload->>'restoredRevision' COLLATE "C" ~ '^[0-9a-f]{40}$'
                   ELSE NOT payload ? 'restoredRevision' END) THEN
        RETURN jsonb_strip_nulls(jsonb_build_object(
          'deploymentRef', (payload->>'deploymentRef')::ops.reference, 'revision', payload->'revision',
          'imageDigest', payload->'imageDigest', 'releaseVersion', payload->'releaseVersion',
          'restoredRevision', payload->'restoredRevision'
        ));
      END IF;
    WHEN 'app' THEN
      IF event_kind = 'app.signal' AND event_code = 'app.dependency_unavailable'
         AND ops.allowed_object(payload, ARRAY['severity','componentKey'], ARRAY['traceRef'])
         AND ops.has_types(payload, 'string', ARRAY['severity','componentKey','traceRef'])
         AND payload->>'severity' IN ('warn','error')
         AND (NOT payload ? 'traceRef' OR payload->>'traceRef' COLLATE "C" ~ '^[0-9a-f]{32}$') THEN
        RETURN jsonb_strip_nulls(jsonb_build_object(
          'severity', payload->'severity', 'componentKey', (payload->>'componentKey')::ops.scope_key,
          'traceRef', (payload->>'traceRef')::ops.reference
        ));
      END IF;
    ELSE NULL;
  END CASE;
  PERFORM ops.reject(400, 'INVALID_EVENT');
  RETURN NULL;
EXCEPTION
  WHEN check_violation THEN
    PERFORM ops.reject(400, 'INVALID_EVENT');
    RETURN NULL;
END;
$$;

CREATE FUNCTION ops.attest_binding(input jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  project ops.projects%ROWTYPE;
  service ops.services%ROWTYPE;
  source ops.sources%ROWTYPE;
  binding ops.source_bindings%ROWTYPE;
  digest ops.digest := regexp_replace(input->>'configDigest', '^sha256:', '');
  host ops.scope_key := input->>'hostKey';
  selector ops.reference := input->>'selectorRef';
  target ops.reference := input->>'targetKey';
  source_key ops.scope_key := input->>'sourceKey';
  checked_at timestamptz;
BEGIN
  IF input->>'sourceKind' NOT IN ('docker','probe','deploy','app') THEN
    PERFORM ops.reject(400, 'INVALID_INPUT');
  END IF;
  SELECT p.* INTO project FROM ops.projects AS p WHERE p.key = input->>'projectKey' FOR UPDATE;
  IF NOT FOUND THEN PERFORM ops.reject(404, 'SCOPE_NOT_FOUND'); END IF;
  IF project.state = 'archived' THEN PERFORM ops.reject(409, 'PROJECT_ARCHIVED'); END IF;

  SELECT s.* INTO service FROM ops.environments AS e JOIN ops.services AS s ON s.environment_id = e.id
    WHERE e.project_id = project.id AND e.key = input->>'environmentKey' AND s.key = input->>'serviceKey';
  IF NOT FOUND THEN PERFORM ops.reject(404, 'SCOPE_NOT_FOUND'); END IF;
  SELECT s.* INTO source FROM ops.sources AS s WHERE s.service_id = service.id AND s.key = source_key;
  IF NOT FOUND THEN
    INSERT INTO ops.sources (project_id, environment_id, service_id, key, kind)
      VALUES (project.id, service.environment_id, service.id, source_key, input->>'sourceKind') RETURNING * INTO source;
  ELSIF source.kind <> input->>'sourceKind' THEN
    PERFORM ops.reject(409, 'SOURCE_KIND_CONFLICT');
  END IF;

  checked_at := clock_timestamp();
  SELECT b.* INTO binding FROM ops.source_bindings AS b
    WHERE b.source_id = source.id AND b.state <> 'retired' AND b.host_key = host
      AND b.selector_ref = selector AND b.target_key = target AND b.config_digest = digest
    ORDER BY b.generation DESC LIMIT 1;
  IF NOT FOUND THEN
    INSERT INTO ops.source_bindings (
      source_id, generation, host_key, selector_ref, target_key, config_digest, verified_at, verified_digest, verified_by
    )
    SELECT source.id, coalesce(max(b.generation), 0) + 1, host, selector, target, digest, checked_at, digest, host
      FROM ops.source_bindings AS b WHERE b.source_id = source.id
    RETURNING * INTO binding;
  ELSIF binding.state = 'candidate' THEN
    UPDATE ops.source_bindings
      SET verified_at = checked_at, verified_digest = digest, verified_by = host, updated_at = checked_at
      WHERE id = binding.id RETURNING * INTO binding;
  END IF;
  RETURN jsonb_build_object('ok', true, 'sourceId', source.id, 'bindingId', binding.id,
                            'generation', binding.generation, 'state', binding.state, 'verifiedAt', binding.verified_at);
END;
$$;

CREATE FUNCTION ops.batch_receipt(receipt ops.ingest_batches) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('ok', true, 'batchId', receipt.id, 'batchKey', receipt.batch_key,
                            'receivedAt', receipt.received_at, 'insertedCount', receipt.inserted_count,
                            'dedupedCount', receipt.deduped_count);
$$;

CREATE FUNCTION ops.ingest_batch(input jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  batch jsonb := input->'batch';
  binding_id uuid := (input->>'bindingId')::uuid;
  request_digest ops.digest := regexp_replace(input->>'requestDigest', '^sha256:', '');
  config_digest ops.digest := regexp_replace(input->>'configDigest', '^sha256:', '');
  project ops.projects%ROWTYPE;
  source ops.sources%ROWTYPE;
  binding ops.source_bindings%ROWTYPE;
  receipt ops.ingest_batches%ROWTYPE;
  new_batch_key uuid;
  received_at timestamptz;
  collected_at timestamptz;
  window_from timestamptz;
  window_to timestamptz;
  gap_only boolean;
  event jsonb;
  event_kind text;
  event_code text;
  occurrence ops.reference;
  observed_at timestamptz;
  occurred_at timestamptz;
  event_at timestamptz;
  payload jsonb;
  fact_digest ops.digest;
  existing_digest ops.digest;
  runtime_ref ops.reference;
  instance_id uuid;
  seq bigint;
  inserted integer := 0;
  deduped integer := 0;
BEGIN
  IF NOT ops.allowed_object(batch, ARRAY[
    'schemaVersion','batchKey','bindingGeneration','collectedAt','windowFrom','windowTo','attemptResult','coverage','events'
  ], ARRAY['gapReason'])
     OR NOT ops.has_types(batch, 'string', ARRAY['batchKey','collectedAt','windowFrom','windowTo','attemptResult','coverage'])
     OR (batch ? 'gapReason' AND jsonb_typeof(batch->'gapReason') NOT IN ('string','null'))
     OR jsonb_typeof(batch->'events') IS DISTINCT FROM 'array'
     OR NOT ops.has_types(batch, 'number', ARRAY['schemaVersion','bindingGeneration'])
     OR batch->>'bindingGeneration' COLLATE "C" !~ '^[1-9][0-9]{0,9}$' THEN
    PERFORM ops.reject(400, 'INVALID_BATCH');
  END IF;
  IF batch->'schemaVersion' <> '1'::jsonb THEN PERFORM ops.reject(422, 'UNSUPPORTED_SCHEMA'); END IF;
  IF jsonb_array_length(batch->'events') > 100 OR octet_length(batch::text) > 131072 THEN
    PERFORM ops.reject(413, 'BATCH_TOO_LARGE');
  END IF;

  SELECT p.* INTO project FROM ops.projects AS p
    JOIN ops.sources AS s ON s.project_id = p.id
    JOIN ops.source_bindings AS b ON b.source_id = s.id
    WHERE b.id = binding_id FOR UPDATE OF p;
  IF NOT FOUND THEN PERFORM ops.reject(404, 'BINDING_NOT_FOUND'); END IF;
  SELECT b.* INTO binding FROM ops.source_bindings AS b WHERE b.id = binding_id;
  IF binding.host_key <> input->>'hostKey' OR binding.config_digest <> config_digest THEN
    PERFORM ops.reject(403, 'BINDING_SCOPE_MISMATCH');
  END IF;
  IF project.state <> 'active' OR binding.state <> 'active' OR binding.generation <> (batch->>'bindingGeneration')::integer THEN
    PERFORM ops.reject(409, 'BINDING_INACTIVE');
  END IF;
  SELECT s.* INTO source FROM ops.sources AS s WHERE s.id = binding.source_id;

  new_batch_key := (batch->>'batchKey')::uuid;
  SELECT b.* INTO receipt FROM ops.ingest_batches AS b
    WHERE b.binding_id = binding.id AND b.batch_key = new_batch_key;
  IF FOUND THEN
    IF receipt.request_digest <> request_digest THEN PERFORM ops.reject(409, 'BATCH_CONFLICT'); END IF;
    RETURN ops.batch_receipt(receipt);
  END IF;

  received_at := clock_timestamp();
  collected_at := ops.utc_time(batch->>'collectedAt');
  window_from := ops.utc_time(batch->>'windowFrom');
  window_to := ops.utc_time(batch->>'windowTo');
  IF collected_at < received_at - interval '24 hours' THEN PERFORM ops.reject(410, 'BATCH_EXPIRED'); END IF;
  IF collected_at > received_at + interval '60 seconds'
     OR (source.kind = 'docker' AND batch->>'coverage' = 'verified')
     OR (batch->>'attemptResult' = 'ok' AND batch ? 'gapReason')
     OR (batch->>'attemptResult' = 'failed' AND jsonb_array_length(batch->'events') <> 0) THEN
    PERFORM ops.reject(400, 'INVALID_BATCH');
  END IF;
  gap_only := batch->>'attemptResult' <> 'ok' AND jsonb_array_length(batch->'events') = 0;

  -- Development row budgets reserve room for empty gap reports at the normal limit.
  IF (SELECT count(*) FROM ops.ingest_batches AS b JOIN ops.sources AS s ON s.id = b.source_id
      WHERE s.project_id = project.id
        AND (b.attempt_result <> 'ok' AND b.inserted_count = 0 AND b.deduped_count = 0) = gap_only)
     >= (CASE WHEN gap_only THEN 2000 ELSE 20000 END) THEN
    PERFORM ops.reject(429, 'STORAGE_LIMIT');
  END IF;
  INSERT INTO ops.ingest_batches (
    source_id, binding_id, batch_key, request_digest, collected_at, received_at, window_from, window_to,
    attempt_result, coverage, gap_reason
  ) VALUES (
    source.id, binding.id, new_batch_key, request_digest, collected_at, received_at, window_from, window_to,
    batch->>'attemptResult', batch->>'coverage', batch->>'gapReason'
  ) RETURNING * INTO receipt;

  seq := project.last_ingest_seq;
  FOR event IN SELECT value FROM jsonb_array_elements(batch->'events') LOOP
    IF NOT ops.allowed_object(event, ARRAY['occurrenceKey','eventKind','eventCode','observedAt','payload'], ARRAY['occurredAt'])
       OR NOT ops.has_types(event, 'string', ARRAY['occurrenceKey','eventKind','eventCode','observedAt'])
       OR (event ? 'occurredAt' AND jsonb_typeof(event->'occurredAt') NOT IN ('string','null')) THEN
      PERFORM ops.reject(400, 'INVALID_EVENT');
    END IF;
    occurrence := event->>'occurrenceKey';
    event_kind := event->>'eventKind';
    event_code := event->>'eventCode';
    payload := ops.event_payload(source.kind, binding.host_key, event_kind, event_code, event->'payload');
    observed_at := ops.utc_time(event->>'observedAt');
    occurred_at := ops.utc_time(event->>'occurredAt');
    event_at := coalesce(occurred_at, observed_at);
    IF observed_at > collected_at OR event_at < window_from OR event_at >= window_to THEN
      PERFORM ops.reject(400, 'INVALID_EVENT');
    END IF;

    runtime_ref := NULL;
    instance_id := NULL;
    IF source.kind = 'docker' THEN
      runtime_ref := payload->>'instanceRef';
    END IF;
    fact_digest := encode(sha256(convert_to(
      jsonb_build_array(event_kind, event_code, occurred_at,
        coalesce(rtrim(substring(event->>'occurredAt' FROM '\.([0-9]+)Z$'), '0'), ''), runtime_ref, payload)::text, 'UTF8'
    )), 'hex');
    SELECT e.fact_digest INTO existing_digest FROM ops.events AS e
      WHERE e.source_id = source.id AND e.occurrence_key = occurrence;
    IF FOUND THEN
      IF existing_digest <> fact_digest THEN PERFORM ops.reject(409, 'OCCURRENCE_CONFLICT'); END IF;
      deduped := deduped + 1;
      CONTINUE;
    END IF;
    IF event_at < received_at - interval '14 days' THEN PERFORM ops.reject(410, 'EVENT_EXPIRED'); END IF;

    IF runtime_ref IS NOT NULL THEN
      INSERT INTO ops.instances AS i (service_id, runtime_ref, first_seen_at, last_seen_at)
        VALUES (source.service_id, runtime_ref, observed_at, observed_at)
        ON CONFLICT ON CONSTRAINT instances_service_id_runtime_ref_key DO UPDATE SET
          first_seen_at = least(i.first_seen_at, excluded.first_seen_at),
          last_seen_at = greatest(i.last_seen_at, excluded.last_seen_at)
        RETURNING id INTO instance_id;
    END IF;
    seq := seq + 1;
    INSERT INTO ops.events (
      project_id, environment_id, service_id, source_id, binding_id, batch_id, instance_id, schema_version,
      occurrence_key, fact_digest, event_kind, event_code, occurred_at, observed_at, received_at, event_at, ingest_seq, payload
    ) VALUES (
      project.id, source.environment_id, source.service_id, source.id, binding.id, receipt.id, instance_id, 1,
      occurrence, fact_digest, event_kind, event_code, occurred_at, observed_at, received_at, event_at, seq, payload
    );
    inserted := inserted + 1;
  END LOOP;

  IF inserted > 0 THEN
    IF (SELECT count(*) FROM ops.events AS e WHERE e.project_id = project.id) > 50000 THEN
      PERFORM ops.reject(429, 'STORAGE_LIMIT');
    END IF;
    UPDATE ops.projects SET last_ingest_seq = seq WHERE id = project.id;
  END IF;
  UPDATE ops.ingest_batches SET inserted_count = inserted, deduped_count = deduped
    WHERE id = receipt.id RETURNING * INTO receipt;
  RETURN ops.batch_receipt(receipt);
END;
$$;

CREATE FUNCTION ops.receiver_command(input jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone = 'UTC' AS $$
BEGIN
  CASE input->>'action'
    WHEN 'attest' THEN
      IF NOT ops.allowed_object(input, ARRAY[
        'action','projectKey','environmentKey','serviceKey','sourceKey','sourceKind','hostKey','selectorRef','targetKey','configDigest'
      ]) OR NOT ops.has_types(input, 'string', ARRAY[
        'action','projectKey','environmentKey','serviceKey','sourceKey','sourceKind','hostKey','selectorRef','targetKey','configDigest'
      ]) THEN
        PERFORM ops.reject(400, 'INVALID_INPUT');
      END IF;
      RETURN ops.attest_binding(input);
    WHEN 'ingest' THEN
      IF NOT ops.allowed_object(input, ARRAY['action','bindingId','hostKey','configDigest','requestDigest','batch'])
         OR NOT ops.has_types(input, 'string', ARRAY['action','bindingId','hostKey','configDigest','requestDigest']) THEN
        PERFORM ops.reject(400, 'INVALID_INPUT');
      END IF;
      RETURN ops.ingest_batch(input);
    ELSE
      PERFORM ops.reject(400, 'INVALID_INPUT');
      RETURN NULL;
  END CASE;
EXCEPTION
  WHEN SQLSTATE 'LX400' OR SQLSTATE 'LX403' OR SQLSTATE 'LX404' OR SQLSTATE 'LX409'
       OR SQLSTATE 'LX410' OR SQLSTATE 'LX413' OR SQLSTATE 'LX422' OR SQLSTATE 'LX429' THEN
    RETURN jsonb_build_object('ok', false, 'status', substring(SQLSTATE FROM 3)::integer, 'code', SQLERRM);
  WHEN invalid_text_representation OR numeric_value_out_of_range OR invalid_datetime_format
       OR datetime_field_overflow OR check_violation OR not_null_violation THEN
    IF input->>'action' = 'ingest' THEN
      RETURN '{"ok":false,"status":400,"code":"INVALID_BATCH"}';
    END IF;
    RETURN '{"ok":false,"status":400,"code":"INVALID_INPUT"}';
END;
$$;

CREATE FUNCTION ops.expire_project(project_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone = 'UTC' AS $$
DECLARE
  project ops.projects%ROWTYPE;
  as_of timestamptz;
  events_deleted bigint;
  batches_deleted bigint;
BEGIN
  SELECT p.* INTO project FROM ops.projects AS p WHERE p.id = expire_project.project_id FOR UPDATE;
  IF NOT FOUND THEN RETURN '{"ok":false,"status":404,"code":"PROJECT_NOT_FOUND"}'; END IF;
  as_of := clock_timestamp();

  DELETE FROM ops.events AS e WHERE e.project_id = project.id AND e.event_at < as_of - interval '14 days';
  GET DIAGNOSTICS events_deleted = ROW_COUNT;
  IF events_deleted > 0 THEN
    UPDATE ops.projects SET retention_epoch = retention_epoch + 1 WHERE id = project.id RETURNING * INTO project;
  END IF;
  DELETE FROM ops.ingest_batches AS b USING ops.sources AS s
    WHERE s.id = b.source_id AND s.project_id = project.id AND b.received_at < as_of - interval '16 days'
      AND NOT EXISTS (SELECT FROM ops.events AS e WHERE e.batch_id = b.id);
  GET DIAGNOSTICS batches_deleted = ROW_COUNT;
  RETURN jsonb_build_object(
    'ok', true, 'projectId', project.id, 'eventsDeleted', events_deleted,
    'batchesDeleted', batches_deleted, 'retentionEpoch', project.retention_epoch
  );
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ops FROM PUBLIC;
GRANT USAGE ON SCHEMA ops TO lab_ops_reader, lab_ops_registrar, lab_ops_receiver, lab_ops_retention;
GRANT SELECT ON ops.projects, ops.environments, ops.services, ops.sources, ops.instances, ops.registration_changes TO lab_ops_reader;
GRANT SELECT (id, source_id, generation, host_key, selector_ref, target_key, state, verified_at, verified_by,
              config_digest, verified_digest,
              activated_at, retired_at, created_at, updated_at) ON ops.source_bindings TO lab_ops_reader;
GRANT SELECT (id, source_id, binding_id, batch_key, collected_at, received_at, window_from, window_to,
              attempt_result, coverage, gap_reason, inserted_count, deduped_count) ON ops.ingest_batches TO lab_ops_reader;
GRANT SELECT (id, project_id, environment_id, service_id, source_id, binding_id, batch_id, instance_id,
              schema_version, occurrence_key, event_kind, event_code, occurred_at, observed_at, received_at,
              event_at, ingest_seq, payload) ON ops.events TO lab_ops_reader;
GRANT EXECUTE ON FUNCTION ops.registration_command(jsonb) TO lab_ops_registrar;
GRANT EXECUTE ON FUNCTION ops.receiver_command(jsonb) TO lab_ops_receiver;
GRANT EXECUTE ON FUNCTION ops.expire_project(uuid) TO lab_ops_retention;
