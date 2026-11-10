-- Run as the bootstrap role after migrations in a disposable ops_v1_test database.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL TIME ZONE 'UTC';

DO $$
DECLARE
  role_name text;
  project jsonb;
  sandbox jsonb;
  candidate jsonb;
  next_candidate jsonb;
  activation jsonb;
  result jsonb;
  receipt jsonb;
  registration jsonb := '{
    "action":"create","actorId":"fixture-owner","projectKey":"Lab",
    "name":"Fixture","description":"Development fixture",
    "environmentKey":"dev","environmentLabel":"Development","environmentKind":"development",
    "serviceKey":"web","serviceLabel":"Web","serviceKind":"web"
  }';
  identity jsonb := '{
    "action":"attest","projectKey":"lab","environmentKey":"dev","serviceKey":"web",
    "sourceKey":"probe","sourceKind":"probe","hostKey":"fixture-host","selectorRef":"fixture-probe","targetKey":"probe:fixture"
  }'::jsonb || jsonb_build_object('configDigest', repeat('a', 64));
  now_at timestamptz := clock_timestamp();
  event jsonb := jsonb_build_object(
    'occurrenceKey', 'probe:first', 'eventKind', 'probe.result', 'eventCode', 'http.ready',
    'occurredAt', to_char(now_at - interval '2 seconds', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'observedAt', to_char(now_at - interval '1 second', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'payload', '{"checkKey":"web-ready","result":"fail","statusCode":503,"reasonCode":"UNEXPECTED_STATUS"}'::jsonb
  );
  batch jsonb := jsonb_build_object(
    'schemaVersion', 1, 'batchKey', gen_random_uuid(), 'bindingGeneration', 1, 'attemptResult', 'ok', 'coverage', 'verified',
    'collectedAt', to_char(now_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'windowFrom', to_char(now_at - interval '1 minute', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'windowTo', to_char(now_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'events', jsonb_build_array(event, event || '{"occurrenceKey":"probe:second"}')
  );
  ingest jsonb;
  registration_action jsonb;
BEGIN
  IF current_database() <> 'ops_v1_test' THEN RAISE EXCEPTION 'Expected the disposable ops_v1_test database'; END IF;
  FOREACH role_name IN ARRAY ARRAY['lab_ops_reader','lab_ops_registrar','lab_ops_receiver','lab_ops_retention'] LOOP
    ASSERT (SELECT NOT rolcanlogin AND NOT rolsuper AND NOT rolcreaterole FROM pg_roles WHERE rolname = role_name);
    ASSERT NOT has_table_privilege(role_name, 'ops.events', 'INSERT,UPDATE,DELETE');
  END LOOP;
  ASSERT NOT has_schema_privilege('lab_public', 'ops', 'USAGE');
  ASSERT NOT has_schema_privilege('lab_editor', 'ops', 'USAGE');
  ASSERT NOT has_function_privilege('lab_ops_receiver', 'ops.registration_command(jsonb)', 'EXECUTE');
  ASSERT NOT has_function_privilege('lab_ops_registrar', 'ops.receiver_command(jsonb)', 'EXECUTE');
  ASSERT NOT has_function_privilege('lab_ops_reader', 'ops.expire_project(uuid)', 'EXECUTE');
  ASSERT NOT has_function_privilege('lab_ops_receiver', 'ops.attest_binding(jsonb)', 'EXECUTE');

  SET LOCAL ROLE lab_ops_registrar;
  project := ops.registration_command(registration);
  ASSERT project @> '{"ok":true,"state":"draft","revision":1}', project::text;
  ASSERT ops.registration_command(registration || '{"projectKey":"lab"}')->>'code' = 'PROJECT_KEY_CONFLICT';
  sandbox := ops.registration_command(registration || '{"projectKey":"sandbox"}');
  ASSERT sandbox @> '{"ok":true,"state":"draft"}', sandbox::text;

  SET LOCAL ROLE lab_ops_receiver;
  candidate := ops.receiver_command(identity);
  ASSERT candidate @> '{"ok":true,"generation":1,"state":"candidate"}', candidate::text;
  result := ops.receiver_command(identity);
  ASSERT result->>'bindingId' = candidate->>'bindingId';
  ASSERT ops.receiver_command(identity || '{"sourceKind":"app"}')->>'code' = 'SOURCE_KIND_CONFLICT';
  ingest := jsonb_build_object(
    'action', 'ingest', 'bindingId', candidate->>'bindingId', 'hostKey', 'fixture-host',
    'configDigest', repeat('a', 64), 'requestDigest', repeat('b', 64), 'batch', batch
  );
  ASSERT ops.receiver_command(ingest)->>'code' = 'BINDING_INACTIVE';

  SET LOCAL ROLE lab_ops_registrar;
  registration_action := jsonb_build_object('action','activate','actorId','fixture-owner',
    'projectId',project->>'projectId','expectedRevision',1,'bindingId',candidate->>'bindingId');
  activation := ops.registration_command(registration_action);
  ASSERT activation @> '{"ok":true,"state":"active","revision":2}', activation::text;
  result := ops.registration_command((registration_action - 'bindingId') || '{
    "action":"edit","expectedRevision":2,"environmentKey":"dev","serviceKey":"web","serviceLabel":"Renamed Web"
  }');
  ASSERT result @> '{"ok":true,"revision":3}', result::text;
  ASSERT result->>'serviceId' = project->>'serviceId';
  ASSERT ops.registration_command(registration_action)->>'code' = 'REVISION_CONFLICT';

  SET LOCAL ROLE lab_ops_receiver;
  result := ops.receiver_command(identity);
  ASSERT result @> '{"ok":true,"state":"active"}' AND ops.receiver_command(identity) = result, result::text;
  ASSERT ops.receiver_command(ingest || '{"hostKey":"other-host"}')->>'code' = 'BINDING_SCOPE_MISMATCH';
  receipt := ops.receiver_command(ingest);
  ASSERT receipt @> '{"ok":true,"insertedCount":2,"dedupedCount":0}', receipt::text;
  ASSERT ops.receiver_command(ingest) = receipt;
  ASSERT ops.receiver_command(ingest || jsonb_build_object('requestDigest', repeat('c', 64)))->>'code' = 'BATCH_CONFLICT';
  result := ops.receiver_command(ingest || jsonb_build_object('batch', batch || jsonb_build_object('batchKey', gen_random_uuid())));
  ASSERT result @> '{"ok":true,"insertedCount":0,"dedupedCount":2}', result::text;
  result := ops.receiver_command(ingest || jsonb_build_object('batch', batch || jsonb_build_object(
    'batchKey', gen_random_uuid(), 'events', jsonb_build_array(
      event || '{"occurrenceKey":"probe:discarded"}',
      jsonb_set(event, '{payload,statusCode}', '502')
    )
  )));
  ASSERT result->>'code' = 'OCCURRENCE_CONFLICT', result::text;
  result := ops.receiver_command(ingest || jsonb_build_object('batch', batch || jsonb_build_object(
    'batchKey', gen_random_uuid(), 'events', jsonb_build_array(jsonb_set(event, '{payload,raw}', '"SYNTHETIC_SECRET"'))
  )));
  ASSERT result->>'code' = 'INVALID_EVENT' AND result::text NOT LIKE '%SYNTHETIC_SECRET%', result::text;

  next_candidate := ops.receiver_command(identity || jsonb_build_object('configDigest', repeat('d', 64)));
  ASSERT next_candidate @> '{"ok":true,"generation":2,"state":"candidate"}', next_candidate::text;
  SET LOCAL ROLE lab_ops_registrar;
  result := ops.registration_command(registration_action || jsonb_build_object(
    'bindingId', next_candidate->>'bindingId', 'expectedRevision', 3));
  ASSERT result @> '{"ok":true,"revision":4}', result::text;
  SET LOCAL ROLE lab_ops_receiver;
  ASSERT ops.receiver_command(ingest)->>'code' = 'BINDING_INACTIVE';

  SET LOCAL ROLE lab_ops_reader;
  ASSERT (SELECT count(id) FROM ops.events) = 2;
  ASSERT (SELECT count(id) FROM ops.ingest_batches) = 2;
  ASSERT (SELECT last_ingest_seq FROM ops.projects WHERE key = 'lab') = 2;
  ASSERT (SELECT count(id) FROM ops.services WHERE key = 'web') = 2;
  ASSERT (SELECT verified_digest = config_digest FROM ops.source_bindings WHERE state = 'active');
  ASSERT NOT has_column_privilege('ops.ingest_batches', 'request_digest', 'SELECT');
  ASSERT NOT has_column_privilege('ops.events', 'fact_digest', 'SELECT');

  SET LOCAL ROLE lab_ops_registrar;
  registration_action := (registration_action - 'bindingId') || '{"action":"archive","expectedRevision":4}';
  result := ops.registration_command(registration_action);
  ASSERT result @> '{"ok":true,"state":"archived","revision":5}', result::text;
  ASSERT ops.registration_command(registration_action) = result;
  SET LOCAL ROLE lab_ops_receiver;
  ASSERT ops.receiver_command(identity)->>'code' = 'PROJECT_ARCHIVED';

  RESET ROLE;
  BEGIN
    UPDATE ops.events SET project_id = (sandbox->>'projectId')::uuid;
    RAISE EXCEPTION 'Cross-project combination was accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  UPDATE ops.ingest_batches SET received_at = now_at - interval '17 days';
  UPDATE ops.events SET occurred_at = now_at - interval '15 days', event_at = now_at - interval '15 days'
    WHERE occurrence_key = 'probe:first';
  SET LOCAL ROLE lab_ops_retention;
  result := ops.expire_project((project->>'projectId')::uuid);
  ASSERT result @> '{"ok":true,"eventsDeleted":1,"batchesDeleted":1,"retentionEpoch":1}', result::text;
  result := ops.expire_project((project->>'projectId')::uuid);
  ASSERT result @> '{"ok":true,"eventsDeleted":0,"batchesDeleted":0,"retentionEpoch":1}', result::text;
  SET LOCAL ROLE lab_ops_reader;
  ASSERT (SELECT count(id) FROM ops.events) = 1;
  ASSERT (SELECT count(id) FROM ops.ingest_batches) = 1;
  ASSERT (SELECT count(id) FROM ops.registration_changes WHERE project_id = (project->>'projectId')::uuid) = 5;
  RESET ROLE;
  RAISE NOTICE 'ops v1 registration, grants, ingest and retention passed';
END;
$$;

DO $$
DECLARE
  sandbox_id uuid := (SELECT id FROM ops.projects WHERE key = 'sandbox');
  candidate jsonb;
  result jsonb;
  second_at timestamptz := date_trunc('second', clock_timestamp()) - interval '2 seconds';
  source_time text := to_char(second_at, 'YYYY-MM-DD"T"HH24:MI:SS');
  digest text := repeat('e', 64);
  event jsonb;
  ingest jsonb;
BEGIN
  SET LOCAL ROLE lab_ops_receiver;
  candidate := ops.receiver_command('{
    "action":"attest","projectKey":"sandbox","environmentKey":"dev","serviceKey":"web",
    "sourceKey":"docker","sourceKind":"docker","hostKey":"fixture-host","selectorRef":"fixture-docker",
    "targetKey":"docker:fixture"
  }'::jsonb || jsonb_build_object('configDigest', digest));
  ASSERT candidate @> '{"ok":true,"generation":1}', candidate::text;
  SET LOCAL ROLE lab_ops_registrar;
  result := ops.registration_command(jsonb_build_object(
    'action', 'activate', 'actorId', 'fixture-owner', 'projectId', sandbox_id,
    'expectedRevision', 1, 'bindingId', candidate->>'bindingId'
  ));
  ASSERT result @> '{"ok":true}', result::text;
  event := jsonb_build_object(
    'eventKind', 'docker.lifecycle', 'eventCode', 'container.exited', 'occurrenceKey', 'docker:first',
    'occurredAt', source_time || '.999999999Z', 'observedAt', source_time || '.999999999Z',
    'payload', jsonb_build_object('instanceRef', 'fixture-host:docker:' || repeat('1', 64), 'exitCode', 255)
  );
  ingest := jsonb_build_object(
    'action', 'ingest', 'bindingId', candidate->>'bindingId', 'hostKey', 'fixture-host',
    'configDigest', digest, 'requestDigest', repeat('f', 64),
    'batch', jsonb_build_object(
      'schemaVersion', 1, 'batchKey', gen_random_uuid(), 'bindingGeneration', 1,
      'collectedAt', to_char(second_at + interval '2 seconds', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'windowFrom', source_time || 'Z',
      'windowTo', to_char(second_at + interval '1 second', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'attemptResult', 'ok', 'coverage', 'best_effort',
      'events', jsonb_build_array(event, event || jsonb_build_object(
        'occurrenceKey', 'docker:second', 'occurredAt', source_time || '.999999998Z'
      ))
    )
  );
  SET LOCAL ROLE lab_ops_receiver;
  result := ops.receiver_command(ingest);
  ASSERT result @> '{"ok":true,"insertedCount":2}', result::text;
  ingest := jsonb_set(ingest, '{batch,batchKey}', to_jsonb(gen_random_uuid()));
  ingest := jsonb_set(ingest, '{batch,events}', jsonb_build_array(
    event || jsonb_build_object('occurredAt', source_time || '.999999998Z')
  ));
  result := ops.receiver_command(ingest);
  ASSERT result->>'code' = 'OCCURRENCE_CONFLICT', result::text;
  SET LOCAL ROLE lab_ops_reader;
  ASSERT (SELECT count(id) FROM ops.instances WHERE runtime_ref LIKE 'fixture-host:docker:%') = 1;
  ASSERT (SELECT count(id) FROM ops.events WHERE project_id = sandbox_id) = 2;
  RESET ROLE;
  RAISE NOTICE 'ops v1 Docker nanosecond identity and instance scope passed';
END;
$$;

ROLLBACK;
