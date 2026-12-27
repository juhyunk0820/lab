import "server-only";
import { askStatus } from "./lab-graph-node";
import { readUsage } from "./lab-usage-node";
import type { OwnerExtras, SiteGlance } from "./owner-home-view";
import { getPublicCatalog } from "./public-catalog";
import { publishedReleases } from "./release-notes";

/** For the usage page. */
export async function readUsageExtras() {
  const [ask, usage] = await Promise.all([askStatus(), readUsage()]);
  return { ask, usage };
}

/** For the owner home: the usage summary and what visitors see. Two database reads at once, which is what the pool allows. */
export async function readOwnerExtras(): Promise<OwnerExtras> {
  const [usage, site] = await Promise.all([readUsageExtras(), readSiteGlance()]);
  return { ...usage, site };
}

/** Counts of what visitors can see now. The same read as the public pages, so it holds nothing unpublished. */
export async function readSiteGlance(): Promise<SiteGlance> {
  const [catalog, published] = await Promise.all([getPublicCatalog(), publishedReleases()]);
  const latest = published.releases.reduce<{ version: string; releasedAt: string } | null>((best, release) => !best || release.releasedAt > best.releasedAt ? release : best, null);
  const inState = (state: string) => catalog.services.filter(service => service.state === state).length;
  return {
    available: catalog.available, projects: catalog.projects.length, notes: catalog.notes.length,
    services: { total: catalog.services.length, healthy: inState("healthy"), stopped: inState("stopped") },
    release: latest && { version: latest.version, releasedAt: latest.releasedAt },
  };
}
