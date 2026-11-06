CREATE SCHEMA content AUTHORIZATION lab_owner;
CREATE SCHEMA published AUTHORIZATION lab_owner;
REVOKE ALL ON SCHEMA content, published FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE lab_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

CREATE TABLE content.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  summary text NOT NULL DEFAULT '' CHECK (length(summary) <= 2000),
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE content.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES content.projects(id) ON DELETE RESTRICT,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Saving a draft never mutates the previously published snapshot.
CREATE TABLE content.drafts (
  post_id uuid PRIMARY KEY REFERENCES content.posts(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  summary text NOT NULL DEFAULT '' CHECK (length(summary) <= 2000),
  body_markdown text NOT NULL DEFAULT '' CHECK (octet_length(body_markdown) <= 1048576),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE content.publications (
  post_id uuid PRIMARY KEY REFERENCES content.posts(id) ON DELETE CASCADE,
  title text NOT NULL,
  summary text NOT NULL,
  body_markdown text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  published_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX posts_project_idx ON content.posts(project_id);

CREATE VIEW published.projects WITH (security_barrier = true) AS
SELECT id, slug, title, summary FROM content.projects WHERE is_public;
CREATE VIEW published.posts WITH (security_barrier = true) AS
SELECT p.id, p.slug, p.project_id, r.title, r.summary, r.body_markdown, r.revision, r.published_at
FROM content.posts p JOIN content.publications r ON r.post_id = p.id
LEFT JOIN content.projects j ON j.id = p.project_id
WHERE p.project_id IS NULL OR j.is_public;

CREATE FUNCTION content.publish_post(target_id uuid, expected_revision integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE draft content.drafts%ROWTYPE;
BEGIN
  SELECT * INTO draft FROM content.drafts WHERE post_id = target_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Draft missing' USING ERRCODE = 'P0002'; END IF;
  IF draft.revision <> expected_revision THEN RAISE EXCEPTION 'Draft revision changed' USING ERRCODE = '40001'; END IF;
  INSERT INTO content.publications(post_id, title, summary, body_markdown, revision, published_at)
  VALUES(target_id, draft.title, draft.summary, draft.body_markdown, draft.revision, CURRENT_TIMESTAMP)
  ON CONFLICT(post_id) DO UPDATE SET title=EXCLUDED.title, summary=EXCLUDED.summary,
    body_markdown=EXCLUDED.body_markdown, revision=EXCLUDED.revision, published_at=EXCLUDED.published_at;
END $$;
CREATE FUNCTION content.unpublish_post(target_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  DELETE FROM content.publications WHERE post_id = target_id;
$$;
REVOKE ALL ON ALL TABLES IN SCHEMA content, published FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA content FROM PUBLIC;
GRANT USAGE ON SCHEMA published TO lab_public, lab_editor;
GRANT SELECT ON published.projects, published.posts TO lab_public, lab_editor;
GRANT USAGE ON SCHEMA content TO lab_editor;
GRANT SELECT, INSERT, UPDATE, DELETE ON content.projects, content.posts, content.drafts TO lab_editor;
GRANT SELECT ON content.publications TO lab_editor;
GRANT EXECUTE ON FUNCTION content.publish_post(uuid, integer), content.unpublish_post(uuid) TO lab_editor;
