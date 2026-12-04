import { privateHeaders } from "@/lib/access-node";
import { getPublicCatalog } from "@/lib/public-catalog";
import { isTradingPortfolioId } from "@/lib/trading-publication";
import { publicTradingMetricsEnabled, readTradingPublication, tradingPublicationConfigured } from "@/lib/trading-snapshot-node";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const headers = privateHeaders();
  headers.set("Content-Type", "application/json; charset=utf-8");
  if (!tradingPublicationConfigured() || !publicTradingMetricsEnabled()) return new Response(null, { status: 404, headers });

  const query = new URL(request.url).searchParams;
  const rawRevision = query.get("revision");
  const portfolio = query.get("portfolio");
  const revision = Number(rawRevision);
  if (query.size && (query.size !== 2 || !Number.isSafeInteger(revision) || revision <= 0 || String(revision) !== rawRevision
    || !isTradingPortfolioId(portfolio))) return new Response(null, { status: 400, headers });

  const catalog = await getPublicCatalog();
  if (!catalog.available || !catalog.projects.some(project => project.slug === "personal-trading")) {
    return new Response(null, { status: 404, headers });
  }
  const publication = await readTradingPublication(false);
  if (publication?.status === "verified" && publication.revision === revision && publication.portfolioId === portfolio) {
    return new Response(null, { status: 204, headers });
  }
  return new Response(request.method === "HEAD" ? null : JSON.stringify(publication), { headers });
}

export const HEAD = GET;
