import { cache } from "react";
import { getNotes, getProjects, type ContentCatalog, type PublicProject } from "./content-node";
import { getPublicPool } from "./public-db-node";
import { catalogReadEnabled } from "./catalog-mode";
import { catalogPhotosEnabled, type ProjectPhoto } from "./catalog-media";
import { readPublicServices } from "./public-services";
import type { PublicService } from "./service-status";

const hosting = new Set(["local", "external", "none"]);
const statuses = new Set(["healthy", "stopped", "partial", "stale", "unknown"]);

async function readCatalog() {
  const client = await (await getPublicPool()).connect();
  let discard = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const ready = await client.query<{ ready: boolean }>("SELECT ready FROM published.catalog_ready");
    if (ready.rows[0]?.ready !== true) throw new Error("Catalog has not been seeded");
    const { rows } = await client.query<{ id: string; body: ContentCatalog["projects"][number] }>(
      "SELECT id,body FROM published.catalog_projects ORDER BY first_published_at DESC,seed_order NULLS LAST,id LIMIT 100");
    const notes = await client.query<{ body: ContentCatalog["notes"][number] }>("SELECT body FROM published.catalog_notes LIMIT 100");
    const data = { projects: rows.map(row => row.body), notes: notes.rows.map(row => row.body) };
    const projects = getProjects(data);
    const byKey = new Map(rows.map(row => [row.body.id, row.id]));
    if (catalogPhotosEnabled()) {
      await client.query("SAVEPOINT catalog_photos");
      try {
        const images = await client.query<ProjectPhoto & { project_id: string; slot: number }>(
          "SELECT project_id,slot,id,alt,width,height FROM published.catalog_project_media WHERE project_id=ANY($1::uuid[]) ORDER BY slot",
          [rows.map(row=>row.id)]);
        const byId = new Map(projects.map(project=>[byKey.get(project.id),project]));
        for (const { project_id,slot,id,alt,width,height } of images.rows) {
          const project = byId.get(project_id);
          if (!project) continue;
          const photo = { id,alt,width,height };
          if (slot===0) project.coverPhoto = photo;
          else (project.galleryPhotos ??= []).push(photo);
        }
      } catch {
        await client.query("ROLLBACK TO SAVEPOINT catalog_photos");
      }
    }
    await client.query("SAVEPOINT catalog_badge_read");
    try {
      await client.query("SET LOCAL statement_timeout='350ms'");
      const badges = await client.query<{ id: string; hosting: string; status: string }>(
        "SELECT id,hosting,status FROM published.catalog_badges($1::uuid[])", [rows.map(row => row.id)]);
      const byId = new Map(badges.rows.map(row => [row.id, row]));
      for (const project of projects) {
        const badge = byId.get(byKey.get(project.id) ?? "");
        if (badge && hosting.has(badge.hosting)) {
          project.hosting = badge.hosting as PublicProject["hosting"];
          if (statuses.has(badge.status)) project.status = badge.status as PublicProject["status"];
        }
      }
    } catch {
      await client.query("ROLLBACK TO SAVEPOINT catalog_badge_read");
    }
    let services: PublicService[] = [];
    await client.query("SAVEPOINT catalog_services");
    try { services = await readPublicServices(client); }
    catch { await client.query("ROLLBACK TO SAVEPOINT catalog_services"); }
    await client.query("COMMIT");
    return { projects, notes: getNotes(data), services };
  } catch {
    discard = true;
    throw new Error("Catalog unavailable");
  } finally {
    client.release(discard);
  }
}

/** Metadata, page content and related records read the same request snapshot. */
export const getPublicCatalog = cache(async () => {
  if (!catalogReadEnabled()) return { projects: getProjects(), notes: getNotes(), services: [], available: true };
  try {
    return { ...await readCatalog(), available: true };
  } catch {
    return { projects: [], notes: [], services: [], available: false };
  }
});
