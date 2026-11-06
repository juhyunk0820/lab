SELECT 'projects|' || md5(COALESCE(string_agg(row_to_json(t)::text, '' ORDER BY t.id), '')) FROM content.projects t;
SELECT 'posts|' || md5(COALESCE(string_agg(row_to_json(t)::text, '' ORDER BY t.id), '')) FROM content.posts t;
SELECT 'drafts|' || md5(COALESCE(string_agg(row_to_json(t)::text, '' ORDER BY t.post_id), '')) FROM content.drafts t;
SELECT 'publications|' || md5(COALESCE(string_agg(row_to_json(t)::text, '' ORDER BY t.post_id), '')) FROM content.publications t;
SELECT 'migrations|' || md5(COALESCE(string_agg(row_to_json(t)::text, '' ORDER BY t.version), '')) FROM lab_meta.schema_migrations t;
