-- Additive, after 009: service history and alerts, page view counts, and undo for drafts.
-- The editor process checks services; the public web only reads the results below.

CREATE TABLE content.service_states (
  service_id uuid PRIMARY KEY REFERENCES content.services(id) ON DELETE CASCADE,
  health_url text NOT NULL,
  healthy boolean NOT NULL,
  failures smallint NOT NULL DEFAULT 0,
  first_failed_at timestamptz,
  checked_at timestamptz NOT NULL,
  last_healthy_at timestamptz
);
CREATE TABLE content.service_incidents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service_id uuid NOT NULL REFERENCES content.services(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  -- The message still to be sent. It stays until a delivery succeeds, so a webhook outage or a restart loses nothing.
  alert text CHECK (alert IN ('down','up'))
);
CREATE UNIQUE INDEX service_incidents_open ON content.service_incidents (service_id) WHERE ended_at IS NULL;
CREATE TABLE content.service_days (
  service_id uuid NOT NULL REFERENCES content.services(id) ON DELETE CASCADE,
  day date NOT NULL,
  checks integer NOT NULL,
  healthy integer NOT NULL,
  PRIMARY KEY (service_id,day)
);
-- One write-only address. The editor shows its host, never the full value.
CREATE TABLE content.alert_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  webhook text NOT NULL CHECK (length(webhook)<=512
    AND webhook ~ '^https://(discord\.com/api/webhooks/|hooks\.slack\.com/services/|ntfy\.sh/)[A-Za-z0-9_/-]+$'),
  last_sent_at timestamptz,
  last_ok boolean
);
-- Counts only: no address, browser, cookie or referrer is stored.
CREATE TABLE content.page_views (
  day date NOT NULL,
  path text NOT NULL CHECK (length(path)<=80),
  views integer NOT NULL CHECK (views>0),
  PRIMARY KEY (day,path)
);

