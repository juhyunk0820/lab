import "server-only";
import { catalogReadEnabled } from "./catalog-mode";
import { getPublicPool } from "./public-db";
import { readPublicServices } from "./public-services";
import type { PublicService } from "./service-status";
import { DEFAULT_SITE, parseSiteContent, type SiteContent } from "./site-content";

/** Both reads are optional: before migrations 009 and 010, or while the database is away, the home page keeps its defaults. */
export async function getHomeContent(): Promise<{ site: SiteContent; services: PublicService[] }> {
  if (!catalogReadEnabled()) return { site: DEFAULT_SITE, services: [] };
  const [site, services] = await Promise.all([
    getPublicPool().then(pool => pool.query<{ body: unknown }>("SELECT body FROM published.catalog_site")).then(result => result.rows[0]?.body, () => null),
    getPublicPool().then(readPublicServices).catch(() => []),
  ]);
  return { site: parseSiteContent(site) ?? DEFAULT_SITE, services };
}
