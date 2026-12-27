-- Additive, after 010: what the knowledge graph's question feature spent on the OpenAI API.
-- Counts only: no question, answer, address, browser or session is stored. The names of the
-- counters are in web/lib/lab-usage.ts.

CREATE TABLE content.ai_usage (
  day date NOT NULL,
  item text NOT NULL CHECK (item ~ '^[a-z][a-z0-9.]{0,39}$'),
  amount bigint NOT NULL CHECK (amount > 0),
  PRIMARY KEY (day, item)
);

-- Batches already counted. The web sends a batch again when it could not tell whether the first try was
-- committed; the second arrival finds its id here and adds nothing. A row is needed only until that retry.
CREATE TABLE content.ai_usage_batch (
  id uuid PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- The public role adds to the counters of the day the events happened: today or, for a batch written
-- late, one of the two days before. Any other day counts as today. It cannot lower a counter or delete one.
CREATE FUNCTION published.count_ai(batch jsonb, of_day date, batch_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  today date := (clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date;
  target date := CASE WHEN of_day BETWEEN today-2 AND today THEN of_day ELSE today END;
BEGIN
  IF batch IS NULL OR batch_id IS NULL OR jsonb_typeof(batch) <> 'object' OR octet_length(batch::text) > 8192 THEN RETURN; END IF;
  INSERT INTO content.ai_usage_batch (id) VALUES (batch_id) ON CONFLICT (id) DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;
  -- A day never holds more than 80 names, whatever is sent: new names are taken only while there is room.
  INSERT INTO content.ai_usage AS u (day,item,amount)
    SELECT target,e.key,e.value::text::bigint FROM jsonb_each(batch) e
    WHERE e.key ~ '^[a-z][a-z0-9.]{0,39}$' AND jsonb_typeof(e.value)='number' AND e.value::text ~ '^[1-9]\d{0,11}$'
      AND (EXISTS (SELECT 1 FROM content.ai_usage k WHERE k.day=target AND k.item=e.key)
        OR (SELECT count(*) FROM content.ai_usage k WHERE k.day=target) + (SELECT count(*) FROM jsonb_object_keys(batch)) <= 80)
    ORDER BY e.key
    ON CONFLICT (day,item) DO UPDATE SET amount=least(u.amount+EXCLUDED.amount,9000000000000000000);
  -- Old rows go when something new is written; nothing else removes them.
  DELETE FROM content.ai_usage WHERE day<today-400;
  DELETE FROM content.ai_usage_batch WHERE at<clock_timestamp()-interval '2 days';
END $$;

-- Totals by day for the owner's usage page. The public web serves that page, so its role reads them.
-- A reader learns how often questions were asked and what they cost, and nothing about their content.
CREATE FUNCTION published.ai_usage(days integer) RETURNS TABLE (day date, item text, amount bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT u.day,u.item,u.amount FROM content.ai_usage u
  WHERE u.day > (clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date - least(greatest(coalesce(days,0),1),400)
  ORDER BY u.day,u.item;
$$;

REVOKE ALL ON content.ai_usage,content.ai_usage_batch FROM PUBLIC;
REVOKE ALL ON FUNCTION published.count_ai(jsonb,date,uuid),published.ai_usage(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION published.count_ai(jsonb,date,uuid),published.ai_usage(integer) TO lab_public;
GRANT SELECT ON content.ai_usage TO lab_catalog_editor;
