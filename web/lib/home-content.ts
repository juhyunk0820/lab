import "server-only";
import { catalogReadEnabled } from "./catalog-mode";
import { getProjectLinkUrl } from "./project-links";
import { getPublicPool } from "./public-db";
import { createServiceChecker, type ServiceCheck } from "./service-status";
import { DEFAULT_SITE, parseSiteContent, type SiteContent } from "./site-content";

export type HomeService = { id: string; name: string; description: string; url: string | null; projectSlug: string | null; check: ServiceCheck };
type Row = { id: string; name: string; description: string; public_url: string | null; health_url: string | null; project_slug: string | null };
const check = createServiceChecker();

/** Both reads are optional: before migration 009, or while the database is away, the home page keeps its defaults. */
export async function getHomeContent(): Promise<{ site: SiteContent; services: HomeService[] }> {
  if (!catalogReadEnabled()) return { site: DEFAULT_SITE, services: [] };
  const read = async <T,>(sql: string) => {
    try { return (await (await getPublicPool()).query(sql)).rows as T[]; }
    catch { return []; }
  };
  const [site, services] = await Promise.all([
    read<{ body: unknown }>("SELECT body FROM published.catalog_site"),
    read<Row>("SELECT id,name,description,public_url,health_url,project_slug FROM published.catalog_services ORDER BY position,name,id LIMIT 20"),
  ]);
  return {
    site: parseSiteContent(site[0]?.body) ?? DEFAULT_SITE,
    // The health address stays on the server.
    services: await Promise.all(services.map(async row => ({ id: row.id, name: row.name, description: row.description,
      url: row.public_url ? getProjectLinkUrl({ kind: "website", url: row.public_url }) : null,
      projectSlug: row.project_slug, check: await check(row.health_url) }))),
  };
}
