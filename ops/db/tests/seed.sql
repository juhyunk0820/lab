-- Synthetic fixture ONLY. Rehearse-LabDatabase.ps1 refuses production targets.
BEGIN;
SET LOCAL ROLE lab_editor;
INSERT INTO content.projects(id, slug, title, is_public) VALUES
 ('00000000-0000-4000-8000-000000000001', 'synthetic-public', 'Synthetic public', true),
 ('00000000-0000-4000-8000-000000000002', 'synthetic-private', 'Synthetic private', false);
INSERT INTO content.posts(id, project_id, slug) VALUES
 ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'synthetic-published'),
 ('00000000-0000-4000-8000-000000000012', NULL, 'synthetic-draft'),
 ('00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000002', 'synthetic-private-post');
INSERT INTO content.drafts(post_id, title, body_markdown) VALUES
 ('00000000-0000-4000-8000-000000000011', 'Published synthetic', 'Published body'),
 ('00000000-0000-4000-8000-000000000012', 'DRAFT ONLY', 'Must stay private'),
 ('00000000-0000-4000-8000-000000000013', 'PRIVATE PROJECT', 'Must stay private');
SELECT content.publish_post('00000000-0000-4000-8000-000000000011', 1);
SELECT content.publish_post('00000000-0000-4000-8000-000000000013', 1);
UPDATE content.drafts SET title='NEW DRAFT NOT PUBLISHED', revision=2 WHERE post_id='00000000-0000-4000-8000-000000000011';
COMMIT;