-- Two failures in a row open an incident, so one slow answer does not raise an alert. The first check of an address decides at once.
CREATE FUNCTION content.service_observe(target uuid, checked_url text, answered boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  service content.services%ROWTYPE;
  previous content.service_states%ROWTYPE;
  seen_at timestamptz := clock_timestamp();
  today date := (seen_at AT TIME ZONE 'Asia/Seoul')::date;
  known boolean;
  now_healthy boolean;
  alerts boolean;
BEGIN
  SELECT * INTO service FROM content.services WHERE id=target FOR UPDATE;
  -- The address may have been edited or removed while the check was running.
  IF NOT FOUND OR service.health_url IS DISTINCT FROM checked_url OR answered IS NULL THEN RETURN; END IF;
  SELECT * INTO previous FROM content.service_states WHERE service_id=target;
  known := FOUND AND previous.health_url=checked_url;
  IF NOT known THEN DELETE FROM content.service_incidents WHERE service_id=target AND ended_at IS NULL; END IF;
  now_healthy := answered OR (known AND previous.healthy AND previous.failures=0);
  INSERT INTO content.service_states AS s (service_id,health_url,healthy,failures,first_failed_at,checked_at,last_healthy_at)
    VALUES (target,checked_url,now_healthy,CASE WHEN answered THEN 0 ELSE 1 END,CASE WHEN answered THEN NULL ELSE seen_at END,
      seen_at,CASE WHEN answered THEN seen_at END)
    ON CONFLICT (service_id) DO UPDATE SET health_url=EXCLUDED.health_url,healthy=EXCLUDED.healthy,checked_at=EXCLUDED.checked_at,
      failures=CASE WHEN answered THEN 0 WHEN known THEN least(s.failures+1,1000) ELSE 1 END,
      first_failed_at=CASE WHEN answered THEN NULL WHEN known THEN coalesce(s.first_failed_at,seen_at) ELSE seen_at END,
      last_healthy_at=CASE WHEN answered THEN seen_at WHEN known THEN s.last_healthy_at END;
  INSERT INTO content.service_days AS d (service_id,day,checks,healthy) VALUES (target,today,1,answered::integer)
    ON CONFLICT (service_id,day) DO UPDATE SET checks=d.checks+1,healthy=d.healthy+EXCLUDED.healthy;
  DELETE FROM content.service_days WHERE service_id=target AND day<today-400;
  DELETE FROM content.service_incidents WHERE service_id=target AND ended_at<seen_at-interval '400 days';
  alerts := EXISTS (SELECT 1 FROM content.alert_settings);
  IF now_healthy THEN
    -- The recovery message also says how long it lasted, so it replaces a stop message that never got out.
    UPDATE content.service_incidents SET ended_at=seen_at,alert=CASE WHEN alerts THEN 'up' END
      WHERE service_id=target AND ended_at IS NULL;
  ELSE
    INSERT INTO content.service_incidents (service_id,started_at,alert)
      SELECT target,first_failed_at,CASE WHEN alerts THEN 'down' END FROM content.service_states WHERE service_id=target
      ON CONFLICT (service_id) WHERE ended_at IS NULL DO NOTHING;
  END IF;
END $$;

CREATE FUNCTION content.alert_edit(actor uuid, command uuid, address text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  previous content.content_commands%ROWTYPE;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array('alert',address)::text,'UTF8')), 'hex');
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || command::text, 0));
  SELECT * INTO previous FROM content.content_commands WHERE actor_id=actor AND command_id=command;
  IF FOUND THEN
    IF previous.request_digest <> fingerprint THEN RETURN '{"error":"conflict"}'; END IF;
    RETURN previous.result;
  END IF;
  IF address IS NULL THEN
    DELETE FROM content.alert_settings;
    UPDATE content.service_incidents SET alert=NULL WHERE alert IS NOT NULL;
  ELSE INSERT INTO content.alert_settings (webhook) VALUES (address)
    ON CONFLICT (singleton) DO UPDATE SET webhook=EXCLUDED.webhook,last_sent_at=NULL,last_ok=NULL;
  END IF;
  INSERT INTO content.content_commands (actor_id,command_id,action,request_digest,result)
    VALUES (actor,command,CASE WHEN address IS NULL THEN 'alert.remove' ELSE 'alert.save' END,fingerprint,'{"id":"alert","revision":1}');
  RETURN '{"id":"alert","revision":1}';
