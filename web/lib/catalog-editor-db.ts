import "server-only";
import { readFile, stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { Pool } from "pg";
import type { PublicNote, PublicProject } from "./content";
import type { SiteContent } from "./site-content";
import type { ProjectPhoto } from "./catalog-media";
import type { StoredPhoto } from "./catalog-media-store";

export type Draft = Omit<PublicProject, "id" | "slug" | "publication" | "hosting" | "status" | "coverPhoto" | "galleryPhotos">;
export type Hosting = "unspecified" | "local" | "external" | "none";
export type Check = { binding: string; label: string; environment: string; code: string; checkKey: string };
export type Target = { id: string; name: string; key: string; checks: Check[] };
export type CatalogItem = {
  id: string; slug: string; revision: number; published: boolean; archived: boolean; draft: Draft;
  publishedTitle: string | null; hosting: Hosting; showHosting: boolean; showStatus: boolean;
  target: string | null; checks: { binding: string; code: string; checkKey: string }[]; noteCount: number;
};
type Result = { id: string; revision: number } | { error: string };

let pool: Promise<Pool> | undefined;
async function getEditor() {
  pool ??= (async () => {
    const path = process.env.LAB_CATALOG_EDITOR_DB_URL_FILE;
    if (!path || !isAbsolute(path)) throw new Error("Missing catalog editor configuration");
    const info = await stat(path);
    if (!info.isFile() || info.size < 1 || info.size > 2048) throw new Error("Invalid catalog editor configuration");
    const url = new URL((await readFile(path, "utf8")).trim());
    if (url.protocol !== "postgresql:" || !url.username || !url.password || !url.hostname || url.search || url.hash) {
      throw new Error("Invalid catalog editor configuration");
    }
    const client = new Pool({
      connectionString: url.href, max: 2, connectionTimeoutMillis: 1600, statement_timeout: 2500, query_timeout: 2900,
      lock_timeout: 1800, idleTimeoutMillis: 10000, allowExitOnIdle: true, application_name: "lab-catalog-editor",
      options: "-c role=lab_catalog_editor",
    });
    client.on("error", () => {});
    return client;
  })().catch(error => { pool = undefined; throw error; });
  return pool;
}

const fields = `p.id,p.slug,p.catalog_revision AS revision,p.is_public AS published,p.catalog_archived AS archived,
  d.body AS draft,r.body->>'title' AS "publishedTitle",p.hosting,p.show_hosting AS "showHosting",
  p.show_status AS "showStatus",l.ops_project_id AS target,
  coalesce((SELECT jsonb_agg(jsonb_build_object('binding',c.binding_id,'code',c.code,'checkKey',c.check_key))
    FROM content.catalog_checks c WHERE c.link_id=l.id),'[]'::jsonb) AS checks,
  content.catalog_note_count(p.id) AS "noteCount"`;
const from = `FROM content.projects p JOIN content.project_drafts d ON d.project_id=p.id
  LEFT JOIN content.project_publications r ON (r.project_id,r.revision)=(p.id,p.publication_revision)
  LEFT JOIN content.catalog_links l ON l.project_id=p.id AND l.ended_at IS NULL`;

export async function listCatalog() {
  return (await (await getEditor()).query<CatalogItem>(`SELECT ${fields} ${from}
    WHERE NOT p.catalog_archived ORDER BY p.created_at DESC,p.id LIMIT 100`)).rows;
}

export async function listArchivedCatalog(page: number) {
  const pageSize = 30;
  const { rows } = await (await getEditor()).query<Pick<CatalogItem, "id" | "slug"> & { title: string }>(
    `SELECT p.id,p.slug,d.body->>'title' AS title
     FROM content.projects p JOIN content.project_drafts d ON d.project_id=p.id
     WHERE p.catalog_archived ORDER BY p.created_at DESC,p.id
     LIMIT $1 OFFSET $2`, [pageSize + 1, (page - 1) * pageSize]);
  return { items: rows.slice(0,pageSize), hasNext: rows.length > pageSize };
}

export async function restoreCatalog(actor: string, command: string, project: string, revision: number) {
  return (await (await getEditor()).query<{ data: Result }>(
    "SELECT content.catalog_restore($1,$2,$3,$4) AS data", [actor,command,project,revision])).rows[0].data;
}
export async function readCatalogItem(id: string) {
  return (await (await getEditor()).query<CatalogItem>(`SELECT ${fields} ${from} WHERE p.id=$1`, [id])).rows[0];
}
export async function readCatalogTargets() {
  return (await (await getEditor()).query<{ data: Target[] }>("SELECT content.catalog_targets() AS data")).rows[0].data;
}
export async function editCatalog(params: [string, string, string, string | null, number | null, string | null, Draft | null]) {
  return (await (await getEditor()).query<{ data: Result }>(
    "SELECT content.catalog_edit($1,$2,$3,$4,$5,$6,$7) AS data", params)).rows[0].data;
}
export async function configureCatalog(params: [string, string, string, number, Hosting, string | null, string | null, boolean, boolean, string]) {
  return (await (await getEditor()).query<{ data: Result }>(
    "SELECT content.catalog_configure($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS data", params)).rows[0].data;
}

export type EditorPhotos = { assets: ProjectPhoto[]; cover: string | null; gallery: string[] };
export async function readEditorPhotos(id: string): Promise<EditorPhotos> {
  const db = await getEditor();
  const { rows } = await db.query<ProjectPhoto & { slot: number | null }>(
    `SELECT a.id,a.alt,a.width,a.height,d.slot FROM content.catalog_assets a
      LEFT JOIN content.catalog_media_draft d ON (d.project_id,d.asset_id)=(a.project_id,a.id)
      WHERE a.project_id=$1 AND a.ready ORDER BY d.slot NULLS LAST,a.created_at DESC,a.id`,[id]);
  return { assets: rows, cover: rows.find(row=>row.slot===0)?.id ?? null,
    gallery: rows.filter(row=>row.slot !== null && row.slot > 0).map(row=>row.id) };
}

export async function readEditorPhoto(id: string, asset: string) {
  return (await (await getEditor()).query<StoredPhoto>(
    "SELECT id,digest,bytes FROM content.catalog_assets WHERE project_id=$1 AND id=$2 AND ready",[id,asset])).rows[0];
}

export async function registerPhoto(project: string, digest: string, alt: string, width: number, height: number, bytes: number) {
  return (await (await getEditor()).query<{ result: { id: string } | { error: string } }>(
    "SELECT content.catalog_register_asset($1,$2,$3,$4,$5,$6) AS result",[project,digest,alt,width,height,bytes])).rows[0].result;
}

export async function confirmPhoto(project: string, asset: string, digest: string) {
  const { rows } = await (await getEditor()).query<{ ready: boolean }>(
    "SELECT content.catalog_confirm_asset($1,$2,$3) AS ready",[project,asset,digest]);
  if (rows[0]?.ready !== true) throw new Error("Photo confirmation failed");
}

export async function configurePhotos(actor: string, command: string, project: string, revision: number, cover: string | null, gallery: string[]) {
  return (await (await getEditor()).query<{ data: Result }>(
    "SELECT content.catalog_configure_media($1,$2,$3,$4,$5,$6::uuid[]) AS data",[actor,command,project,revision,cover,gallery])).rows[0].data;
}

export type NoteDraft = Omit<PublicNote, "id" | "slug" | "publication">;
export type NoteItem = { id: string; slug: string; revision: number; published: boolean; draft: NoteDraft };
// A seeded note that was never edited has no draft row; its publication stands in, as in content.note_edit.
const noteQuery = `SELECT p.id,p.slug,coalesce(d.revision,1) AS revision,r.catalog_body IS NOT NULL AS published,
  coalesce(d.body,r.catalog_body - ARRAY['id','slug','publication']) AS draft
  FROM content.posts p LEFT JOIN content.note_drafts d ON d.post_id=p.id LEFT JOIN content.publications r ON r.post_id=p.id
  WHERE p.catalog_key IS NOT NULL AND (d.body IS NOT NULL OR r.catalog_body IS NOT NULL)`;
export async function listNotes() {
  return (await (await getEditor()).query<NoteItem>(`${noteQuery} ORDER BY p.created_at DESC,p.id LIMIT 100`)).rows;
}
export async function readNote(id: string) {
  return (await (await getEditor()).query<NoteItem>(`${noteQuery} AND p.id=$1`, [id])).rows[0];
}
export type ProjectChoice = { key: string; slug: string; title: string; published: boolean };
export async function listProjectChoices() {
  return (await (await getEditor()).query<ProjectChoice>(`SELECT p.catalog_key AS key,p.slug,d.body->>'title' AS title,p.is_public AS published
    FROM content.projects p JOIN content.project_drafts d ON d.project_id=p.id
    WHERE p.catalog_key IS NOT NULL AND NOT p.catalog_archived ORDER BY title LIMIT 100`)).rows;
}
/** Photos in a note belong to projects, so any ready photo may be previewed by its own address. */
export async function readPhotoProjects(ids: string[]) {
  const { rows } = await (await getEditor()).query<{ id: string; project: string }>(
    "SELECT id,project_id AS project FROM content.catalog_assets WHERE ready AND id=ANY($1::uuid[])", [ids]);
  return new Map(rows.map(row => [row.id, row.project]));
}
export async function editNote(params: [string, string, string, string | null, number | null, string | null, NoteDraft | null]) {
  return (await (await getEditor()).query<{ data: Result }>("SELECT content.note_edit($1,$2,$3,$4,$5,$6,$7) AS data", params)).rows[0].data;
}

export type ServiceInput = { name: string; description: string; publicUrl: string | null; healthUrl: string | null; projectId: string | null; position: number; visible: boolean };
export type ServiceItem = ServiceInput & { id: string; revision: number };
export async function listServices() {
  return (await (await getEditor()).query<ServiceItem>(`SELECT s.id,s.name,s.description,s.public_url AS "publicUrl",s.health_url AS "healthUrl",
    p.catalog_key AS "projectId",s.position,s.visible,s.revision FROM content.services s LEFT JOIN content.projects p ON p.id=s.project_id
    ORDER BY s.position,s.name,s.id`)).rows;
}
export async function editService(params: [string, string, string, string | null, number | null, ServiceInput | null]) {
  return (await (await getEditor()).query<{ data: Result }>("SELECT content.service_edit($1,$2,$3,$4,$5,$6) AS data", params)).rows[0].data;
}
export async function readSite() {
  return (await (await getEditor()).query<{ body: unknown; revision: number }>("SELECT body,revision FROM content.site_settings")).rows[0];
}
export async function editSite(actor: string, command: string, revision: number, body: SiteContent) {
  return (await (await getEditor()).query<{ data: Result }>("SELECT content.site_edit($1,$2,$3,$4) AS data", [actor, command, revision, body])).rows[0].data;
}
