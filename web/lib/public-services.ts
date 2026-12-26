import type { Pool, PoolClient } from "pg";
import { getProjectLinkUrl } from "./project-links";
import { serviceState, type PublicService } from "./service-status";

type Row = { id: string; name: string; description: string; public_url: string | null; project_slug: string | null;
  healthy: boolean | null; checked_at: Date | null; last_healthy_at: Date | null; uptime: string | null };

/** What the editor's checks recorded. The public web never contacts a service itself. */
export async function readPublicServices(db: Pool | PoolClient): Promise<PublicService[]> {
  const { rows } = await db.query<Row>(`SELECT id,name,description,public_url,project_slug,healthy,checked_at,last_healthy_at,uptime
    FROM published.catalog_services ORDER BY position,name,id LIMIT 20`);
  return rows.map(row => ({ id: row.id, name: row.name, description: row.description, projectSlug: row.project_slug,
    url: row.public_url ? getProjectLinkUrl({ kind: "website", url: row.public_url }) : null,
    state: serviceState(row.healthy, row.checked_at), checkedAt: row.checked_at?.toISOString() ?? null,
    lastHealthyAt: row.last_healthy_at?.toISOString() ?? null, uptime: row.uptime === null ? null : Number(row.uptime) }));
}