EXCEPTION WHEN check_violation THEN RETURN '{"error":"invalid"}';
END $$;
-- The result belongs to the address that was used: it may have been replaced while the message was on its way.
CREATE FUNCTION content.alert_result(address text, delivered boolean, incident bigint, sent text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE content.alert_settings SET last_sent_at=clock_timestamp(),last_ok=delivered WHERE webhook=address;
  UPDATE content.service_incidents SET alert=NULL WHERE delivered AND id=incident AND alert=sent;
$$;

-- The public role's only write. It can add to counters of pages that exist and can read nothing back.
CREATE FUNCTION published.count_views(batch jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE today date := (clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date;
BEGIN
  IF batch IS NULL OR jsonb_typeof(batch) <> 'object' OR octet_length(batch::text) > 32768 THEN RETURN; END IF;
  INSERT INTO content.page_views AS v (day,path,views)
    SELECT today,e.key,least(e.value::text::numeric,10000)::integer FROM jsonb_each(batch) e
    WHERE jsonb_typeof(e.value)='number' AND e.value::text ~ '^[1-9]\d{0,8}$'
      AND (e.key IN ('/','/projects','/blog','/projects/kis-signals','/projects/kis-portfolio','/blog/lab-updates')
        OR EXISTS (SELECT 1 FROM published.catalog_projects p WHERE '/projects/' || p.slug=e.key)
        OR EXISTS (SELECT 1 FROM published.catalog_notes n WHERE '/blog/' || (n.body->>'slug')=e.key))
    ORDER BY e.key
    ON CONFLICT (day,path) DO UPDATE SET views=least(v.views::bigint+EXCLUDED.views,2000000000)::integer;
  DELETE FROM content.page_views WHERE day<today-400;
END $$;

-- Copies an earlier publication's text into the draft. Nothing public changes until it is published again.
CREATE FUNCTION content.catalog_revert(actor uuid, command uuid, target uuid, expected integer, publication integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  project content.projects%ROWTYPE;
  previous content.catalog_commands%ROWTYPE;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array('revert',target,expected,publication)::text,'UTF8')), 'hex');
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
  UPDATE content.project_drafts d SET body=r.body - ARRAY['id','slug','publication'] FROM content.project_publications r
    WHERE d.project_id=target AND (r.project_id,r.revision)=(target,publication);
  IF NOT FOUND THEN RETURN '{"error":"invalid"}'; END IF;
  UPDATE content.projects SET catalog_revision=expected+1 WHERE id=target;
  INSERT INTO content.catalog_commands(actor_id,command_id,project_id,action,old_revision,new_revision,request_digest)
    VALUES(actor,command,target,'revert',expected,expected+1,fingerprint);
  RETURN jsonb_build_object('id',target,'revision',expected+1);
END $$;

-- Only a note that is not public can be deleted, and its draft goes with it.
CREATE FUNCTION content.note_remove(actor uuid, command uuid, target uuid, expected integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  previous content.content_commands%ROWTYPE;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array('note.remove',target,expected)::text,'UTF8')), 'hex');
  result jsonb := jsonb_build_object('id',target,'revision',expected);
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || command::text, 0));
  SELECT * INTO previous FROM content.content_commands WHERE actor_id=actor AND command_id=command;
  IF FOUND THEN
    IF previous.request_digest <> fingerprint THEN RETURN '{"error":"conflict"}'; END IF;
    RETURN previous.result;
  END IF;
  PERFORM 1 FROM content.posts WHERE id=target AND catalog_key IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN '{"error":"missing"}'; END IF;
  IF EXISTS (SELECT 1 FROM content.publications WHERE post_id=target) THEN RETURN '{"error":"conflict"}'; END IF;
  DELETE FROM content.note_drafts WHERE post_id=target AND revision=expected;
  IF NOT FOUND THEN RETURN '{"error":"conflict"}'; END IF;
  DELETE FROM content.posts WHERE id=target;
  INSERT INTO content.content_commands (actor_id,command_id,action,request_digest,result)
    VALUES (actor,command,'note.remove',fingerprint,result);
  RETURN result;
END $$;

-- The public web no longer needs the private health address, so the view stops exposing it.
DROP VIEW published.catalog_services;
CREATE VIEW published.catalog_services WITH (security_barrier = true) AS
SELECT s.id,s.name,s.description,s.public_url,s.position,p.slug AS project_slug,
  t.healthy,t.checked_at,t.last_healthy_at,
  (SELECT round(100.0*sum(d.healthy)/nullif(sum(d.checks),0),1) FROM content.service_days d
    WHERE d.service_id=s.id AND d.day>(clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date-30) AS uptime
FROM content.services s LEFT JOIN published.catalog_projects p ON p.id=s.project_id
LEFT JOIN content.service_states t ON t.service_id=s.id AND t.health_url=s.health_url WHERE s.visible;

REVOKE ALL ON FUNCTION content.service_observe(uuid,text,boolean),content.alert_edit(uuid,uuid,text),content.alert_result(text,boolean,bigint,text),
  published.count_views(jsonb),content.catalog_revert(uuid,uuid,uuid,integer,integer),content.note_remove(uuid,uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION content.service_observe(uuid,text,boolean),content.alert_edit(uuid,uuid,text),content.alert_result(text,boolean,bigint,text),
  content.catalog_revert(uuid,uuid,uuid,integer,integer),content.note_remove(uuid,uuid,uuid,integer) TO lab_catalog_editor;
GRANT EXECUTE ON FUNCTION published.count_views(jsonb) TO lab_public;
GRANT SELECT ON content.service_states,content.service_incidents,content.service_days,content.alert_settings,content.page_views,
  content.catalog_media_publication TO lab_catalog_editor;
GRANT SELECT ON published.catalog_services TO lab_public;
